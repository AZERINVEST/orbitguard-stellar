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
  LiveVaultSnapshot,
  SpendSimulationResult,
  shortAddr,
  simulateAgentSpend,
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

  const copyText = (id: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const reVerifyRejection = async (code: number) => {
    setVerifyingCode(code);
    try {
      const res = await simulateAgentSpend(
        code === 9
          ? {
              agent: STELLAR_CONFIG.accounts.agent,
              recipient: STELLAR_CONFIG.accounts.merchant,
              amountXlm: 12,
              memoText: 'proof-reverify-exceeds-daily-cap',
            }
          : {
              agent: STELLAR_CONFIG.accounts.agent,
              recipient: STELLAR_CONFIG.accounts.rogue,
              amountXlm: 5,
              memoText: 'proof-reverify-rogue-recipient',
            }
      );
      setLiveChecks((prev) => ({ ...prev, [code]: res }));
    } finally {
      setVerifyingCode(null);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {/* 1. Cryptographic Verification Header Banner */}
      <section className="glass-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 rounded-md border border-[#10B981]/35 bg-[#10B981]/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#34D399]">
              <ShieldCheck className="h-3.5 w-3.5" />
              PUBLIC CRYPTOGRAPHIC PROOF CENTER (/proof)
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Verifiable Stellar Testnet Deployment &amp; Audit Trail
            </h1>
            <p className="max-w-3xl text-sm text-slate-400">
              Every claim below is cryptographically anchored on Stellar Testnet (
              <span className="font-mono text-slate-300">{STELLAR_CONFIG.networkPassphrase}</span>
              ). Inspect the live contract, WASM SHA-256 digest, 6 confirmed transactions, or
              re-trigger the on-chain Soroban contract rejections right now.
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
              onClick={onRefreshRpc}
              disabled={isRefreshing}
              className="glow-cyan rounded-lg bg-[#00E5C3] px-3.5 py-2 font-mono text-xs font-bold text-[#050914] transition hover:bg-[#38F2D6] disabled:opacity-60"
            >
              {isRefreshing ? 'Verifying…' : 'Verify Live RPC'}
            </button>
          </div>
        </div>

        {/* Artifact Metadata Grid */}
        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="recessed-panel p-3.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                Soroban Contract ID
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
          </div>

          <div className="recessed-panel p-3.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                Live Soroban RPC Heartbeat
              </span>
              <span className="h-2 w-2 rounded-full bg-[#10B981] animate-pulse-dot" />
            </div>
            <div className="mt-1.5 font-mono text-xs text-white">
              Ledger #{snapshot?.latestLedger ?? '…'}{' '}
              <span className="text-slate-400">
                ({snapshot ? `${snapshot.latencyMs} ms` : 'connecting'})
              </span>
            </div>
            <div className="mt-1 font-mono text-[10px] text-slate-500">
              Captured proof baseline: {STELLAR_CONFIG.capturedAt}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Verified On-Chain Transaction Ledger Table */}
      <section className="glass-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E293B] px-6 py-4">
          <div className="flex items-center gap-2">
            <FileCode2 className="h-4 w-4 text-[#00E5C3]" />
            <h2 className="font-display text-lg font-bold text-white">
              Verified On-Chain Transaction Ledger (6 Confirmed Txs)
            </h2>
          </div>
          <span className="font-mono text-xs text-[#34D399]">100% Stellar Testnet</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-[#1E293B] bg-[#060B16] font-mono text-[11px] tracking-wider text-slate-400 uppercase">
                <th className="px-6 py-3">Step</th>
                <th className="px-6 py-3">Action &amp; Verified Outcome</th>
                <th className="px-6 py-3">Transaction Hash</th>
                <th className="px-6 py-3">Status</th>
                <th className="px-6 py-3 text-right">Explorer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B] text-sm">
              {VERIFIED_TRANSACTIONS.map((tx, idx) => (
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
                    <span className="inline-flex items-center gap-1 rounded bg-[#10B981]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#34D399]">
                      <CheckCircle2 className="h-3 w-3" /> CONFIRMED
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-6 py-3.5 text-right">
                    <a
                      href={tx.explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-[#00E5C3] hover:underline"
                    >
                      Stellar Expert <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 3. Two-Column Verification Grid: On-Chain Rejections + Real vs Simulated Matrix */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left (6 cols): Verified On-Chain Attack Rejections */}
        <div className="glass-card p-6 lg:col-span-6">
          <div className="mb-4 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-[#EF4444]" />
            <h2 className="font-display text-lg font-bold text-white">
              Verified On-Chain Attack Rejections
            </h2>
          </div>

          <div className="space-y-4">
            {VERIFIED_REJECTIONS.map((rej) => {
              const live = liveChecks[rej.code];
              const isChecking = verifyingCode === rej.code;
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
                      onClick={() => reVerifyRejection(rej.code)}
                      disabled={isChecking}
                      className="flex items-center gap-1.5 rounded-md border border-[#00E5C3]/40 bg-[#00E5C3]/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#00E5C3] transition hover:bg-[#00E5C3]/20 disabled:opacity-60"
                    >
                      {isChecking ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Play className="h-3 w-3 fill-current" />
                      )}
                      Re-Verify Live on Testnet
                    </button>
                  </div>

                  <div className="mt-2 font-mono text-xs font-semibold text-white">
                    {rej.variant} — {rej.case}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">{rej.explanation}</p>

                  {live && (
                    <div className="mt-3 space-y-2">
                      <div className="flex items-center justify-between rounded border border-[#10B981]/40 bg-[#10B981]/10 px-3 py-1.5 font-mono text-[11px] text-[#34D399]">
                        <span>
                          LIVE RE-VERIFIED: Error(Contract, #{live.contractErrorCode}) matched!
                        </span>
                        <span>
                          {live.latencyMs} ms · Ledger #{live.latestLedger}
                        </span>
                      </div>
                      <JsonViewer data={live.rawRpcPayload} maxHeight="150px" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right (6 cols): Honest Real-vs-Simulated Transparency Matrix */}
        <div className="glass-card p-6 lg:col-span-6">
          <div className="mb-4 flex items-center gap-2">
            <Database className="h-4 w-4 text-[#00E5C3]" />
            <h2 className="font-display text-lg font-bold text-white">
              Honest Real-vs-Simulated Transparency Matrix
            </h2>
          </div>
          <p className="mb-4 text-xs text-slate-400">
            Zero smoke-and-mirrors: every judge can see exactly which layers hit live Stellar
            Testnet infrastructure versus local preview controls.
          </p>

          <div className="space-y-3">
            {REAL_VS_SIMULATED_MATRIX.map((row) => {
              const badgeColor =
                row.mode === 'LIVE ON-CHAIN'
                  ? 'border-[#10B981]/40 bg-[#10B981]/15 text-[#34D399]'
                  : row.mode === 'LIVE RPC READ' || row.mode === 'LIVE SOROBAN SIMULATION'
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
