#![no_std]
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token, Address, BytesN,
    Env, Vec,
};

const DAY_SECONDS: u64 = 86_400;
const DAY_IN_LEDGERS: u32 = 17_280; // ~1 day at ~5s/ledger
const INSTANCE_BUMP_AMOUNT: u32 = 518_400; // ~30 days
const INSTANCE_LIFETIME_THRESHOLD: u32 = INSTANCE_BUMP_AMOUNT - DAY_IN_LEDGERS;
const PERSISTENT_BUMP_AMOUNT: u32 = 518_400; // ~30 days
const PERSISTENT_LIFETIME_THRESHOLD: u32 = PERSISTENT_BUMP_AMOUNT - DAY_IN_LEDGERS;
const TEMP_MEMO_BUMP_AMOUNT: u32 = 518_400; // ~30 days replay protection
const TEMP_MEMO_THRESHOLD: u32 = TEMP_MEMO_BUMP_AMOUNT - DAY_IN_LEDGERS;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum VaultError {
    AlreadyInitialized = 1,
    NotInitialized = 2,
    VaultFrozen = 3,
    PolicyNotFound = 4,
    PolicyExpired = 5,
    RecipientNotAllowed = 6,
    InvalidAmount = 7,
    ExceedsPerTxCap = 8,
    ExceedsDailyCap = 9,
    EmptyAllowlist = 10,
    MathOverflow = 11,
    DuplicateInvoice = 12,
    InvalidExpiry = 13,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultConfig {
    pub owner: Address,
    pub token: Address,
    pub frozen: bool,
    pub total_spent: i128,
    pub tx_count: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AgentPolicy {
    pub agent: Address,
    pub per_tx_cap: i128,
    pub daily_cap: i128,
    pub available_allowance: i128,
    pub last_refill_ts: u64,
    pub allowed_recipients: Vec<Address>,
    pub expires_at: u64,
    pub tx_count: u32,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    Config,
    Policy(Address),
    MemoUsed(BytesN<32>),
}

#[contractevent(topics = ["init"])]
pub struct InitEvent {
    pub owner: Address,
    pub token: Address,
}

#[contractevent(topics = ["policy"])]
pub struct PolicyEvent {
    #[topic]
    pub agent: Address,
    pub per_tx_cap: i128,
    pub daily_cap: i128,
    pub available_allowance: i128,
}

#[contractevent(topics = ["revoke"])]
pub struct RevokeEvent {
    #[topic]
    pub agent: Address,
}

#[contractevent(topics = ["freeze"])]
pub struct FreezeEvent {
    pub frozen: bool,
}

#[contractevent(topics = ["withdraw"])]
pub struct WithdrawEvent {
    #[topic]
    pub to: Address,
    pub amount: i128,
}

#[contractevent(topics = ["spend"])]
pub struct SpendEvent {
    #[topic]
    pub agent: Address,
    #[topic]
    pub recipient: Address,
    pub amount: i128,
    pub remaining_allowance: i128,
    pub memo_hash: BytesN<32>,
}

fn bump_instance(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(INSTANCE_LIFETIME_THRESHOLD, INSTANCE_BUMP_AMOUNT);
}

fn bump_policy(env: &Env, agent: &Address) {
    env.storage().persistent().extend_ttl(
        &DataKey::Policy(agent.clone()),
        PERSISTENT_LIFETIME_THRESHOLD,
        PERSISTENT_BUMP_AMOUNT,
    );
}

fn compute_available_allowance(policy: &AgentPolicy, now: u64) -> i128 {
    let elapsed = now.saturating_sub(policy.last_refill_ts);
    if elapsed == 0 {
        return policy.available_allowance;
    }
    let refill = policy
        .daily_cap
        .saturating_mul(elapsed as i128)
        / (DAY_SECONDS as i128);
    let next = policy.available_allowance.saturating_add(refill);
    if next > policy.daily_cap {
        policy.daily_cap
    } else {
        next
    }
}

#[contract]
pub struct OrbitVaultContract;

#[contractimpl]
impl OrbitVaultContract {
    /// Atomic constructor (Protocol 22+): eliminates deploy-to-init front-running.
    pub fn __constructor(env: Env, owner: Address, token: Address) {
        let cfg = VaultConfig {
            owner: owner.clone(),
            token: token.clone(),
            frozen: false,
            total_spent: 0,
            tx_count: 0,
        };
        env.storage().instance().set(&DataKey::Config, &cfg);
        bump_instance(&env);
        InitEvent { owner, token }.publish(&env);
    }

    /// Contract schema version (v3: __constructor, continuous token bucket, DuplicateInvoice, fixed TTL threshold).
    pub fn version() -> u32 {
        3
    }

    /// Owner sets or updates a delegated agent policy with a multi-merchant allowlist.
    /// Updating an existing policy preserves the current token-bucket allowance (clamped to new daily_cap).
    pub fn set_agent_policy(
        env: Env,
        agent: Address,
        per_tx_cap: i128,
        daily_cap: i128,
        allowed_recipients: Vec<Address>,
        expires_at: u64,
    ) -> Result<AgentPolicy, VaultError> {
        let cfg: VaultConfig = env
            .storage()
            .instance()
            .get(&DataKey::Config)
            .ok_or(VaultError::NotInitialized)?;
        cfg.owner.require_auth();

        let now = env.ledger().timestamp();
        if per_tx_cap <= 0 || daily_cap <= 0 || per_tx_cap > daily_cap {
            return Err(VaultError::InvalidAmount);
        }
        if allowed_recipients.is_empty() {
            return Err(VaultError::EmptyAllowlist);
        }
        if expires_at <= now {
            return Err(VaultError::InvalidExpiry);
        }

        let existing: Option<AgentPolicy> =
            env.storage().persistent().get(&DataKey::Policy(agent.clone()));

        let (available_allowance, tx_count) = match existing {
            Some(prev) => {
                let current = compute_available_allowance(&prev, now);
                let clamped = if current > daily_cap {
                    daily_cap
                } else {
                    current
                };
                (clamped, prev.tx_count)
            }
            None => (daily_cap, 0),
        };

        let policy = AgentPolicy {
            agent: agent.clone(),
            per_tx_cap,
            daily_cap,
            available_allowance,
            last_refill_ts: now,
            allowed_recipients,
            expires_at,
            tx_count,
        };
        env.storage()
            .persistent()
            .set(&DataKey::Policy(agent.clone()), &policy);
        bump_instance(&env);
        bump_policy(&env, &agent);
        PolicyEvent {
            agent,
            per_tx_cap,
            daily_cap,
            available_allowance,
        }
        .publish(&env);
        Ok(policy)
    }

    /// Owner immediately revokes an agent's delegated policy and deletes its persistent entry.
    pub fn revoke_agent_policy(env: Env, agent: Address) -> Result<(), VaultError> {
        let cfg: VaultConfig = env
            .storage()
            .instance()
            .get(&DataKey::Config)
            .ok_or(VaultError::NotInitialized)?;
        cfg.owner.require_auth();

        let key = DataKey::Policy(agent.clone());
        if !env.storage().persistent().has(&key) {
            return Err(VaultError::PolicyNotFound);
        }
        env.storage().persistent().remove(&key);
        bump_instance(&env);
        RevokeEvent { agent }.publish(&env);
        Ok(())
    }

    /// Owner emergency kill-switch: freezes or unfreezes all delegated agent spends immediately.
    pub fn emergency_freeze(env: Env, frozen: bool) -> Result<bool, VaultError> {
        let mut cfg: VaultConfig = env
            .storage()
            .instance()
            .get(&DataKey::Config)
            .ok_or(VaultError::NotInitialized)?;
        cfg.owner.require_auth();
        cfg.frozen = frozen;
        env.storage().instance().set(&DataKey::Config, &cfg);
        bump_instance(&env);
        FreezeEvent { frozen }.publish(&env);
        Ok(frozen)
    }

    /// Owner treasury sweep: withdraws SAC funds to any destination, even while vault is frozen.
    pub fn withdraw(env: Env, to: Address, amount: i128) -> Result<(), VaultError> {
        let cfg: VaultConfig = env
            .storage()
            .instance()
            .get(&DataKey::Config)
            .ok_or(VaultError::NotInitialized)?;
        cfg.owner.require_auth();

        if amount <= 0 {
            return Err(VaultError::InvalidAmount);
        }

        bump_instance(&env);
        let token_client = token::Client::new(&env, &cfg.token);
        token_client.transfer(&env.current_contract_address(), &to, &amount);

        WithdrawEvent { to, amount }.publish(&env);
        Ok(())
    }

    /// Delegated agent executes a policy-bounded payment on Stellar without holding the owner's master key.
    /// Enforces continuous token-bucket rate limiting and SHA-256 invoice replay protection.
    pub fn agent_spend(
        env: Env,
        agent: Address,
        recipient: Address,
        amount: i128,
        memo_hash: BytesN<32>,
    ) -> Result<i128, VaultError> {
        agent.require_auth();

        let mut cfg: VaultConfig = env
            .storage()
            .instance()
            .get(&DataKey::Config)
            .ok_or(VaultError::NotInitialized)?;
        if cfg.frozen {
            return Err(VaultError::VaultFrozen);
        }
        if amount <= 0 {
            return Err(VaultError::InvalidAmount);
        }

        let memo_key = DataKey::MemoUsed(memo_hash.clone());
        if env.storage().temporary().has(&memo_key) {
            return Err(VaultError::DuplicateInvoice);
        }

        let mut policy: AgentPolicy = env
            .storage()
            .persistent()
            .get(&DataKey::Policy(agent.clone()))
            .ok_or(VaultError::PolicyNotFound)?;

        let now = env.ledger().timestamp();
        if now > policy.expires_at {
            return Err(VaultError::PolicyExpired);
        }
        if !policy.allowed_recipients.contains(&recipient) {
            return Err(VaultError::RecipientNotAllowed);
        }
        if amount > policy.per_tx_cap {
            return Err(VaultError::ExceedsPerTxCap);
        }

        let current_allowance = compute_available_allowance(&policy, now);
        if amount > current_allowance {
            return Err(VaultError::ExceedsDailyCap);
        }
        let next_allowance = current_allowance - amount;

        // Checks-Effects-Interactions (CEI): commit all state & TTL bumps BEFORE external token transfer
        env.storage().temporary().set(&memo_key, &true);
        env.storage()
            .temporary()
            .extend_ttl(&memo_key, TEMP_MEMO_THRESHOLD, TEMP_MEMO_BUMP_AMOUNT);

        policy.available_allowance = next_allowance;
        policy.last_refill_ts = now;
        policy.tx_count = policy.tx_count.checked_add(1).ok_or(VaultError::MathOverflow)?;
        env.storage()
            .persistent()
            .set(&DataKey::Policy(agent.clone()), &policy);
        bump_policy(&env, &agent);

        cfg.total_spent = cfg
            .total_spent
            .checked_add(amount)
            .ok_or(VaultError::MathOverflow)?;
        cfg.tx_count = cfg.tx_count.checked_add(1).ok_or(VaultError::MathOverflow)?;
        env.storage().instance().set(&DataKey::Config, &cfg);
        bump_instance(&env);

        let token_client = token::Client::new(&env, &cfg.token);
        token_client.transfer(&env.current_contract_address(), &recipient, &amount);

        SpendEvent {
            agent,
            recipient,
            amount,
            remaining_allowance: next_allowance,
            memo_hash,
        }
        .publish(&env);

        Ok(next_allowance)
    }

    pub fn get_config(env: Env) -> Result<VaultConfig, VaultError> {
        env.storage()
            .instance()
            .get(&DataKey::Config)
            .ok_or(VaultError::NotInitialized)
    }

    pub fn get_policy(env: Env, agent: Address) -> Option<AgentPolicy> {
        env.storage().persistent().get(&DataKey::Policy(agent))
    }

    /// Returns the real-time continuous token-bucket allowance at current ledger timestamp.
    pub fn get_available_allowance(env: Env, agent: Address) -> Result<i128, VaultError> {
        let policy: AgentPolicy = env
            .storage()
            .persistent()
            .get(&DataKey::Policy(agent))
            .ok_or(VaultError::PolicyNotFound)?;
        Ok(compute_available_allowance(&policy, env.ledger().timestamp()))
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::testutils::{Address as _, Ledger};
    use soroban_sdk::{token::StellarAssetClient, vec, BytesN, Env};

    fn setup() -> (
        Env,
        Address,
        OrbitVaultContractClient<'static>,
        Address,
        Address,
        Address,
        Address,
        Address,
    ) {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().with_mut(|li| li.timestamp = 1_700_000_000);

        let token_admin = Address::generate(&env);
        let sac = env.register_stellar_asset_contract_v2(token_admin);
        let token_id = sac.address();
        let token_admin_client = StellarAssetClient::new(&env, &token_id);

        let owner = Address::generate(&env);
        let agent = Address::generate(&env);
        let merchant1 = Address::generate(&env);
        let merchant2 = Address::generate(&env);

        // Atomic constructor deploy — zero deploy-to-init front-running window
        let contract_id = env.register(OrbitVaultContract, (&owner, &token_id));
        let client = OrbitVaultContractClient::new(&env, &contract_id);
        token_admin_client.mint(&contract_id, &1_000_0000000); // 1,000 XLM

        (
            env,
            contract_id,
            client,
            token_id,
            owner,
            agent,
            merchant1,
            merchant2,
        )
    }

    #[test]
    fn test_happy_path_multi_merchant_and_token_bucket_refill() {
        let (env, _, client, token_id, _, agent, merchant1, merchant2) = setup();
        let token_client = token::Client::new(&env, &token_id);

        assert_eq!(client.version(), 3);

        let allowlist = vec![&env, merchant1.clone(), merchant2.clone()];
        client.set_agent_policy(
            &agent,
            &15_0000000,
            &25_0000000,
            &allowlist,
            &(1_700_000_000 + 86_400 * 7),
        );

        let rem1 = client.agent_spend(
            &agent,
            &merchant1,
            &15_0000000,
            &BytesN::from_array(&env, &[1u8; 32]),
        );
        assert_eq!(rem1, 10_0000000);
        assert_eq!(token_client.balance(&merchant1), 15_0000000);

        // Immediate 2nd spend of 12 exceeds remaining 10 -> MUST FAIL (#9)
        let err = client.try_agent_spend(
            &agent,
            &merchant2,
            &12_0000000,
            &BytesN::from_array(&env, &[2u8; 32]),
        );
        assert_eq!(err, Err(Ok(VaultError::ExceedsDailyCap)));

        // Advance 12 hours -> continuous refill adds 12.5 XLM -> available = 22.5 XLM
        env.ledger().with_mut(|li| li.timestamp += 43_200);
        assert_eq!(client.get_available_allowance(&agent), 22_5000000);

        let rem2 = client.agent_spend(
            &agent,
            &merchant2,
            &12_0000000,
            &BytesN::from_array(&env, &[3u8; 32]),
        );
        assert_eq!(rem2, 10_5000000);
        assert_eq!(token_client.balance(&merchant2), 12_0000000);
    }

    #[test]
    fn test_token_bucket_blocks_2x_boundary_burst() {
        let (env, _, client, _, _, agent, merchant1, _) = setup();
        client.set_agent_policy(
            &agent,
            &15_0000000,
            &25_0000000,
            &vec![&env, merchant1.clone()],
            &(1_700_000_000 + 86_400 * 7),
        );

        // Drain full 25 XLM at t=0
        client.agent_spend(
            &agent,
            &merchant1,
            &15_0000000,
            &BytesN::from_array(&env, &[10u8; 32]),
        );
        client.agent_spend(
            &agent,
            &merchant1,
            &10_0000000,
            &BytesN::from_array(&env, &[11u8; 32]),
        );

        // Advance to t=86_399 (1s before 24h) -> nearly full 25 XLM refilled; spend 15 XLM
        env.ledger().with_mut(|li| li.timestamp += 86_399);
        client.agent_spend(
            &agent,
            &merchant1,
            &15_0000000,
            &BytesN::from_array(&env, &[12u8; 32]),
        );

        // Advance 2 seconds across the 24h boundary (t=86_401) -> in a fixed window this would reset to 25 XLM!
        // With continuous token bucket, only ~10 XLM remains -> 12 XLM MUST FAIL (#9)!
        env.ledger().with_mut(|li| li.timestamp += 2);
        let burst = client.try_agent_spend(
            &agent,
            &merchant1,
            &12_0000000,
            &BytesN::from_array(&env, &[13u8; 32]),
        );
        assert_eq!(burst, Err(Ok(VaultError::ExceedsDailyCap)));
    }

    #[test]
    fn test_rejects_duplicate_invoice_memo() {
        let (env, _, client, _, _, agent, merchant1, _) = setup();
        let invoice_memo = BytesN::from_array(&env, &[42u8; 32]);

        client.set_agent_policy(
            &agent,
            &15_0000000,
            &50_0000000,
            &vec![&env, merchant1.clone()],
            &(1_700_000_000 + 86_400),
        );

        client.agent_spend(&agent, &merchant1, &5_0000000, &invoice_memo);
        let replay = client.try_agent_spend(&agent, &merchant1, &5_0000000, &invoice_memo);
        assert_eq!(replay, Err(Ok(VaultError::DuplicateInvoice)));
    }

    #[test]
    fn test_policy_update_preserves_remaining_allowance() {
        let (env, _, client, _, _, agent, merchant1, _) = setup();
        client.set_agent_policy(
            &agent,
            &15_0000000,
            &25_0000000,
            &vec![&env, merchant1.clone()],
            &(1_700_000_000 + 86_400),
        );

        // Spend 15 XLM -> 10 XLM left
        client.agent_spend(
            &agent,
            &merchant1,
            &15_0000000,
            &BytesN::from_array(&env, &[21u8; 32]),
        );

        // Updating policy immediately must NOT reset remaining allowance back to 25 XLM!
        let updated = client.set_agent_policy(
            &agent,
            &15_0000000,
            &30_0000000,
            &vec![&env, merchant1.clone()],
            &(1_700_000_000 + 86_400 * 2),
        );
        assert_eq!(updated.available_allowance, 10_0000000);
        assert_eq!(updated.tx_count, 1);

        // Lowering daily_cap below current allowance clamps allowance to new cap
        let clamped = client.set_agent_policy(
            &agent,
            &5_0000000,
            &8_0000000,
            &vec![&env, merchant1],
            &(1_700_000_000 + 86_400 * 2),
        );
        assert_eq!(clamped.available_allowance, 8_0000000);
    }

    #[test]
    fn test_rejects_unapproved_recipient() {
        let (env, _, client, _, _, agent, merchant1, _) = setup();
        let rogue = Address::generate(&env);
        let memo = BytesN::from_array(&env, &[1u8; 32]);

        client.set_agent_policy(
            &agent,
            &10_0000000,
            &20_0000000,
            &vec![&env, merchant1],
            &(1_700_000_000 + 3600),
        );
        let err = client.try_agent_spend(&agent, &rogue, &5_0000000, &memo);
        assert_eq!(err, Err(Ok(VaultError::RecipientNotAllowed)));
    }

    #[test]
    fn test_rejects_per_tx_cap_violation() {
        let (env, _, client, _, _, agent, merchant1, _) = setup();
        let memo = BytesN::from_array(&env, &[2u8; 32]);

        client.set_agent_policy(
            &agent,
            &10_0000000,
            &50_0000000,
            &vec![&env, merchant1.clone()],
            &(1_700_000_000 + 3600),
        );
        let err = client.try_agent_spend(&agent, &merchant1, &11_0000000, &memo);
        assert_eq!(err, Err(Ok(VaultError::ExceedsPerTxCap)));
    }

    #[test]
    fn test_emergency_freeze_and_unfreeze() {
        let (env, _, client, _, _, agent, merchant1, _) = setup();
        let memo = BytesN::from_array(&env, &[3u8; 32]);

        client.set_agent_policy(
            &agent,
            &10_0000000,
            &50_0000000,
            &vec![&env, merchant1.clone()],
            &(1_700_000_000 + 3600),
        );
        client.emergency_freeze(&true);
        let err = client.try_agent_spend(&agent, &merchant1, &5_0000000, &memo);
        assert_eq!(err, Err(Ok(VaultError::VaultFrozen)));

        client.emergency_freeze(&false);
        let rem = client.agent_spend(&agent, &merchant1, &5_0000000, &memo);
        assert_eq!(rem, 45_0000000);
    }

    #[test]
    fn test_policy_expiry_blocks_agent() {
        let (env, _, client, _, _, agent, merchant1, _) = setup();
        let memo = BytesN::from_array(&env, &[4u8; 32]);

        client.set_agent_policy(
            &agent,
            &10_0000000,
            &50_0000000,
            &vec![&env, merchant1.clone()],
            &(1_700_000_000 + 60),
        );
        env.ledger().with_mut(|li| li.timestamp += 61);
        let err = client.try_agent_spend(&agent, &merchant1, &5_0000000, &memo);
        assert_eq!(err, Err(Ok(VaultError::PolicyExpired)));
    }

    #[test]
    fn test_owner_withdraw_works_even_when_frozen() {
        let (env, contract_id, client, token_id, owner, _, _, _) = setup();
        let token_client = token::Client::new(&env, &token_id);

        client.emergency_freeze(&true);
        client.withdraw(&owner, &250_0000000);
        assert_eq!(token_client.balance(&owner), 250_0000000);
        assert_eq!(token_client.balance(&contract_id), 750_0000000);
    }

    #[test]
    fn test_revoke_agent_policy_blocks_future_spends() {
        let (env, _, client, _, _, agent, merchant1, _) = setup();
        let memo = BytesN::from_array(&env, &[5u8; 32]);

        client.set_agent_policy(
            &agent,
            &10_0000000,
            &50_0000000,
            &vec![&env, merchant1.clone()],
            &(1_700_000_000 + 3600),
        );
        client.revoke_agent_policy(&agent);
        assert_eq!(client.get_policy(&agent), None);

        let err = client.try_agent_spend(&agent, &merchant1, &5_0000000, &memo);
        assert_eq!(err, Err(Ok(VaultError::PolicyNotFound)));
    }

    #[test]
    fn test_rejects_past_expiry_and_invalid_inputs() {
        let (env, _, client, _, owner, agent, merchant1, _) = setup();
        let memo = BytesN::from_array(&env, &[6u8; 32]);

        let past_exp = client.try_set_agent_policy(
            &agent,
            &10_0000000,
            &50_0000000,
            &vec![&env, merchant1.clone()],
            &1_700_000_000, // not strictly greater than now
        );
        assert_eq!(past_exp, Err(Ok(VaultError::InvalidExpiry)));

        let empty_err = client.try_set_agent_policy(
            &agent,
            &10_0000000,
            &50_0000000,
            &vec![&env],
            &(1_700_000_000 + 3600),
        );
        assert_eq!(empty_err, Err(Ok(VaultError::EmptyAllowlist)));

        client.set_agent_policy(
            &agent,
            &10_0000000,
            &50_0000000,
            &vec![&env, merchant1.clone()],
            &(1_700_000_000 + 3600),
        );
        assert_eq!(
            client.try_agent_spend(&agent, &merchant1, &0, &memo),
            Err(Ok(VaultError::InvalidAmount))
        );
        assert_eq!(
            client.try_withdraw(&owner, &0),
            Err(Ok(VaultError::InvalidAmount))
        );
    }

    #[test]
    fn test_adversarial_policy_downgrade_and_revocation_takes_effect_immediately() {
        let (env, _, client, _, _, agent, merchant1, merchant2) = setup();

        // 1. Agent receives initial generous policy allowing both merchant1 & merchant2
        client.set_agent_policy(
            &agent,
            &15_0000000,
            &25_0000000,
            &vec![&env, merchant1.clone(), merchant2.clone()],
            &(1_700_000_000 + 86_400),
        );
        client.agent_spend(
            &agent,
            &merchant1,
            &5_0000000,
            &BytesN::from_array(&env, &[51u8; 32]),
        );

        // 2. Owner lowers per-tx cap to 4 XLM & removes merchant2 from allowlist
        client.set_agent_policy(
            &agent,
            &4_0000000,
            &10_0000000,
            &vec![&env, merchant1.clone()],
            &(1_700_000_000 + 86_400),
        );

        // 3. Agent attempts spend under old 15 XLM cap -> immediately blocked (#8)
        assert_eq!(
            client.try_agent_spend(
                &agent,
                &merchant1,
                &5_0000000,
                &BytesN::from_array(&env, &[52u8; 32]),
            ),
            Err(Ok(VaultError::ExceedsPerTxCap))
        );

        // 4. Agent attempts spend to removed merchant2 -> immediately blocked (#6)
        assert_eq!(
            client.try_agent_spend(
                &agent,
                &merchant2,
                &2_0000000,
                &BytesN::from_array(&env, &[53u8; 32]),
            ),
            Err(Ok(VaultError::RecipientNotAllowed))
        );

        // 5. Owner revokes policy -> even tiny spend to merchant1 is immediately blocked (#4)
        client.revoke_agent_policy(&agent);
        assert_eq!(
            client.try_agent_spend(
                &agent,
                &merchant1,
                &1_0000000,
                &BytesN::from_array(&env, &[54u8; 32]),
            ),
            Err(Ok(VaultError::PolicyNotFound))
        );
    }

    #[test]
    #[should_panic(expected = "HostError: Error(Auth, InvalidAction)")]
    fn test_unauthorized_set_policy_panics() {
        let (env, _, client, _, _, agent, merchant1, _) = setup();
        env.set_auths(&[]);
        client.set_agent_policy(
            &agent,
            &10_0000000,
            &50_0000000,
            &vec![&env, merchant1],
            &(1_700_000_000 + 3600),
        );
    }

    #[test]
    #[should_panic(expected = "HostError: Error(Auth, InvalidAction)")]
    fn test_unauthorized_agent_spend_panics() {
        let (env, _, client, _, _, agent, merchant1, _) = setup();
        client.set_agent_policy(
            &agent,
            &10_0000000,
            &50_0000000,
            &vec![&env, merchant1.clone()],
            &(1_700_000_000 + 3600),
        );
        env.set_auths(&[]);
        client.agent_spend(
            &agent,
            &merchant1,
            &5_0000000,
            &BytesN::from_array(&env, &[9u8; 32]),
        );
    }

    #[test]
    #[should_panic(expected = "HostError: Error(Auth, InvalidAction)")]
    fn test_unauthorized_freeze_panics() {
        let (env, _, client, _, _, _, _, _) = setup();
        env.set_auths(&[]);
        client.emergency_freeze(&true);
    }

    #[test]
    #[should_panic(expected = "HostError: Error(Auth, InvalidAction)")]
    fn test_unauthorized_withdraw_panics() {
        let (env, _, client, _, _, _, _, _) = setup();
        let attacker = Address::generate(&env);
        env.set_auths(&[]);
        client.withdraw(&attacker, &100_0000000);
    }
}
