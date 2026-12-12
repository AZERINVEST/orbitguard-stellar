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
  timeInvariant: boolean;
  explanation: string;
}

export const STELLAR_CONFIG = {
  version: 2,
  networkName: 'Stellar Testnet',
  networkPassphrase: 'Test SDF Network ; September 2015',
  rpcUrl: 'https://soroban-testnet.stellar.org',
  horizonUrl: 'https://horizon-testnet.stellar.org',
  contractId: 'CDNBSP2SAVIV62RADXAPBAKTI7UYMBRNCLC2FG54ODHJNQ3EIZELYPOH',
  stellarLabUrl:
    'https://lab.stellar.org/r/testnet/contract/CDNBSP2SAVIV62RADXAPBAKTI7UYMBRNCLC2FG54ODHJNQ3EIZELYPOH',
  stellarExpertContractUrl:
    'https://stellar.expert/explorer/testnet/contract/CDNBSP2SAVIV62RADXAPBAKTI7UYMBRNCLC2FG54ODHJNQ3EIZELYPOH',
  wasmHash: '990f93609d270420d543532f566d98aeb8d034b920ef7557c18607e37c7bde8e',
  wasmBytes: 8901,
  capturedAt: '2026-12-12T16:59:29Z',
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
    step: 'wasm_upload',
    label: 'Soroban v2 WASM Upload',
    detail: 'Uploaded 8,901-byte v2 WASM (TTL, withdraw, revoke, allowlist, CEI)',
    txHash: '0e0fd069aed35cfbe8117f9372f225f6c8b6ecb646024cd814c3688dcf5912f1',
    explorerUrl:
      'https://stellar.expert/explorer/testnet/tx/0e0fd069aed35cfbe8117f9372f225f6c8b6ecb646024cd814c3688dcf5912f1',
  },
  {
    step: 'contract_deploy',
    label: 'Contract v2 Deployment',
    detail: 'Deployed OrbitVaultContract v2 at CDNBS...YPOH',
    txHash: '5ad1c4fa1400f437e624e07dd6c364664cf1c3dd6ca5ac3a797321c23762a78d',
    explorerUrl:
      'https://stellar.expert/explorer/testnet/tx/5ad1c4fa1400f437e624e07dd6c364664cf1c3dd6ca5ac3a797321c23762a78d',
  },
  {
    step: 'init_vault',
    label: 'Vault Initialization',
    detail: 'Bound Owner GB3PZ...IO2XP & Native XLM SAC CDLZ...CYSC + 30d TTL bump',
    txHash: '2af7f9b409624717b38b8c30885d839f3a0f7e647bf89556d8b516d6626c1a5f',
    explorerUrl:
      'https://stellar.expert/explorer/testnet/tx/2af7f9b409624717b38b8c30885d839f3a0f7e647bf89556d8b516d6626c1a5f',
  },
  {
    step: 'fund_vault_200_xlm',
    label: 'Treasury Funding (200 XLM)',
    detail: 'Transferred 200.00 XLM into OrbitVaultContract v2 SAC custody',
    txHash: '04f55d746acf7e54acdf95555d035f9d489a2259c1cdd335866c453df4061518',
    explorerUrl:
      'https://stellar.expert/explorer/testnet/tx/04f55d746acf7e54acdf95555d035f9d489a2259c1cdd335866c453df4061518',
  },
  {
    step: 'set_agent_policy_15tx_25day',
    label: 'Delegated Policy Configured',
    detail: 'Agent GCJ7...CYB3 → 15 XLM/tx, 25 XLM/24h, Allowlist [GDLOS...IL2G], 90d expiry',
    txHash: 'f6218acf720c267c9ca031d6155a7b2f94cc03a5ea598c18037ffa2c3927a5cd',
    explorerUrl:
      'https://stellar.expert/explorer/testnet/tx/f6218acf720c267c9ca031d6155a7b2f94cc03a5ea598c18037ffa2c3927a5cd',
  },
  {
    step: 'live_agent_spend_15_xlm',
    label: 'Live Agent Spend (15 XLM)',
    detail: 'Autonomous agent paid whitelisted merchant 15 XLM with SHA-256 memo hash',
    txHash: '8bd1c3b3c054ad6f7605f973c5bf05f6888f49a1883c9661d801ba54ec46a8ad',
    explorerUrl:
      'https://stellar.expert/explorer/testnet/tx/8bd1c3b3c054ad6f7605f973c5bf05f6888f49a1883c9661d801ba54ec46a8ad',
  },
  {
    step: 'owner_withdraw_5_xlm',
    label: 'Owner Treasury Withdraw (5 XLM)',
    detail: 'Verified non-custodial owner recovery via withdraw() — vault funds never locked',
    txHash: '016ef0c89a5cbe2763203c0a77ae7700af7118245410f43b0096f861d9e307cc',
    explorerUrl:
      'https://stellar.expert/explorer/testnet/tx/016ef0c89a5cbe2763203c0a77ae7700af7118245410f43b0096f861d9e307cc',
  },
];

