import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  ExternalLink,
  LogOut,
  RefreshCw,
  Wallet,
  X,
} from 'lucide-react';
import { GIWA_SEPOLIA_CHAIN_ID } from '../config/ammora';
import { PROJECT_PREFERENCES } from '../config/project';
import { type WalletState } from '../hooks/useWallet';
import { explorerAddressUrl, formatTokenAmount, safeParseUnits, shortenAddress } from '../lib/format';
import { prepareWrapEthPreview, type TransactionPreviewPlan } from '../lib/launchpad';

interface WalletModalProps {
  readonly open: boolean;
  readonly wallet: WalletState;
  readonly onClose: () => void;
  readonly onOpenPreview: (plan: TransactionPreviewPlan) => void;
}

export function WalletModal({ open, wallet, onClose, onOpenPreview }: WalletModalProps) {
  const [wrapAmount, setWrapAmount] = useState('0.05');
  const [wrapError, setWrapError] = useState<string | null>(null);
  const [isPreparingWrap, setIsPreparingWrap] = useState(false);

  if (!open) return null;

  const handlePreviewWrap = async () => {
    setWrapError(null);
    const parsed = safeParseUnits(wrapAmount, 18);
    if (!parsed) {
      setWrapError('Enter a valid ETH amount greater than 0.');
      return;
    }
    if (wallet.account && parsed > wallet.ethBalanceRaw) {
      setWrapError('Amount exceeds your native GIWA Sepolia ETH balance (leave ETH for gas).');
      return;
    }
    setIsPreparingWrap(true);
    try {
      const plan = await prepareWrapEthPreview(parsed, wallet.account);
      onClose();
      onOpenPreview(plan);
    } catch (err) {
      setWrapError(err instanceof Error ? err.message : 'Failed to prepare wrap transaction.');
    } finally {
      setIsPreparingWrap(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Wallet Connection">
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <h2 className="modal-title">Wallet &amp; GIWA Sepolia Funding</h2>
            <p className="modal-subtitle">
              Chain ID {GIWA_SEPOLIA_CHAIN_ID} · Native ETH for gas, WETH for bonding-curve trades
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close wallet dialog">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {wallet.error && (
            <div className="alert alert-danger">
              <AlertTriangle size={16} />
              <div>
                <p>{wallet.error}</p>
              </div>
            </div>
          )}

          {!wallet.account ? (
            <section className="preview-section">
              <h3>Select a Browser Wallet</h3>
              {wallet.providers.length > 0 ? (
                <div className="provider-list">
                  {wallet.providers.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="provider-btn"
                      onClick={() => void wallet.connect(p)}
                      disabled={wallet.isConnecting}
                    >
                      <span className="provider-name">
                        {p.icon ? (
                          <img src={p.icon} alt="" className="provider-icon" />
                        ) : (
                          <Wallet size={18} />
                        )}
                        {p.name}
                      </span>
                      <span className="pill pill-muted">
                        {wallet.isConnecting ? 'Connecting…' : 'Connect'}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="empty-box">
                  <p>
                    No EIP-1193 browser wallet detected. Install{' '}
                    <a
                      href="https://metamask.io/download/"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-link"
                    >
                      MetaMask
                    </a>{' '}
                    or{' '}
                    <a
                      href="https://rabby.io/"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-link"
                    >
                      Rabby Wallet
                    </a>
                    , then reload this page. You can still browse live GIWA Sepolia markets, quote
                    trades, and preview transaction plans in read-only mode.
                  </p>
                </div>
              )}
            </section>
          ) : (
            <>
              <section className="preview-section">
                <div className="wallet-account-bar">
                  <div>
                    <span className="kv-label">{wallet.providerName ?? 'Connected Wallet'}</span>
                    <div className="mono wallet-address-lg">
                      <a
                        href={explorerAddressUrl(wallet.account)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-link"
                      >
                        {shortenAddress(wallet.account, 6)} <ExternalLink size={13} />
                      </a>
                    </div>
                  </div>
                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => void wallet.refreshBalances()}
                    >
                      <RefreshCw size={14} /> Refresh
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={wallet.disconnect}
                    >
                      <LogOut size={14} /> Disconnect
                    </button>
                  </div>
                </div>

                {!wallet.isCorrectChain && (
                  <div className="alert alert-warning" style={{ marginTop: 12 }}>
                    <AlertTriangle size={16} />
                    <div style={{ flex: 1 }}>
                      <strong>Wrong Network (Chain ID {wallet.chainId ?? 'unknown'})</strong>
                      <p>Switch to GIWA Sepolia (91342) to sign launchpad transactions.</p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => void wallet.switchToGiwaSepolia()}
                      disabled={wallet.isSwitchingChain}
                    >
                      {wallet.isSwitchingChain ? 'Switching…' : 'Switch Network'}
                    </button>
                  </div>
                )}

                <div className="balance-cards">
                  <div className="balance-card">
                    <span className="kv-label">Native ETH (Gas)</span>
                    <strong className="mono">{formatTokenAmount(wallet.ethBalanceRaw, 18, 5)} ETH</strong>
                  </div>
                  <div className="balance-card">
                    <span className="kv-label">WETH (Curve Quote Asset)</span>
                    <strong className="mono">
                      {formatTokenAmount(wallet.wethBalanceRaw, 18, 5)} WETH
                    </strong>
                  </div>
                </div>
              </section>

              <section className="preview-section">
                <h3>Wrap Test ETH → WETH (Preview-First)</h3>
                <p className="muted-sm">
                  Ammora V4 bonding curves settle buys and sells in WETH (`0x4200…0006`). Wrap test
                  ETH here before buying on a curve.
                </p>
                <div className="inline-form">
                  <input
                    type="text"
                    inputMode="decimal"
                    className="input mono"
                    value={wrapAmount}
                    onChange={(e) => setWrapAmount(e.target.value)}
                    placeholder="0.05"
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => void handlePreviewWrap()}
                    disabled={isPreparingWrap}
                  >
                    <ArrowRightLeft size={15} />
                    {isPreparingWrap ? 'Preparing…' : 'Preview Wrap'}
                  </button>
                </div>
                {wrapError && <p className="field-error">{wrapError}</p>}
              </section>
            </>
          )}

          <section className="preview-section">
            <div className="faucet-banner">
              <div>
                <strong>Need GIWA Sepolia Test ETH?</strong>
                <p className="muted-sm">
                  Claim free testnet ETH from the official GIWA faucet before creating or trading.
                </p>
              </div>
              <a
                href={PROJECT_PREFERENCES.faucetUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-secondary btn-sm"
              >
                GIWA Faucet <ExternalLink size={14} />
              </a>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
