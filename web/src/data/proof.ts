export interface VerifiedTx {
  step: string;
  label: string;
  detail: string;
  txHash: string;
  explorerUrl: string;
}

export interface VerifiedRejection {
  case: string;
  code: number;
  variant: string;
  error: string;
  target: 'primary' | 'frozen';
  explanation: string;
}

export const STELLAR_CONFIG = {
  version: 3,
  networkName: 'Stellar Testnet',
  networkPassphrase: 'Test SDF Network ; September 2015',
  rpcUrl: 'https://soroban-testnet.stellar.org',
  horizonUrl: 'https://horizon-testnet.stellar.org',
  githubUrl: 'https://github.com/AZERINVEST/orbitguard-stellar',
  contractId: 'CC3G7JC6YB3WFLPDZQLDXVPMJSMCD6Y4MY7BA2ADCOT46AFBNYCHDYJU',
  frozenSentinelContractId: 'CCUSCLBWT36MFQ4CR33IAERNLNYPWH7DA44SYXTIOD7S4PXP3JUE5I7J',
  stellarLabUrl:
    'https://lab.stellar.org/r/testnet/contract/CC3G7JC6YB3WFLPDZQLDXVPMJSMCD6Y4MY7BA2ADCOT46AFBNYCHDYJU',
  frozenSentinelLabUrl:
    'https://lab.stellar.org/r/testnet/contract/CCUSCLBWT36MFQ4CR33IAERNLNYPWH7DA44SYXTIOD7S4PXP3JUE5I7J',
  stellarExpertContractUrl:
    'https://stellar.expert/explorer/testnet/contract/CC3G7JC6YB3WFLPDZQLDXVPMJSMCD6Y4MY7BA2ADCOT46AFBNYCHDYJU',
  wasmHash: 'afd086b060f6adf7aea132114f0a38bd2b77bae69bc74065e3a423a0b3d1ae53',
  wasmBytes: 11988,
  paidInvoiceMemo: 'orbitguard-v3:cloud-gpu-invoice-001',
  paidInvoiceMemoHash: 'f7eaf07a9b9d6f35ed63e2e308cd886aeb44d837fb65ab82bf20748710310a7f',
  capturedAt: '2026-12-12T17:21:08Z',
  accounts: {
    owner: 'GB3PZNBD6APTNDNQD64JD2VMCCRKF7DGGYTG3SE4MZX7HJ6V7ACIO2XP',
    agent: 'GCJ7RJIBJLYJFYZRXW6HU2ANIA3YSTEU6I7LOHPENCI4QTNZZZSBCYB3',
    merchant: 'GDLOSXCD7NLMQ2JJYTYYWXAZ5F22OELCTRGUXKUXNRLNYGEQJ4VAIL2G',
    rogue: 'GCSF4VS4XTB576S4P5JBOE6MUBLQIT2FO5EHSV7QES57S7BD6YEFLJDT',
    xlmSacToken: 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC',
  },
} as const;

