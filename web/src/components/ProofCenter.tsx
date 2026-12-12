import React, { useState } from 'react';
import {
  ShieldCheck,
  ExternalLink,
  Copy,
  Check,
  AlertTriangle,
  Play,
  Loader2,
  CheckCircle2,
  FileCode2,
  Database,
} from 'lucide-react';
import {
  REAL_VS_SIMULATED_MATRIX,
  STELLAR_CONFIG,
  VERIFIED_REJECTIONS,
  VERIFIED_TRANSACTIONS,
} from '../data/proof';
import {
  HorizonTxCheck,
  LiveVaultSnapshot,
  SpendSimulationResult,
  shortAddr,
  simulateAgentSpend,
  verifyTransactionOnHorizon,
} from '../lib/stellar';
import { JsonViewer } from './JsonViewer';

interface ProofCenterProps {
  snapshot: LiveVaultSnapshot | null;
  onRefreshRpc: () => void;
  isRefreshing: boolean;
}

export const ProofCenter: React.FC<ProofCenterProps> = ({
  snapshot,
  onRefreshRpc,
  isRefreshing,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [verifyingCode, setVerifyingCode] = useState<number | null>(null);
  const [liveChecks, setLiveChecks] = useState<Record<number, SpendSimulationResult>>({});
  const [verifyingHorizon, setVerifyingHorizon] = useState<boolean>(false);
  const [horizonChecks, setHorizonChecks] = useState<Record<string, HorizonTxCheck>>({});

  const copyText = (id: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const handleVerifyAllOnHorizon = async () => {
    setVerifyingHorizon(true);
    try {
      const results = await Promise.all(
        VERIFIED_TRANSACTIONS.map((tx) => verifyTransactionOnHorizon(tx.txHash))
      );
      const map: Record<string, HorizonTxCheck> = {};
      for (const r of results) map[r.txHash] = r;
      setHorizonChecks(map);
    } finally {
      setVerifyingHorizon(false);
    }
  };

  const reVerifyRejection = async (code: number, target: 'primary' | 'frozen') => {
    setVerifyingCode(code);
    try {
      const targetContractId =
        target === 'frozen' ? STELLAR_CONFIG.frozenSentinelContractId : STELLAR_CONFIG.contractId;
      const payload =
        code === 3
          ? {
              agent: STELLAR_CONFIG.accounts.agent,
              recipient: STELLAR_CONFIG.accounts.merchant,
              amountXlm: 5,
              memoText: 'proof-reverify-frozen-sentinel',
              targetContractId,
            }
          : code === 6
            ? {
                agent: STELLAR_CONFIG.accounts.agent,
                recipient: STELLAR_CONFIG.accounts.rogue,
                amountXlm: 5,
                memoText: 'proof-reverify-rogue-recipient',
                targetContractId,
              }
            : code === 8
              ? {
                  agent: STELLAR_CONFIG.accounts.agent,
                  recipient: STELLAR_CONFIG.accounts.merchant,
                  amountXlm: 18,
                  memoText: 'proof-reverify-exceeds-per-tx-cap',
                  targetContractId,
                }
              : {
                  agent: STELLAR_CONFIG.accounts.agent,
                  recipient: STELLAR_CONFIG.accounts.merchant,
                  amountXlm: 5,
                  memoText: STELLAR_CONFIG.paidInvoiceMemo,
                  targetContractId,
                };
      const res = await simulateAgentSpend(payload);
      setLiveChecks((prev) => ({ ...prev, [code]: res }));
    } finally {
      setVerifyingCode(null);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {/* 1. Deployment Metadata Header */}
      <section className="glass-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 rounded-md border border-[#10B981]/35 bg-[#10B981]/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#34D399]">
              <ShieldCheck className="h-3.5 w-3.5" />
              PROOF (#proof) · CONTRACT v{STELLAR_CONFIG.version}
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Stellar Testnet Deployment &amp; Verification
            </h1>
            <p className="max-w-3xl text-sm text-slate-400">
              Network: <span className="font-mono text-slate-300">{STELLAR_CONFIG.networkPassphrase}</span>.
              Inspect both v3 contracts (Primary + Frozen Sentinel), verify all 8 transactions
              directly against Horizon, or re-run any contract rejection live against Soroban RPC.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={STELLAR_CONFIG.stellarLabUrl}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 rounded-lg border border-[#1E293B] bg-[#060B16] px-3.5 py-2 font-mono text-xs font-semibold text-slate-200 transition hover:border-[#00E5C3]/50 hover:text-[#00E5C3]"
            >
              Stellar Lab <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <a
              href={STELLAR_CONFIG.stellarExpertContractUrl}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 rounded-lg border border-[#1E293B] bg-[#060B16] px-3.5 py-2 font-mono text-xs font-semibold text-slate-200 transition hover:border-[#00E5C3]/50 hover:text-[#00E5C3]"
            >
              Stellar Expert <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <button
              onClick={handleVerifyAllOnHorizon}
              disabled={verifyingHorizon}
              className="glow-cyan rounded-lg bg-[#00E5C3] px-3.5 py-2 font-mono text-xs font-bold text-[#050914] transition hover:bg-[#38F2D6] disabled:opacity-60"
            >
              {verifyingHorizon ? 'Checking Horizon…' : 'Verify Txs on Horizon'}
            </button>
            <button
              onClick={onRefreshRpc}
              disabled={isRefreshing}
              className="rounded-lg border border-[#1E293B] bg-[#060B16] px-3 py-2 font-mono text-xs text-slate-300 transition hover:border-[#00E5C3]/50 hover:text-[#00E5C3] disabled:opacity-60"
            >
              {isRefreshing ? 'Refreshing…' : 'Refresh RPC'}
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="recessed-panel p-3.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                Primary Contract (v3)
              </span>
              <button
                onClick={() => copyText('contract', STELLAR_CONFIG.contractId)}
                className="text-slate-400 hover:text-[#00E5C3]"
              >
                {copiedId === 'contract' ? (
                  <Check className="h-3.5 w-3.5 text-[#10B981]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
            <div className="mt-1.5 break-all font-mono text-xs text-[#00E5C3]">
              {STELLAR_CONFIG.contractId}
            </div>
          </div>

          <div className="recessed-panel p-3.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                Frozen Sentinel Contract (#3)
              </span>
              <button
                onClick={() => copyText('frozen', STELLAR_CONFIG.frozenSentinelContractId)}
                className="text-slate-400 hover:text-[#00E5C3]"
              >
                {copiedId === 'frozen' ? (
                  <Check className="h-3.5 w-3.5 text-[#10B981]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
            <div className="mt-1.5 break-all font-mono text-xs text-[#F87171]">
              {STELLAR_CONFIG.frozenSentinelContractId}
            </div>
          </div>

          <div className="recessed-panel p-3.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                WASM SHA-256 ({STELLAR_CONFIG.wasmBytes.toLocaleString()} bytes)
              </span>
              <button
                onClick={() => copyText('wasm', STELLAR_CONFIG.wasmHash)}
                className="text-slate-400 hover:text-[#00E5C3]"
              >
                {copiedId === 'wasm' ? (
                  <Check className="h-3.5 w-3.5 text-[#10B981]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
            <div className="mt-1.5 break-all font-mono text-xs text-[#FFB800]">
              {STELLAR_CONFIG.wasmHash}
            </div>
            <div className="mt-1 font-mono text-[10px] text-slate-500">
              RPC Ledger #{snapshot?.latestLedger ?? '—'} · ~30d TTL extended on-chain
            </div>
          </div>
        </div>
      </section>

      {/* 2. Testnet Transactions (Desktop Table + Mobile Cards) */}
      <section className="glass-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E293B] px-6 py-4">
          <div className="flex items-center gap-2">
            <FileCode2 className="h-4 w-4 text-[#00E5C3]" />
            <h2 className="font-display text-lg font-bold text-white">
              Testnet Transactions ({VERIFIED_TRANSACTIONS.length})
            </h2>
          </div>
          <span className="font-mono text-xs text-slate-400">
            Click &quot;Verify Txs on Horizon&quot; to check live status
          </span>
        </div>

        {/* Desktop Table */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-[#1E293B] bg-[#060B16] font-mono text-[11px] tracking-wider text-slate-400 uppercase">
                <th className="px-6 py-3">Step</th>
                <th className="px-6 py-3">Action</th>
                <th className="px-6 py-3">Hash</th>
                <th className="px-6 py-3">Horizon Check</th>
                <th className="px-6 py-3 text-right">Explorer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B] text-sm">
              {VERIFIED_TRANSACTIONS.map((tx, idx) => {
                const hc = horizonChecks[tx.txHash];
                return (
                  <tr key={tx.txHash} className="transition hover:bg-slate-800/30">
                    <td className="whitespace-nowrap px-6 py-3.5 font-mono text-xs font-semibold text-slate-300">
                      {String(idx + 1).padStart(2, '0')} · {tx.label}
                    </td>
                    <td className="px-6 py-3.5 text-xs text-slate-300">{tx.detail}</td>
                    <td className="whitespace-nowrap px-6 py-3.5 font-mono text-xs text-slate-400">
                      <button
                        onClick={() => copyText(tx.txHash, tx.txHash)}
                        className="inline-flex items-center gap-1.5 hover:text-white"
                        title={tx.txHash}
                      >
                        <span>{shortAddr(tx.txHash, 10, 8)}</span>
                        {copiedId === tx.txHash ? (
                          <Check className="h-3.5 w-3.5 text-[#10B981]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5 text-slate-500" />
                        )}
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-6 py-3.5">
                      {hc ? (
                        hc.successful ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 rounded bg-[#10B981]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#34D399]">
                              <CheckCircle2 className="h-3 w-3" /> VERIFIED · #{hc.ledger}
                            </span>
                            {hc.operationType && (
                              <div className="font-mono text-[10px] text-slate-400">
                                {hc.operationType}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="rounded bg-[#EF4444]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#F87171]">
                            FAILED ({hc.error ?? 'error'})
                          </span>
                        )
                      ) : (
                        <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                          RECORDED
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-6 py-3.5 text-right">
                      <a
                        href={tx.explorerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-[#00E5C3] hover:underline"
                      >
                        Explorer <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards */}
        <div className="divide-y divide-[#1E293B] md:hidden">
          {VERIFIED_TRANSACTIONS.map((tx, idx) => {
            const hc = horizonChecks[tx.txHash];
            return (
              <div key={tx.txHash} className="space-y-1.5 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-white">
                    {String(idx + 1).padStart(2, '0')} · {tx.label}
                  </span>
                  {hc?.successful ? (
                    <span className="rounded bg-[#10B981]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#34D399]">
                      #{hc.ledger}
                    </span>
                  ) : (
                    <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                      RECORDED
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400">{tx.detail}</p>
                <div className="flex items-center justify-between pt-1 font-mono text-[11px]">
                  <span className="text-slate-500">{shortAddr(tx.txHash, 10, 6)}</span>
                  <a
                    href={tx.explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#00E5C3]"
                  >
                    Explorer <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. Live Contract Rejections + What's Live vs. Simulated */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="glass-card p-6 lg:col-span-6">
          <div className="mb-4 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-[#EF4444]" />
            <h2 className="font-display text-lg font-bold text-white">
              On-Chain Contract Rejections (Time-Invariant)
            </h2>
          </div>

          <div className="space-y-4">
            {VERIFIED_REJECTIONS.map((rej) => {
              const live = liveChecks[rej.code];
              const isChecking = verifyingCode === rej.code;
              const matched = Boolean(live && !live.approved && live.contractErrorCode === rej.code);

              return (
                <div
                  key={rej.code}
                  className="rounded-lg border border-[#EF4444]/35 bg-[#EF4444]/[0.06] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded bg-[#EF4444]/20 px-2 py-0.5 font-mono text-xs font-bold text-[#FCA5A5]">
                      {rej.error}
                    </span>
                    <button
                      onClick={() => reVerifyRejection(rej.code, rej.target)}
                      disabled={isChecking}
                      className="flex items-center gap-1.5 rounded-md border border-[#00E5C3]/40 bg-[#00E5C3]/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#00E5C3] transition hover:bg-[#00E5C3]/20 disabled:opacity-60"
                    >
                      {isChecking ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Play className="h-3 w-3 fill-current" />
                      )}
                      Re-Verify on Testnet
                    </button>
                  </div>

                  <div className="mt-2 font-mono text-xs font-semibold text-white">
                    {rej.variant} — {rej.case}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">{rej.explanation}</p>

                  {live && (
                    <div className="mt-3 space-y-2">
                      {matched ? (
                        <div className="flex items-center justify-between rounded border border-[#10B981]/40 bg-[#10B981]/10 px-3 py-1.5 font-mono text-[11px] text-[#34D399]">
                          <span>
                            MATCHED: Error(Contract, #{live.contractErrorCode}) on Testnet
                          </span>
                          <span>
                            {live.latencyMs} ms · Ledger #{live.latestLedger}
                          </span>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between rounded border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-1.5 font-mono text-[11px] text-[#FCA5A5]">
                          <span>Unexpected RPC result ({live.contractErrorName ?? 'OK'})</span>
                          <span>Ledger #{live.latestLedger}</span>
                        </div>
                      )}
                      <JsonViewer data={live.rawRpcPayload} maxHeight="150px" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="glass-card p-6 lg:col-span-6">
          <div className="mb-4 flex items-center gap-2">
            <Database className="h-4 w-4 text-[#00E5C3]" />
            <h2 className="font-display text-lg font-bold text-white">
              What&apos;s Live vs. Simulated
            </h2>
          </div>
          <p className="mb-4 text-xs text-slate-400">
            Exact execution boundary for each layer of OrbitGuard v3.
          </p>

          <div className="space-y-3">
            {REAL_VS_SIMULATED_MATRIX.map((row) => {
              const badgeColor =
                row.mode === 'LIVE ON-CHAIN'
                  ? 'border-[#10B981]/40 bg-[#10B981]/15 text-[#34D399]'
                  : row.mode === 'LIVE RPC / HORIZON' || row.mode === 'LIVE SOROBAN SIMULATION'
                    ? 'border-[#00E5C3]/40 bg-[#00E5C3]/15 text-[#00E5C3]'
                    : 'border-[#FFB800]/40 bg-[#FFB800]/15 text-[#FFB800]';
              return (
                <div key={row.component} className="recessed-panel p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-display text-sm font-semibold text-white">
                      {row.component}
                    </span>
                    <span
                      className={`rounded border px-2 py-0.5 font-mono text-[10px] font-bold ${badgeColor}`}
                    >
                      {row.mode}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{row.detail}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
};
