import { createPublicClient, http } from 'viem';
import {
  giwaSepoliaAutoRouteDeployment,
  giwaSepoliaHardenedLaunchDeployment,
  giwaSepoliaHardenedLaunchStack,
  getAmmoraProtocolFeePolicyV1,
  previewAmmoraLaunchFeeDistribution,
  readAmmoraHardenedFirstBuyReadiness,
  readAmmoraHardenedLaunchConfigs,
  verifyAmmoraPortableDeploymentAtBlock,
} from '@ammora-protocol/sdk';

const PREFERRED_OWNER_FEE_PERCENT = 1.5;

async function main() {
  console.log('=== GIWAFUN — Pinned SDK 0.4.4 Deployment Catalog Verification ===');

  const hardened = giwaSepoliaHardenedLaunchDeployment;
  const autoRoute = giwaSepoliaAutoRouteDeployment;

  if (hardened.chain.id !== 91342 || autoRoute.chain.id !== 91342) {
    throw new Error('Expected GIWA Sepolia chain ID 91342 in pinned SDK catalog.');
  }

  console.log(`Chain: ${hardened.chain.name} (chainId=${hardened.chain.id})`);
  console.log(`RPC: ${hardened.chain.rpcUrls[0]}`);
  console.log(`Explorer: ${hardened.chain.blockExplorerUrl}`);
  console.log(`Hardened Slot: ${hardened.slot}`);
  console.log(`  ConfigRegistry: ${hardened.contracts.configRegistry}`);
  console.log(`  LaunchFactory:  ${hardened.contracts.launchFactory}`);
  console.log(`  GraduationAdpt: ${hardened.contracts.graduationAdapter}`);
  console.log(`  FeePolicy:      ${hardened.contracts.feePolicy}`);
  console.log(`  FeeVault:       ${giwaSepoliaHardenedLaunchStack.feeVault}`);
  console.log(`  WETH Quote:     ${hardened.quoteAsset.token}`);

  const client = createPublicClient({
    transport: http(hardened.chain.rpcUrls[0]),
  });

  const blockNumber = await client.getBlockNumber();
  console.log(`\nPinned read block: ${blockNumber.toString()}`);

  const ctx = await verifyAmmoraPortableDeploymentAtBlock(client, hardened, blockNumber);
  console.log(`Runtime code-hash attestation: PASSED (blockHash=${ctx.blockHash})`);

  const policy = await getAmmoraProtocolFeePolicyV1(
    client,
    hardened.contracts.feePolicy,
    blockNumber
  );
  console.log(
    `ProtocolFeePolicyV1: tradingShare=${policy.protocolTradingFeeShareBps} bps (${policy.protocolTradingFeeShareBps / 100}%), migrationFee=${policy.protocolLiquidityMigrationFeeBps} bps (${policy.protocolLiquidityMigrationFeeBps / 100}%)`
  );

  const firstBuy = await readAmmoraHardenedFirstBuyReadiness(client, {
    stack: giwaSepoliaHardenedLaunchStack,
    blockNumber,
  });
  console.log(`FirstBuyExecutor ready: ${firstBuy.ready} (${firstBuy.firstBuyExecutor})`);

  const configList = await readAmmoraHardenedLaunchConfigs(client, {
    stack: giwaSepoliaHardenedLaunchStack,
    blockNumber,
  });

  console.log(`\nApproved Hardened Launch Configs found: ${configList.configs.length}`);
  for (const c of configList.configs) {
    const dist = previewAmmoraLaunchFeeDistribution(
      1_000_000n,
      c.config.creatorShareOfNonProtocolBps,
      false
    );
    const totalPct = c.config.cliffFeeBps / 100;
    const ownerPct = ((totalPct * Number(dist.partnerFee)) / 1_000_000).toFixed(2);
    const creatorPct = ((totalPct * Number(dist.creatorFee)) / 1_000_000).toFixed(2);
    const protocolPct = ((totalPct * Number(dist.protocolFeeNet)) / 1_000_000).toFixed(2);
    const targetWeth = Number(c.config.migrationQuoteThreshold) / 1e18;
    const mode = c.config.migrationMode === 1 ? 'Compounding' : 'Concentrated';
    console.log(
      `  Config #${c.configId.toString()} [${mode}] target=${targetWeth} WETH | totalFee=${totalPct}% (owner=${ownerPct}%, creator=${creatorPct}%, protocol=${protocolPct}%) | selectable=${c.selectable}`
    );
  }

  console.log(
    `\nPreference check: preferredOwnerFeePercent=${PREFERRED_OWNER_FEE_PERCENT}% -> Standard 6.5 WETH presets use 0.70% owner fee; operator must choose an approved preset in the UI.`
  );
  console.log('=== Verification Complete (Read-only, no wallet or private key used) ===');
}

main().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});
