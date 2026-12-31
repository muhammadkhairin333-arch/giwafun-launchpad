import {
  AMMORA_PROTOCOL_LIQUIDITY_MIGRATION_FEE_BPS,
  AMMORA_PROTOCOL_POOL_CREATION_FEE_SHARE_BPS,
  AMMORA_PROTOCOL_TRADING_FEE_SHARE_BPS,
  giwaSepoliaAutoRouteDeployment,
  giwaSepoliaAutoRouteDeploymentCatalog,
  giwaSepoliaHardenedLaunchDeployment,
  giwaSepoliaHardenedLaunchStack,
  previewAmmoraLaunchFeeDistribution,
  type AmmoraHardenedLaunchConfig,
} from '@ammora-protocol/sdk';
import { defineChain, type Address, type Hex } from 'viem';

export const GIWA_SEPOLIA_CHAIN_ID = 91342 as const;

// Pinned SDK 0.4.4 deployment catalog entries for GIWA Sepolia (91342)
export const PINNED_HARDENED_STACK = giwaSepoliaHardenedLaunchStack;
export const PINNED_HARDENED_DEPLOYMENT = giwaSepoliaHardenedLaunchDeployment;
export const PINNED_AUTOROUTE_DEPLOYMENT = giwaSepoliaAutoRouteDeployment;
export const PINNED_AUTOROUTE_CATALOG_ENTRY =
  giwaSepoliaAutoRouteDeploymentCatalog[GIWA_SEPOLIA_CHAIN_ID];

if (
  PINNED_HARDENED_DEPLOYMENT.chain.id !== GIWA_SEPOLIA_CHAIN_ID ||
  PINNED_AUTOROUTE_DEPLOYMENT.chain.id !== GIWA_SEPOLIA_CHAIN_ID
) {
  throw new Error('Pinned Ammora SDK deployment catalog does not match GIWA Sepolia (91342)');
}

export const GIWA_SEPOLIA_RPC_URL = PINNED_HARDENED_DEPLOYMENT.chain.rpcUrls[0];
export const GIWA_SEPOLIA_EXPLORER_URL =
  PINNED_HARDENED_DEPLOYMENT.chain.blockExplorerUrl ?? 'https://sepolia-explorer.giwa.io';
export const GIWA_SEPOLIA_WETH = PINNED_HARDENED_DEPLOYMENT.quoteAsset.token;

export const giwaSepoliaChain = defineChain({
  id: GIWA_SEPOLIA_CHAIN_ID,
  name: PINNED_HARDENED_DEPLOYMENT.chain.name,
  nativeCurrency: {
    name: PINNED_HARDENED_DEPLOYMENT.chain.nativeCurrency.name,
    symbol: PINNED_HARDENED_DEPLOYMENT.chain.nativeCurrency.symbol,
    decimals: PINNED_HARDENED_DEPLOYMENT.chain.nativeCurrency.decimals,
  },
  rpcUrls: {
    default: {
      http: [GIWA_SEPOLIA_RPC_URL],
    },
  },
  blockExplorers: {
    default: {
      name: 'GIWA Sepolia Explorer',
      url: GIWA_SEPOLIA_EXPLORER_URL,
    },
  },
  testnet: true,
});

/**
 * Known non-graduating legacy Config #6 quarantined per Ammora graduation-safety guidance
 * (https://docs.ammora.org/ai/launchpad-graduation-safety.md).
 * Blocked from new launch creation even if enabled.
 */
export const QUARANTINED_LEGACY_CONFIG_6 = {
  chainId: GIWA_SEPOLIA_CHAIN_ID,
  registry: '0x6d043014972b87406C4757a5f2d655A24e0b0aF9' as Address,
  configId: 6n,
  configHash:
    '0x6048908774397e0691bb0e19f72dabb790eb0d892d6081d3622b39e7f738e667' as Hex,
} as const;

export function isQuarantinedConfig(
  registry: Address,
  configId: bigint,
  configHash?: Hex
): boolean {
  const sameRegistry =
    registry.toLowerCase() === QUARANTINED_LEGACY_CONFIG_6.registry.toLowerCase();
  const sameId = configId === QUARANTINED_LEGACY_CONFIG_6.configId;
  const sameHash =
    !configHash ||
    configHash.toLowerCase() === QUARANTINED_LEGACY_CONFIG_6.configHash.toLowerCase();
  return sameRegistry && sameId && sameHash;
}

