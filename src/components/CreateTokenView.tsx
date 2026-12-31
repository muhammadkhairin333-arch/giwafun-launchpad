import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Info,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  assessPreferredOwnerFee,
  type ApprovedLaunchPreset,
} from '../config/ammora';
import { PROJECT_PREFERENCES } from '../config/project';
import { type WalletState } from '../hooks/useWallet';
import { formatTokenAmount, shortenAddress } from '../lib/format';
import {
  prepareCreateTokenPreview,
  type TransactionPreviewPlan,
  type VerifiedCatalogState,
} from '../lib/launchpad';

interface CreateTokenViewProps {
  readonly catalog: VerifiedCatalogState | null;
  readonly catalogLoading: boolean;
  readonly wallet: WalletState;
  readonly onOpenPreview: (plan: TransactionPreviewPlan) => void;
}

export function CreateTokenView({
  catalog,
  catalogLoading,
  wallet,
  onOpenPreview,
}: CreateTokenViewProps) {
  const [preferredFeeInput, setPreferredFeeInput] = useState(
    String(PROJECT_PREFERENCES.preferredOwnerFeePercent)
  );
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [symbol, setSymbol] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [website, setWebsite] = useState('');
  const [twitter, setTwitter] = useState('');

  const [preparing, setPreparing] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const presets = catalog?.presets ?? [];

  const preferredFeeNumber = useMemo(() => {
    const n = Number.parseFloat(preferredFeeInput);
    return Number.isFinite(n) && n >= 0 ? n : PROJECT_PREFERENCES.preferredOwnerFeePercent;
  }, [preferredFeeInput]);

  const feeAssessment = useMemo(
    () => assessPreferredOwnerFee(preferredFeeNumber, presets),
    [preferredFeeNumber, presets]
  );

  // If the preferred owner fee matches a Standard 6.5 WETH preset, auto-select it;
  // otherwise REQUIRE the operator to explicitly choose one of the supported presets!
  const effectiveSelectedPreset: ApprovedLaunchPreset | null = useMemo(() => {
    if (selectedPresetId) {
      return presets.find((p) => p.id === selectedPresetId) ?? null;
    }
    if (feeAssessment.exactStandardMatch) {
      return feeAssessment.exactStandardMatch;
    }
    return null;
  }, [presets, selectedPresetId, feeAssessment]);

  const handleBuildPreview = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!effectiveSelectedPreset) {
      setFormError(
        'Your preferred owner fee is not supported by the standard launch preset. Select one of the supported on-chain presets before previewing.'
      );
      return;
    }
    if (!name.trim() || name.trim().length < 2) {
      setFormError('Token name must be at least 2 characters.');
      return;
    }
    if (!symbol.trim() || symbol.trim().length < 2 || symbol.trim().length > 12) {
      setFormError('Token symbol must be 2 to 12 characters.');
      return;
    }

    setPreparing(true);
    try {
      const plan = await prepareCreateTokenPreview({
        preset: effectiveSelectedPreset,
        name,
        symbol,
        description,
        imageUrl,
        website,
        twitter,
        account: wallet.account,
      });
      onOpenPreview(plan);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Failed to build token creation preview plan.'
      );
    } finally {
      setPreparing(false);
    }
  };

  return (
    <div className="two-col-layout">
      {/* Left: Form + Approved Fee Preset Selector */}
      <form className="panel view-stack" onSubmit={(e) => void handleBuildPreview(e)}>
        <div className="section-header">
          <div>
            <h2>Create a Token on {PROJECT_PREFERENCES.name}</h2>
            <p className="muted-sm">
              Uses the pinned Hardened V4 Launch Stack on GIWA Sepolia (91342). Quarantined Config
              #6 is blocked automatically. Transactions remain in preview until confirmed.
            </p>
          </div>
          <span className="pill pill-emerald">
            <ShieldCheck size={14} /> Preview-First
          </span>
        </div>

        {/* Step 1: Operator Fee Policy & Approved Presets */}
        <div className="sub-panel">
          <div className="sub-panel-header">
            <h3>1. Approved Launch Configuration &amp; Owner Fee Preset</h3>
            <label className="inline-pref-input">
              <span>Preferred Owner Fee (%)</span>
              <input
                type="number"
                step="0.05"
                min="0"
                max="10"
                className="input input-xs mono"
                value={preferredFeeInput}
                onChange={(e) => {
                  setPreferredFeeInput(e.target.value);
                  setSelectedPresetId(null);
                }}
              />
            </label>
          </div>

          {catalogLoading && presets.length === 0 ? (
            <p className="muted-sm">
              Loading approved on-chain launch configs from GIWA Sepolia Registry…
            </p>
          ) : (
            <>
              {!feeAssessment.standardPresetsSupportPreferred ? (
                <div className="alert alert-warning">
                  <ShieldAlert size={18} />
                  <div>
                    <strong>
                      Preferred Owner Fee ({preferredFeeNumber}%) Not Supported by Standard 6.5 WETH
                      Policy
                    </strong>
                    <p>{feeAssessment.message}</p>
                    <p className="muted-sm" style={{ marginTop: 4 }}>
                      Ammora V4 enforces immutable on-chain fee splits (`AmmoraProtocolFeePolicyV1`
                      retains 20% of trade fees for the protocol). Only approved, graduation-safe
                      presets verified on the pinned Registry may be used.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="alert alert-success">
                  <CheckCircle2 size={16} />
                  <div>
                    <strong>Preferred Fee Supported</strong>
                    <p>{feeAssessment.message}</p>
                  </div>
                </div>
              )}

              <div className="preset-grid" role="radiogroup" aria-label="Supported Launch Presets">
                {presets.map((preset) => {
                  const isSelected = effectiveSelectedPreset?.id === preset.id;
                  const matchesPref =
                    Math.abs(preset.fees.ownerPartnerFeePercent - preferredFeeNumber) < 0.005;

                  return (
                    <button
                      key={preset.id}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      className={`preset-card ${isSelected ? 'selected' : ''}`}
                      onClick={() => setSelectedPresetId(preset.id)}
                    >
                      <div className="preset-head">
                        <strong>{preset.label}</strong>
                        <div className="badge-row">
                          {preset.tier === 'standard-6.5-weth' && (
                            <span className="pill pill-emerald">Recommended Target</span>
                          )}
                          {matchesPref && (
                            <span className="pill pill-cyan">Matches {preferredFeeNumber}% Owner Fee</span>
                          )}
                        </div>
                      </div>
                      <p className="preset-desc">{preset.description}</p>

                      <div className="preset-metrics mono">
                        <div>
                          <span>Total Curve Fee</span>
                          <strong>{preset.fees.totalTradeFeePercent}%</strong>
                        </div>
                        <div>
                          <span>Owner / Partner</span>
                          <strong className="text-emerald">
                            {preset.fees.ownerPartnerFeePercent}%
                          </strong>
                        </div>
                        <div>
                          <span>Creator</span>
                          <strong>{preset.fees.creatorFeePercent}%</strong>
                        </div>
                        <div>
                          <span>Protocol (20%)</span>
                          <strong>{preset.fees.protocolFeePercent}%</strong>
                        </div>
                      </div>

                      <div className="preset-foot mono">
                        <span>
                          Target: {formatTokenAmount(preset.migrationQuoteThreshold, 18, 2)} WETH
                        </span>
                        <span>Mode: {preset.migrationModeLabel}</span>
                        <span>Hash: {shortenAddress(preset.configHash, 5)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Step 2: Token Details */}
        <div className="sub-panel">
          <h3>2. Token Identity &amp; Metadata</h3>
          <div className="form-grid">
            <label className="field">
              <span>Token Name *</span>
              <input
                type="text"
                className="input"
                placeholder="e.g. Giwa Rocket"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={48}
                required
              />
            </label>
            <label className="field">
              <span>Ticker Symbol *</span>
              <input
                type="text"
                className="input mono"
                placeholder="e.g. GROCK"
                value={symbol}
                onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                maxLength={12}
                required
              />
            </label>
          </div>

          <label className="field">
            <span>Description</span>
            <textarea
              className="input textarea"
              rows={3}
              placeholder="Describe your token launch on GIWA Sepolia…"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={280}
            />
          </label>

          <div className="form-grid">
            <label className="field">
              <span>Image URL (optional)</span>
              <input
                type="url"
                className="input"
                placeholder="https://…"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Website (optional)</span>
              <input
                type="url"
                className="input"
                placeholder="https://…"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
              />
            </label>
          </div>

          <label className="field">
            <span>X / Twitter URL (optional)</span>
            <input
              type="url"
              className="input"
              placeholder="https://x.com/…"
              value={twitter}
              onChange={(e) => setTwitter(e.target.value)}
            />
          </label>
        </div>

        {formError && (
          <div className="alert alert-danger">
            <AlertTriangle size={16} />
            <p>{formError}</p>
          </div>
        )}

        <div className="form-actions">
          <button
            type="submit"
            className="btn btn-primary btn-lg"
            disabled={preparing || !effectiveSelectedPreset}
          >
            <Eye size={16} />
            {preparing
              ? 'Building & Simulating Plan…'
              : 'Preview Token Creation Plan (No Signature Yet)'}
          </button>
        </div>
      </form>

      {/* Right: Live Economics & Token Preview */}
      <aside className="panel view-stack sticky-side">
        <h3>Live Launch Preview</h3>
        <div className="live-token-preview">
          <div className="token-avatar lg">
            {imageUrl ? (
              <img src={imageUrl} alt={symbol || 'Token'} />
            ) : (
              <span>{(symbol || 'NEW').slice(0, 3).toUpperCase()}</span>
            )}
          </div>
          <div>
            <div className="market-name-row">
              <strong>{name.trim() || 'Your Token Name'}</strong>
              <span className="ticker">${symbol.trim() || 'TICKER'}</span>
            </div>
            <p className="muted-sm">
              {description.trim() ||
                `Token description appears here for traders on ${PROJECT_PREFERENCES.name}.`}
            </p>
          </div>
        </div>

        {effectiveSelectedPreset ? (
          <div className="sub-panel">
            <h4>Selected On-Chain Policy</h4>
            <div className="kv-grid">
              <div className="kv-row">
                <span className="kv-label">Approved Config</span>
                <span className="kv-value mono">#{effectiveSelectedPreset.configId.toString()}</span>
              </div>
              <div className="kv-row">
                <span className="kv-label">Fixed Supply</span>
                <span className="kv-value mono">
                  {formatTokenAmount(
                    effectiveSelectedPreset.totalSupply,
                    effectiveSelectedPreset.tokenDecimals,
                    0
                  )}
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-label">Token Decimals</span>
                <span className="kv-value mono">{effectiveSelectedPreset.tokenDecimals}</span>
              </div>
              <div className="kv-row">
                <span className="kv-label">Graduation Target</span>
                <span className="kv-value mono">
                  {formatTokenAmount(effectiveSelectedPreset.migrationQuoteThreshold, 18, 4)} WETH
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-label">Reserved Base Inventory</span>
                <span className="kv-value mono">
                  {formatTokenAmount(
                    effectiveSelectedPreset.migrationBaseThreshold,
                    effectiveSelectedPreset.tokenDecimals,
                    0
                  )}
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-label">Destination Pool</span>
                <span className="kv-value">{effectiveSelectedPreset.migrationModeLabel}</span>
              </div>
              <div className="kv-row">
                <span className="kv-label">Curve Trade Fee</span>
                <span className="kv-value mono">
                  {effectiveSelectedPreset.fees.totalTradeFeePercent}% (Owner{' '}
                  {effectiveSelectedPreset.fees.ownerPartnerFeePercent}%)
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-label">Pool Creation Fee</span>
                <span className="kv-value mono">
                  {formatTokenAmount(effectiveSelectedPreset.poolCreationFee, 18, 6)} ETH
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="alert alert-info">
            <Info size={16} />
            <p>
              Choose one of the supported on-chain presets on the left to inspect its exact supply,
              graduation reserve, and fee breakdown.
            </p>
          </div>
        )}

        <div className="sub-panel">
          <h4>
            <Sparkles size={14} /> Safety Guarantees
          </h4>
          <ul className="check-list">
            <li>Uses pinned `@ammora-protocol/sdk@0.4.4` Hardened V4 Factory &amp; Registry.</li>
            <li>Simulates creation via `planAmmoraHardenedLaunchCreate` before requesting a signature.</li>
            <li>Blocks quarantined Config #6 and zero-base-threshold curves automatically.</li>
            <li>Reconciles `LaunchCreated` receipt to confirm actual token &amp; curve addresses.</li>
          </ul>
        </div>
      </aside>
    </div>
  );
}
