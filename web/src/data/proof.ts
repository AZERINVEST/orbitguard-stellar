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
  explanation: string;
}

export const STELLAR_CONFIG = {
  networkName: 'Stellar Testnet',
  networkPassphrase: 'Test SDF Network ; September 2015',
  rpcUrl: 'https://soroban-testnet.stellar.org',
  horizonUrl: 'https://horizon-testnet.stellar.org',
  contractId: 'CAR2ETEU6YEYTSHOC3YHBLK24EK75U5THOHU2X6RRWHVQYJHQYR7KKIR',
  stellarLabUrl:
    'https://lab.stellar.org/r/testnet/contract/CAR2ETEU6YEYTSHOC3YHBLK24EK75U5THOHU2X6RRWHVQYJHQYR7KKIR',
  stellarExpertContractUrl:
    'https://stellar.expert/explorer/testnet/contract/CAR2ETEU6YEYTSHOC3YHBLK24EK75U5THOHU2X6RRWHVQYJHQYR7KKIR',
  wasmHash: '96ac27f9644703a626eecec7dffa8919989d4f3787be8276f167414ecb4b6ffd',
  wasmBytes: 7819,
  capturedAt: '2026-12-12T15:20:46Z',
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
    label: 'Soroban WASM Upload',
    detail: 'Uploaded 7,819-byte release WASM (SHA-256 96ac27...b6ffd)',
    txHash: '36e2ad4e5f42f5ed07e331532f2a65d0c6df2223a5c9d6fca2f74330f5ad370d',
    explorerUrl:
      'https://stellar.expert/explorer/testnet/tx/36e2ad4e5f42f5ed07e331532f2a65d0c6df2223a5c9d6fca2f74330f5ad370d',
  },
  {
    step: 'contract_deploy',
    label: 'Contract Deployment',
    detail: 'Deployed OrbitVaultContract at CAR2E...KKIR',
    txHash: '555fcd360d05f0906c1c45ccc166a596b534a9fe77e3eb6d56235072a9febbd4',
    explorerUrl:
      'https://stellar.expert/explorer/testnet/tx/555fcd360d05f0906c1c45ccc166a596b534a9fe77e3eb6d56235072a9febbd4',
  },
  {
    step: 'init_vault',
    label: 'Vault Initialization',
    detail: 'Bound Owner GB3PZ...IO2XP & Native XLM SAC CDLZ...CYSC',
    txHash: 'cee6c9c2b9d3ae030379b57b93ff547e39b06490c78d0083efae2fa8772ecf87',
    explorerUrl:
      'https://stellar.expert/explorer/testnet/tx/cee6c9c2b9d3ae030379b57b93ff547e39b06490c78d0083efae2fa8772ecf87',
  },
  {
    step: 'fund_vault_200_xlm',
    label: 'Treasury Funding (200 XLM)',
    detail: 'Transferred 200.00 XLM into OrbitVaultContract SAC custody',
    txHash: '1656247123152544397ee2c16339b2f3eba865085b48e184a1ea836a8756887b',
    explorerUrl:
      'https://stellar.expert/explorer/testnet/tx/1656247123152544397ee2c16339b2f3eba865085b48e184a1ea836a8756887b',
  },
  {
    step: 'set_agent_policy_15tx_25day',
    label: 'Delegated Policy Configured',
    detail: 'Agent GCJ7...CYB3 → 15 XLM/tx, 25 XLM/24h, Merchant GDLOS...IL2G',
    txHash: 'f0607d6c4339e65478d869aa16cff170dd72dd525b152c0c579e661a5a5e837d',
    explorerUrl:
      'https://stellar.expert/explorer/testnet/tx/f0607d6c4339e65478d869aa16cff170dd72dd525b152c0c579e661a5a5e837d',
  },
  {
    step: 'live_agent_spend_15_xlm',
    label: 'Live Agent Spend (15 XLM)',
    detail: 'Autonomous agent paid verified merchant 15 XLM (10 XLM left today)',
    txHash: '8ab6c9bd0f9311cea0bb3e87c0f827aace7ebc45e53e4bb660750c1a20a506f6',
    explorerUrl:
      'https://stellar.expert/explorer/testnet/tx/8ab6c9bd0f9311cea0bb3e87c0f827aace7ebc45e53e4bb660750c1a20a506f6',
  },
];

export const VERIFIED_REJECTIONS: VerifiedRejection[] = [
  {
    case: 'ExceedsDailyCap (12 XLM when 10 XLM left)',
    code: 9,
    variant: 'VaultError::ExceedsDailyCap',
    error: 'HostError: Error(Contract, #9)',
    explanation:
      'Agent already spent 15/25 XLM in the rolling 24h window. Attempting 12 XLM would reach 27 XLM > 25 XLM cap — rejected deterministically inside Soroban WASM.',
  },
  {
    case: 'RecipientNotAllowed (unapproved rogue address)',
    code: 6,
    variant: 'VaultError::RecipientNotAllowed',
    error: 'HostError: Error(Contract, #6)',
    explanation:
      'Prompt-injected agent attempted to route funds to rogue address GCSF4...LJDT instead of pinned merchant GDLOS...IL2G — blocked before SAC transfer.',
  },
];

export const VAULT_ERROR_MAP: Record<number, { name: string; message: string }> = {
  1: { name: 'AlreadyInitialized', message: 'Vault configuration is already initialized.' },
  2: { name: 'NotInitialized', message: 'Vault has not been initialized yet.' },
  3: { name: 'VaultFrozen', message: 'Emergency kill-switch active: all delegated agent spends are frozen.' },
  4: { name: 'PolicyNotFound', message: 'No active spending policy exists for this agent address.' },
  5: { name: 'PolicyExpired', message: 'Delegated agent policy timestamp has expired.' },
  6: { name: 'RecipientNotAllowed', message: 'Recipient is not the whitelisted merchant in the on-chain policy.' },
  7: { name: 'InvalidAmount', message: 'Spend amount must be strictly greater than zero.' },
  8: { name: 'ExceedsPerTxCap', message: 'Amount exceeds the per-transaction cap enforced by Soroban.' },
  9: { name: 'ExceedsDailyCap', message: 'Amount exceeds the remaining 24-hour rolling daily allowance.' },
};

export const REAL_VS_SIMULATED_MATRIX = [
  {
    component: 'OrbitVaultContract WASM (Stellar Testnet)',
    mode: 'LIVE ON-CHAIN',
    detail: 'Deployed at CAR2E...KKIR, 7,819 bytes, 5/5 Soroban Rust unit tests passing.',
  },
  {
    component: 'Vault Config, Agent Policy & XLM SAC Balance',
    mode: 'LIVE RPC READ',
    detail: 'Fetched directly from soroban-testnet.stellar.org via Soroban RPC simulateTransaction.',
  },
  {
    component: 'Agent Spend Guardrail Simulator (#DEMO)',
    mode: 'LIVE SOROBAN SIMULATION',
    detail: 'Executes real agent_spend() against Testnet WASM via Soroban RPC — returning real HostError #6/#8/#9 or approved remaining allowance & fee footprint (zero wallet required).',
  },
  {
    component: 'Emergency Freeze Preview / Freighter Signing',
    mode: 'WALLET / PREVIEW',
    detail: 'Connect Freighter on Testnet to submit signed owner transactions; without owner key, kill-switch preview demonstrates VaultError #3 behavior transparently.',
  },
] as const;