export const RECOMMENDED_GRADUATION_TARGET_RAW = 6_500_000_000_000_000_000n; // 6.5 WETH

export type LaunchStackId = 'hardened' | 'auto-route';

export interface StackCoreAddresses {
  readonly id: LaunchStackId;
  readonly label: string;
  readonly slot: string;
  readonly configRegistry: Address;
  readonly launchFactory: Address;
  readonly graduationAdapter: Address;
  readonly feePolicy: Address;
  readonly feeVault: Address | null;
  readonly firstBuyExecutor: Address;
}

export const LAUNCH_STACKS: Record<LaunchStackId, StackCoreAddresses> = {
  hardened: {
    id: 'hardened',
    label: 'Hardened V4 Launch Stack (Recommended)',
    slot: PINNED_HARDENED_DEPLOYMENT.slot,
    configRegistry: PINNED_HARDENED_DEPLOYMENT.contracts.configRegistry,
    launchFactory: PINNED_HARDENED_DEPLOYMENT.contracts.launchFactory,
    graduationAdapter: PINNED_HARDENED_DEPLOYMENT.contracts.graduationAdapter,
    feePolicy: PINNED_HARDENED_DEPLOYMENT.contracts.feePolicy,
    feeVault: PINNED_HARDENED_STACK.feeVault,
    firstBuyExecutor: PINNED_HARDENED_STACK.firstBuyExecutor,
  },
  'auto-route': {
    id: 'auto-route',
    label: 'Auto-Route V4 Catalog Stack',
    slot: PINNED_AUTOROUTE_DEPLOYMENT.slot,
    configRegistry: PINNED_AUTOROUTE_DEPLOYMENT.contracts.launch.configRegistry,
    launchFactory: PINNED_AUTOROUTE_DEPLOYMENT.contracts.launch.factory,
    graduationAdapter: PINNED_AUTOROUTE_DEPLOYMENT.contracts.launch.graduationAdapter,
    feePolicy: PINNED_AUTOROUTE_DEPLOYMENT.contracts.launch.feePolicy,
    feeVault: '0x414Be4a093fDFd7292dCa95C4D6fdD3905Ee6800',
    firstBuyExecutor: PINNED_AUTOROUTE_DEPLOYMENT.contracts.launch.firstBuyExecutor,
  },
};

export interface EffectiveFeeRates {
  readonly totalTradeFeeBps: number;
  readonly totalTradeFeePercent: number;
  readonly protocolFeePercent: number;
  readonly creatorFeePercent: number;
  readonly ownerPartnerFeePercent: number;
  readonly postMigrationFeePercent: number;
  readonly liquidityMigrationFeePercent: number;
}

/**
 * Computes exact effective fee percentages from an on-chain V4 Config using the
 * SDK's `previewAmmoraLaunchFeeDistribution` (no manual guessing of protocol splits).
 */
export function computeEffectiveFeeRates(
  cliffFeeBps: number,
  creatorShareOfNonProtocolBps: number,
  postMigrationFeeBps: number
): EffectiveFeeRates {
  // Use 1,000,000 raw units as the fee basis to preserve precision to 0.0001%
  const FEE_SAMPLE = 1_000_000n;
  const dist = previewAmmoraLaunchFeeDistribution(
    FEE_SAMPLE,
    creatorShareOfNonProtocolBps,
    false
  );
  const totalPct = cliffFeeBps / 100;
  const protocolPct = (totalPct * Number(dist.protocolFeeNet)) / Number(FEE_SAMPLE);
  const creatorPct = (totalPct * Number(dist.creatorFee)) / Number(FEE_SAMPLE);
  const ownerPartnerPct = (totalPct * Number(dist.partnerFee)) / Number(FEE_SAMPLE);

  return {
    totalTradeFeeBps: cliffFeeBps,
    totalTradeFeePercent: Number(totalPct.toFixed(4)),
    protocolFeePercent: Number(protocolPct.toFixed(4)),
    creatorFeePercent: Number(creatorPct.toFixed(4)),
    ownerPartnerFeePercent: Number(ownerPartnerPct.toFixed(4)),
    postMigrationFeePercent: postMigrationFeeBps / 100,
    liquidityMigrationFeePercent: AMMORA_PROTOCOL_LIQUIDITY_MIGRATION_FEE_BPS / 100,
  };
}

