import {
  Account,
  Address,
  Contract,
  TransactionBuilder,
  nativeToScVal,
  scValToNative,
  rpc,
  xdr,
} from '@stellar/stellar-sdk';
import { STELLAR_CONFIG, VAULT_ERROR_MAP } from '../data/proof';

export interface VaultConfigState {
  owner: string;
  token: string;
  frozen: boolean;
  totalSpentStroops: bigint;
  txCount: number;
}

export interface AgentPolicyState {
  agent: string;
  allowedRecipient: string;
  perTxCapStroops: bigint;
  dailyCapStroops: bigint;
  spentTodayStroops: bigint;
  windowStart: number;
  expiresAt: number;
  txCount: number;
}

export interface LiveVaultSnapshot {
  latestLedger: number;
  ledgerCloseTime: number;
  rpcHealthy: boolean;
  vaultBalanceStroops: bigint;
  merchantBalanceStroops: bigint;
  config: VaultConfigState;
  policy: AgentPolicyState;
  fetchedAt: string;
  latencyMs: number;
}

export interface SpendSimulationResult {
  approved: boolean;
  contractErrorCode?: number;
  contractErrorName?: string;
  verdictTitle: string;
  verdictDetail: string;
  remainingDailyXlm?: number;
  minResourceFeeStroops?: string;
  latestLedger: number;
  latencyMs: number;
  rawRpcPayload: Record<string, unknown>;
}

const server = new rpc.Server(STELLAR_CONFIG.rpcUrl);
const STROOPS_PER_XLM = 10_000_000;

export function stroopsToXlm(stroops: bigint | number | string): number {
  return Number(BigInt(stroops)) / STROOPS_PER_XLM;
}

export function xlmToStroops(xlm: number): bigint {
  return BigInt(Math.round(xlm * STROOPS_PER_XLM));
}

export function shortAddr(addr: string, head = 6, tail = 5): string {
  if (!addr || addr.length <= head + tail + 3) return addr;
  return `${addr.slice(0, head)}…${addr.slice(-tail)}`;
}

