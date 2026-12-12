import React, { useCallback, useEffect, useState } from 'react';
import { TopNav, AppTab } from './components/TopNav';
import { VaultDashboard } from './components/VaultDashboard';
import { ProofCenter } from './components/ProofCenter';
import { fetchLiveVaultSnapshot, LiveVaultSnapshot } from './lib/stellar';
import { STELLAR_CONFIG } from './data/proof';

declare global {
  interface Window {
    freighterApi?: {
      isConnected?: () => Promise<boolean | { isConnected: boolean }>;
      requestAccess?: () => Promise<string | { address: string; error?: string }>;
      getAddress?: () => Promise<{ address: string; error?: string }>;
    };
  }
}

function getInitialTabFromLocation(): { tab: AppTab; autoDemo: boolean } {
  const hash = window.location.hash.toLowerCase();
  const path = window.location.pathname.toLowerCase();
  if (hash.includes('proof') || path.endsWith('/proof')) {
    return { tab: 'proof', autoDemo: false };
  }
  if (hash.includes('demo')) {
    return { tab: 'vault', autoDemo: true };
  }
  return { tab: 'vault', autoDemo: false };
}

export function App() {
  const initial = getInitialTabFromLocation();
  const [activeTab, setActiveTab] = useState<AppTab>(initial.tab);
  const [demoTriggerCount, setDemoTriggerCount] = useState<number>(initial.autoDemo ? 1 : 0);

  const [snapshot, setSnapshot] = useState<LiveVaultSnapshot | null>(null);
  const [loadingSnapshot, setLoadingSnapshot] = useState<boolean>(true);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);

  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [walletStatus, setWalletStatus] = useState<string | null>(null);

  const loadSnapshot = useCallback(async () => {
    setLoadingSnapshot(true);
    setSnapshotError(null);
    try {
      const data = await fetchLiveVaultSnapshot();
      setSnapshot(data);
    } catch (err) {
      setSnapshotError(err instanceof Error ? err.message : 'Failed to query Soroban Testnet RPC');
    } finally {
      setLoadingSnapshot(false);
    }
  }, []);

  useEffect(() => {
    loadSnapshot();
  }, [loadSnapshot]);

  useEffect(() => {
    const onHashChange = () => {
      const parsed = getInitialTabFromLocation();
      setActiveTab(parsed.tab);
      if (parsed.autoDemo) {
        setDemoTriggerCount((c) => c + 1);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const handleSelectTab = (tab: AppTab) => {
    setActiveTab(tab);
    window.history.replaceState(null, '', tab === 'proof' ? '#proof' : '#vault');
  };

  const handleTriggerOneClickDemo = () => {
    setActiveTab('vault');
    window.history.replaceState(null, '', '#DEMO');
    setDemoTriggerCount((c) => c + 1);
  };

  const handleConnectWallet = async () => {
    const api = window.freighterApi;
    if (!api) {
      setWalletStatus(
        'Freighter extension not detected. You can still run 100% live Soroban RPC simulations without a wallet.'
      );
      return;
    }
    try {
      const res = api.requestAccess ? await api.requestAccess() : await api.getAddress?.();
      const addr = typeof res === 'string' ? res : res?.address;
      if (addr) {
        setWalletAddress(addr);
        const role =
          addr === STELLAR_CONFIG.accounts.owner
            ? 'Vault Owner'
            : addr === STELLAR_CONFIG.accounts.agent
              ? 'Delegated Agent'
              : 'Observer';
        setWalletStatus(`Connected Freighter (${role}): ${addr}`);
      } else {
        setWalletStatus('Freighter connection cancelled.');
      }
    } catch (err) {
      setWalletStatus(err instanceof Error ? err.message : 'Freighter connection failed');
    }
  };

  return (
    <div className="flex min-h-screen flex-col">
      <TopNav
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onTriggerOneClickDemo={handleTriggerOneClickDemo}
        onRefreshRpc={loadSnapshot}
        isRefreshing={loadingSnapshot}
        walletAddress={walletAddress}
        walletStatus={walletStatus}
        onConnectWallet={handleConnectWallet}
      />

      {walletStatus && (
        <div className="border-b border-[#1E293B] bg-[#0B1222]/90 px-4 py-2 text-center font-mono text-xs text-[#00E5C3]">
          {walletStatus}
        </div>
      )}

      <main className="flex-1">
        {activeTab === 'proof' ? (
          <ProofCenter
            snapshot={snapshot}
            onRefreshRpc={loadSnapshot}
            isRefreshing={loadingSnapshot}
          />
        ) : (
          <VaultDashboard
            snapshot={snapshot}
            loadingSnapshot={loadingSnapshot}
            snapshotError={snapshotError}
            demoTriggerCount={demoTriggerCount}
            onOpenProof={() => handleSelectTab('proof')}
          />
        )}
      </main>

      <footer className="mt-10 border-t border-[#1E293B] bg-[#050914]/90 py-5">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 font-mono text-[11px] text-slate-500 sm:px-6 lg:px-8">
          <div>
            OrbitGuard v2 · Stellar Hacks: Full Orbit · Soroban Contract{' '}
            <a
              href={STELLAR_CONFIG.stellarExpertContractUrl}
              target="_blank"
              rel="noreferrer"
              className="text-slate-300 hover:text-[#00E5C3]"
            >
              {STELLAR_CONFIG.contractId}
            </a>
          </div>
          <div className="flex items-center gap-4">
            <button onClick={() => handleSelectTab('proof')} className="hover:text-[#00E5C3]">
              /proof
            </button>
            <button onClick={handleTriggerOneClickDemo} className="hover:text-[#00E5C3]">
              #DEMO
            </button>
            <a
              href={STELLAR_CONFIG.stellarLabUrl}
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#00E5C3]"
            >
              Stellar Lab ↗
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
