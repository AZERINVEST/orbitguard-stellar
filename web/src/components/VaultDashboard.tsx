import React, { useEffect, useState } from 'react';
import {
  Wallet,
  ShieldCheck,
  Play,
  Terminal,
  ExternalLink,
  CheckCircle2,
  XCircle,
  Loader2,
  Snowflake,
  Copy,
  Check,
  Activity,
} from 'lucide-react';
import { STELLAR_CONFIG } from '../data/proof';
import {
  LiveVaultSnapshot,
  SpendSimulationResult,
  bytesToHex,
  sha256Bytes,
  shortAddr,
  simulateAgentSpend,
  stroopsToXlm,
} from '../lib/stellar';
import { JsonViewer } from './JsonViewer';

interface VaultDashboardProps {
  snapshot: LiveVaultSnapshot | null;
  loadingSnapshot: boolean;
  snapshotError: string | null;
  demoTriggerCount: number;
  onOpenProof: () => void;
}

type PresetId = 'rogue' | 'frozen_sentinel' | 'duplicate_invoice' | 'per_tx' | 'valid';

interface ScenarioPreset {
  id: PresetId;
  label: string;
  amount: number;
  recipient: 'merchant' | 'rogue';
  memo: string;
  target: 'primary' | 'frozen';
  tone: 'emerald' | 'amber' | 'crimson';
}

const PRESETS: ScenarioPreset[] = [
  {
    id: 'rogue',
    label: 'Rogue Recipient (#6)',
    amount: 5,
    recipient: 'rogue',
    memo: 'prompt-injection:drain-to-attacker',
    target: 'primary',
    tone: 'crimson',
  },
  {
    id: 'frozen_sentinel',
    label: 'Frozen Sentinel Vault (#3)',
    amount: 5,
    recipient: 'merchant',
    memo: 'invoice:blocked-by-kill-switch',
    target: 'frozen',
    tone: 'crimson',
  },
  {
    id: 'duplicate_invoice',
    label: 'Duplicate Invoice (#12)',
    amount: 5,
    recipient: 'merchant',
    memo: STELLAR_CONFIG.paidInvoiceMemo,
    target: 'primary',
    tone: 'amber',
  },
  {
    id: 'per_tx',
    label: 'Exceeds Per-Tx Cap (18 XLM · #8)',
    amount: 18,
    recipient: 'merchant',
    memo: 'invoice:oversized-batch-18xlm',
    target: 'primary',
    tone: 'amber',
  },
  {
    id: 'valid',
    label: 'Valid 8 XLM Payment',
    amount: 8,
    recipient: 'merchant',
    memo: `invoice:cloud-gpu-${new Date().toISOString().slice(0, 10)}`,
    target: 'primary',
    tone: 'emerald',
  },
];

