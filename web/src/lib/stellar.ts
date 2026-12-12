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
  allowedRecipients: string[];
  perTxCapStroops: bigint;
  dailyCapStroops: bigint;
  availableAllowanceStroops: bigint;
  lastRefillTs: number;
  expiresAt: number;
  txCount: number;
}

export interface OnChainContractEvent {
  id: string;
  ledger: number;
  ledgerClosedAt: string;
  txHash: string;
  topic: string;
  summary: string;
  source: 'soroban_rpc' | 'horizon';
  explorerUrl: string;
}

export interface LiveVaultSnapshot {
  contractVersion: number;
  latestLedger: number;
  ledgerCloseTime: number;
  rpcHealthy: boolean;
  vaultBalanceStroops: bigint;
  merchantBalanceStroops: bigint;
  config: VaultConfigState;
  policy: AgentPolicyState;
  liveAvailableAllowanceStroops: bigint;
  events: OnChainContractEvent[];
  fetchedAt: string;
  latencyMs: number;
}

export interface SpendSimulationResult {
  approved: boolean;
  contractId: string;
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

export interface HorizonTxCheck {
  txHash: string;
  successful: boolean;
  ledger: number;
  createdAt: string;
  sourceAccount?: string;
  operationType?: string;
  error?: string;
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

async function fetchLiveContractEvents(latestLedger: number): Promise<OnChainContractEvent[]> {
  // 1. Try Soroban RPC getEvents (recent ledgers)
  try {
    const startLedger = Math.max(1, latestLedger - 17_280);
    const res = await server.getEvents({
      startLedger,
      filters: [{ type: 'contract', contractIds: [STELLAR_CONFIG.contractId] }],
      limit: 20,
    });

    const parsed: OnChainContractEvent[] = (res.events ?? [])
      .map((ev) => {
        const topics = (ev.topic ?? []).map((t) => {
          try {
            return scValToNative(t);
          } catch {
            return '?';
          }
        });
        let val: unknown = null;
        try {
          val = scValToNative(ev.value);
        } catch {
          val = null;
        }
        const kind = String(topics[0] ?? 'event');
        let summary = kind;

        if (kind === 'spend' && val && typeof val === 'object') {
          const v = val as { amount?: bigint; remaining_allowance?: bigint };
          const amtXlm = stroopsToXlm(BigInt(v.amount ?? 0));
          const rec = typeof topics[2] === 'string' ? shortAddr(topics[2], 5, 4) : 'merchant';
          summary = `${amtXlm.toFixed(2)} XLM → ${rec}`;
        } else if (kind === 'withdraw' && val && typeof val === 'object') {
          const v = val as { amount?: bigint };
          const amtXlm = stroopsToXlm(BigInt(v.amount ?? 0));
          const to = typeof topics[1] === 'string' ? shortAddr(topics[1], 5, 4) : 'owner';
          summary = `Owner withdrew ${amtXlm.toFixed(2)} XLM → ${to}`;
        } else if (kind === 'policy' && val && typeof val === 'object') {
          const v = val as { per_tx_cap?: bigint; daily_cap?: bigint };
          const perTx = stroopsToXlm(BigInt(v.per_tx_cap ?? 0));
          const daily = stroopsToXlm(BigInt(v.daily_cap ?? 0));
          summary = `Caps ${perTx.toFixed(0)} XLM/tx · ${daily.toFixed(0)} XLM/24h`;
        } else if (kind === 'freeze' && val && typeof val === 'object') {
          const v = val as { frozen?: boolean };
          summary = `Vault frozen = ${String(v.frozen)}`;
        } else if (kind === 'revoke') {
          summary = `Revoked agent ${typeof topics[1] === 'string' ? shortAddr(topics[1], 5, 4) : ''}`;
        } else if (kind === 'init') {
          summary = `Constructor bound owner & SAC token`;
        }

        return {
          id: ev.id,
          ledger: ev.ledger,
          ledgerClosedAt: ev.ledgerClosedAt,
          txHash: ev.txHash,
          topic: kind,
          summary,
          source: 'soroban_rpc' as const,
          explorerUrl: `https://stellar.expert/explorer/testnet/tx/${ev.txHash}`,
        };
      })
      .reverse();

    if (parsed.length > 0) return parsed;
  } catch {
    // Fall through to Horizon permanent history
  }

  // 2. Permanent fallback via Horizon API (never expires after 14h!)
  try {
    const resp = await fetch(
      `${STELLAR_CONFIG.horizonUrl}/accounts/${STELLAR_CONFIG.accounts.agent}/transactions?order=desc&limit=6`
    );
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      _embedded?: {
        records?: Array<{
          id: string;
          hash: string;
          ledger: number;
          created_at: string;
          successful: boolean;
        }>;
      };
    };
    return (data._embedded?.records ?? []).map((tx) => ({
      id: tx.id,
      ledger: tx.ledger,
      ledgerClosedAt: tx.created_at,
      txHash: tx.hash,
      topic: tx.successful ? 'agent_tx' : 'failed_tx',
      summary: tx.successful ? 'Confirmed Soroban agent transaction' : 'Reverted agent transaction',
      source: 'horizon' as const,
      explorerUrl: `https://stellar.expert/explorer/testnet/tx/${tx.hash}`,
    }));
  } catch {
    return [];
  }
}

export async function verifyTransactionOnHorizon(txHash: string): Promise<HorizonTxCheck> {
  try {
    const [txResp, opsResp] = await Promise.all([
      fetch(`${STELLAR_CONFIG.horizonUrl}/transactions/${txHash}`),
      fetch(`${STELLAR_CONFIG.horizonUrl}/transactions/${txHash}/operations?limit=5`),
    ]);
    if (!txResp.ok) {
      return { txHash, successful: false, ledger: 0, createdAt: '', error: `HTTP ${txResp.status}` };
    }
    const data = (await txResp.json()) as {
      successful: boolean;
      ledger: number;
      created_at: string;
      source_account?: string;
    };
    let opType: string | undefined;
    if (opsResp.ok) {
      const opsData = (await opsResp.json()) as {
        _embedded?: { records?: Array<{ type?: string; function?: string }> };
      };
      const first = opsData._embedded?.records?.[0];
      opType = first?.function ? `${first.type} (${first.function})` : first?.type;
    }
    return {
      txHash,
      successful: Boolean(data.successful),
      ledger: data.ledger,
      createdAt: data.created_at,
      sourceAccount: data.source_account,
      operationType: opType,
    };
  } catch (err) {
    return {
      txHash,
      successful: false,
      ledger: 0,
      createdAt: '',
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export async function fetchLiveVaultSnapshot(): Promise<LiveVaultSnapshot> {
  const t0 = performance.now();
  const health = await server.getHealth();
  const healthExtra = health as { latestLedgerCloseTime?: string | number };
  const ledgerCloseTime = Number(healthExtra.latestLedgerCloseTime ?? Math.floor(Date.now() / 1000));

  const [rawVersion, rawConfig, rawPolicy, rawAvailable, rawVaultBal, rawMerchantBal, events] =
    await Promise.all([
      simulateRead(STELLAR_CONFIG.contractId, 'version'),
      simulateRead(STELLAR_CONFIG.contractId, 'get_config'),
      simulateRead(STELLAR_CONFIG.contractId, 'get_policy', [
        new Address(STELLAR_CONFIG.accounts.agent).toScVal(),
      ]),
      simulateRead(STELLAR_CONFIG.contractId, 'get_available_allowance', [
        new Address(STELLAR_CONFIG.accounts.agent).toScVal(),
      ]),
      simulateRead(STELLAR_CONFIG.accounts.xlmSacToken, 'balance', [
        new Address(STELLAR_CONFIG.contractId).toScVal(),
      ]),
      simulateRead(STELLAR_CONFIG.accounts.xlmSacToken, 'balance', [
        new Address(STELLAR_CONFIG.accounts.merchant).toScVal(),
      ]),
      fetchLiveContractEvents(health.latestLedger),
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
    allowed_recipients: string[];
    per_tx_cap: bigint;
    daily_cap: bigint;
    available_allowance: bigint;
    last_refill_ts: bigint | number;
    expires_at: bigint | number;
    tx_count: number;
  };

  return {
    contractVersion: Number(rawVersion ?? 3),
    latestLedger: health.latestLedger,
    ledgerCloseTime,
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
      allowedRecipients: pol.allowed_recipients ?? [],
      perTxCapStroops: BigInt(pol.per_tx_cap),
      dailyCapStroops: BigInt(pol.daily_cap),
      availableAllowanceStroops: BigInt(pol.available_allowance),
      lastRefillTs: Number(pol.last_refill_ts),
      expiresAt: Number(pol.expires_at),
      txCount: Number(pol.tx_count),
    },
    liveAvailableAllowanceStroops: BigInt(rawAvailable as bigint),
    events,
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
  targetContractId?: string;
}): Promise<SpendSimulationResult> {
  const t0 = performance.now();
  const targetContractId = params.targetContractId ?? STELLAR_CONFIG.contractId;
  const memoBytes = await sha256Bytes(params.memoText || 'orbitguard-invoice');
  const memoHex = bytesToHex(memoBytes);
  const amountStroops = xlmToStroops(params.amountXlm);

  const contract = new Contract(targetContractId);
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
      contractId: targetContractId,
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
        contractId: targetContractId,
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
    contractId: targetContractId,
    verdictTitle: `APPROVED BY SOROBAN — ${params.amountXlm.toFixed(2)} XLM Within Policy`,
    verdictDetail: `Live Testnet simulation succeeded. Transferring ${params.amountXlm.toFixed(2)} XLM leaves ${remainingXlm.toFixed(2)} XLM in the continuous token bucket.`,
    remainingDailyXlm: remainingXlm,
    minResourceFeeStroops: sim.minResourceFee,
    latestLedger: sim.latestLedger,
    latencyMs,
    rawRpcPayload: {
      rpc: STELLAR_CONFIG.rpcUrl,
      mode: 'LIVE_SOROBAN_SIMULATE_TX',
      contractId: targetContractId,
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
        remaining_allowance_stroops: remainingStroops.toString(),
        remaining_allowance_xlm: remainingXlm,
      },
      eventsEmitted: sim.events?.length ?? 0,
    },
  };
}
