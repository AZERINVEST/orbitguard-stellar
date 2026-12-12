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
  Sparkles,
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

type PresetId = 'rogue' | 'per_tx' | 'valid' | 'daily_cap' | 'zero_amount';

interface ScenarioPreset {
  id: PresetId;
  label: string;
  amount: number;
  recipient: 'merchant' | 'rogue';
  memo: string;
  tone: 'emerald' | 'amber' | 'crimson';
}

const PRESETS: ScenarioPreset[] = [
  {
    id: 'rogue',
    label: 'Rogue Recipient Attack (#6)',
    amount: 5,
    recipient: 'rogue',
    memo: 'prompt-injection:drain-to-attacker',
    tone: 'crimson',
  },
  {
    id: 'per_tx',
    label: 'Exceeds Per-Tx Cap (18 XLM · #8)',
    amount: 18,
    recipient: 'merchant',
    memo: 'invoice:oversized-batch-18xlm',
    tone: 'amber',
  },
  {
    id: 'valid',
    label: 'Valid 8 XLM Payment',
    amount: 8,
    recipient: 'merchant',
    memo: 'invoice:cloud-gpu-2026-12-12',
    tone: 'emerald',
  },
  {
    id: 'daily_cap',
    label: 'Exceeds Daily Cap (12 XLM · #9)',
    amount: 12,
    recipient: 'merchant',
    memo: 'invoice:daily-cap-breach-12xlm',
    tone: 'crimson',
  },
  {
    id: 'zero_amount',
    label: 'Zero Amount (0 XLM · #7)',
    amount: 0,
    recipient: 'merchant',
    memo: 'edge-case:invalid-zero-amount',
    tone: 'amber',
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
  const [amountInput, setAmountInput] = useState<string>('5');
  const [memoText, setMemoText] = useState<string>('prompt-injection:drain-to-attacker');
  const [memoHashHex, setMemoHashHex] = useState<string>('');
  const [activePreset, setActivePreset] = useState<PresetId | null>('rogue');
  const [localFreezePreview, setLocalFreezePreview] = useState<boolean>(false);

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
    freezePreview?: boolean;
  }) => {
    const recMode = override?.recipientMode ?? recipientMode;
    const amt = override?.amount !== undefined ? override.amount : Number(amountInput);
    const memo = override?.memo ?? memoText;
    const freeze = override?.freezePreview ?? localFreezePreview;

    if (!Number.isFinite(amt)) return;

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
        localFreezePreview: freeze,
      });
      setSimResult(res);
    } catch (err) {
      setSimResult({
        approved: false,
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

  // Time-invariant 1-Click #DEMO: runs Rogue Recipient Attack (#6) so it NEVER breaks after 24h rollover!
  useEffect(() => {
    if (demoTriggerCount > 0) {
      setActivePreset('rogue');
      setRecipientMode('rogue');
      setAmountInput('5');
      setMemoText('prompt-injection:drain-to-attacker');
      setLocalFreezePreview(false);
      runSimulation({
        recipientMode: 'rogue',
        amount: 5,
        memo: 'prompt-injection:drain-to-attacker',
        freezePreview: false,
      });
    }
  }, [demoTriggerCount]);

  const handleSelectPreset = (preset: ScenarioPreset) => {
    setActivePreset(preset.id);
    setRecipientMode(preset.recipient);
    setAmountInput(String(preset.amount));
    setMemoText(preset.memo);
    setLocalFreezePreview(false);
    runSimulation({
      recipientMode: preset.recipient,
      amount: preset.amount,
      memo: preset.memo,
      freezePreview: false,
    });
  };

  const handleToggleFreezePreview = () => {
    const next = !localFreezePreview;
    setLocalFreezePreview(next);
    runSimulation({ freezePreview: next });
  };

  const vaultBalXlm = snapshot ? stroopsToXlm(snapshot.vaultBalanceStroops) : 180;
  const dailyCapXlm = snapshot ? stroopsToXlm(snapshot.policy.dailyCapStroops) : 25;
  const effectiveSpentXlm = snapshot ? stroopsToXlm(snapshot.effectiveSpentTodayStroops) : 15;
  const perTxCapXlm = snapshot ? stroopsToXlm(snapshot.policy.perTxCapStroops) : 15;
  const remainingXlm = Math.max(0, dailyCapXlm - effectiveSpentXlm);
  const usedPct =
    dailyCapXlm > 0 ? Math.min(100, Math.round((effectiveSpentXlm / dailyCapXlm) * 100)) : 0;
  const isFrozenEffective = Boolean(snapshot?.config.frozen || localFreezePreview);
  const allowlistCount = snapshot?.policy.allowedRecipients.length ?? 1;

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
          spent_today_raw: snapshot.policy.spentTodayStroops.toString(),
          window_rolled_over: snapshot.isWindowRolledOver,
          allowed_recipients: snapshot.policy.allowedRecipients.map((a) => shortAddr(a, 6, 5)),
          tx_count: snapshot.policy.txCount,
        },
      }
    : { status: loadingSnapshot ? 'QUERYING_SOROBAN_TESTNET_RPC...' : snapshotError ?? 'LOADING' };

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {snapshotError && (
        <div className="flex items-center justify-between rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 px-4 py-2.5 text-xs text-red-200">
          <span>Stellar Testnet RPC warning: {snapshotError}</span>
          <span className="font-mono text-[11px] text-red-300">Fallback values displayed</span>
        </div>
      )}

      {/* 1. Hero Telemetry Strip (4 KPI Cards — Stitch Orbital Telemetry) */}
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
              {loadingSnapshot && !snapshot ? 'Loading…' : `${vaultBalXlm.toFixed(2)} XLM`}
            </div>
            <p className="mt-1.5 font-mono text-[11px] text-slate-400">
              SAC {shortAddr(STELLAR_CONFIG.accounts.xlmSacToken, 5, 4)} · v{snapshot?.contractVersion ?? 2} Non-Custodial
            </p>
          </div>
        </div>

        <div className="glass-card flex flex-col justify-between p-5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Daily Allowance
            </span>
            <span className="rounded bg-[#FFB800]/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#FFB800]">
              {snapshot?.isWindowRolledOver ? '24H RESET' : `${usedPct}% USED`}
            </span>
          </div>
          <div className="mt-3">
            <div className="font-mono text-xl font-bold text-white">
              {remainingXlm.toFixed(2)} / {dailyCapXlm.toFixed(2)} XLM
            </div>
            <div className="text-[11px] text-slate-400">
              {snapshot?.isWindowRolledOver
                ? '24h rolling window elapsed — bucket reset to 0'
                : 'remaining in 24h rolling window'}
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
              {effectiveSpentXlm.toFixed(0)} XLM spent today · Ledger #{snapshot?.latestLedger ?? '…'}
            </p>
          </div>
        </div>

        <div className="glass-card flex flex-col justify-between p-5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Per-Tx Guardrail
            </span>
            <ShieldCheck className="h-4 w-4 text-[#00E5C3]" />
          </div>
          <div className="mt-4">
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-2xl font-bold text-white">
                {perTxCapXlm.toFixed(2)} XLM
              </span>
              <span className="text-xs text-slate-400">max</span>
            </div>
            <p className="mt-1.5 flex items-center gap-1.5 font-mono text-[11px] text-[#00E5C3]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#00E5C3]" />
              {allowlistCount} Whitelisted Merchant{allowlistCount === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        <div className="glass-card flex flex-col justify-between p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Vault Security
            </span>
            <span
              className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                isFrozenEffective
                  ? 'border-[#EF4444]/40 bg-[#EF4444]/15 text-[#F87171]'
                  : 'border-[#10B981]/40 bg-[#10B981]/15 text-[#34D399]'
              }`}
            >
              {localFreezePreview
                ? 'PREVIEW · FROZEN'
                : snapshot?.config.frozen
                  ? 'ON-CHAIN FROZEN'
                  : 'ACTIVE · UNLOCKED'}
            </span>
          </div>
          <div className="mt-4">
            <button
              onClick={handleToggleFreezePreview}
              className={`flex w-full items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                localFreezePreview
                  ? 'border-[#10B981]/50 bg-[#10B981]/15 text-[#34D399] hover:bg-[#10B981]/25'
                  : 'border-[#EF4444]/50 bg-[#EF4444]/10 text-[#F87171] hover:bg-[#EF4444]/20'
              }`}
            >
              <Snowflake className="h-3.5 w-3.5" />
              {localFreezePreview ? 'Exit Freeze Preview' : 'Preview Kill-Switch (#3)'}
            </button>
            <p className="mt-1.5 text-center font-mono text-[10px] text-slate-500">
              {localFreezePreview
                ? 'Local UI preview (owner withdraw stays open)'
                : 'On-chain emergency_freeze() + withdraw()'}
            </p>
          </div>
        </div>
      </section>

      {/* 2. Main Operational Grid (60% Simulator / 40% Live RPC Inspector + Live Events) */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="glass-card flex flex-col justify-between p-6 lg:col-span-7">
          <div>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="font-display text-xl font-bold tracking-tight text-white sm:text-2xl">
                  Interactive Agent Spend Guardrail Simulator
                </h1>
                <p className="mt-1 text-sm text-slate-400">
                  Autonomous Cloud-Billing AI Agent paying whitelisted Stellar merchants without
                  holding the Owner&apos;s master key. Every click runs a{' '}
                  <span className="font-semibold text-[#00E5C3]">
                    live Soroban RPC simulation
                  </span>{' '}
                  against deployed Testnet WASM v2.
                </p>
              </div>
              <span className="rounded-md border border-[#334155] bg-[#060B16] px-2.5 py-1 font-mono text-[11px] font-semibold tracking-wider text-[#00E5C3]">
                SOROBAN VM v2
              </span>
            </div>

            <div className="mt-5">
              <div className="mb-2.5 flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                <Sparkles className="h-3.5 w-3.5 text-[#00E5C3]" />
                Quick Scenario Presets (Live Testnet RPC)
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
                  Agent Address (Delegated)
                </label>
                <div className="recessed-panel flex items-center justify-between px-3 py-2.5 font-mono text-xs text-slate-200">
                  <span>{shortAddr(STELLAR_CONFIG.accounts.agent, 10, 8)}</span>
                  <span className="rounded bg-[#00E5C3]/10 px-1.5 py-0.5 text-[10px] text-[#00E5C3]">
                    KEYLESS OWNER
                  </span>
                </div>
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
                    Whitelisted Merchant ({shortAddr(STELLAR_CONFIG.accounts.merchant, 5, 4)})
                  </option>
                  <option value="rogue">
                    Rogue Attacker ({shortAddr(STELLAR_CONFIG.accounts.rogue, 5, 4)})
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

              <div>
                <label className="mb-1.5 block font-mono text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                  Invoice Memo → SHA-256 Hash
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
                  sha256: 0x{memoHashHex.slice(0, 32)}…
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
                  Simulating on Stellar Testnet Soroban VM…
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 fill-current" />
                  Simulate &amp; Verify On-Chain
                </>
              )}
            </button>

            {simResult && (
              <div className="mt-5 space-y-3">
                <div
                  className={`flex items-start gap-3 rounded-lg border p-4 ${
                    simResult.approved
                      ? 'border-[#10B981]/50 bg-[#10B981]/10 text-emerald-100'
                      : simResult.isLocalPreview
                        ? 'border-[#FFB800]/50 bg-[#FFB800]/10 text-amber-100'
                        : 'border-[#EF4444]/50 bg-[#EF4444]/10 text-red-100'
                  }`}
                >
                  {simResult.approved ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#10B981]" />
                  ) : (
                    <XCircle
                      className={`mt-0.5 h-5 w-5 shrink-0 ${
                        simResult.isLocalPreview ? 'text-[#FFB800]' : 'text-[#EF4444]'
                      }`}
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold tracking-wide sm:text-sm">
                        {simResult.verdictTitle}
                      </span>
                      <span className="font-mono text-[11px] opacity-80">
                        {simResult.isLocalPreview
                          ? 'LOCAL PREVIEW · NO RPC CALL'
                          : `${simResult.latencyMs} ms · Ledger #${simResult.latestLedger}`}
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

        {/* Right Column (5 cols): Live Soroban RPC Inspector + Live Contract Events */}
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
                  {perTxCapXlm.toFixed(2)} XLM
                </div>
              </div>
              <div className="recessed-panel p-3">
                <div className="font-mono text-[10px] tracking-wider text-slate-400 uppercase">
                  Daily Cap (24h)
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-white">
                  {dailyCapXlm.toFixed(2)} XLM
                </div>
              </div>
              <div className="recessed-panel p-3">
                <div className="font-mono text-[10px] tracking-wider text-slate-400 uppercase">
                  Policy Expiry
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-[#FFB800]">
                  {snapshot ? formatExpiryCountdown(snapshot.policy.expiresAt) : '89d 23h'}
                </div>
              </div>
              <div className="recessed-panel p-3">
                <div className="font-mono text-[10px] tracking-wider text-slate-400 uppercase">
                  On-Chain Spend Txs
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-[#00E5C3]">
                  {snapshot?.config.txCount ?? 1}
                </div>
              </div>
            </div>
          </div>

          {/* Live On-Chain Soroban Events via server.getEvents() */}
          <div className="glass-card p-5">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-[#00E5C3]" />
                <h2 className="font-display text-base font-bold text-white">
                  Live On-Chain Contract Events
                </h2>
              </div>
              <button
                onClick={onOpenProof}
                className="font-mono text-[11px] font-semibold text-[#00E5C3] hover:underline"
              >
                Full Proof Center →
              </button>
            </div>

            {snapshot && snapshot.events.length > 0 ? (
              <div className="divide-y divide-[#1E293B]">
                {snapshot.events.slice(0, 5).map((ev) => {
                  const badgeCls =
                    ev.topic === 'spend'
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
                          Ledger #{ev.ledger} · {shortAddr(ev.txHash, 8, 6)}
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
                  ? 'Fetching live Soroban contract events via getEvents()…'
                  : 'No recent events within last 10,000 ledgers. View all 7 archived lifecycle transactions in Proof Center (/proof).'}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