export const VERIFIED_TRANSACTIONS: VerifiedTx[] = [
  {
    step: 'wasm_upload_v3',
    label: 'WASM v3 Upload',
    detail: 'Uploaded 11,988-byte v3 WASM (__constructor, token bucket, DuplicateInvoice, TTL)',
    txHash: '4797f284d8bd49ce3ceba1fbe5b1317e61f8c823bc7f5fe9af3622dd29e0855f',
    explorerUrl:
      'https://stellar.expert/explorer/testnet/tx/4797f284d8bd49ce3ceba1fbe5b1317e61f8c823bc7f5fe9af3622dd29e0855f',
  },
  {
    step: 'deploy_primary_vault_constructor',
    label: 'Primary Vault Deploy',
    detail: 'Atomic __constructor deploy at CC3G7...DYJU (30d TTL)',
    txHash: '0a288b552b7f9c572df1974af38ee447d72f12292a788040ace1663849cf9937',
    explorerUrl:
      'https://stellar.expert/explorer/testnet/tx/0a288b552b7f9c572df1974af38ee447d72f12292a788040ace1663849cf9937',
  },
  {
    step: 'deploy_frozen_sentinel_vault',
    label: 'Sentinel Vault Deploy',
    detail: 'Deployed second vault CCUSC...5I7J for live #3 kill-switch checks',
    txHash: '02ac1f66fbf1662dd2a40864bdb26c4c264bec6e3f05dad7b957f1846c8ba4ee',
    explorerUrl:
      'https://stellar.expert/explorer/testnet/tx/02ac1f66fbf1662dd2a40864bdb26c4c264bec6e3f05dad7b957f1846c8ba4ee',
  },
  {
    step: 'freeze_sentinel_vault',
    label: 'Sentinel Freeze',
    detail: 'Called emergency_freeze(true) on CCUSC...5I7J',
    txHash: 'd64588771a92afdc8e70083fa568e02ffcaf22aa41b9f08c1dd5db48deba0139',
    explorerUrl:
      'https://stellar.expert/explorer/testnet/tx/d64588771a92afdc8e70083fa568e02ffcaf22aa41b9f08c1dd5db48deba0139',
  },
  {
    step: 'fund_vault_200_xlm',
    label: 'Fund Vault (200 XLM)',
    detail: 'Transferred 200.00 XLM SAC into Primary Vault CC3G7...DYJU',
    txHash: '7decbb35937b56689a427baf6a5f6e0de212fb812b2881c4a2ae1382d87b41f6',
    explorerUrl:
      'https://stellar.expert/explorer/testnet/tx/7decbb35937b56689a427baf6a5f6e0de212fb812b2881c4a2ae1382d87b41f6',
  },
  {
    step: 'set_agent_policy_15tx_25day',
    label: 'Set Agent Policy',
    detail: 'Agent GCJ7...CYB3: 15 XLM/tx, 25 XLM/24h token bucket, allowlist [GDLOS...IL2G]',
    txHash: '7a3b658b3793b990f32aa64d8aaf3b6f1c77e7121eb200d682036de7599a6e48',
    explorerUrl:
      'https://stellar.expert/explorer/testnet/tx/7a3b658b3793b990f32aa64d8aaf3b6f1c77e7121eb200d682036de7599a6e48',
  },
  {
    step: 'live_agent_spend_15_xlm',
    label: 'Agent Spend (15 XLM)',
    detail: 'Signed agent_spend() paid 15 XLM to merchant + recorded invoice hash',
    txHash: '08a55af19996fc0a6286b7404abecdbe2a61cb49ad004b5672d2989caf5e546f',
    explorerUrl:
      'https://stellar.expert/explorer/testnet/tx/08a55af19996fc0a6286b7404abecdbe2a61cb49ad004b5672d2989caf5e546f',
  },
  {
    step: 'owner_withdraw_5_xlm',
    label: 'Owner Withdraw (5 XLM)',
    detail: 'Verified owner recovery via withdraw() — vault balance now 180 XLM',
    txHash: 'cbe1e711ecdd2bdf4dc912aa788a2c8bb1adfe8aad2c13be941e8da79a74b796',
    explorerUrl:
      'https://stellar.expert/explorer/testnet/tx/cbe1e711ecdd2bdf4dc912aa788a2c8bb1adfe8aad2c13be941e8da79a74b796',
  },
];

