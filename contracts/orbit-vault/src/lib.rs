#![no_std]
use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, symbol_short, token, Address, BytesN, Env,
};

const DAY_SECONDS: u64 = 86_400;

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
    pub allowed_recipient: Address,
    pub expires_at: u64,
    pub tx_count: u32,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    Config,
    Policy(Address),
}

#[contract]
pub struct OrbitVaultContract;

#[contractimpl]
impl OrbitVaultContract {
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
        env.events().publish((symbol_short!("init"),), cfg.owner);
        Ok(())
    }

    /// Owner sets or updates a strict on-chain spending policy for a delegated AI agent / contractor.
    pub fn set_agent_policy(
        env: Env,
        agent: Address,
        per_tx_cap: i128,
        daily_cap: i128,
        allowed_recipient: Address,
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

        let policy = AgentPolicy {
            agent: agent.clone(),
            per_tx_cap,
            daily_cap,
            spent_today: 0,
            window_start: env.ledger().timestamp(),
            allowed_recipient,
            expires_at,
            tx_count: 0,
        };
        env.storage()
            .persistent()
            .set(&DataKey::Policy(agent.clone()), &policy);
        env.events()
            .publish((symbol_short!("policy"), agent), (per_tx_cap, daily_cap));
        Ok(policy)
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
        env.events().publish((symbol_short!("freeze"),), frozen);
        Ok(frozen)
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
        if recipient != policy.allowed_recipient {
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
        let next_spent = policy.spent_today.checked_add(amount).ok_or(VaultError::ExceedsDailyCap)?;
        if next_spent > policy.daily_cap {
            return Err(VaultError::ExceedsDailyCap);
        }

        // Execute real Stellar asset transfer from Vault -> Recipient
        let token_client = token::Client::new(&env, &cfg.token);
        token_client.transfer(&env.current_contract_address(), &recipient, &amount);

        policy.spent_today = next_spent;
        policy.tx_count += 1;
        env.storage()
            .persistent()
            .set(&DataKey::Policy(agent.clone()), &policy);

        cfg.total_spent += amount;
        cfg.tx_count += 1;
        env.storage().instance().set(&DataKey::Config, &cfg);

        env.events()
            .publish((symbol_short!("spend"), agent, recipient), (amount, memo_hash));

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
    use soroban_sdk::{token::StellarAssetClient, BytesN, Env};

    fn setup() -> (Env, Address, OrbitVaultContractClient<'static>, Address, Address, Address, Address) {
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
        let merchant = Address::generate(&env);

        client.init(&owner, &token_id);
        token_admin_client.mint(&contract_id, &1_000_0000000); // 1,000 tokens (7 decimals)

        (env, contract_id, client, token_id, owner, agent, merchant)
    }

    #[test]
    fn test_happy_path_and_daily_cap_rollover() {
        let (env, _, client, token_id, _, agent, merchant) = setup();
        let token_client = token::Client::new(&env, &token_id);
        let memo = BytesN::from_array(&env, &[7u8; 32]);

        // Cap: 15 per tx, 25 per day
        client.set_agent_policy(&agent, &15_0000000, &25_0000000, &merchant, &(1_700_000_000 + 86_400 * 7));

        let rem1 = client.agent_spend(&agent, &merchant, &15_0000000, &memo);
        assert_eq!(rem1, 10_0000000);
        assert_eq!(token_client.balance(&merchant), 15_0000000);

        // 2nd spend of 12 exceeds 25 daily cap -> MUST FAIL
        let err = client.try_agent_spend(&agent, &merchant, &12_0000000, &memo);
        assert_eq!(err, Err(Ok(VaultError::ExceedsDailyCap)));

        // Advance ledger by 24h -> daily bucket resets!
        env.ledger().with_mut(|li| li.timestamp += 86_401);
        let rem2 = client.agent_spend(&agent, &merchant, &12_0000000, &memo);
        assert_eq!(rem2, 13_0000000);
        assert_eq!(token_client.balance(&merchant), 27_0000000);
    }

    #[test]
    fn test_rejects_unapproved_recipient() {
        let (env, _, client, _, _, agent, merchant) = setup();
        let rogue = Address::generate(&env);
        let memo = BytesN::from_array(&env, &[1u8; 32]);

        client.set_agent_policy(&agent, &10_0000000, &20_0000000, &merchant, &(1_700_000_000 + 3600));
        let err = client.try_agent_spend(&agent, &rogue, &5_0000000, &memo);
        assert_eq!(err, Err(Ok(VaultError::RecipientNotAllowed)));
    }

    #[test]
    fn test_rejects_per_tx_cap_violation() {
        let (env, _, client, _, _, agent, merchant) = setup();
        let memo = BytesN::from_array(&env, &[2u8; 32]);

        client.set_agent_policy(&agent, &10_0000000, &50_0000000, &merchant, &(1_700_000_000 + 3600));
        let err = client.try_agent_spend(&agent, &merchant, &11_0000000, &memo);
        assert_eq!(err, Err(Ok(VaultError::ExceedsPerTxCap)));
    }

    #[test]
    fn test_emergency_freeze_blocks_agent() {
        let (env, _, client, _, _, agent, merchant) = setup();
        let memo = BytesN::from_array(&env, &[3u8; 32]);

        client.set_agent_policy(&agent, &10_0000000, &50_0000000, &merchant, &(1_700_000_000 + 3600));
        client.emergency_freeze(&true);
        let err = client.try_agent_spend(&agent, &merchant, &5_0000000, &memo);
        assert_eq!(err, Err(Ok(VaultError::VaultFrozen)));
    }

    #[test]
    fn test_policy_expiry_blocks_agent() {
        let (env, _, client, _, _, agent, merchant) = setup();
        let memo = BytesN::from_array(&env, &[4u8; 32]);

        client.set_agent_policy(&agent, &10_0000000, &50_0000000, &merchant, &(1_700_000_000 + 60));
        env.ledger().with_mut(|li| li.timestamp += 61);
        let err = client.try_agent_spend(&agent, &merchant, &5_0000000, &memo);
        assert_eq!(err, Err(Ok(VaultError::PolicyExpired)));
    }
}
