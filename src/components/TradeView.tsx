import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  ExternalLink,
  Eye,
  GraduationCap,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { type WalletState } from '../hooks/useWallet';
import {
  explorerAddressUrl,
  formatStatusLabel,
  formatTokenAmount,
  safeParseUnits,
  shortenAddress,
} from '../lib/format';
import {
  prepareTradePreview,
  quoteCurveTrade,
  readWalletTokenBalances,
  type DiscoveredMarket,
  type TradeQuoteResult,
  type TransactionPreviewPlan,
} from '../lib/launchpad';

interface TradeViewProps {
  readonly markets: DiscoveredMarket[];
  readonly selectedMarket: DiscoveredMarket | null;
  readonly wallet: WalletState;
  readonly onSelectMarket: (market: DiscoveredMarket) => void;
  readonly onRefreshMarket: (market: DiscoveredMarket) => Promise<void>;
  readonly onOpenPreview: (plan: TransactionPreviewPlan) => void;
  readonly onOpenWalletModal: () => void;
  readonly onNavigateGraduation: (market: DiscoveredMarket) => void;
}

const SLIPPAGE_PRESETS_BPS = [50, 100, 200, 500] as const;

export function TradeView({
  markets,
  selectedMarket,
  wallet,
  onSelectMarket,
  onRefreshMarket,
  onOpenPreview,
  onOpenWalletModal,
  onNavigateGraduation,
}: TradeViewProps) {
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [amountInput, setAmountInput] = useState('0.005');
  const [slippageBps, setSlippageBps] = useState<number>(100); // 1.00%
  const [quote, setQuote] = useState<TradeQuoteResult | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [tokenBalanceRaw, setTokenBalanceRaw] = useState<bigint>(0n);
  const [refreshingMarket, setRefreshingMarket] = useState(false);

  const loadTokenBalance = useCallback(async () => {
    if (!wallet.account || !selectedMarket) {
      setTokenBalanceRaw(0n);
      return;
    }
    try {
      const res = await readWalletTokenBalances(wallet.account, selectedMarket.token);
      setTokenBalanceRaw(res.tokenRaw);
    } catch {
      setTokenBalanceRaw(0n);
    }
  }, [wallet.account, selectedMarket]);

  useEffect(() => {
    void loadTokenBalance();
  }, [loadTokenBalance]);

  // Live quote whenever market, side, amount, or slippage changes
  useEffect(() => {
    if (!selectedMarket) {
      setQuote(null);
      return;
    }
    const inputDecimals = side === 'buy' ? 18 : selectedMarket.metadata.decimals;
    const rawIn = safeParseUnits(amountInput, inputDecimals);
    if (!rawIn) {
      setQuote(null);
      setQuoteError(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setQuoting(true);
      setQuoteError(null);
      try {
        const res = await quoteCurveTrade(selectedMarket, side, rawIn, slippageBps);
        if (!cancelled) setQuote(res);
      } catch (err) {
        if (!cancelled) {
          setQuote(null);
          setQuoteError(
            err instanceof Error ? err.message : 'Unable to quote bonding-curve trade.'
          );
        }
      } finally {
        if (!cancelled) setQuoting(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [selectedMarket, side, amountInput, slippageBps]);

  const handleSwitchSide = (nextSide: 'buy' | 'sell') => {
    setSide(nextSide);
    setQuote(null);
    setQuoteError(null);
    setAmountInput(nextSide === 'buy' ? '0.005' : '1000');
  };

  const handleRefresh = async () => {
    if (!selectedMarket) return;
    setRefreshingMarket(true);
    try {
      await onRefreshMarket(selectedMarket);
      await loadTokenBalance();
    } finally {
      setRefreshingMarket(false);
    }
  };

  const handlePreviewTrade = async () => {
    if (!selectedMarket || !quote) return;
    setQuoteError(null);
    setPreparing(true);
    try {
      const plan = await prepareTradePreview({
        market: selectedMarket,
        quoteResult: quote,
        account: wallet.account,
      });
      onOpenPreview(plan);
    } catch (err) {
      setQuoteError(err instanceof Error ? err.message : 'Failed to prepare transaction plan.');
    } finally {
      setPreparing(false);
    }
  };

  if (!selectedMarket) {
    return (
      <div className="panel empty-box">
        <h3>Select a Market to Trade</h3>
        <p>
          Pick any bonding-curve token from Discover or load a GIWA Sepolia V4 curve address to
          quote buys and sells.
        </p>
      </div>
    );
  }

  const st = formatStatusLabel(selectedMarket.state.status);
  const progressPct = Math.min(100, selectedMarket.progress.progressBps / 100);
  const isCurveActive = selectedMarket.state.status === 0 || selectedMarket.state.status === 1;

  return (
    <div className="two-col-layout">
      {/* Left: Market State & Quote Breakdown */}
      <div className="view-stack">
        <div className="panel">
          <div className="market-selector-row">
            <label className="field" style={{ flex: 1 }}>
              <span>Active Configured Market</span>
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
                    {m.metadata.name} (${m.metadata.symbol}) · {shortenAddress(m.curve)} [
                    {formatStatusLabel(m.state.status).label}]
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void handleRefresh()}
              disabled={refreshingMarket}
              style={{ alignSelf: 'flex-end' }}
            >
              <RefreshCw size={14} className={refreshingMarket ? 'spin' : ''} /> Sync State
            </button>
          </div>

          <div className="token-detail-banner">
            <div className="token-avatar lg">
              {selectedMarket.metadata.image ? (
                <img src={selectedMarket.metadata.image} alt={selectedMarket.metadata.symbol} />
              ) : (
                <span>{selectedMarket.metadata.symbol.slice(0, 3).toUpperCase()}</span>
              )}
            </div>
            <div style={{ flex: 1 }}>
              <div className="market-name-row">
                <h2>{selectedMarket.metadata.name}</h2>
                <span className="ticker">${selectedMarket.metadata.symbol}</span>
                <span className={`status-badge status-${st.tone}`}>{st.label}</span>
              </div>
              <div className="inline-links-row mono">
                <a
                  href={explorerAddressUrl(selectedMarket.token)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-link"
                >
                  Token: {shortenAddress(selectedMarket.token)} <ExternalLink size={12} />
                </a>
                <a
                  href={explorerAddressUrl(selectedMarket.curve)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-link"
                >
                  Curve: {shortenAddress(selectedMarket.curve)} <ExternalLink size={12} />
                </a>
                <span>Config #{selectedMarket.configId.toString()}</span>
              </div>
            </div>
          </div>

          <div className="stats-strip compact">
            <div className="stat-card">
              <span className="stat-label">Quote Reserve</span>
              <strong className="stat-value mono">
                {formatTokenAmount(selectedMarket.state.quoteReserve, 18, 5)} WETH
              </strong>
            </div>
            <div className="stat-card">
              <span className="stat-label">Base Reserve</span>
              <strong className="stat-value mono">
                {formatTokenAmount(
                  selectedMarket.state.baseReserve,
                  selectedMarket.metadata.decimals,
                  2
                )}
              </strong>
            </div>
            <div className="stat-card">
              <span className="stat-label">Current Curve Fee</span>
              <strong className="stat-value mono">{selectedMarket.fees.totalTradeFeePercent}%</strong>
              <span className="stat-sub">
                Owner {selectedMarket.fees.ownerPartnerFeePercent}% · Creator{' '}
                {selectedMarket.fees.creatorFeePercent}%
              </span>
            </div>
            <div className="stat-card">
              <span className="stat-label">Graduation Progress</span>
              <strong className="stat-value mono">{progressPct.toFixed(2)}%</strong>
              <span className="stat-sub">
                Target {formatTokenAmount(selectedMarket.state.migrationQuoteThreshold, 18, 4)} WETH
              </span>
            </div>
          </div>

          <div className="progress-block" style={{ marginTop: 14 }}>
            <div className="progress-labels">
              <span>Bonding Curve Reserve Progress</span>
              <button
                type="button"
                className="text-toggle-btn"
                onClick={() => onNavigateGraduation(selectedMarket)}
              >
                <GraduationCap size={14} /> Open Full Graduation View →
              </button>
            </div>
            <div className="progress-track">
              <div
                className={`progress-fill progress-${st.tone}`}
                style={{ width: `${Math.max(progressPct, progressPct > 0 ? 2 : 0)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Live Quote Breakdown */}
        <div className="panel">
          <h3>Live Market Quote &amp; Fee Breakdown</h3>
          {quoting ? (
            <p className="muted-sm">Quoting GIWA Sepolia curve at latest block…</p>
          ) : quote ? (
            <div className="view-stack">
              <div className="kv-grid">
                <div className="kv-row">
                  <span className="kv-label">Quoted Block</span>
                  <span className="kv-value mono">#{quote.asOfBlock.toString()}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-label">Fill Classification</span>
                  <span className="kv-value mono">{quote.fill.kind}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-label">Expected Output</span>
                  <span className="kv-value mono text-emerald">
                    {formatTokenAmount(quote.quote.amountOut, quote.outputDecimals, 6)}{' '}
                    {quote.outputSymbol}
                  </span>
                </div>
                <div className="kv-row">
                  <span className="kv-label">
                    Min Received ({(quote.slippageBps / 100).toFixed(2)}% slippage)
                  </span>
                  <span className="kv-value mono">
                    {formatTokenAmount(quote.minimumAmountOut, quote.outputDecimals, 6)}{' '}
                    {quote.outputSymbol}
                  </span>
                </div>
                <div className="kv-row">
                  <span className="kv-label">Total Trade Fee</span>
                  <span className="kv-value mono">
                    {formatTokenAmount(quote.quote.fee, quote.feeTokenDecimals, 6)}{' '}
                    {quote.feeTokenSymbol}
                  </span>
                </div>
                <div className="kv-row">
                  <span className="kv-label">Protocol Fee (20%)</span>
                  <span className="kv-value mono">
                    {formatTokenAmount(
                      quote.feeBreakdown.protocolFeeNet,
                      quote.feeTokenDecimals,
                      6
                    )}{' '}
                    {quote.feeTokenSymbol}
                  </span>
                </div>
                <div className="kv-row">
                  <span className="kv-label">Creator Share</span>
                  <span className="kv-value mono">
                    {formatTokenAmount(quote.feeBreakdown.creatorFee, quote.feeTokenDecimals, 6)}{' '}
                    {quote.feeTokenSymbol}
                  </span>
                </div>
                <div className="kv-row">
                  <span className="kv-label">Owner / Partner Share</span>
                  <span className="kv-value mono">
                    {formatTokenAmount(quote.feeBreakdown.partnerFee, quote.feeTokenDecimals, 6)}{' '}
                    {quote.feeTokenSymbol}
                  </span>
                </div>
              </div>

              {quote.fill.kind === 'graduation-boundary' && (
                <div className="alert alert-warning">
                  <AlertTriangle size={16} />
                  <div>
                    <strong>Graduation Boundary Buy Detected</strong>
                    <p>
                      This buy completes the bonding curve! The curve will consume{' '}
                      <span className="mono">
                        {formatTokenAmount(quote.fill.consumedAmountIn, quote.inputDecimals, 6)}{' '}
                        {quote.inputSymbol}
                      </span>{' '}
                      and refund{' '}
                      <span className="mono">
                        {formatTokenAmount(quote.fill.refundableAmountIn, quote.inputDecimals, 6)}{' '}
                        {quote.inputSymbol}
                      </span>
                      . After confirmation, execute the separate Graduation Migration transaction.
                    </p>
                  </div>
                </div>
              )}

              {quote.blockedReason && (
                <div className="alert alert-danger">
                  <AlertTriangle size={16} />
                  <p>{quote.blockedReason}</p>
                </div>
              )}
            </div>
          ) : (
            <p className="muted-sm">
              Enter a positive {side === 'buy' ? 'WETH' : selectedMarket.metadata.symbol} amount on
              the right to quote this market directly from the on-chain V4 bonding curve.
            </p>
          )}
        </div>
      </div>

      {/* Right: Trade Ticket */}
      <aside className="panel view-stack sticky-side">
        <div className="side-toggle" role="tablist" aria-label="Buy or Sell">
          <button
            type="button"
            role="tab"
            aria-selected={side === 'buy'}
            className={`side-btn buy ${side === 'buy' ? 'active' : ''}`}
            onClick={() => handleSwitchSide('buy')}
          >
            Buy ${selectedMarket.metadata.symbol}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={side === 'sell'}
            className={`side-btn sell ${side === 'sell' ? 'active' : ''}`}
            onClick={() => handleSwitchSide('sell')}
          >
            Sell ${selectedMarket.metadata.symbol}
          </button>
        </div>

        <div className="field">
          <div className="field-label-row">
            <span>
              {side === 'buy'
                ? 'Pay Amount (WETH)'
                : `Sell Amount (${selectedMarket.metadata.symbol})`}
            </span>
            {wallet.account && (
              <button
                type="button"
                className="text-toggle-btn mono"
                onClick={() => {
                  const bal = side === 'buy' ? wallet.wethBalanceRaw : tokenBalanceRaw;
                  const dec = side === 'buy' ? 18 : selectedMarket.metadata.decimals;
                  if (bal > 0n) {
                    setAmountInput(formatTokenAmount(bal, dec, 6).replace(/,/g, ''));
                  }
                }}
              >
                Bal:{' '}
                {side === 'buy'
                  ? `${formatTokenAmount(wallet.wethBalanceRaw, 18, 5)} WETH`
                  : `${formatTokenAmount(tokenBalanceRaw, selectedMarket.metadata.decimals, 4)} ${selectedMarket.metadata.symbol}`}
              </button>
            )}
          </div>
          <input
            type="text"
            inputMode="decimal"
            className="input input-lg mono"
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
            placeholder={side === 'buy' ? '0.005' : '1000'}
            disabled={!isCurveActive}
          />
          {side === 'buy' && (
            <div className="quick-amounts">
              {['0.001', '0.005', '0.01', '0.05'].map((v) => (
                <button
                  key={v}
                  type="button"
                  className="chip-btn mono"
                  onClick={() => setAmountInput(v)}
                  disabled={!isCurveActive}
                >
                  {v} WETH
                </button>
              ))}
            </div>
          )}
        </div>

        {side === 'buy' && wallet.account && wallet.wethBalanceRaw === 0n && (
          <div className="alert alert-info">
            <ArrowDownUp size={16} />
            <div>
              <strong>WETH Balance is 0</strong>
              <p>
                Ammora V4 curves settle in WETH. Wrap your test ETH first via the{' '}
                <button type="button" className="inline-link-btn" onClick={onOpenWalletModal}>
                  Wallet &amp; Wrap modal
                </button>
                .
              </p>
            </div>
          </div>
        )}

        <div className="field">
          <span>Max Slippage Tolerance</span>
          <div className="quick-amounts">
            {SLIPPAGE_PRESETS_BPS.map((bps) => (
              <button
                key={bps}
                type="button"
                className={`chip-btn mono ${slippageBps === bps ? 'active' : ''}`}
                onClick={() => setSlippageBps(bps)}
              >
                {(bps / 100).toFixed(2)}%
              </button>
            ))}
          </div>
        </div>

        <div className="quote-summary-box">
          <div className="kv-row">
            <span className="kv-label">You Receive (est.)</span>
            <strong className="mono">
              {quote
                ? `${formatTokenAmount(quote.quote.amountOut, quote.outputDecimals, 6)} ${quote.outputSymbol}`
                : '—'}
            </strong>
          </div>
          <div className="kv-row">
            <span className="kv-label">Expected Fee</span>
            <span className="mono">
              {quote
                ? `${formatTokenAmount(quote.quote.fee, quote.feeTokenDecimals, 6)} ${quote.feeTokenSymbol}`
                : '—'}
            </span>
          </div>
        </div>

        {quoteError && (
          <div className="alert alert-danger">
            <AlertTriangle size={15} />
            <p>{quoteError}</p>
          </div>
        )}

        {!isCurveActive ? (
          <button
            type="button"
            className="btn btn-primary btn-lg"
            onClick={() => onNavigateGraduation(selectedMarket)}
          >
            <GraduationCap size={16} /> View Graduation &amp; Pool Status
          </button>
        ) : (
          <button
            type="button"
            className={`btn btn-lg ${side === 'buy' ? 'btn-primary' : 'btn-danger'}`}
            onClick={() => void handlePreviewTrade()}
            disabled={!quote || Boolean(quote.blockedReason) || quoting || preparing}
          >
            <Eye size={16} />
            {preparing
              ? 'Preparing Transaction Plan…'
              : `Preview ${side === 'buy' ? 'Buy' : 'Sell'} Transaction Plan`}
          </button>
        )}

        <p className="muted-sm center-note">
          <ShieldCheck size={13} /> Exact ERC-20 approvals only (never unlimited). No signature is
          requested until you confirm the preview modal.
        </p>
      </aside>
    </div>
  );
}
