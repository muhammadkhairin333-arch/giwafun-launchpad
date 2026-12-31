import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Flame,
  GraduationCap,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import { isAddress, type Address } from 'viem';
import { PROJECT_PREFERENCES } from '../config/project';
import { formatStatusLabel, formatTokenAmount, shortenAddress } from '../lib/format';
import { inspectCurveMarket, type DiscoveredMarket } from '../lib/launchpad';

interface DiscoverViewProps {
  readonly markets: DiscoveredMarket[];
  readonly loading: boolean;
  readonly blockNumber: bigint | null;
  readonly error: string | null;
  readonly onRefresh: () => void;
  readonly onSelectTrade: (market: DiscoveredMarket) => void;
  readonly onSelectGraduation: (market: DiscoveredMarket) => void;
  readonly onAddInspectedMarket: (market: DiscoveredMarket) => void;
  readonly onNavigateCreate: () => void;
}

type PhaseFilter = 'all' | 'active' | 'ready' | 'migrated';

export function DiscoverView({
  markets,
  loading,
  blockNumber,
  error,
  onRefresh,
  onSelectTrade,
  onSelectGraduation,
  onAddInspectedMarket,
  onNavigateCreate,
}: DiscoverViewProps) {
  const [search, setSearch] = useState('');
  const [phaseFilter, setPhaseFilter] = useState<PhaseFilter>('all');
  const [customCurveInput, setCustomCurveInput] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return markets.filter((m) => {
      if (phaseFilter === 'active' && m.state.status !== 0 && m.state.status !== 1) return false;
      if (phaseFilter === 'ready' && m.state.status !== 2) return false;
      if (phaseFilter === 'migrated' && m.state.status !== 3) return false;
      if (!q) return true;
      return (
        m.metadata.name.toLowerCase().includes(q) ||
        m.metadata.symbol.toLowerCase().includes(q) ||
        m.token.toLowerCase().includes(q) ||
        m.curve.toLowerCase().includes(q)
      );
    });
  }, [markets, search, phaseFilter]);

  const counts = useMemo(() => {
    let active = 0;
    let ready = 0;
    let migrated = 0;
    for (const m of markets) {
      if (m.state.status === 2) ready++;
      else if (m.state.status === 3) migrated++;
      else active++;
    }
    return { total: markets.length, active, ready, migrated };
  }, [markets]);

  const handleLookupCurve = async () => {
    setLookupError(null);
    const addr = customCurveInput.trim();
    if (!isAddress(addr)) {
      setLookupError('Enter a valid 0x curve address on GIWA Sepolia (91342).');
      return;
    }
    setLookupLoading(true);
    try {
      const inspected = await inspectCurveMarket(addr as Address);
      onAddInspectedMarket(inspected);
      setCustomCurveInput('');
      onSelectTrade(inspected);
    } catch (err) {
      setLookupError(
        err instanceof Error
          ? err.message
          : 'Could not authenticate curve against GIWA Sepolia pinned factories.'
      );
    } finally {
      setLookupLoading(false);
    }
  };

  return (
    <div className="view-stack">
      {/* Compact Stats Strip */}
      <div className="stats-strip">
        <div className="stat-card">
          <span className="stat-label">Live Discovered Markets</span>
          <strong className="stat-value mono">{counts.total}</strong>
          <span className="stat-sub">
            {blockNumber ? `Block #${blockNumber.toString()}` : 'Syncing GIWA Sepolia…'}
          </span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Active Bonding Curves</span>
          <strong className="stat-value mono text-emerald">{counts.active}</strong>
          <span className="stat-sub">Open for WETH buys &amp; sells</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Ready to Migrate</span>
          <strong className="stat-value mono text-amber">{counts.ready}</strong>
          <span className="stat-sub">Awaiting permissionless migrate()</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Graduated Pools</span>
          <strong className="stat-value mono text-cyan">{counts.migrated}</strong>
          <span className="stat-sub">Canonical V4 pool live</span>
        </div>
      </div>

      {/* Custom Curve Lookup + Toolbar */}
      <div className="panel">
        <div className="toolbar">
          <div className="search-box">
            <Search size={16} />
            <input
              type="search"
              placeholder="Filter markets by name, symbol, token, or curve address…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="filter-tabs" role="tablist" aria-label="Market phase filters">
            {(
              [
                ['all', `All (${counts.total})`],
                ['active', `Active (${counts.active})`],
                ['ready', `Ready (${counts.ready})`],
                ['migrated', `Graduated (${counts.migrated})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={phaseFilter === id}
                className={`filter-tab ${phaseFilter === id ? 'active' : ''}`}
                onClick={() => setPhaseFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="btn-row">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onRefresh}
              disabled={loading}
            >
              <RefreshCw size={14} className={loading ? 'spin' : ''} /> Refresh
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={onNavigateCreate}>
              <Sparkles size={14} /> Launch Token
            </button>
          </div>
        </div>

        <div className="lookup-bar">
          <input
            type="text"
            className="input mono"
            placeholder="Inspect any GIWA Sepolia V4 bonding curve address (0x…)"
            value={customCurveInput}
            onChange={(e) => setCustomCurveInput(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void handleLookupCurve()}
            disabled={lookupLoading}
          >
            {lookupLoading ? 'Verifying…' : 'Load Curve'}
          </button>
        </div>
        {lookupError && <p className="field-error">{lookupError}</p>}
      </div>

      {error && (
        <div className="alert alert-danger">
          <AlertTriangle size={16} />
          <div>
            <strong>RPC Discovery Notice</strong>
            <p>{error}</p>
          </div>
        </div>
      )}

      {/* Market Cards */}
      {loading && markets.length === 0 ? (
        <div className="empty-box">
          <p>Scanning live GIWA Sepolia LaunchCreated events via pinned SDK 0.4.4 factories…</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty-box">
          <p>
            No matching launches found in the recent 8,000-block window. Paste any V4 curve address
            above to inspect it directly, or launch a new token on {PROJECT_PREFERENCES.name}!
          </p>
        </div>
      ) : (
        <div className="market-grid">
          {filtered.map((m) => {
            const st = formatStatusLabel(m.state.status);
            const pct = Math.min(100, m.progress.progressBps / 100);
            return (
              <article className="market-card" key={m.curve}>
                <div className="market-card-head">
                  <div className="token-avatar">
                    {m.metadata.image ? (
                      <img src={m.metadata.image} alt={m.metadata.symbol} />
                    ) : (
                      <span>{m.metadata.symbol.slice(0, 3).toUpperCase()}</span>
                    )}
                  </div>
                  <div className="market-title-col">
                    <div className="market-name-row">
                      <h3>{m.metadata.name}</h3>
                      <span className="ticker">${m.metadata.symbol}</span>
                    </div>
                    <div className="market-meta-line mono">
                      Curve {shortenAddress(m.curve)} · Config #{m.configId.toString()}
                    </div>
                  </div>
                  <span className={`status-badge status-${st.tone}`}>{st.label}</span>
                </div>

                {m.metadata.description && (
                  <p className="market-desc">{m.metadata.description}</p>
                )}

                {m.isQuarantined && (
                  <div className="mini-warning">
                    <AlertTriangle size={13} /> Quarantined legacy Config #6 — migration blocked
                  </div>
                )}

                <div className="market-metrics">
                  <div>
                    <span className="kv-label">Quote Reserve</span>
                    <strong className="mono">
                      {formatTokenAmount(m.state.quoteReserve, 18, 4)} WETH
                    </strong>
                  </div>
                  <div>
                    <span className="kv-label">Graduation Target</span>
                    <strong className="mono">
                      {formatTokenAmount(m.state.migrationQuoteThreshold, 18, 4)} WETH
                    </strong>
                  </div>
                  <div>
                    <span className="kv-label">Curve Fee</span>
                    <strong className="mono">{m.fees.totalTradeFeePercent}%</strong>
                  </div>
                </div>

                <div className="progress-block">
                  <div className="progress-labels">
                    <span>Graduation Progress</span>
                    <span className="mono">{pct.toFixed(2)}%</span>
                  </div>
                  <div className="progress-track">
                    <div
                      className={`progress-fill progress-${st.tone}`}
                      style={{ width: `${Math.max(pct, pct > 0 ? 2 : 0)}%` }}
                    />
                  </div>
                </div>

                <div className="market-card-footer">
                  <span className="pill pill-muted">
                    {m.stackId === 'hardened' ? 'Hardened V4' : 'Auto-Route V4'}
                  </span>
                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onSelectGraduation(m)}
                    >
                      <GraduationCap size={14} /> Graduation
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => onSelectTrade(m)}
                    >
                      <Flame size={14} /> Trade <ArrowUpRight size={13} />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