async function simulateRead(
  contractId: string,
  method: string,
  args: xdr.ScVal[] = [],
  sourceAddress: string = STELLAR_CONFIG.accounts.owner
): Promise<unknown> {
  const contract = new Contract(contractId);
  const dummyAccount = new Account(sourceAddress, '0');
  const tx = new TransactionBuilder(dummyAccount, {
    fee: '100',
    networkPassphrase: STELLAR_CONFIG.networkPassphrase,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(30)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) {
    throw new Error(sim.error);
  }
  if (!sim.result) {
    throw new Error(`No simulation result for ${method}`);
  }
  return scValToNative(sim.result.retval);
}

export async function fetchLiveVaultSnapshot(): Promise<LiveVaultSnapshot> {
  const t0 = performance.now();
  const health = await server.getHealth();

  const [rawConfig, rawPolicy, rawVaultBal, rawMerchantBal] = await Promise.all([
    simulateRead(STELLAR_CONFIG.contractId, 'get_config'),
    simulateRead(STELLAR_CONFIG.contractId, 'get_policy', [
      new Address(STELLAR_CONFIG.accounts.agent).toScVal(),
    ]),
    simulateRead(STELLAR_CONFIG.accounts.xlmSacToken, 'balance', [
      new Address(STELLAR_CONFIG.contractId).toScVal(),
    ]),
    simulateRead(STELLAR_CONFIG.accounts.xlmSacToken, 'balance', [
      new Address(STELLAR_CONFIG.accounts.merchant).toScVal(),
    ]),
  ]);

  const cfg = rawConfig as {
    owner: string;
    token: string;
    frozen: boolean;
    total_spent: bigint;
    tx_count: number;
  };
  const pol = rawPolicy as {
    agent: string;
    allowed_recipient: string;
    per_tx_cap: bigint;
    daily_cap: bigint;
    spent_today: bigint;
    window_start: bigint | number;
    expires_at: bigint | number;
    tx_count: number;
  };

  const healthExtra = health as { latestLedgerCloseTime?: string | number };
  return {
    latestLedger: health.latestLedger,
    ledgerCloseTime: Number(healthExtra.latestLedgerCloseTime ?? Math.floor(Date.now() / 1000)),
    rpcHealthy: health.status === 'healthy',
    vaultBalanceStroops: BigInt(rawVaultBal as bigint),
    merchantBalanceStroops: BigInt(rawMerchantBal as bigint),
    config: {
      owner: cfg.owner,
      token: cfg.token,
      frozen: Boolean(cfg.frozen),
      totalSpentStroops: BigInt(cfg.total_spent),
      txCount: Number(cfg.tx_count),
    },
    policy: {
      agent: pol.agent,
      allowedRecipient: pol.allowed_recipient,
      perTxCapStroops: BigInt(pol.per_tx_cap),
      dailyCapStroops: BigInt(pol.daily_cap),
      spentTodayStroops: BigInt(pol.spent_today),
      windowStart: Number(pol.window_start),
      expiresAt: Number(pol.expires_at),
      txCount: Number(pol.tx_count),
    },
    fetchedAt: new Date().toISOString(),
    latencyMs: Math.round(performance.now() - t0),
  };
}

export async function sha256Bytes(text: string): Promise<Uint8Array> {
  const encoded = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return new Uint8Array(digest);
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function simulateAgentSpend(params: {
  agent: string;
  recipient: string;
  amountXlm: number;
  memoText: string;
  localFreezePreview?: boolean;
}): Promise<SpendSimulationResult> {
  const t0 = performance.now();
  const memoBytes = await sha256Bytes(params.memoText || 'orbitguard-invoice');
  const memoHex = bytesToHex(memoBytes);
  const amountStroops = xlmToStroops(params.amountXlm);

  if (params.localFreezePreview) {
    return {
      approved: false,
      contractErrorCode: 3,
      contractErrorName: 'VaultError::VaultFrozen',
      verdictTitle: 'BLOCKED BY KILL-SWITCH — Error(Contract, #3)',
      verdictDetail:
        'Local Emergency Freeze preview is ON. On-chain emergency_freeze(true) immediately halts all agent_spend() calls with VaultError::VaultFrozen (#3).',
      latestLedger: 0,
      latencyMs: Math.round(performance.now() - t0),
      rawRpcPayload: {
        mode: 'LOCAL_KILLSWITCH_PREVIEW',
        contractId: STELLAR_CONFIG.contractId,
        method: 'agent_spend',
        args: {
          agent: params.agent,
          recipient: params.recipient,
          amount_stroops: amountStroops.toString(),
          memo_hash: `0x${memoHex}`,
        },
        result: 'HostError: Error(Contract, #3) — VaultError::VaultFrozen',
      },
    };
  }

  const contract = new Contract(STELLAR_CONFIG.contractId);
  const sourceAccount = new Account(params.agent, '0');
  const tx = new TransactionBuilder(sourceAccount, {
    fee: '100',
    networkPassphrase: STELLAR_CONFIG.networkPassphrase,
  })
    .addOperation(
      contract.call(
        'agent_spend',
        new Address(params.agent).toScVal(),
        new Address(params.recipient).toScVal(),
        nativeToScVal(amountStroops, { type: 'i128' }),
        nativeToScVal(memoBytes, { type: 'bytes' })
      )
    )
    .setTimeout(30)
    .build();

  const sim = await server.simulateTransaction(tx);
  const latencyMs = Math.round(performance.now() - t0);

  if (rpc.Api.isSimulationError(sim)) {
    const match = sim.error.match(/Error\(Contract,\s*#(\d+)\)/);
    const code = match ? Number(match[1]) : undefined;
    const mapped = code ? VAULT_ERROR_MAP[code] : undefined;

    return {
      approved: false,
      contractErrorCode: code,
      contractErrorName: mapped ? `VaultError::${mapped.name}` : 'SorobanHostError',
      verdictTitle: code
        ? `BLOCKED BY SOROBAN — Error(Contract, #${code}) ${mapped?.name ?? ''}`
        : 'BLOCKED BY SOROBAN RPC',
      verdictDetail: mapped?.message ?? sim.error,
      latestLedger: sim.latestLedger,
      latencyMs,
      rawRpcPayload: {
        rpc: STELLAR_CONFIG.rpcUrl,
        mode: 'LIVE_SOROBAN_SIMULATE_TX',
        contractId: STELLAR_CONFIG.contractId,
        method: 'agent_spend',
        latestLedger: sim.latestLedger,
        args: {
          agent: params.agent,
          recipient: params.recipient,
          amount_xlm: params.amountXlm,
          amount_stroops: amountStroops.toString(),
          memo_hash: `0x${memoHex}`,
        },
        hostError: sim.error,
        decodedError: code ? { code, variant: `VaultError::${mapped?.name}` } : null,
      },
    };
  }

  const remainingStroops = sim.result ? BigInt(scValToNative(sim.result.retval)) : 0n;
  const remainingXlm = stroopsToXlm(remainingStroops);

  return {
    approved: true,
    verdictTitle: `APPROVED BY SOROBAN — ${params.amountXlm.toFixed(2)} XLM Within Policy`,
    verdictDetail: `Live Testnet simulation succeeded! Vault would transfer ${params.amountXlm.toFixed(2)} XLM to verified merchant and leave ${remainingXlm.toFixed(2)} XLM in today's 24h bucket.`,
    remainingDailyXlm: remainingXlm,
    minResourceFeeStroops: sim.minResourceFee,
    latestLedger: sim.latestLedger,
    latencyMs,
    rawRpcPayload: {
      rpc: STELLAR_CONFIG.rpcUrl,
      mode: 'LIVE_SOROBAN_SIMULATE_TX',
      contractId: STELLAR_CONFIG.contractId,
      method: 'agent_spend',
      latestLedger: sim.latestLedger,
      status: 'OK',
      minResourceFeeStroops: sim.minResourceFee,
      args: {
        agent: params.agent,
        recipient: params.recipient,
        amount_xlm: params.amountXlm,
        amount_stroops: amountStroops.toString(),
        memo_hash: `0x${memoHex}`,
      },
      returnValue: {
        remaining_daily_stroops: remainingStroops.toString(),
        remaining_daily_xlm: remainingXlm,
      },
      eventsEmitted: sim.events?.length ?? 0,
    },
  };
}