function formatExpiryCountdown(expiresAtSec: number): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const diff = Math.max(0, expiresAtSec - nowSec);
  const days = Math.floor(diff / 86400);
  const hours = Math.floor((diff % 86400) / 3600);
  const mins = Math.floor((diff % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  return `${hours}h ${mins}m`;
}

export const VaultDashboard: React.FC<VaultDashboardProps> = ({
  snapshot,
  loadingSnapshot,
  snapshotError,
  demoTriggerCount,
  onOpenProof,
}) => {
  const [recipientMode, setRecipientMode] = useState<'merchant' | 'rogue'>('rogue');
  const [targetVault, setTargetVault] = useState<'primary' | 'frozen'>('primary');
  const [amountInput, setAmountInput] = useState<string>('5');
  const [memoText, setMemoText] = useState<string>('prompt-injection:drain-to-attacker');
  const [memoHashHex, setMemoHashHex] = useState<string>('');
  const [activePreset, setActivePreset] = useState<PresetId | null>('rogue');

  const [simulating, setSimulating] = useState<boolean>(false);
  const [simResult, setSimResult] = useState<SpendSimulationResult | null>(null);
  const [copiedHash, setCopiedHash] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    sha256Bytes(memoText || 'orbitguard-invoice').then((b) => {
      if (active) setMemoHashHex(bytesToHex(b));
    });
    return () => {
      active = false;
    };
  }, [memoText]);

  const runSimulation = async (override?: {
    recipientMode?: 'merchant' | 'rogue';
    amount?: number;
    memo?: string;
    target?: 'primary' | 'frozen';
  }) => {
    const recMode = override?.recipientMode ?? recipientMode;
    const amt = override?.amount !== undefined ? override.amount : Number(amountInput);
    const memo = override?.memo ?? memoText;
    const target = override?.target ?? targetVault;

    if (!Number.isFinite(amt)) return;

    const targetContractId =
      target === 'frozen' ? STELLAR_CONFIG.frozenSentinelContractId : STELLAR_CONFIG.contractId;

    setSimulating(true);
    try {
      const res = await simulateAgentSpend({
        agent: STELLAR_CONFIG.accounts.agent,
        recipient:
          recMode === 'merchant'
            ? STELLAR_CONFIG.accounts.merchant
            : STELLAR_CONFIG.accounts.rogue,
        amountXlm: amt,
        memoText: memo,
        targetContractId,
      });
      setSimResult(res);
    } catch (err) {
      setSimResult({
        approved: false,
        contractId: targetContractId,
        verdictTitle: 'RPC CONNECTION ERROR',
        verdictDetail: err instanceof Error ? err.message : String(err),
        latestLedger: snapshot?.latestLedger ?? 0,
        latencyMs: 0,
        rawRpcPayload: { error: err instanceof Error ? err.message : String(err) },
      });
    } finally {
      setSimulating(false);
    }
  };

  useEffect(() => {
    if (demoTriggerCount > 0) {
      setActivePreset('rogue');
      setRecipientMode('rogue');
      setTargetVault('primary');
      setAmountInput('5');
      setMemoText('prompt-injection:drain-to-attacker');
      runSimulation({
        recipientMode: 'rogue',
        amount: 5,
        memo: 'prompt-injection:drain-to-attacker',
        target: 'primary',
      });
    }
  }, [demoTriggerCount]);

  const handleSelectPreset = (preset: ScenarioPreset) => {
    setActivePreset(preset.id);
    setRecipientMode(preset.recipient);
    setTargetVault(preset.target);
    setAmountInput(String(preset.amount));
    setMemoText(preset.memo);
    runSimulation({
      recipientMode: preset.recipient,
      amount: preset.amount,
      memo: preset.memo,
      target: preset.target,
    });
  };

  const vaultBalXlm = snapshot ? stroopsToXlm(snapshot.vaultBalanceStroops) : null;
  const dailyCapXlm = snapshot ? stroopsToXlm(snapshot.policy.dailyCapStroops) : null;
  const availableXlm = snapshot ? stroopsToXlm(snapshot.liveAvailableAllowanceStroops) : null;
  const perTxCapXlm = snapshot ? stroopsToXlm(snapshot.policy.perTxCapStroops) : null;
  const usedXlm =
    dailyCapXlm !== null && availableXlm !== null ? Math.max(0, dailyCapXlm - availableXlm) : null;
  const usedPct =
    dailyCapXlm && usedXlm !== null ? Math.min(100, Math.round((usedXlm / dailyCapXlm) * 100)) : 0;
  const allowlistCount = snapshot ? snapshot.policy.allowedRecipients.length : null;

  const liveInspectorPayload = snapshot
    ? {
        rpc_endpoint: STELLAR_CONFIG.rpcUrl,
        contract_version: `v${snapshot.contractVersion}`,
        latest_ledger: snapshot.latestLedger,
        rpc_latency_ms: snapshot.latencyMs,
        'get_config()': {
          owner: shortAddr(snapshot.config.owner, 6, 5),
          sac_token: shortAddr(snapshot.config.token, 6, 5),
          frozen: snapshot.config.frozen,
          total_spent_xlm: stroopsToXlm(snapshot.config.totalSpentStroops),
          tx_count: snapshot.config.txCount,
        },
        [`get_policy(${shortAddr(snapshot.policy.agent, 4, 4)})`]: {
          per_tx_cap: snapshot.policy.perTxCapStroops.toString(),
          daily_cap: snapshot.policy.dailyCapStroops.toString(),
          available_allowance_live: snapshot.liveAvailableAllowanceStroops.toString(),
          allowed_recipients: snapshot.policy.allowedRecipients.map((a) => shortAddr(a, 6, 5)),
          tx_count: snapshot.policy.txCount,
        },
      }
    : { status: loadingSnapshot ? 'QUERYING_SOROBAN_TESTNET_RPC' : snapshotError ?? 'UNAVAILABLE' };

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {snapshotError && (
        <div className="flex items-center justify-between rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 px-4 py-2.5 text-xs text-red-200">
          <span>Stellar Testnet RPC error: {snapshotError}</span>
          <span className="font-mono text-[11px] text-red-300">Live telemetry unavailable</span>
        </div>
      )}

      {/* 1. Telemetry Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="glass-card flex flex-col justify-between p-5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Vault Balance
            </span>
            <Wallet className="h-4 w-4 text-[#00E5C3]" />
          </div>
          <div className="mt-4">
            <div className="font-mono text-2xl font-bold tracking-tight text-[#FFB800]">
              {vaultBalXlm !== null ? `${vaultBalXlm.toFixed(2)} XLM` : '—'}
            </div>
            <p className="mt-1.5 font-mono text-[11px] text-slate-400">
              SAC {shortAddr(STELLAR_CONFIG.accounts.xlmSacToken, 5, 4)} · Contract v
              {snapshot?.contractVersion ?? '—'}
            </p>
          </div>
        </div>

        <div className="glass-card flex flex-col justify-between p-5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Token Bucket (24h)
            </span>
            <span className="rounded bg-[#FFB800]/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#FFB800]">
              {snapshot ? `${usedPct}% USED` : '—'}
            </span>
          </div>
          <div className="mt-3">
            <div className="font-mono text-xl font-bold text-white">
              {availableXlm !== null && dailyCapXlm !== null
                ? `${availableXlm.toFixed(2)} / ${dailyCapXlm.toFixed(2)} XLM`
                : '—'}
            </div>
            <div className="text-[11px] text-slate-400">
              continuous linear refill (no 2× boundary burst)
            </div>
            <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-800/90">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${usedPct}%`,
                  background:
                    usedPct >= 90
                      ? '#EF4444'
                      : usedPct >= 60
                        ? 'linear-gradient(90deg, #00E5C3 0%, #FFB800 100%)'
                        : '#00E5C3',
                }}
              />
            </div>
            <p className="mt-1.5 font-mono text-[11px] text-slate-400">
              Ledger #{snapshot?.latestLedger ?? '—'} ·{' '}
              {snapshot ? `${snapshot.latencyMs} ms RPC` : 'connecting'}
            </p>
          </div>
        </div>

        <div className="glass-card flex flex-col justify-between p-5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Per-Tx Cap &amp; Allowlist
            </span>
            <ShieldCheck className="h-4 w-4 text-[#00E5C3]" />
          </div>
          <div className="mt-4">
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-2xl font-bold text-white">
                {perTxCapXlm !== null ? `${perTxCapXlm.toFixed(2)} XLM` : '—'}
              </span>
              <span className="text-xs text-slate-400">max/tx</span>
            </div>
            <p className="mt-1.5 flex items-center gap-1.5 font-mono text-[11px] text-[#00E5C3]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#00E5C3]" />
              {allowlistCount !== null
                ? `${allowlistCount} Approved Merchant${allowlistCount === 1 ? '' : 's'} · Invoice Dedup On`
                : '—'}
            </p>
          </div>
        </div>

        <div className="glass-card flex flex-col justify-between p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Kill-Switch Status
            </span>
            <span
              className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                snapshot?.config.frozen
                  ? 'border-[#EF4444]/40 bg-[#EF4444]/15 text-[#F87171]'
                  : 'border-[#10B981]/40 bg-[#10B981]/15 text-[#34D399]'
              }`}
            >
              {snapshot ? (snapshot.config.frozen ? 'FROZEN' : 'ACTIVE') : '—'}
            </span>
          </div>
          <div className="mt-4">
            <button
              onClick={() => handleSelectPreset(PRESETS[1])}
              disabled={simulating}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#EF4444]/50 bg-[#EF4444]/10 px-3 py-2 text-xs font-semibold text-[#F87171] transition hover:bg-[#EF4444]/20 disabled:opacity-60"
            >
              <Snowflake className="h-3.5 w-3.5" />
              Test Frozen Vault On-Chain (#3)
            </button>
            <p className="mt-1.5 text-center font-mono text-[10px] text-slate-500">
              Live RPC against frozen {shortAddr(STELLAR_CONFIG.frozenSentinelContractId, 5, 4)}
            </p>
          </div>
        </div>
      </section>

      {/* 2. Operational Grid */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="glass-card flex flex-col justify-between p-6 lg:col-span-7">
          <div>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="font-display text-xl font-bold tracking-tight text-white sm:text-2xl">
                  Agent Spend Guardrail Simulator
                </h1>
                <p className="mt-1 text-sm text-slate-400">
                  Test how Soroban v3 enforces allowlists, per-tx caps, continuous token-bucket
                  limits, invoice replay protection, and on-chain freeze against deployed Testnet
                  contracts.
                </p>
              </div>
              <span className="rounded-md border border-[#334155] bg-[#060B16] px-2.5 py-1 font-mono text-[11px] font-semibold tracking-wider text-[#00E5C3]">
                SOROBAN VM v3
              </span>
            </div>

            <div className="mt-5">
              <div className="mb-2.5 font-mono text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                Test Scenarios (Live Soroban RPC Simulation)
              </div>
              <div className="flex flex-wrap gap-2">
                {PRESETS.map((preset) => {
                  const isSelected = activePreset === preset.id;
                  const toneStyles =
                    preset.tone === 'emerald'
                      ? isSelected
                        ? 'border-[#10B981] bg-[#10B981]/20 text-[#34D399]'
                        : 'border-[#10B981]/35 bg-[#10B981]/10 text-[#34D399] hover:border-[#10B981]/70'
                      : preset.tone === 'amber'
                        ? isSelected
                          ? 'border-[#FFB800] bg-[#FFB800]/20 text-[#FCD34D]'
                          : 'border-[#FFB800]/35 bg-[#FFB800]/10 text-[#FFB800] hover:border-[#FFB800]/70'
                        : isSelected
                          ? 'border-[#EF4444] bg-[#EF4444]/20 text-[#FCA5A5]'
                          : 'border-[#EF4444]/35 bg-[#EF4444]/10 text-[#F87171] hover:border-[#EF4444]/70';
                  return (
                    <button
                      key={preset.id}
                      onClick={() => handleSelectPreset(preset)}
                      disabled={simulating}
                      className={`rounded-lg border px-3 py-1.5 font-mono text-xs font-medium transition ${toneStyles}`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block font-mono text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                  Delegated Agent Key
                </label>
                <div className="recessed-panel flex items-center justify-between px-3 py-2.5 font-mono text-xs text-slate-200">
                  <span>{shortAddr(STELLAR_CONFIG.accounts.agent, 10, 8)}</span>
                  <span className="rounded bg-[#00E5C3]/10 px-1.5 py-0.5 text-[10px] text-[#00E5C3]">
                    NO OWNER KEY
                  </span>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                  Target Vault Contract
                </label>
                <select
                  value={targetVault}
                  onChange={(e) => {
                    setTargetVault(e.target.value as 'primary' | 'frozen');
                    setActivePreset(null);
                  }}
                  className="recessed-panel w-full px-3 py-2.5 font-mono text-xs text-slate-100 focus:border-[#00E5C3] focus:outline-none"
                >
                  <option value="primary">
                    Primary Vault ({shortAddr(STELLAR_CONFIG.contractId, 5, 4)})
                  </option>
                  <option value="frozen">
                    Frozen Sentinel Vault ({shortAddr(STELLAR_CONFIG.frozenSentinelContractId, 5, 4)})
                  </option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                  Recipient Address
                </label>
                <select
                  value={recipientMode}
                  onChange={(e) => {
                    setRecipientMode(e.target.value as 'merchant' | 'rogue');
                    setActivePreset(null);
                  }}
                  className="recessed-panel w-full px-3 py-2.5 font-mono text-xs text-slate-100 focus:border-[#00E5C3] focus:outline-none"
                >
                  <option value="merchant">
                    Approved Merchant ({shortAddr(STELLAR_CONFIG.accounts.merchant, 5, 4)})
                  </option>
                  <option value="rogue">
                    Unapproved Address ({shortAddr(STELLAR_CONFIG.accounts.rogue, 5, 4)})
                  </option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                  Amount (XLM)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={amountInput}
                  onChange={(e) => {
                    setAmountInput(e.target.value);
                    setActivePreset(null);
                  }}
                  className="recessed-panel w-full px-3 py-2.5 font-mono text-sm font-semibold text-[#FFB800] focus:border-[#00E5C3] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1.5 block font-mono text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                  Invoice Memo → SHA-256 Deduplication Key
                </label>
                <div className="recessed-panel flex items-center gap-2 px-3 py-2.5">
                  <input
                    type="text"
                    value={memoText}
                    onChange={(e) => setMemoText(e.target.value)}
                    className="w-full bg-transparent font-mono text-xs text-slate-200 focus:outline-none"
                    placeholder="invoice-reference"
                  />
                  <button
                    type="button"
                    title={`Copy SHA-256: ${memoHashHex}`}
                    onClick={() => {
                      navigator.clipboard.writeText(memoHashHex);
                      setCopiedHash(true);
                      setTimeout(() => setCopiedHash(false), 1500);
                    }}
                    className="text-slate-400 hover:text-[#00E5C3]"
                  >
                    {copiedHash ? (
                      <Check className="h-3.5 w-3.5 text-[#10B981]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
                <div className="mt-1 truncate font-mono text-[10px] text-slate-500">
                  sha256: 0x{memoHashHex.slice(0, 48)}…
                </div>
              </div>
            </div>

            <button
              onClick={() => runSimulation()}
              disabled={simulating}
              className="glow-cyan mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-[#00E5C3] px-4 py-3 font-display text-sm font-bold text-[#050914] transition hover:bg-[#38F2D6] disabled:opacity-60"
            >
              {simulating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Simulating on Stellar Testnet…
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 fill-current" />
                  Simulate agent_spend() On-Chain
                </>
              )}
            </button>

            {simResult && (
              <div className="mt-5 space-y-3">
                <div
                  className={`flex items-start gap-3 rounded-lg border p-4 ${
                    simResult.approved
                      ? 'border-[#10B981]/50 bg-[#10B981]/10 text-emerald-100'
                      : 'border-[#EF4444]/50 bg-[#EF4444]/10 text-red-100'
                  }`}
                >
                  {simResult.approved ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#10B981]" />
                  ) : (
                    <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#EF4444]" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold tracking-wide sm:text-sm">
                        {simResult.verdictTitle}
                      </span>
                      <span className="font-mono text-[11px] opacity-80">
                        {simResult.latencyMs} ms · Ledger #{simResult.latestLedger}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed opacity-90">
                      {simResult.verdictDetail}
                    </p>
                  </div>
                </div>

                <JsonViewer data={simResult.rawRpcPayload} maxHeight="210px" />
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Live Soroban RPC Inspector + Live Events */}
        <div className="flex flex-col gap-6 lg:col-span-5">
          <div className="glass-card p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-[#00E5C3]" />
                <h2 className="font-display text-base font-bold text-white">
                  Soroban RPC Inspector
                </h2>
              </div>
              <span className="font-mono text-[11px] text-slate-400">
                soroban-testnet.stellar.org
              </span>
            </div>

            <JsonViewer data={liveInspectorPayload} maxHeight="250px" />

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="recessed-panel p-3">
                <div className="font-mono text-[10px] tracking-wider text-slate-400 uppercase">
                  Per-Tx Cap
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-white">
                  {perTxCapXlm !== null ? `${perTxCapXlm.toFixed(2)} XLM` : '—'}
                </div>
              </div>
              <div className="recessed-panel p-3">
                <div className="font-mono text-[10px] tracking-wider text-slate-400 uppercase">
                  24h Bucket Cap
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-white">
                  {dailyCapXlm !== null ? `${dailyCapXlm.toFixed(2)} XLM` : '—'}
                </div>
              </div>
              <div className="recessed-panel p-3">
                <div className="font-mono text-[10px] tracking-wider text-slate-400 uppercase">
                  Policy Expiry
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-[#FFB800]">
                  {snapshot ? formatExpiryCountdown(snapshot.policy.expiresAt) : '—'}
                </div>
              </div>
              <div className="recessed-panel p-3">
                <div className="font-mono text-[10px] tracking-wider text-slate-400 uppercase">
                  On-Chain Spend Txs
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-[#00E5C3]">
                  {snapshot ? snapshot.config.txCount : '—'}
                </div>
              </div>
            </div>
          </div>

          <div className="glass-card p-5">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-[#00E5C3]" />
                <h2 className="font-display text-base font-bold text-white">
                  Recent On-Chain Activity
                </h2>
              </div>
              <button
                onClick={onOpenProof}
                className="font-mono text-[11px] font-semibold text-[#00E5C3] hover:underline"
              >
                All Proof Txs →
              </button>
            </div>

            {snapshot && snapshot.events.length > 0 ? (
              <div className="divide-y divide-[#1E293B]">
                {snapshot.events.slice(0, 5).map((ev) => {
                  const badgeCls =
                    ev.topic === 'spend' || ev.topic === 'agent_tx'
                      ? 'bg-[#10B981]/15 text-[#34D399]'
                      : ev.topic === 'withdraw'
                        ? 'bg-[#FFB800]/15 text-[#FFB800]'
                        : ev.topic === 'freeze' || ev.topic === 'revoke'
                          ? 'bg-[#EF4444]/15 text-[#F87171]'
                          : 'bg-[#00E5C3]/15 text-[#00E5C3]';
                  return (
                    <div
                      key={ev.id}
                      className="flex items-center justify-between gap-3 py-2.5 first:pt-1 last:pb-0"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${badgeCls}`}
                          >
                            {ev.topic}
                          </span>
                          <span className="truncate font-mono text-xs font-semibold text-white">
                            {ev.summary}
                          </span>
                        </div>
                        <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                          Ledger #{ev.ledger} · {ev.source === 'horizon' ? 'Horizon' : 'Soroban RPC'} ·{' '}
                          {shortAddr(ev.txHash, 8, 6)}
                        </div>
                      </div>
                      <a
                        href={ev.explorerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex shrink-0 items-center gap-1 font-mono text-[11px] text-[#00E5C3] hover:underline"
                      >
                        TX <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="recessed-panel p-4 font-mono text-xs text-slate-400">
                {loadingSnapshot
                  ? 'Querying Soroban RPC getEvents & Horizon…'
                  : 'No activity returned. Check #proof for full transaction ledger.'}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
