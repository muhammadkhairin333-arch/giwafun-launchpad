import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Compass,
  ExternalLink,
  Flame,
  GraduationCap,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { BrandLogo } from './components/BrandLogo';
import { CreateTokenView } from './components/CreateTokenView';
import { DiscoverView } from './components/DiscoverView';
import { GraduationView } from './components/GraduationView';
import { TradeView } from './components/TradeView';
import { TransactionPreviewModal } from './components/TransactionPreviewModal';
import { WalkthroughView } from './components/WalkthroughView';
import { WalletModal } from './components/WalletModal';
import { GIWA_SEPOLIA_CHAIN_ID } from './config/ammora';
import { PROJECT_PREFERENCES } from './config/project';
import { useWallet } from './hooks/useWallet';
import { explorerTxUrl, formatTokenAmount, shortenAddress } from './lib/format';
import {
  discoverRecentLaunches,
  inspectCurveMarket,
  verifyAndLoadCatalog,
  type DiscoveredMarket,
  type ReconciledTxResult,
  type TransactionPreviewPlan,
  type VerifiedCatalogState,
} from './lib/launchpad';

type ActiveTab = 'discover' | 'create' | 'trade' | 'graduation' | 'guide';

export function App() {
  const wallet = useWallet();

  const [activeTab, setActiveTab] = useState<ActiveTab>('discover');
  const [catalog, setCatalog] = useState<VerifiedCatalogState | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [markets, setMarkets] = useState<DiscoveredMarket[]>([]);
  const [marketsLoading, setMarketsLoading] = useState(true);
  const [marketsBlock, setMarketsBlock] = useState<bigint | null>(null);
  const [marketsError, setMarketsError] = useState<string | null>(null);
  const [selectedMarket, setSelectedMarket] = useState<DiscoveredMarket | null>(null);

  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [previewPlan, setPreviewPlan] = useState<TransactionPreviewPlan | null>(null);
  const [recentReceipts, setRecentReceipts] = useState<ReconciledTxResult[]>([]);

  const loadCatalog = useCallback(async () => {
    setCatalogLoading(true);
    setCatalogError(null);
    try {
      const state = await verifyAndLoadCatalog();
      setCatalog(state);
    } catch (err) {
      setCatalogError(
        err instanceof Error ? err.message : 'Failed to verify GIWA Sepolia pinned catalog.'
      );
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  const loadMarkets = useCallback(async () => {
    setMarketsLoading(true);
    setMarketsError(null);
    try {
      const { blockNumber, markets: discovered } = await discoverRecentLaunches(12);
      setMarketsBlock(blockNumber);
      setMarkets((prev) => {
        // Merge newly discovered markets while preserving any user-loaded custom curves
        const map = new Map<string, DiscoveredMarket>();
        for (const m of discovered) map.set(m.curve.toLowerCase(), m);
        for (const m of prev) {
          const key = m.curve.toLowerCase();
          if (!map.has(key)) map.set(key, m);
        }
        return Array.from(map.values());
      });
      setSelectedMarket((current) => {
        if (!current) return discovered[0] ?? null;
        return (
          discovered.find((m) => m.curve.toLowerCase() === current.curve.toLowerCase()) ?? current
        );
      });
    } catch (err) {
      setMarketsError(
        err instanceof Error ? err.message : 'Failed to scan recent launches on GIWA Sepolia.'
      );
    } finally {
      setMarketsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const bootstrap = async () => {
      await loadCatalog();
      if (!cancelled) {
        await loadMarkets();
      }
    };
    const timer = window.setTimeout(() => {
      if (!cancelled) void bootstrap();
    }, 30);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [loadCatalog, loadMarkets]);

  const handleRefreshMarket = useCallback(async (market: DiscoveredMarket) => {
    const fresh = await inspectCurveMarket(
      market.curve,
      market.stackId,
      market.metadata.metadataURI,
      market.createdBlock
    );
    setMarkets((prev) => {
      const idx = prev.findIndex((m) => m.curve.toLowerCase() === fresh.curve.toLowerCase());
      if (idx === -1) return [fresh, ...prev];
      const next = [...prev];
      next[idx] = fresh;
      return next;
    });
    setSelectedMarket(fresh);
  }, []);

  const handleAddInspectedMarket = useCallback((market: DiscoveredMarket) => {
    setMarkets((prev) => {
      const filtered = prev.filter((m) => m.curve.toLowerCase() !== market.curve.toLowerCase());
      return [market, ...filtered];
    });
    setSelectedMarket(market);
  }, []);

  const handleTxSuccess = useCallback(
    async (result: ReconciledTxResult) => {
      setRecentReceipts((prev) => [result, ...prev].slice(0, 8));

      // If a new launch was created, inspect it immediately and select it for trading
      if (result.launchReceipt) {
        try {
          const newMarket = await inspectCurveMarket(
            result.launchReceipt.curve,
            'hardened',
            result.launchReceipt.metadataURI,
            result.launchReceipt.receiptBlockNumber
          );
          handleAddInspectedMarket(newMarket);
          setActiveTab('trade');
        } catch {
          void loadMarkets();
        }
        return;
      }

      // If swap or migration succeeded on the currently selected market, refresh its on-chain state
      if (selectedMarket && (result.swapReceipt || result.migrationReceipt)) {
        try {
          await handleRefreshMarket(selectedMarket);
        } catch {
          void loadMarkets();
        }
      }
    },
    [handleAddInspectedMarket, handleRefreshMarket, loadMarkets, selectedMarket]
  );

  return (
    <div className="app-shell">
      {/* Header */}
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand-block" onClick={() => setActiveTab('discover')} role="button" tabIndex={0}>
            <BrandLogo size={38} />
            <div>
              <div className="brand-name">{PROJECT_PREFERENCES.name}</div>
              <div className="brand-sub mono">
                Ammora SDK v{PROJECT_PREFERENCES.sdkVersion} · GIWA Sepolia ({GIWA_SEPOLIA_CHAIN_ID})
              </div>
            </div>
          </div>

          <nav className="main-nav" aria-label="Launchpad navigation">
            <button
              type="button"
              className={`nav-btn ${activeTab === 'discover' ? 'active' : ''}`}
              onClick={() => setActiveTab('discover')}
            >
              <Compass size={15} /> Discover
            </button>
            <button
              type="button"
              className={`nav-btn ${activeTab === 'create' ? 'active' : ''}`}
              onClick={() => setActiveTab('create')}
            >
              <Sparkles size={15} /> Create Token
            </button>
            <button
              type="button"
              className={`nav-btn ${activeTab === 'trade' ? 'active' : ''}`}
              onClick={() => setActiveTab('trade')}
            >
              <Flame size={15} /> Trade Curve
            </button>
            <button
              type="button"
              className={`nav-btn ${activeTab === 'graduation' ? 'active' : ''}`}
              onClick={() => setActiveTab('graduation')}
            >
              <GraduationCap size={15} /> Graduation
            </button>
            <button
              type="button"
              className={`nav-btn ${activeTab === 'guide' ? 'active' : ''}`}
              onClick={() => setActiveTab('guide')}
            >
              <BookOpen size={15} /> Walkthrough
            </button>
          </nav>

          <div className="header-right">
            <span
              className={`pill ${catalog?.runtimeVerified ? 'pill-emerald' : 'pill-muted'}`}
              title="Pinned SDK deployment runtime code-hash verification status"
            >
              <ShieldCheck size={13} />
              {catalog?.runtimeVerified
                ? `Verified #${catalog.blockNumber.toString()}`
                : catalogLoading
                  ? 'Verifying…'
                  : 'Unverified'}
            </span>

            {wallet.account ? (
              <button
                type="button"
                className={`btn btn-sm ${wallet.isCorrectChain ? 'btn-secondary' : 'btn-warning'}`}
                onClick={() => setWalletModalOpen(true)}
              >
                <Wallet size={14} />
                <span className="mono">{shortenAddress(wallet.account)}</span>
                <span className="wallet-bal-chip mono">
                  {formatTokenAmount(wallet.wethBalanceRaw, 18, 3)} WETH
                </span>
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setWalletModalOpen(true)}
              >
                <Wallet size={14} /> Connect Wallet
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="main-container">
        {wallet.account && !wallet.isCorrectChain && (
          <div className="alert alert-warning banner-alert">
            <AlertTriangle size={16} />
            <div style={{ flex: 1 }}>
              <strong>Wrong Network Connected (Chain ID {wallet.chainId ?? 'unknown'})</strong>
              <p>
                {PROJECT_PREFERENCES.name} operates on GIWA Sepolia (Chain ID {GIWA_SEPOLIA_CHAIN_ID}). Switch your
                wallet before confirming transactions.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void wallet.switchToGiwaSepolia()}
              disabled={wallet.isSwitchingChain}
            >
              {wallet.isSwitchingChain ? 'Switching…' : 'Switch to GIWA Sepolia'}
            </button>
          </div>
        )}

        {catalogError && (
          <div className="alert alert-danger banner-alert">
            <AlertTriangle size={16} />
            <div style={{ flex: 1 }}>
              <strong>Pinned Catalog Verification Error</strong>
              <p>{catalogError}</p>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void loadCatalog()}>
              Retry
            </button>
          </div>
        )}

        {recentReceipts.length > 0 && (
          <div className="receipt-strip">
            <CheckCircle2 size={15} className="text-emerald" />
            <span>
              <strong>Latest Reconciled Tx:</strong> {recentReceipts[0].summary}
            </span>
            <a
              href={explorerTxUrl(recentReceipts[0].txHash)}
              target="_blank"
              rel="noreferrer"
              className="inline-link mono"
            >
              {shortenAddress(recentReceipts[0].txHash, 6)} <ExternalLink size={12} />
            </a>
          </div>
        )}

        {activeTab === 'discover' && (
          <DiscoverView
            markets={markets}
            loading={marketsLoading}
            blockNumber={marketsBlock}
            error={marketsError}
            onRefresh={() => void loadMarkets()}
            onSelectTrade={(m) => {
              setSelectedMarket(m);
              setActiveTab('trade');
            }}
            onSelectGraduation={(m) => {
              setSelectedMarket(m);
              setActiveTab('graduation');
            }}
            onAddInspectedMarket={handleAddInspectedMarket}
            onNavigateCreate={() => setActiveTab('create')}
          />
        )}

        {activeTab === 'create' && (
          <CreateTokenView
            catalog={catalog}
            catalogLoading={catalogLoading}
            wallet={wallet}
            onOpenPreview={(plan) => setPreviewPlan(plan)}
          />
        )}

        {activeTab === 'trade' && (
          <TradeView
            markets={markets}
            selectedMarket={selectedMarket}
            wallet={wallet}
            onSelectMarket={setSelectedMarket}
            onRefreshMarket={handleRefreshMarket}
            onOpenPreview={(plan) => setPreviewPlan(plan)}
            onOpenWalletModal={() => setWalletModalOpen(true)}
            onNavigateGraduation={(m) => {
              setSelectedMarket(m);
              setActiveTab('graduation');
            }}
          />
        )}

        {activeTab === 'graduation' && (
          <GraduationView
            markets={markets}
            selectedMarket={selectedMarket}
            wallet={wallet}
            onSelectMarket={setSelectedMarket}
            onRefreshMarket={handleRefreshMarket}
            onOpenPreview={(plan) => setPreviewPlan(plan)}
            onNavigateTrade={(m) => {
              setSelectedMarket(m);
              setActiveTab('trade');
            }}
          />
        )}

        {activeTab === 'guide' && <WalkthroughView catalog={catalog} />}
      </main>

      <footer className="app-footer">
        <span>
          {PROJECT_PREFERENCES.name} · Powered by{' '}
          <code>@ammora-protocol/sdk@{PROJECT_PREFERENCES.sdkVersion}</code>
        </span>
        <span>GIWA Sepolia Testnet (91342) · All writes stay in preview until confirmed</span>
      </footer>

      {/* Modals */}
      <WalletModal
        open={walletModalOpen}
        wallet={wallet}
        onClose={() => setWalletModalOpen(false)}
        onOpenPreview={(plan) => setPreviewPlan(plan)}
      />

      <TransactionPreviewModal
        plan={previewPlan}
        wallet={wallet}
        onClose={() => setPreviewPlan(null)}
        onConnectWallet={() => setWalletModalOpen(true)}
        onSuccess={(result) => void handleTxSuccess(result)}
      />
    </div>
  );
}

export default App;
