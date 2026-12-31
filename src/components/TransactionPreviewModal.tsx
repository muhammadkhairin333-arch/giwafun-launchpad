import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Loader2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { type Hex } from 'viem';
import { GIWA_SEPOLIA_CHAIN_ID } from '../config/ammora';
import { type WalletState } from '../hooks/useWallet';
import { createGiwaWalletClient, giwaPublicClient } from '../lib/client';
import { explorerAddressUrl, explorerTxUrl, formatTokenAmount, shortenAddress } from '../lib/format';
import {
  reconcileTransactionReceipt,
  type ReconciledTxResult,
  type TransactionPreviewPlan,
} from '../lib/launchpad';

interface TransactionPreviewModalProps {
  readonly plan: TransactionPreviewPlan | null;
  readonly wallet: WalletState;
  readonly onClose: () => void;
  readonly onConnectWallet: () => void;
  readonly onSuccess: (result: ReconciledTxResult) => void;
}

type StepStatus = 'preview' | 'awaiting-signature' | 'confirming' | 'confirmed' | 'error';

export function TransactionPreviewModal({
  plan,
  wallet,
  onClose,
  onConnectWallet,
  onSuccess,
}: TransactionPreviewModalProps) {
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [confirmedChecked, setConfirmedChecked] = useState(false);
  const [showCalldata, setShowCalldata] = useState(false);
  const [stepStatus, setStepStatus] = useState<StepStatus>('preview');
  const [submittedHashes, setSubmittedHashes] = useState<Record<number, Hex>>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [finalResult, setFinalResult] = useState<ReconciledTxResult | null>(null);

  if (!plan) return null;

  const currentStep = plan.steps[activeStepIndex];
  const totalSteps = plan.steps.length;
  const isFinalStep = activeStepIndex === totalSteps - 1;
  const isReadOnlyStale = plan.requiresWalletConnection && Boolean(wallet.account);
  const canSign =
    Boolean(wallet.account) &&
    wallet.isCorrectChain &&
    !isReadOnlyStale &&
    confirmedChecked &&
    stepStatus !== 'awaiting-signature' &&
    stepStatus !== 'confirming';

  const handleConfirmAndSign = async () => {
    if (!wallet.account || !wallet.provider) {
      onConnectWallet();
      return;
    }
    if (!wallet.isCorrectChain) {
      await wallet.switchToGiwaSepolia();
      return;
    }
    if (!confirmedChecked || !currentStep) return;

    setErrorMessage(null);
    setStepStatus('awaiting-signature');

    try {
      const walletClient = createGiwaWalletClient(wallet.provider, wallet.account);
      const txHash = await walletClient.sendTransaction({
        account: wallet.account,
        chain: walletClient.chain,
        to: currentStep.to,
        data: currentStep.data,
        value: currentStep.value,
        ...(currentStep.gasLimit ? { gas: currentStep.gasLimit } : {}),
      });

      setSubmittedHashes((prev) => ({ ...prev, [activeStepIndex]: txHash }));
      setStepStatus('confirming');

      const receipt = await giwaPublicClient.waitForTransactionReceipt({
        hash: txHash,
        confirmations: 1,
      });

      if (receipt.status !== 'success') {
        throw new Error(`Transaction reverted on-chain (${shortenAddress(txHash, 6)}).`);
      }

      if (!isFinalStep) {
        // Advance to next step and require explicit confirmation again before signing
        setActiveStepIndex((idx) => idx + 1);
        setConfirmedChecked(false);
        setStepStatus('preview');
        void wallet.refreshBalances();
        return;
      }

      const reconciled = reconcileTransactionReceipt(plan, receipt, txHash);
      setFinalResult(reconciled);
      setStepStatus('confirmed');
      void wallet.refreshBalances();
      onSuccess(reconciled);
    } catch (err: any) {
      const msg =
        err?.code === 4001 || err?.shortMessage?.includes('User rejected')
          ? 'Signature rejected in wallet. No transaction was broadcast.'
          : err?.shortMessage || (err instanceof Error ? err.message : 'Transaction failed.');
      setErrorMessage(msg);
      setStepStatus('error');
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={plan.title}>
      <div className="modal-card modal-wide">
        <div className="modal-header">
          <div>
            <div className="badge-row">
              <span className="pill pill-preview">
                <ShieldCheck size={14} /> Preview-First Transaction Plan
              </span>
              <span className="pill pill-muted">
                GIWA Sepolia · {GIWA_SEPOLIA_CHAIN_ID} · Block #{plan.asOfBlock.toString()}
              </span>
            </div>
            <h2 className="modal-title">{plan.title}</h2>
            <p className="modal-subtitle">{plan.subtitle}</p>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close transaction preview"
            disabled={stepStatus === 'awaiting-signature' || stepStatus === 'confirming'}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {/* Summary */}
          <section className="preview-section">
            <h3>Transaction Summary</h3>
            <div className="kv-grid">
              {plan.summaryRows.map((row) => (
                <div className="kv-row" key={row.label}>
                  <span className="kv-label">{row.label}</span>
                  <span className={row.mono ? 'kv-value mono' : 'kv-value'}>{row.value}</span>
                </div>
              ))}
            </div>
          </section>

          {/* Expected Fees */}
          <section className="preview-section">
            <h3>Expected Fees &amp; Bounds</h3>
            <div className="fee-breakdown-list">
              {plan.feeLines.map((line) => (
                <div className="fee-line" key={line.label}>
                  <div>
                    <div className="fee-line-label">{line.label}</div>
                    {line.detail && <div className="fee-line-detail">{line.detail}</div>}
                  </div>
                  <div className="fee-line-value mono">{line.value}</div>
                </div>
              ))}
            </div>
          </section>

          {/* Multi-step Execution Plan */}
          <section className="preview-section">
            <h3>
              Execution Plan ({totalSteps} {totalSteps === 1 ? 'Transaction' : 'Transactions'})
            </h3>
            <div className="step-list">
              {plan.steps.map((step, idx) => {
                const isDone = idx < activeStepIndex || stepStatus === 'confirmed';
                const isCurrent = idx === activeStepIndex && stepStatus !== 'confirmed';
                const stepHash = submittedHashes[idx];

                return (
                  <div
                    key={step.id}
                    className={`step-card ${isCurrent ? 'step-current' : ''} ${isDone ? 'step-done' : ''}`}
                  >
                    <div className="step-header">
                      <span className="step-num">
                        {isDone ? <CheckCircle2 size={16} /> : idx + 1}
                      </span>
                      <div className="step-copy">
                        <strong>{step.label}</strong>
                        <p>{step.description}</p>
                      </div>
                      <span className="pill pill-muted mono">{step.kind}</span>
                    </div>
                    <div className="step-meta">
                      <span>
                        Target:{' '}
                        <a
                          href={explorerAddressUrl(step.to)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-link mono"
                        >
                          {shortenAddress(step.to, 6)} <ExternalLink size={12} />
                        </a>
                      </span>
                      <span>
                        Native Value:{' '}
                        <strong className="mono">{formatTokenAmount(step.value, 18, 6)} ETH</strong>
                      </span>
                      {step.gasLimit && (
                        <span>
                          Gas Cap: <strong className="mono">{step.gasLimit.toLocaleString()}</strong>
                        </span>
                      )}
                    </div>
                    {stepHash && (
                      <div className="step-hash">
                        Tx:{' '}
                        <a
                          href={explorerTxUrl(stepHash)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-link mono"
                        >
                          {shortenAddress(stepHash, 10)} <ExternalLink size={12} />
                        </a>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              className="text-toggle-btn"
              onClick={() => setShowCalldata((v) => !v)}
            >
              {showCalldata ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              {showCalldata ? 'Hide raw ABI calldata' : 'Inspect raw ABI calldata'}
            </button>

            {showCalldata && currentStep && (
              <pre className="calldata-box mono">
                {JSON.stringify(
                  {
                    chainId: plan.chainId,
                    to: currentStep.to,
                    value: currentStep.value.toString(),
                    gasLimit: currentStep.gasLimit?.toString() ?? 'wallet-estimated',
                    data: currentStep.data,
                  },
                  null,
                  2
                )}
              </pre>
            )}
          </section>

          {/* Stale read-only preview after connecting wallet */}
          {isReadOnlyStale && (
            <div className="alert alert-warning">
              <AlertTriangle size={16} />
              <div>
                <strong>Re-preview Required for Connected Wallet</strong>
                <p>
                  This preview was generated before your wallet connected. Close this modal and
                  click Preview again so the SDK simulates and binds calldata to your account (
                  {wallet.account ? shortenAddress(wallet.account) : ''}).
                </p>
              </div>
            </div>
          )}

          {/* Warnings */}
          {plan.warnings.length > 0 && (
            <div className="alert alert-warning">
              <AlertTriangle size={16} />
              <div>
                {plan.warnings.map((w, i) => (
                  <p key={i}>{w}</p>
                ))}
              </div>
            </div>
          )}

          {/* Error state */}
          {errorMessage && (
            <div className="alert alert-danger">
              <AlertTriangle size={16} />
              <div>
                <strong>Transaction not completed</strong>
                <p>{errorMessage}</p>
              </div>
            </div>
          )}

          {/* Confirmed Reconciled Result */}
          {finalResult && stepStatus === 'confirmed' && (
            <div className="alert alert-success">
              <CheckCircle2 size={18} />
              <div>
                <strong>Reconciled On-Chain Receipt (Block #{finalResult.blockNumber.toString()})</strong>
                <p>{finalResult.summary}</p>
                <a
                  href={explorerTxUrl(finalResult.txHash)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-link mono"
                >
                  View on GIWA Sepolia Explorer ({shortenAddress(finalResult.txHash, 8)}){' '}
                  <ExternalLink size={12} />
                </a>
              </div>
            </div>
          )}

          {/* Explicit Confirmation Gate */}
          {stepStatus !== 'confirmed' && (
            <label className="confirm-checkbox">
              <input
                type="checkbox"
                checked={confirmedChecked}
                onChange={(e) => setConfirmedChecked(e.target.checked)}
                disabled={stepStatus === 'awaiting-signature' || stepStatus === 'confirming'}
              />
              <span>
                I have reviewed the target contract, amounts, slippage/bounds, and expected fees for{' '}
                <strong>
                  Step {activeStepIndex + 1} of {totalSteps} ({currentStep?.label})
                </strong>{' '}
                and explicitly confirm requesting a wallet signature.
              </span>
            </label>
          )}
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={stepStatus === 'awaiting-signature' || stepStatus === 'confirming'}
          >
            {stepStatus === 'confirmed' ? 'Done' : 'Cancel / Stay in Preview'}
          </button>

          {stepStatus !== 'confirmed' && (
            <>
              {!wallet.account ? (
                <button type="button" className="btn btn-primary" onClick={onConnectWallet}>
                  Connect Wallet to Sign
                </button>
              ) : !wallet.isCorrectChain ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void wallet.switchToGiwaSepolia()}
                  disabled={wallet.isSwitchingChain}
                >
                  {wallet.isSwitchingChain ? 'Switching…' : 'Switch to GIWA Sepolia (91342)'}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void handleConfirmAndSign()}
                  disabled={!canSign}
                >
                  {stepStatus === 'awaiting-signature' ? (
                    <>
                      <Loader2 size={15} className="spin" /> Check Wallet for Signature…
                    </>
                  ) : stepStatus === 'confirming' ? (
                    <>
                      <Loader2 size={15} className="spin" /> Confirming on GIWA Sepolia…
                    </>
                  ) : (
                    `Confirm & Sign Step ${activeStepIndex + 1}/${totalSteps}`
                  )}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
