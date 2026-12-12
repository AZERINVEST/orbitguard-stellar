#![no_std]
use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, symbol_short, token, Address, BytesN, Env,
    Vec,
};

const DAY_SECONDS: u64 = 86_400;
const INSTANCE_LIFETIME_THRESHOLD: u32 = 17_280; // ~1 day (5s ledgers)
const INSTANCE_BUMP_AMOUNT: u32 = 518_400; // ~30 days
const PERSISTENT_LIFETIME_THRESHOLD: u32 = 17_280;
const PERSISTENT_BUMP_AMOUNT: u32 = 518_400;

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
    pub spent_today: i128,
    pub window_start: u64,
    pub allowed_recipients: Vec<Address>,
    pub expires_at: u64,
    pub tx_count: u32,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    Config,
    Policy(Address),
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

#[contract]
pub struct OrbitVaultContract;

#[contractimpl]
impl OrbitVaultContract {
    /// Contract schema version (v2: TTL management, owner withdraw, policy revocation, multi-merchant allowlist, CEI).
    pub fn version() -> u32 {
        2
    }

    /// Initialize the delegated policy vault with an owner and Stellar asset SAC token.
    pub fn init(env: Env, owner: Address, token: Address) -> Result<(), VaultError> {
        if env.storage().instance().has(&DataKey::Config) {
            return Err(VaultError::AlreadyInitialized);
        }
        owner.require_auth();
        let cfg = VaultConfig {
            owner,
            token,
            frozen: false,
            total_spent: 0,
            tx_count: 0,
        };
        env.storage().instance().set(&DataKey::Config, &cfg);
        bump_instance(&env);
        #[allow(deprecated)]
        env.events().publish((symbol_short!("init"),), cfg.owner);
        Ok(())
    }

    /// Owner sets or updates a strict on-chain spending policy with a multi-merchant allowlist.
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

        if per_tx_cap <= 0 || daily_cap <= 0 || per_tx_cap > daily_cap {
            return Err(VaultError::InvalidAmount);
        }
        if allowed_recipients.is_empty() {
            return Err(VaultError::EmptyAllowlist);
        }

        let policy = AgentPolicy {
            agent: agent.clone(),
            per_tx_cap,
            daily_cap,
            spent_today: 0,
            window_start: env.ledger().timestamp(),
            allowed_recipients,
            expires_at,
            tx_count: 0,
        };
        env.storage()
            .persistent()
            .set(&DataKey::Policy(agent.clone()), &policy);
        bump_instance(&env);
        bump_policy(&env, &agent);
        #[allow(deprecated)]
        env.events()
            .publish((symbol_short!("policy"), agent), (per_tx_cap, daily_cap));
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
        #[allow(deprecated)]
        env.events().publish((symbol_short!("revoke"), agent), true);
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
        #[allow(deprecated)]
        env.events().publish((symbol_short!("freeze"),), frozen);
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

