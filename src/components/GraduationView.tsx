import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Eye,
  Flame,
  GraduationCap,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { zeroAddress } from 'viem';
import { type WalletState } from '../hooks/useWallet';
import {
  explorerAddressUrl,
  formatStatusLabel,
  formatTokenAmount,
  shortenAddress,
} from '../lib/format';
import {
  prepareMigratePreview,
  type DiscoveredMarket,
  type TransactionPreviewPlan,
} from '../lib/launchpad';

interface GraduationViewProps {
  readonly markets: DiscoveredMarket[];
  readonly selectedMarket: DiscoveredMarket | null;
  readonly wallet: WalletState;
  readonly onSelectMarket: (market: DiscoveredMarket) => void;
  readonly onRefreshMarket: (market: DiscoveredMarket) => Promise<void>;
  readonly onOpenPreview: (plan: TransactionPreviewPlan) => void;
  readonly onNavigateTrade: (market: DiscoveredMarket) => void;
}

export function GraduationView({
  markets,
  selectedMarket,
  wallet,
  onSelectMarket,
  onRefreshMarket,
  onOpenPreview,
  onNavigateTrade,
}: GraduationViewProps) {
  const [preparing, setPreparing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRefresh = async () => {
    if (!selectedMarket) return;
    setRefreshing(true);
    try {
      await onRefreshMarket(selectedMarket);
    } finally {
      setRefreshing(false);
    }
  };

  const handlePreviewMigration = async () => {
    if (!selectedMarket) return;
    setError(null);
    setPreparing(true);
    try {
      const plan = await prepareMigratePreview(selectedMarket, wallet.account);
      onOpenPreview(plan);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to prepare migration transaction.');
    } finally {
      setPreparing(false);
    }
  };

  if (!selectedMarket) {
    return (
      <div className="panel empty-box">
        <h3>No Market Selected</h3>
        <p>Select a token from Discover to inspect its graduation progress and migration state.</p>
      </div>
    );
  }

  const st = formatStatusLabel(selectedMarket.state.status);
  const progressPct = Math.min(100, selectedMarket.progress.progressBps / 100);
  const remainingQuote =
    selectedMarket.state.migrationQuoteThreshold > selectedMarket.state.quoteReserve
      ? selectedMarket.state.migrationQuoteThreshold - selectedMarket.state.quoteReserve
      : 0n;
  const hasCanonicalPool =
    selectedMarket.progress.canonicalPool.toLowerCase() !== zeroAddress.toLowerCase();
  const baseInventorySufficient =
    selectedMarket.state.migrationBaseThreshold === 0n
      ? selectedMarket.state.baseReserve > 0n
      : selectedMarket.state.baseReserve >= selectedMarket.state.migrationBaseThreshold;

  return (
    <div className="view-stack">
      {/* Market Picker + Lifecycle Header */}
      <div className="panel">
        <div className="market-selector-row">
          <label className="field" style={{ flex: 1 }}>
            <span>Inspect Graduation Lifecycle</span>
            <select
              className="input"
              value={selectedMarket.curve}
              onChange={(e) => {
                const found = markets.find((m) => m.curve === e.target.value);
                if (found) onSelectMarket(found);
              }}
            >
              {markets.map((m) => (
                <option key={m.curve} value={m.curve}>
                  {m.metadata.name} (${m.metadata.symbol}) ·{' '}
                  {(m.progress.progressBps / 100).toFixed(2)}% [
                  {formatStatusLabel(m.state.status).label}]
                </option>
              ))}
            </select>
          </label>
          <div className="btn-row" style={{ alignSelf: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void handleRefresh()}
              disabled={refreshing}
            >
              <RefreshCw size={14} className={refreshing ? 'spin' : ''} /> Re-read Chain State
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onNavigateTrade(selectedMarket)}
            >
              <Flame size={14} /> Open Trade
            </button>
          </div>
        </div>

        {/* 3-Stage Graduation Stepper */}
        <div className="grad-stepper">
          <div
            className={`grad-stage ${selectedMarket.state.status <= 1 ? 'active' : 'completed'}`}
          >
            <span className="grad-stage-num">1</span>
            <div>
              <strong>Bonding Curve Discovery</strong>
              <p>Traders buy &amp; sell WETH ↔ ${selectedMarket.metadata.symbol} on ALC V4.</p>
            </div>
          </div>
          <div
            className={`grad-stage ${
              selectedMarket.state.status === 2
                ? 'active'
                : selectedMarket.state.status === 3
                  ? 'completed'
                  : ''
            }`}
          >
            <span className="grad-stage-num">2</span>
            <div>
              <strong>Ready to Migrate (Status 2)</strong>
              <p>Target net quote reserve reached; permissionless migrate() unlocked.</p>
            </div>
          </div>
          <div className={`grad-stage ${selectedMarket.state.status === 3 ? 'completed' : ''}`}>
            <span className="grad-stage-num">3</span>
            <div>
              <strong>Graduated Pool Live (Status 3)</strong>
              <p>Liquidity seeded into canonical {selectedMarket.migrationMode === 1 ? 'Compounding' : 'Concentrated'} pool.</p>
            </div>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="grad-progress-hero">
          <div className="progress-labels">
            <div>
              <strong>
                {selectedMarket.metadata.name} (${selectedMarket.metadata.symbol})
              </strong>{' '}
              <span className={`status-badge status-${st.tone}`}>{st.label}</span>
            </div>
            <strong className="mono">{progressPct.toFixed(2)}% of Target</strong>
          </div>
          <div className="progress-track lg">
            <div
              className={`progress-fill progress-${st.tone}`}
              style={{ width: `${Math.max(progressPct, progressPct > 0 ? 2 : 0)}%` }}
            />
          </div>
          <div className="progress-labels mono muted-sm">
            <span>
              Current Net Quote Reserve:{' '}
              {formatTokenAmount(selectedMarket.state.quoteReserve, 18, 6)} WETH
            </span>
            <span>
              Remaining: {formatTokenAmount(remainingQuote, 18, 6)} WETH / Target:{' '}
              {formatTokenAmount(selectedMarket.state.migrationQuoteThreshold, 18, 4)} WETH
            </span>
          </div>
        </div>
      </div>

      {/* Quarantined or Shortfall Alerts */}
      {selectedMarket.isQuarantined && (
        <div className="alert alert-danger">
          <ShieldAlert size={18} />
          <div>
            <strong>Quarantined Legacy Config #6 Detected</strong>
            <p>
              This curve was launched under quarantined Registry Config #6
              (`0x604890…e667`), which can exhaust base tokens before satisfying destination pool
              inventory. Migration is disabled here; review Ammora&apos;s graduation-safety incident
              guidance before attempting any operator action.
            </p>
          </div>
        </div>
      )}

      {selectedMarket.migrationReserveShortfall && !selectedMarket.isQuarantined && (
        <div className="alert alert-danger">
          <AlertTriangle size={18} />
          <div>
            <strong>Migration Base Reserve Shortfall</strong>
            <p>
              On-chain `baseReserve` is below `migrationBaseThreshold`. Migration simulation will
              revert with `MigrationNotReady`. Do not resend migration transactions.
            </p>
          </div>
        </div>
      )}

      {/* Details Grid */}
      <div className="two-col-layout equal">
        <div className="panel view-stack">
          <h3>Reserve &amp; Inventory Readiness (Block #{selectedMarket.progress.asOfBlock.toString()})</h3>
          <div className="kv-grid">
            <div className="kv-row">
              <span className="kv-label">Net Quote Reserve</span>
              <span className="kv-value mono">
                {formatTokenAmount(selectedMarket.state.quoteReserve, 18, 6)} WETH
              </span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Quote Migration Threshold</span>
              <span className="kv-value mono">
                {formatTokenAmount(selectedMarket.state.migrationQuoteThreshold, 18, 6)} WETH
              </span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Base Reserve on Curve</span>
              <span className="kv-value mono">
                {formatTokenAmount(
                  selectedMarket.state.baseReserve,
                  selectedMarket.metadata.decimals,
                  2
                )}{' '}
                {selectedMarket.metadata.symbol}
              </span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Base Migration Threshold</span>
              <span className="kv-value mono">
                {formatTokenAmount(
                  selectedMarket.state.migrationBaseThreshold,
                  selectedMarket.metadata.decimals,
                  2
                )}{' '}
                {selectedMarket.metadata.symbol}
              </span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Inventory Check</span>
              <span className={`kv-value ${baseInventorySufficient ? 'text-emerald' : 'text-danger'}`}>
                {baseInventorySufficient ? 'Passed (Sufficient Base Reserve)' : 'Shortfall Detected'}
              </span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Claimable Quote Surplus</span>
              <span className="kv-value mono">
                {formatTokenAmount(selectedMarket.surplusRaw, 18, 6)} WETH
              </span>
            </div>
            <div className="kv-row">
              <span className="kv-label">
                Est. Liquidity Migration Fee ({selectedMarket.fees.liquidityMigrationFeePercent}%)
              </span>
              <span className="kv-value mono">
                {formatTokenAmount(selectedMarket.migrationFeePreview.protocolFee, 18, 6)} WETH
              </span>
            </div>
          </div>
        </div>

        <div className="panel view-stack">
          <h3>Destination Pool &amp; Migration Action</h3>
          <div className="kv-grid">
            <div className="kv-row">
              <span className="kv-label">Destination Pool Model</span>
              <span className="kv-value">
                {selectedMarket.migrationMode === 1
                  ? 'Compounding V4 (Mode 1)'
                  : 'Concentrated V4 (Mode 0)'}
              </span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Post-Graduation Swap Fee</span>
              <span className="kv-value mono">{selectedMarket.fees.postMigrationFeePercent}%</span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Graduation Adapter</span>
              <a
                href={explorerAddressUrl(selectedMarket.state.graduationAdapter)}
                target="_blank"
                rel="noreferrer"
                className="kv-value inline-link mono"
              >
                {shortenAddress(selectedMarket.state.graduationAdapter, 6)} <ExternalLink size={12} />
              </a>
            </div>
            <div className="kv-row">
              <span className="kv-label">FeeVault</span>
              <a
                href={explorerAddressUrl(selectedMarket.state.feeVault)}
                target="_blank"
                rel="noreferrer"
                className="kv-value inline-link mono"
              >
                {shortenAddress(selectedMarket.state.feeVault, 6)} <ExternalLink size={12} />
              </a>
            </div>
            <div className="kv-row">
              <span className="kv-label">Canonical Pool</span>
              {hasCanonicalPool ? (
                <a
                  href={explorerAddressUrl(selectedMarket.progress.canonicalPool)}
                  target="_blank"
                  rel="noreferrer"
                  className="kv-value inline-link mono text-emerald"
                >
                  {shortenAddress(selectedMarket.progress.canonicalPool, 6)}{' '}
                  <ExternalLink size={12} />
                </a>
              ) : (
                <span className="kv-value muted-sm">Not deployed yet (awaiting migration)</span>
              )}
            </div>
          </div>

          {error && (
            <div className="alert alert-danger">
              <AlertTriangle size={15} />
              <p>{error}</p>
            </div>
          )}

          {selectedMarket.state.status === 3 && hasCanonicalPool ? (
            <div className="alert alert-success">
              <CheckCircle2 size={18} />
              <div>
                <strong>Graduated to Canonical Pool</strong>
                <p>
                  This launch has completed migration. Liquidity is live on{' '}
                  <a
                    href={explorerAddressUrl(selectedMarket.progress.canonicalPool)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-link mono"
                  >
                    {shortenAddress(selectedMarket.progress.canonicalPool, 8)}{' '}
                    <ExternalLink size={12} />
                  </a>
                  .
                </p>
              </div>
            </div>
          ) : selectedMarket.state.status === 2 ? (
            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={() => void handlePreviewMigration()}
              disabled={
                preparing || selectedMarket.isQuarantined || selectedMarket.migrationReserveShortfall
              }
            >
              <Eye size={16} />
              {preparing
                ? 'Building Migration Plan…'
                : 'Preview Permissionless Migration Transaction'}
            </button>
          ) : (
            <div className="alert alert-info">
              <GraduationCap size={18} />
              <div>
                <strong>Still on Bonding Curve</strong>
                <p>
                  Raise {formatTokenAmount(remainingQuote, 18, 4)} more WETH in net curve reserves
                  to reach `ReadyToMigrate` (status 2) and unlock permissionless migration.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