export const VERIFIED_REJECTIONS: VerifiedRejection[] = [
  {
    case: 'RecipientNotAllowed (unapproved rogue address)',
    code: 6,
    variant: 'VaultError::RecipientNotAllowed',
    error: 'HostError: Error(Contract, #6)',
    timeInvariant: true,
    explanation:
      'Prompt-injected agent attempted to route 5 XLM to rogue address GCSF4...LJDT outside the on-chain allowlist — deterministically blocked before SAC transfer.',
  },
  {
    case: 'ExceedsPerTxCap (18 XLM > 15 XLM per-tx cap)',
    code: 8,
    variant: 'VaultError::ExceedsPerTxCap',
    error: 'HostError: Error(Contract, #8)',
    timeInvariant: true,
    explanation:
      'Agent requested 18 XLM to a valid merchant, violating the 15 XLM per-transaction guardrail — deterministically rejected regardless of daily window rollover.',
  },
  {
    case: 'ExceedsDailyCap (12 XLM when 10 XLM left in 24h window)',
    code: 9,
    variant: 'VaultError::ExceedsDailyCap',
    error: 'HostError: Error(Contract, #9)',
    timeInvariant: false,
    explanation:
      'Within the 24h rolling window after a 15 XLM spend, requesting 12 XLM exceeds the 25 XLM daily cap. Once 86,400s elapse, Soroban automatically rolls the bucket back to 0.',
  },
];

export const VAULT_ERROR_MAP: Record<number, { name: string; message: string }> = {
  1: { name: 'AlreadyInitialized', message: 'Vault configuration is already initialized.' },
  2: { name: 'NotInitialized', message: 'Vault has not been initialized yet.' },
  3: { name: 'VaultFrozen', message: 'Emergency kill-switch active: all delegated agent spends are frozen.' },
  4: { name: 'PolicyNotFound', message: 'No active spending policy exists for this agent address.' },
  5: { name: 'PolicyExpired', message: 'Delegated agent policy timestamp has expired.' },
  6: { name: 'RecipientNotAllowed', message: 'Recipient is not in the on-chain merchant allowlist.' },
  7: { name: 'InvalidAmount', message: 'Spend amount must be strictly greater than zero.' },
  8: { name: 'ExceedsPerTxCap', message: 'Amount exceeds the per-transaction cap enforced by Soroban.' },
  9: { name: 'ExceedsDailyCap', message: 'Amount exceeds the remaining 24-hour rolling daily allowance.' },
  10: { name: 'EmptyAllowlist', message: 'Agent policy must include at least one allowed recipient.' },
  11: { name: 'MathOverflow', message: 'Checked arithmetic overflow prevented.' },
};

export const REAL_VS_SIMULATED_MATRIX = [
  {
    component: 'OrbitVaultContract v2 WASM (Stellar Testnet)',
    mode: 'LIVE ON-CHAIN',
    detail:
      'Deployed at CDNBS...YPOH (8,901 bytes, 11/11 Rust unit tests incl. negative auth tests, TTL management, owner withdraw, policy revocation, CEI).',
  },
  {
    component: 'Vault Config, Policy, SAC Balance & Contract Events',
    mode: 'LIVE RPC READ',
    detail:
      'Fetched directly from soroban-testnet.stellar.org via Soroban RPC simulateTransaction + getEvents.',
  },
  {
    component: 'Agent Spend Guardrail Simulator (#DEMO)',
    mode: 'LIVE SOROBAN SIMULATION',
    detail:
      'Executes real agent_spend() against Testnet WASM via Soroban RPC — returning genuine HostError #6/#7/#8/#9 or approved remaining allowance & fee footprint (zero wallet required).',
  },
  {
    component: 'Freighter Identity & Kill-Switch Preview',
    mode: 'WALLET / PREVIEW',
    detail:
      'Connect Freighter to inspect your Stellar Testnet address; the Emergency Freeze toggle runs a clearly labeled client-side preview of VaultError::VaultFrozen (#3) when you do not hold the vault owner key.',
  },
] as const;
