# GIWAFUN — Token Launchpad on GIWA Sepolia (Chain ID 91342)

A preview-first token launchpad built for **GIWA Sepolia (Chain ID `91342`)** using the pinned **`@ammora-protocol/sdk@0.4.4`** TypeScript SDK, following [docs.ammora.org/#launchpad-builder](https://docs.ammora.org/#launchpad-builder).

## Project Preferences

```json
{
  "name": "GIWAFUN",
  "preferredOwnerFeePercent": 1.5
}
```

### Approved Fee Policy Behavior

Ammora V4 enforces immutable on-chain fee distribution via `AmmoraProtocolFeePolicyV1` (`20%` protocol share of curve trade fees, `80%` non-protocol split between Creator and Partner/Owner).

- **Standard 6.5 WETH Approved Presets** on the pinned Hardened V4 Launch Stack (Config `#1` Concentrated & Config `#2` Compounding) charge `1.25%` (`125 bps`) total curve trade fee (`0.25%` protocol, `0.30%` creator, **`0.70%` owner/partner**).
- Because the configured `preferredOwnerFeePercent` (`1.5%`) is **not supported** by the Standard 6.5 WETH approved launch configuration, **GIWAFUN never fabricates or silently overrides fees**. Instead, it displays a clear fee-policy notice, lists every verified on-chain preset read live from the pinned Registry (including the Standard 6.5 WETH `0.70%` presets and Fast Testnet `0.05 WETH` Config `#4` with `1.50%` owner fee), and requires the operator to explicitly choose a supported preset before previewing token creation.
- Quarantined legacy Config `#6` (`0x6d04…0aF9`, hash `0x604890…e667`) is blocked automatically per Ammora graduation-safety guidance.

## Features Implemented

1. **Pinned SDK 0.4.4 Deployment Catalog & Runtime Verification**
   - Uses `giwaSepoliaHardenedLaunchStack` (`slot: giwa-hardened-launch-20261120`) for new token launches and supports `giwaSepoliaAutoRouteDeployment` (`slot: v4-auto-route-20260917`) for inspecting/trading live GIWA Sepolia curves.
   - Verifies deployed contract runtime code hashes against GIWA Sepolia at an explicit block via `verifyAmmoraPortableDeploymentAtBlock` and `getAmmoraProtocolFeePolicyV1`.
2. **Wallet Connection & WETH Wrapper**
   - EIP-6963 multi-wallet discovery + `window.ethereum` fallback (MetaMask, Rabby, Coinbase Wallet).
   - One-click switch/add for **GIWA Sepolia (Chain ID `91342`)**.
   - Live native **ETH** (gas) and **WETH** (`0x4200000000000000000000000000000000000006`) balances plus a preview-first **Wrap ETH → WETH** helper (`planWrapNative`).
3. **Token Creation (Preview-First)**
   - Reads live approved configs via `readAmmoraHardenedLaunchConfigs`.
   - Simulates launch creation via `planAmmoraHardenedLaunchCreate` (or read-only `getAmmoraV4PredictedLaunchAtBlock` + `buildCreateAmmoraV4Launch` when disconnected).
   - Shows predicted token/curve addresses, target LaunchFactory, calldata, gas cap (`gasWithinCap`), and fee splits before requesting any signature.
   - Reconciles `LaunchCreated` receipts via `resolveAmmoraHardenedLaunchCreateReceipt`.
4. **Bonding-Curve Buys & Sells**
   - Live quoting via `AmmoraV4LaunchCurveClient.quoteExactInputAtBlock`.
   - Fill classification via `classifyAmmoraV4ExactInputFill` (`full`, `graduation-boundary`, `terminal-dust`, `partial`) with terminal-dust and partial-sell protection.
   - Exact fee breakdown via `previewAmmoraLaunchFeeDistribution` (Protocol / Creator / Owner-Partner).
   - Exact ERC-20 approvals via `planERC20Approvals` (never unlimited allowances) + explicit confirmation per step in the Transaction Preview Modal.
   - Receipt reconciliation via `parseAmmoraV4SwapReceipt`.
5. **Graduation View & Permissionless Migration**
   - Live progress bar (`quoteReserve / migrationQuoteThreshold`), base reserve readiness check (`baseReserve >= migrationBaseThreshold`), claimable surplus (`previewSurplus`), and liquidity migration fee preview (`previewAmmoraLiquidityMigrationFee`).
   - Clear lifecycle states: **Active Curve (0/1) → Ready to Migrate (2) → Graduated (3)**.
   - When status is `2`, previews permissionless `migrate()` via `curveClient.planMigrateAtBlock(blockNumber)` and reconciles the deployed canonical pool via `parseAmmoraV4MigratedReceipt`.

---

## Local Setup Instructions

### Prerequisites

- **Node.js 24+** (`node -v`) and **npm 10+**
- A browser wallet extension (e.g., [MetaMask](https://metamask.io/download/) or [Rabby Wallet](https://rabby.io/))

### 1. Install Dependencies (Pinned SDK `0.4.4`)

```bash
npm install
npm install --save-exact @ammora-protocol/sdk@0.4.4
```

Verify the installed SDK version:

```bash
npm ls @ammora-protocol/sdk @ammora-protocol/math viem
```

Expected: `@ammora-protocol/sdk@0.4.4` and `@ammora-protocol/math@0.3.0`.

### 2. Run Read-Only Pinned Catalog Verification

Check live GIWA Sepolia RPC connectivity, runtime bytecode attestation, Protocol Fee Policy, and live approved launch configs (no wallet or private key required):

```bash
npm run verify:catalog
```

### 3. Start the Local Web App

```bash
npm run dev
```

Open **http://127.0.0.1:5173** in your browser.

### 4. Typecheck & Production Build

```bash
npm run typecheck
npm run build
```

---

## GIWA Sepolia Network Parameters

| Parameter | Value |
| --- | --- |
| Network Name | GIWA Sepolia |
| Chain ID | `91342` (`0x164ce`) |
| RPC URL | `https://sepolia-rpc.giwa.io` |
| Native Currency | `ETH` (18 decimals) |
| Quote Asset (WETH) | `0x4200000000000000000000000000000000000006` |
| Block Explorer | `https://sepolia-explorer.giwa.io` |
| Testnet Faucet | `https://faucet.giwa.io` |

### Pinned Hardened V4 Launch Stack (`giwa-hardened-launch-20261120`)

| Contract | Address |
| --- | --- |
| ConfigRegistry | `0xF5356BbF051279B053adaC8919901080a2CF3EC3` |
| LaunchFactory | `0xc4E3C18CcA729BbA23518A30D463865a9bB0a71f` |
| GraduationAdapter | `0x2a8a2C4ebE3A938b16d2b8F0E4fE64c0648Cb316` |
| ProtocolFeePolicyV1 | `0x17B44C14F640fD429740FA3220f47a567c62725C` |
| FeeVault | `0x9224E2E949d7d45d039a328c9a80441383EE66dc` |
| FirstBuyExecutor | `0x2573c2811a06DBCEF20F98434F6e500331a61531` |

---

## Step-by-Step Testnet Walkthrough

1. **Verify Pinned Catalog Status**
   - Launch `npm run dev` and open `http://127.0.0.1:5173`.
   - Confirm the top-right badge turns green (**`Verified #<block>`**), proving the Hardened V4 contract code hashes match GIWA Sepolia on-chain.
   - Public discovery, quoting, and read-only previews work immediately without connecting a wallet.

2. **Connect Wallet & Switch to GIWA Sepolia**
   - Click **Connect Wallet**, select your browser wallet, and approve the account request.
   - If you are on another network, click **Switch to GIWA Sepolia** to add/switch to Chain ID `91342`.

3. **Fund Test ETH & Wrap to WETH**
   - Claim test ETH at [https://faucet.giwa.io](https://faucet.giwa.io).
   - Click your wallet button in the top bar, enter an ETH amount (e.g. `0.05` ETH, keeping ETH for gas), and click **Preview Wrap**.
   - Inspect the preview modal (target `0x4200…0006`, `0 ETH` protocol wrap fee), check the explicit confirmation checkbox, and sign.

4. **Review Supported Fee Presets & Create a Token**
   - Go to **Create Token**.
   - Observe the warning banner explaining that `preferredOwnerFeePercent: 1.5%` is not supported on the Standard 6.5 WETH presets (`0.70%` owner fee).
   - Choose one of the verified on-chain presets:
     - **Standard 6.5 WETH · Concentrated (`#1`)** or **Compounding (`#2`)** — `1.25%` curve fee (`0.70%` owner, `0.30%` creator, `0.25%` protocol), `6.5 WETH` graduation target.
     - **Fast Testnet 0.05 WETH · Compounding (`#4`)** — `2.00%` curve fee (`1.50%` owner, `0.10%` creator, `0.40%` protocol), `0.05 WETH` target (ideal for rehearsing full graduation on testnet).
   - Enter your token Name, Symbol, and Description, then click **Preview Token Creation Plan**.
   - Inspect the predicted Token & Curve addresses, Config hash, gas cap, and expected fees. Check the confirmation box and click **Confirm & Sign Step 1/1**.
   - Once mined, GIWAFUN reconciles the `LaunchCreated` receipt and opens your new token in **Trade Curve**.

5. **Execute Bonding-Curve Buys & Sells (Preview-First)**
   - In **Trade Curve**, enter a WETH buy amount (e.g. `0.005` WETH) and review the live on-chain quote, fill classification (`full` or `graduation-boundary`), minimum output, and Protocol/Creator/Owner fee breakdown.
   - Click **Preview Buy Transaction Plan**.
   - If your WETH allowance is below the trade amount, the modal presents a **2-step plan**:
     - **Step 1**: Approve exact WETH amount to the curve (explicit confirmation + signature).
     - **Step 2**: Execute `swapExactInput` on the curve (explicit confirmation + signature).
   - After buying, switch to **Sell**, enter a token amount, preview the exact token approval + sell swap, confirm, and verify the reconciled WETH received on `sepolia-explorer.giwa.io`.

6. **Monitor Graduation & Execute Permissionless Migration**
   - Open the **Graduation** tab for your token (or any curve from Discover).
   - Inspect Net Quote Reserve vs Target, Base Reserve readiness, Claimable Surplus, and Destination Pool Mode.
   - Once bonding-curve buys push net quote reserve to the target (e.g. `0.05 WETH` on Config `#4`), the curve enters **Ready to Migrate (Status 2)**.
   - Click **Preview Permissionless Migration Transaction**, review the `0.20%` liquidity migration fee and gas cap, check confirmation, and sign.
   - After confirmation, verify the **Graduated (Status 3)** badge and click the **Canonical Pool** explorer link.

> **Testnet Safety Note:** `@ammora-protocol/sdk@0.4.4` on GIWA Sepolia is beta testnet software. Never reuse testnet keys on mainnet and always review transaction targets, amounts, and receipts before signing.