export const VERIFIED_REJECTIONS: VerifiedRejection[] = [
  {
    case: 'VaultFrozen (Frozen Sentinel Vault CCUSC...5I7J)',
    code: 3,
    variant: 'VaultError::VaultFrozen',
    error: 'HostError: Error(Contract, #3)',
    target: 'frozen',
    explanation:
      'Simulated directly against the permanently frozen Sentinel Vault on Testnet. Confirms emergency_freeze(true) halts agent_spend() on-chain.',
  },
  {
    case: 'RecipientNotAllowed (rogue address GCSF4...LJDT)',
    code: 6,
    variant: 'VaultError::RecipientNotAllowed',
    error: 'HostError: Error(Contract, #6)',
    target: 'primary',
    explanation:
      'Prompt-injected transfer to an unapproved address is rejected inside Soroban WASM before any SAC token transfer executes.',
  },
  {
    case: 'ExceedsPerTxCap (18 XLM > 15 XLM cap)',
    code: 8,
    variant: 'VaultError::ExceedsPerTxCap',
    error: 'HostError: Error(Contract, #8)',
    target: 'primary',
    explanation:
      'Single transaction above the 15 XLM per-tx ceiling is rejected regardless of available daily token-bucket allowance.',
  },
  {
    case: 'DuplicateInvoice (replaying paid invoice SHA-256 memo)',
    code: 12,
    variant: 'VaultError::DuplicateInvoice',
    error: 'HostError: Error(Contract, #12)',
    target: 'primary',
    explanation:
      'Re-submitting invoice memo "orbitguard-v3:cloud-gpu-invoice-001" is blocked by temporary storage replay protection.',
  },
];

export const VAULT_ERROR_MAP: Record<number, { name: string; message: string }> = {
  1: { name: 'AlreadyInitialized', message: 'Vault configuration is already initialized.' },
  2: { name: 'NotInitialized', message: 'Vault has not been initialized yet.' },
  3: { name: 'VaultFrozen', message: 'Emergency kill-switch active: all delegated agent spends are halted.' },
  4: { name: 'PolicyNotFound', message: 'No active spending policy exists for this agent address.' },
  5: { name: 'PolicyExpired', message: 'Delegated agent policy timestamp has expired.' },
  6: { name: 'RecipientNotAllowed', message: 'Recipient is not in the on-chain merchant allowlist.' },
  7: { name: 'InvalidAmount', message: 'Spend amount must be strictly greater than zero.' },
  8: { name: 'ExceedsPerTxCap', message: 'Amount exceeds the per-transaction cap enforced by Soroban.' },
  9: { name: 'ExceedsDailyCap', message: 'Amount exceeds the current continuous token-bucket allowance.' },
  10: { name: 'EmptyAllowlist', message: 'Agent policy must include at least one allowed recipient.' },
  11: { name: 'MathOverflow', message: 'Checked arithmetic overflow prevented.' },
  12: { name: 'DuplicateInvoice', message: 'Invoice memo hash was already paid (replay blocked).' },
  13: { name: 'InvalidExpiry', message: 'Policy expiry timestamp must be in the future.' },
};

export const REAL_VS_SIMULATED_MATRIX = [
  {
    component: 'OrbitVaultContract v3 WASM (Primary + Frozen Sentinel)',
    mode: 'LIVE ON-CHAIN',
    detail:
      'Two Testnet contracts (CC3G7...DYJU and frozen CCUSC...5I7J), 11,988 bytes, 15/15 Rust tests, ~30d TTL extended on-chain.',
  },
  {
    component: 'Vault Config, Token-Bucket Allowance, Balances & Events',
    mode: 'LIVE RPC / HORIZON',
    detail:
      'Read from soroban-testnet.stellar.org (simulateTransaction + getEvents) with Horizon API history for permanent TX verification.',
  },
  {
    component: 'Guardrail Simulator (#DEMO & #3/#6/#8/#12)',
    mode: 'LIVE SOROBAN SIMULATION',
    detail:
      'Runs real agent_spend() simulations against deployed Testnet WASM v3 (including real #3 on the Frozen Sentinel Vault) with zero wallet required.',
  },
  {
    component: 'Signed Agent Execution & Freighter Connection',
    mode: 'SIGNED CLI / WALLET',
    detail:
      'Freighter connects via @stellar/freighter-api to detect wallet address & role (Owner/Agent/Observer); real signed Testnet spends and Gemini Function Calling run via examples/billing-agent.mjs.',
  },
] as const;
