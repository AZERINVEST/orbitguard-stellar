import React, { useState } from 'react';
import { Shield, Copy, Check, Zap, Wallet, RefreshCw, Code2 } from 'lucide-react';
import { STELLAR_CONFIG } from '../data/proof';
import { shortAddr } from '../lib/stellar';

export type AppTab = 'vault' | 'proof';

interface TopNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onTriggerOneClickDemo: () => void;
  onRefreshRpc: () => void;
  isRefreshing: boolean;
  walletAddress: string | null;
  walletStatus: string | null;
  onConnectWallet: () => void;
}

export const TopNav: React.FC<TopNavProps> = ({
  activeTab,
  onSelectTab,
  onTriggerOneClickDemo,
  onRefreshRpc,
  isRefreshing,
  walletAddress,
  walletStatus,
  onConnectWallet,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopyContract = () => {
    navigator.clipboard.writeText(STELLAR_CONFIG.contractId);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[#1E293B] bg-[#050914]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <button
            onClick={() => onSelectTab('vault')}
            className="flex items-center gap-2.5 text-left focus:outline-none"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#00E5C3]/40 bg-[#00E5C3]/10 text-[#00E5C3]">
              <Shield className="h-5 w-5" />
            </div>
            <div className="font-display text-lg font-bold tracking-tight text-white">
              OrbitGuard
            </div>
          </button>

          <div className="hidden items-center gap-2 rounded-md border border-[#10B981]/30 bg-[#10B981]/10 px-2.5 py-1 font-mono text-[11px] font-medium tracking-wider text-[#34D399] xl:flex">
            <span className="h-2 w-2 rounded-full bg-[#10B981] animate-pulse-dot" />
            TESTNET · SOROBAN v3
          </div>
        </div>

        <nav className="flex items-center gap-1 rounded-lg border border-[#1E293B] bg-[#0B1222]/90 p-1">
          {(
            [
              { id: 'vault', label: 'Vault & Simulator' },
              { id: 'proof', label: 'Proof (#proof)' },
            ] as const
          ).map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-all sm:text-sm ${
                  isActive
                    ? 'bg-[#00E5C3]/15 text-[#00E5C3] ring-1 ring-[#00E5C3]/40'
                    : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <button
            onClick={handleCopyContract}
            title={`Copy v3 Contract ID: ${STELLAR_CONFIG.contractId}`}
            className="hidden items-center gap-1.5 rounded-lg border border-[#1E293B] bg-[#0B1222] px-2.5 py-1.5 font-mono text-xs text-slate-300 transition hover:border-[#334155] hover:text-white xl:flex"
          >
            <span>{shortAddr(STELLAR_CONFIG.contractId, 5, 4)}</span>
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[#10B981]" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-slate-400" />
            )}
          </button>

          <a
            href={STELLAR_CONFIG.githubUrl}
            target="_blank"
            rel="noreferrer"
            title="View OrbitGuard source on GitHub"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#1E293B] bg-[#0B1222] text-slate-300 transition hover:border-[#00E5C3]/50 hover:text-[#00E5C3]"
          >
            <Code2 className="h-4 w-4" />
          </a>

          <button
            onClick={onRefreshRpc}
            disabled={isRefreshing}
            title="Refresh live Stellar Testnet RPC state"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#1E293B] bg-[#0B1222] text-slate-300 transition hover:border-[#00E5C3]/50 hover:text-[#00E5C3] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          </button>

          <button
            onClick={onTriggerOneClickDemo}
            className="flex items-center gap-1.5 rounded-lg border border-[#00E5C3]/50 bg-[#00E5C3]/10 px-3 py-1.5 text-xs font-semibold text-[#00E5C3] transition hover:bg-[#00E5C3]/20"
          >
            <Zap className="h-3.5 w-3.5" />
            Run #DEMO
          </button>

          <button
            onClick={onConnectWallet}
            title={walletStatus ?? 'Connect Freighter Stellar Wallet'}
            className="glow-cyan flex items-center gap-1.5 rounded-lg bg-[#00E5C3] px-3.5 py-1.5 text-xs font-bold text-[#050914] transition hover:bg-[#38F2D6]"
          >
            <Wallet className="h-3.5 w-3.5" />
            {walletAddress ? shortAddr(walletAddress, 4, 4) : 'Connect Freighter'}
          </button>
        </div>
      </div>
    </header>
  );
};