export interface ApprovedLaunchPreset {
  readonly id: string;
  readonly label: string;
  readonly tier: 'standard-6.5-weth' | 'testnet-fast-grad';
  readonly description: string;
  readonly configId: bigint;
  readonly configHash: Hex;
  readonly registry: Address;
  readonly launchFactory: Address;
  readonly owner: Address;
  readonly migrationMode: number;
  readonly migrationModeLabel: 'Concentrated (V4)' | 'Compounding (V4)';
  readonly migrationQuoteThreshold: bigint;
  readonly migrationBaseThreshold: bigint;
  readonly totalSupply: bigint;
  readonly tokenDecimals: number;
  readonly poolCreationFee: bigint;
  readonly creatorShareOfNonProtocolBps: number;
  readonly fees: EffectiveFeeRates;
  readonly raw: AmmoraHardenedLaunchConfig;
}

/**
 * Approved launch policy catalog metadata for curated GIWA Sepolia Hardened configs.
 * Only configs present and selectable on-chain at the pinned block are exposed.
 */
export function buildApprovedPresetsFromConfigs(
  configs: readonly AmmoraHardenedLaunchConfig[]
): ApprovedLaunchPreset[] {
  const curated: ApprovedLaunchPreset[] = [];
  const seenKey = new Set<string>();

  for (const c of configs) {
    if (!c.selectable || !c.enabled) continue;
    if (isQuarantinedConfig(c.registry, c.configId, c.configHash)) continue;
    // Require non-zero migrationBaseThreshold to guard against Config #6-style shortfall
    if (c.config.migrationBaseThreshold <= 0n) continue;

    const fees = computeEffectiveFeeRates(
      c.config.cliffFeeBps,
      c.config.creatorShareOfNonProtocolBps,
      c.config.postMigrationFeeBps
    );
    const isStandardTarget =
      c.config.migrationQuoteThreshold === RECOMMENDED_GRADUATION_TARGET_RAW;
    const modeLabel: 'Concentrated (V4)' | 'Compounding (V4)' =
      c.config.migrationMode === 1 ? 'Compounding (V4)' : 'Concentrated (V4)';

    // Deduplicate identical economic templates (keep lowest canonical configId per economics+mode)
    const dedupeKey = `${c.config.migrationQuoteThreshold}-${c.config.migrationMode}-${c.config.cliffFeeBps}-${c.config.creatorShareOfNonProtocolBps}`;
    if (seenKey.has(dedupeKey)) continue;
    seenKey.add(dedupeKey);

    const label = isStandardTarget
      ? `Standard 6.5 WETH · ${c.config.migrationMode === 1 ? 'Compounding' : 'Concentrated'} (#${c.configId.toString()})`
      : `Fast Testnet ${(Number(c.config.migrationQuoteThreshold) / 1e18).toFixed(2)} WETH · ${c.config.migrationMode === 1 ? 'Compounding' : 'Concentrated'} (#${c.configId.toString()})`;

    const description = isStandardTarget
      ? `Recommended Ammora 6.5 WETH net-reserve target with ${fees.totalTradeFeePercent}% total curve fee (${fees.ownerPartnerFeePercent}% owner/partner, ${fees.creatorFeePercent}% creator, ${fees.protocolFeePercent}% protocol).`
      : `Low-threshold testnet preset (${(Number(c.config.migrationQuoteThreshold) / 1e18).toFixed(2)} WETH) for quick end-to-end graduation rehearsals; ${fees.totalTradeFeePercent}% total curve fee (${fees.ownerPartnerFeePercent}% owner/partner, ${fees.creatorFeePercent}% creator, ${fees.protocolFeePercent}% protocol).`;

    curated.push({
      id: `hardened-${c.configId.toString()}`,
      label,
      tier: isStandardTarget ? 'standard-6.5-weth' : 'testnet-fast-grad',
      description,
      configId: c.configId,
      configHash: c.configHash,
      registry: c.registry,
      launchFactory: c.launchFactory,
      owner: c.identity.owner,
      migrationMode: c.config.migrationMode,
      migrationModeLabel: modeLabel,
      migrationQuoteThreshold: c.config.migrationQuoteThreshold,
      migrationBaseThreshold: c.config.migrationBaseThreshold,
      totalSupply: c.config.totalSupply,
      tokenDecimals: c.config.tokenDecimals,
      poolCreationFee: c.config.poolCreationFee,
      creatorShareOfNonProtocolBps: c.config.creatorShareOfNonProtocolBps,
      fees,
      raw: c,
    });
  }

  // Sort standard 6.5 WETH presets first, then by configId
  return curated.sort((a, b) => {
    if (a.tier !== b.tier) {
      return a.tier === 'standard-6.5-weth' ? -1 : 1;
    }
    return a.configId < b.configId ? -1 : 1;
  });
}

