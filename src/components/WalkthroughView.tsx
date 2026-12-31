import { CheckCircle2, ExternalLink, ShieldCheck, Terminal } from 'lucide-react';
import {
  GIWA_SEPOLIA_CHAIN_ID,
  GIWA_SEPOLIA_EXPLORER_URL,
  GIWA_SEPOLIA_RPC_URL,
  GIWA_SEPOLIA_WETH,
  LAUNCH_STACKS,
  PINNED_HARDENED_DEPLOYMENT,
} from '../config/ammora';
import { PROJECT_PREFERENCES } from '../config/project';
import { explorerAddressUrl, shortenAddress } from '../lib/format';
import { type VerifiedCatalogState } from '../lib/launchpad';

interface WalkthroughViewProps {
  readonly catalog: VerifiedCatalogState | null;
}

export function WalkthroughView({ catalog }: WalkthroughViewProps) {
  return (
    <div className="view-stack">
      <div className="panel view-stack">
        <div className="section-header">
          <div>
            <h2>GIWA Sepolia Testnet Walkthrough &amp; Pinned Catalog</h2>
            <p className="muted-sm">
              End-to-end verification guide for {PROJECT_PREFERENCES.name} built on{' '}
              <code>@ammora-protocol/sdk@{PROJECT_PREFERENCES.sdkVersion}</code>.
            </p>
          </div>
          <span className="pill pill-emerald">
            <ShieldCheck size={14} /> Chain ID {GIWA_SEPOLIA_CHAIN_ID}
          </span>
        </div>

        <ol className="walkthrough-steps">
          <li>
            <strong>1. Connect Wallet &amp; Add GIWA Sepolia (91342)</strong>
            <p>
              Click <strong>Connect Wallet</strong> in the top bar, choose your browser wallet
              (MetaMask/Rabby), and click <strong>Switch Network</strong> to add GIWA Sepolia (RPC:{' '}
              <code>{GIWA_SEPOLIA_RPC_URL}</code>).
            </p>
          </li>
          <li>
            <strong>2. Fund Test ETH &amp; Wrap to WETH</strong>
            <p>
              Request free test ETH from{' '}
              <a
                href={PROJECT_PREFERENCES.faucetUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-link"
              >
                faucet.giwa.io <ExternalLink size={12} />
              </a>
              . Then open the <strong>Wallet</strong> modal and use{' '}
              <strong>Wrap Test ETH → WETH</strong> (preview-first) because Ammora V4 bonding curves
              settle trades in WETH (<code>{shortenAddress(GIWA_SEPOLIA_WETH, 6)}</code>).
            </p>
          </li>
          <li>
            <strong>3. Review Approved Fee Presets &amp; Create a Token</strong>
            <p>
              Open <strong>Create Token</strong>. Because the project preference{' '}
              <code>preferredOwnerFeePercent: {PROJECT_PREFERENCES.preferredOwnerFeePercent}%</code>{' '}
              is unsupported on the Standard 6.5 WETH presets (which enforce a{' '}
              <code>0.70%</code> owner/partner fee out of <code>1.25%</code> total), the UI prompts
              you to choose from the verified on-chain presets (including Standard 6.5 WETH
              Concentrated/Compounding or the 0.05 WETH Fast Testnet preset). Click{' '}
              <strong>Preview Token Creation Plan</strong>, inspect the predicted addresses &amp;
              fees, check the explicit confirmation box, and sign.
            </p>
          </li>
          <li>
            <strong>4. Quote &amp; Execute Bonding-Curve Buys and Sells</strong>
            <p>
              Open your new token (or any live GIWA Sepolia market from <strong>Discover</strong>)
              in the <strong>Trade</strong> tab. Enter a WETH amount to inspect the live quote, fill
              classification, slippage floor, and SDK fee split. Click{' '}
              <strong>Preview Buy Transaction Plan</strong>: Step 1 approves exact WETH allowance
              (never unlimited), and Step 2 executes the swap. Test a partial Sell back to WETH to
              verify both directions.
            </p>
          </li>
          <li>
            <strong>5. Track Graduation &amp; Run Permissionless Migration</strong>
            <p>
              Open the <strong>Graduation</strong> tab to track net quote reserve progress, base
              inventory readiness, surplus, and destination pool configuration. When a curve reaches{' '}
              <code>ReadyToMigrate</code> (status 2) — quickest to rehearse on the 0.05 WETH Fast
              Testnet preset — click <strong>Preview Permissionless Migration Transaction</strong>,
              confirm, and verify the canonical pool on{' '}
              <a
                href={GIWA_SEPOLIA_EXPLORER_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-link"
              >
                sepolia-explorer.giwa.io <ExternalLink size={12} />
              </a>
              .
            </p>
          </li>
        </ol>
      </div>

      <div className="two-col-layout equal">
        <div className="panel view-stack">
          <h3>
            <CheckCircle2 size={16} /> Pinned SDK 0.4.4 Hardened Launch Stack
          </h3>
          <div className="kv-grid">
            <div className="kv-row">
              <span className="kv-label">Slot</span>
              <span className="kv-value mono">{PINNED_HARDENED_DEPLOYMENT.slot}</span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Runtime Code-Hash Attestation</span>
              <span className="kv-value text-emerald">
                {catalog?.runtimeVerified
                  ? `Verified at Block #${catalog.blockNumber.toString()}`
                  : 'Verifying…'}
              </span>
            </div>
            <div className="kv-row">
              <span className="kv-label">ConfigRegistry</span>
              <a
                href={explorerAddressUrl(LAUNCH_STACKS.hardened.configRegistry)}
                target="_blank"
                rel="noreferrer"
                className="kv-value inline-link mono"
              >
                {LAUNCH_STACKS.hardened.configRegistry} <ExternalLink size={12} />
              </a>
            </div>
            <div className="kv-row">
              <span className="kv-label">LaunchFactory</span>
              <a
                href={explorerAddressUrl(LAUNCH_STACKS.hardened.launchFactory)}
                target="_blank"
                rel="noreferrer"
                className="kv-value inline-link mono"
              >
                {LAUNCH_STACKS.hardened.launchFactory} <ExternalLink size={12} />
              </a>
            </div>
            <div className="kv-row">
              <span className="kv-label">GraduationAdapter</span>
              <a
                href={explorerAddressUrl(LAUNCH_STACKS.hardened.graduationAdapter)}
                target="_blank"
                rel="noreferrer"
                className="kv-value inline-link mono"
              >
                {LAUNCH_STACKS.hardened.graduationAdapter} <ExternalLink size={12} />
              </a>
            </div>
            <div className="kv-row">
              <span className="kv-label">ProtocolFeePolicyV1</span>
              <a
                href={explorerAddressUrl(LAUNCH_STACKS.hardened.feePolicy)}
                target="_blank"
                rel="noreferrer"
                className="kv-value inline-link mono"
              >
                {LAUNCH_STACKS.hardened.feePolicy} <ExternalLink size={12} />
              </a>
            </div>
            <div className="kv-row">
              <span className="kv-label">WETH Quote Asset</span>
              <a
                href={explorerAddressUrl(GIWA_SEPOLIA_WETH)}
                target="_blank"
                rel="noreferrer"
                className="kv-value inline-link mono"
              >
                {GIWA_SEPOLIA_WETH} <ExternalLink size={12} />
              </a>
            </div>
          </div>
        </div>

        <div className="panel view-stack">
          <h3>
            <Terminal size={16} /> Local CLI Commands
          </h3>
          <pre className="calldata-box mono">{`# 1. Install dependencies & pinned SDK
npm install
npm install --save-exact @ammora-protocol/sdk@0.4.4

# 2. Verify pinned GIWA Sepolia catalog (read-only)
npm run verify:catalog

# 3. Start local ${PROJECT_PREFERENCES.name} web app
npm run dev

# 4. Typecheck & production build
npm run typecheck
npm run build`}</pre>
          <p className="muted-sm">
            See <code>README.md</code> in the repository root for full setup instructions, network
            parameters, and troubleshooting notes.
          </p>
        </div>
      </div>
    </div>
  );
}