        #[allow(deprecated)]
        env.events()
            .publish((symbol_short!("withdraw"), to), amount);
        Ok(())
    }

    /// Delegated agent executes a policy-bounded payment on Stellar without holding the owner's master key.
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

        // Roll 24h daily window if elapsed
        if now >= policy.window_start.saturating_add(DAY_SECONDS) {
            policy.spent_today = 0;
            policy.window_start = now;
        }
        let next_spent = policy
            .spent_today
            .checked_add(amount)
            .ok_or(VaultError::ExceedsDailyCap)?;
        if next_spent > policy.daily_cap {
            return Err(VaultError::ExceedsDailyCap);
        }

        // Checks-Effects-Interactions (CEI): commit all state updates & TTL bumps BEFORE external token transfer
        policy.spent_today = next_spent;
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

        #[allow(deprecated)]
        env.events().publish(
            (symbol_short!("spend"), agent, recipient),
            (amount, memo_hash),
        );

        Ok(policy.daily_cap - policy.spent_today)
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

        let contract_id = env.register(OrbitVaultContract, ());
        let client = OrbitVaultContractClient::new(&env, &contract_id);

        let owner = Address::generate(&env);
        let agent = Address::generate(&env);
        let merchant1 = Address::generate(&env);
        let merchant2 = Address::generate(&env);

        client.init(&owner, &token_id);
        token_admin_client.mint(&contract_id, &1_000_0000000); // 1,000 XLM (7 decimals)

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
    fn test_happy_path_multi_merchant_and_daily_cap_rollover() {
        let (env, _, client, token_id, _, agent, merchant1, merchant2) = setup();
        let token_client = token::Client::new(&env, &token_id);
        let memo = BytesN::from_array(&env, &[7u8; 32]);

        assert_eq!(client.version(), 2);

        let allowlist = vec![&env, merchant1.clone(), merchant2.clone()];
        client.set_agent_policy(
            &agent,
            &15_0000000,
            &25_0000000,
            &allowlist,
            &(1_700_000_000 + 86_400 * 7),
        );

        let rem1 = client.agent_spend(&agent, &merchant1, &15_0000000, &memo);
        assert_eq!(rem1, 10_0000000);
        assert_eq!(token_client.balance(&merchant1), 15_0000000);

        // 2nd spend of 12 to merchant2 exceeds 25 daily cap -> MUST FAIL (#9)
        let err = client.try_agent_spend(&agent, &merchant2, &12_0000000, &memo);
        assert_eq!(err, Err(Ok(VaultError::ExceedsDailyCap)));

        // Advance ledger by 24h -> daily bucket resets and merchant2 succeeds!
        env.ledger().with_mut(|li| li.timestamp += 86_401);
        let rem2 = client.agent_spend(&agent, &merchant2, &12_0000000, &memo);
        assert_eq!(rem2, 13_0000000);
        assert_eq!(token_client.balance(&merchant2), 12_0000000);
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

        // Owner unfreezes -> agent can spend again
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
    fn test_rejects_invalid_amounts_and_empty_allowlist() {
        let (env, _, client, _, owner, agent, merchant1, _) = setup();
        let memo = BytesN::from_array(&env, &[6u8; 32]);

        let empty_err = client.try_set_agent_policy(
            &agent,
            &10_0000000,
            &50_0000000,
            &vec![&env],
            &(1_700_000_000 + 3600),
        );
        assert_eq!(empty_err, Err(Ok(VaultError::EmptyAllowlist)));

        let cap_err = client.try_set_agent_policy(
            &agent,
            &60_0000000,
            &50_0000000,
            &vec![&env, merchant1.clone()],
            &(1_700_000_000 + 3600),
        );
        assert_eq!(cap_err, Err(Ok(VaultError::InvalidAmount)));

        client.set_agent_policy(
            &agent,
            &10_0000000,
            &50_0000000,
            &vec![&env, merchant1.clone()],
            &(1_700_000_000 + 3600),
        );
        let zero_spend = client.try_agent_spend(&agent, &merchant1, &0, &memo);
        assert_eq!(zero_spend, Err(Ok(VaultError::InvalidAmount)));

        let zero_withdraw = client.try_withdraw(&owner, &0);
        assert_eq!(zero_withdraw, Err(Ok(VaultError::InvalidAmount)));
    }

    #[test]
    fn test_rejects_double_init_and_uninitialized_calls() {
        let env = Env::default();
        env.mock_all_auths();
        let contract_id = env.register(OrbitVaultContract, ());
        let client = OrbitVaultContractClient::new(&env, &contract_id);
        let owner = Address::generate(&env);
        let token = Address::generate(&env);

        assert_eq!(client.try_get_config(), Err(Ok(VaultError::NotInitialized)));
        client.init(&owner, &token);
        assert_eq!(
            client.try_init(&owner, &token),
            Err(Ok(VaultError::AlreadyInitialized))
        );
    }

    #[test]
    #[should_panic(expected = "HostError: Error(Auth, InvalidAction)")]
    fn test_unauthorized_freeze_panics_without_owner_auth() {
        let env = Env::default();
        // Deliberately NO mock_all_auths() here!
        let contract_id = env.register(OrbitVaultContract, ());
        let client = OrbitVaultContractClient::new(&env, &contract_id);
        let owner = Address::generate(&env);
        let token = Address::generate(&env);

        env.mock_all_auths();
        client.init(&owner, &token);
        env.set_auths(&[]); // clear auths -> unauthorized call must fail!

        client.emergency_freeze(&true);
    }

    #[test]
    #[should_panic(expected = "HostError: Error(Auth, InvalidAction)")]
    fn test_unauthorized_withdraw_panics_without_owner_auth() {
        let env = Env::default();
        let contract_id = env.register(OrbitVaultContract, ());
        let client = OrbitVaultContractClient::new(&env, &contract_id);
        let owner = Address::generate(&env);
        let attacker = Address::generate(&env);
        let token = Address::generate(&env);

        env.mock_all_auths();
        client.init(&owner, &token);
        env.set_auths(&[]); // clear auths -> attacker cannot withdraw!

        client.withdraw(&attacker, &100_0000000);
    }
}