export interface PreferredFeeAssessment {
  readonly preferredOwnerFeePercent: number;
  readonly standardPresetsSupportPreferred: boolean;
  readonly exactStandardMatch: ApprovedLaunchPreset | null;
  readonly anyApprovedMatch: ApprovedLaunchPreset | null;
  readonly supportedOwnerFeePercents: number[];
  readonly standardOwnerFeePercents: number[];
  readonly message: string;
}

/**
 * Evaluates the operator's preferredOwnerFeePercent against the approved on-chain
 * launch configurations. Never fabricates an unsupported fee rate.
 */
export function assessPreferredOwnerFee(
  preferredOwnerFeePercent: number,
  presets: readonly ApprovedLaunchPreset[]
): PreferredFeeAssessment {
  const approxEq = (a: number, b: number) => Math.abs(a - b) < 0.005;
  const standardPresets = presets.filter((p) => p.tier === 'standard-6.5-weth');
  const exactStandardMatch =
    standardPresets.find((p) =>
      approxEq(p.fees.ownerPartnerFeePercent, preferredOwnerFeePercent)
    ) ?? null;
  const anyApprovedMatch =
    presets.find((p) =>
      approxEq(p.fees.ownerPartnerFeePercent, preferredOwnerFeePercent)
    ) ?? null;

  const supportedOwnerFeePercents = Array.from(
    new Set(presets.map((p) => p.fees.ownerPartnerFeePercent))
  ).sort((a, b) => a - b);

  const standardOwnerFeePercents = Array.from(
    new Set(standardPresets.map((p) => p.fees.ownerPartnerFeePercent))
  ).sort((a, b) => a - b);

  let message: string;
  if (exactStandardMatch) {
    message = `Preferred owner fee (${preferredOwnerFeePercent}%) matches approved Standard 6.5 WETH preset Config #${exactStandardMatch.configId.toString()}.`;
  } else if (anyApprovedMatch) {
    message = `Preferred owner fee (${preferredOwnerFeePercent}%) is not supported by the Standard 6.5 WETH approved presets (${standardOwnerFeePercents.map((x) => `${x}%`).join(', ')} owner fee). Select one of the supported presets below — including Standard 6.5 WETH (${standardOwnerFeePercents.map((x) => `${x}%`).join(', ')}) or Fast Testnet Config #${anyApprovedMatch.configId.toString()} (${anyApprovedMatch.fees.ownerPartnerFeePercent}% owner fee on ${(Number(anyApprovedMatch.migrationQuoteThreshold) / 1e18).toFixed(2)} WETH target).`;
  } else {
    message = `Preferred owner fee (${preferredOwnerFeePercent}%) is unsupported by all approved on-chain launch configurations on GIWA Sepolia. Supported owner fee presets are: ${supportedOwnerFeePercents.map((x) => `${x}%`).join(', ')}. Choose a supported preset below before previewing a launch.`;
  }

  return {
    preferredOwnerFeePercent,
    standardPresetsSupportPreferred: exactStandardMatch !== null,
    exactStandardMatch,
    anyApprovedMatch,
    supportedOwnerFeePercents,
    standardOwnerFeePercents,
    message,
  };
}

export const PROTOCOL_FEE_CONSTANTS = {
  tradingFeeShareBps: AMMORA_PROTOCOL_TRADING_FEE_SHARE_BPS,
  poolCreationFeeShareBps: AMMORA_PROTOCOL_POOL_CREATION_FEE_SHARE_BPS,
  liquidityMigrationFeeBps: AMMORA_PROTOCOL_LIQUIDITY_MIGRATION_FEE_BPS,
} as const;
