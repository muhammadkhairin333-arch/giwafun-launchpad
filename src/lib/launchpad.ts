import {
  AmmoraV4LaunchCurveClient,
  ammoraLaunchFactoryV4Abi,
  buildCreateAmmoraV4Launch,
  classifyAmmoraV4ExactInputFill,
  gasWithinCap,
  getAmmoraProtocolFeePolicyV1,
  getAmmoraV4ConfigAtBlock,
  getAmmoraV4PredictedLaunchAtBlock,
  minOutFromSlippage,
  parseAmmoraV4LaunchCreatedReceipt,
  parseAmmoraV4MigratedReceipt,
  parseAmmoraV4SwapReceipt,
  planAmmoraHardenedLaunchCreate,
  planERC20Approvals,
  planWrapNative,
  previewAmmoraLaunchFeeDistribution,
  previewAmmoraLiquidityMigrationFee,
  previewAmmoraPoolCreationFeeDistribution,
  previewSurplus,
  readAmmoraHardenedFirstBuyReadiness,
  readAmmoraHardenedLaunchConfigs,
  resolveAmmoraHardenedLaunchCreateReceipt,
  verifyAmmoraPortableDeploymentAtBlock,
  type AmmoraHardenedLaunchCreatePlan,
  type AmmoraLaunchFeeBreakdown,
  type AmmoraV4ConfigSnapshot,
  type AmmoraV4ExactInputFill,
  type AmmoraV4ExactInputQuote,
  type AmmoraV4LaunchCurveState,
  type AmmoraV4LaunchReceipt,
  type AmmoraV4MigrationReceipt,
  type AmmoraV4SwapReceipt,
} from '@ammora-protocol/sdk';
import {
  erc20Abi,
  isAddress,
  zeroAddress,
  type Address,
  type Hex,
  type TransactionReceipt,
} from 'viem';
import {
  buildApprovedPresetsFromConfigs,
  computeEffectiveFeeRates,
  GIWA_SEPOLIA_CHAIN_ID,
  GIWA_SEPOLIA_WETH,
  isQuarantinedConfig,
  LAUNCH_STACKS,
  PINNED_AUTOROUTE_DEPLOYMENT,
  PINNED_HARDENED_DEPLOYMENT,
  PINNED_HARDENED_STACK,
  type ApprovedLaunchPreset,
  type EffectiveFeeRates,
  type LaunchStackId,
  type StackCoreAddresses,
} from '../config/ammora';
import { PROJECT_PREFERENCES } from '../config/project';
import { giwaPublicClient } from './client';
import { formatTokenAmount, shortenAddress } from './format';

export interface VerifiedCatalogState {
  readonly blockNumber: bigint;
  readonly blockHash: Hex;
  readonly runtimeVerified: boolean;
  readonly firstBuyReady: boolean;
  readonly protocolTradingFeeShareBps: number;
  readonly protocolPoolCreationFeeShareBps: number;
  readonly protocolLiquidityMigrationFeeBps: number;
  readonly protocolTreasury: Address;
  readonly presets: ApprovedLaunchPreset[];
  readonly totalConfigsOnRegistry: number;
}

export interface TokenMetadataInfo {
  readonly name: string;
  readonly symbol: string;
  readonly decimals: number;
  readonly description?: string;
  readonly image?: string;
  readonly website?: string;
  readonly twitter?: string;
  readonly metadataURI?: string;
}

export interface DiscoveredMarket {
  readonly curve: Address;
  readonly token: Address;
  readonly creator: Address;
  readonly stackId: LaunchStackId;
  readonly stackLabel: string;
  readonly configId: bigint;
  readonly configHash?: Hex;
  readonly createdBlock?: bigint;
  readonly metadata: TokenMetadataInfo;
  readonly state: AmmoraV4LaunchCurveState;
  readonly progress: {
    readonly ready: boolean;
    readonly migrated: boolean;
    readonly current: bigint;
    readonly target: bigint;
    readonly progressBps: number;
    readonly canonicalPool: Address;
    readonly asOfBlock: bigint;
  };
  readonly configSnapshot: AmmoraV4ConfigSnapshot | null;
  readonly fees: EffectiveFeeRates;
  readonly creatorShareOfNonProtocolBps: number;
  readonly migrationMode: number;
  readonly surplusRaw: bigint;
  readonly migrationFeePreview: {
    readonly protocolFee: bigint;
    readonly amountAfterFee: bigint;
  };
  readonly isQuarantined: boolean;
  readonly migrationReserveShortfall: boolean;
}

export interface TradeQuoteResult {
  readonly side: 'buy' | 'sell';
  readonly asOfBlock: bigint;
  readonly inputSymbol: string;
  readonly inputDecimals: number;
  readonly outputSymbol: string;
  readonly outputDecimals: number;
  readonly quote: AmmoraV4ExactInputQuote;
  readonly fill: AmmoraV4ExactInputFill;
  readonly feeBreakdown: AmmoraLaunchFeeBreakdown;
  readonly feeTokenSymbol: string;
  readonly feeTokenDecimals: number;
  readonly minimumAmountOut: bigint;
  readonly slippageBps: number;
  readonly blockedReason: string | null;
}

export interface PreviewTransactionStep {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly to: Address;
  readonly data: Hex;
  readonly value: bigint;
  readonly gasLimit?: bigint;
  readonly estimatedGasUnits?: bigint;
  readonly kind: 'APPROVE' | 'CREATE_LAUNCH' | 'SWAP' | 'MIGRATE' | 'WRAP';
}

export interface PreviewFeeLine {
  readonly label: string;
  readonly value: string;
  readonly detail?: string;
}

export interface TransactionPreviewPlan {
  readonly kind: 'CREATE_LAUNCH' | 'BUY' | 'SELL' | 'MIGRATE' | 'WRAP';
  readonly title: string;
  readonly subtitle: string;
  readonly chainId: number;
  readonly asOfBlock: bigint;
  readonly stackLabel: string;
  readonly requiresWalletConnection: boolean;
  readonly summaryRows: ReadonlyArray<{ readonly label: string; readonly value: string; readonly mono?: boolean }>;
  readonly feeLines: readonly PreviewFeeLine[];
  readonly warnings: readonly string[];
  readonly steps: readonly PreviewTransactionStep[];
  readonly createPlan?: AmmoraHardenedLaunchCreatePlan;
  readonly market?: DiscoveredMarket;
  readonly expectedCurve?: Address;
  readonly expectedToken?: Address;
  readonly expectedSwapMeta?: {
    readonly baseForQuote: boolean;
    readonly requestedAmountIn: bigint;
    readonly minimumAmountOut: bigint;
  };
}

export interface ReconciledTxResult {
  readonly txHash: Hex;
  readonly blockNumber: bigint;
  readonly summary: string;
  readonly launchReceipt?: AmmoraV4LaunchReceipt;
  readonly swapReceipt?: AmmoraV4SwapReceipt;
  readonly migrationReceipt?: AmmoraV4MigrationReceipt;
}

const LAUNCH_CREATED_EVENT = ammoraLaunchFactoryV4Abi.find(
  (item) => item.type === 'event' && item.name === 'LaunchCreated'
);

function parseInlineMetadataUri(uri: string): Partial<TokenMetadataInfo> {
  if (!uri) return {};
  try {
    if (uri.startsWith('data:application/json,')) {
      const jsonStr = decodeURIComponent(uri.slice('data:application/json,'.length));
      const parsed = JSON.parse(jsonStr) as Record<string, unknown>;
      return {
        name: typeof parsed.name === 'string' ? parsed.name : undefined,
        symbol: typeof parsed.symbol === 'string' ? parsed.symbol : undefined,
        description: typeof parsed.description === 'string' ? parsed.description : undefined,
        image: typeof parsed.image === 'string' ? parsed.image : undefined,
        website: typeof parsed.website === 'string' ? parsed.website : undefined,
        twitter: typeof parsed.twitter === 'string' ? parsed.twitter : undefined,
      };
    }
    if (uri.startsWith('data:application/json;base64,')) {
      const raw = atob(uri.slice('data:application/json;base64,'.length));
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return {
        name: typeof parsed.name === 'string' ? parsed.name : undefined,
        symbol: typeof parsed.symbol === 'string' ? parsed.symbol : undefined,
        description: typeof parsed.description === 'string' ? parsed.description : undefined,
        image: typeof parsed.image === 'string' ? parsed.image : undefined,
      };
    }
  } catch {
    // Ignore malformed inline metadata
  }
  return {};
}

export async function verifyAndLoadCatalog(): Promise<VerifiedCatalogState> {
  const blockNumber = await giwaPublicClient.getBlockNumber();

  const [ctx, policy, firstBuy, configList] = await Promise.all([
    verifyAmmoraPortableDeploymentAtBlock(
      giwaPublicClient,
      PINNED_HARDENED_DEPLOYMENT,
      blockNumber
    ),
    getAmmoraProtocolFeePolicyV1(
      giwaPublicClient,
      PINNED_HARDENED_DEPLOYMENT.contracts.feePolicy,
      blockNumber
    ),
    readAmmoraHardenedFirstBuyReadiness(giwaPublicClient, {
      stack: PINNED_HARDENED_STACK,
      blockNumber,
    }),
    readAmmoraHardenedLaunchConfigs(giwaPublicClient, {
      stack: PINNED_HARDENED_STACK,
      blockNumber,
    }),
  ]);

  const presets = buildApprovedPresetsFromConfigs(configList.configs);

  return {
    blockNumber,
    blockHash: ctx.blockHash,
    runtimeVerified: true,
    firstBuyReady: firstBuy.ready,
    protocolTradingFeeShareBps: policy.protocolTradingFeeShareBps,
    protocolPoolCreationFeeShareBps: policy.protocolPoolCreationFeeShareBps,
    protocolLiquidityMigrationFeeBps: policy.protocolLiquidityMigrationFeeBps,
    protocolTreasury: policy.protocolTreasury,
    presets,
    totalConfigsOnRegistry: configList.configs.length,
  };
}

async function readErc20Metadata(token: Address): Promise<{
  name: string;
  symbol: string;
  decimals: number;
}> {
  const [name, symbol, decimals] = await Promise.all([
    giwaPublicClient
      .readContract({ address: token, abi: erc20Abi, functionName: 'name' })
      .catch(() => 'Unknown Token'),
    giwaPublicClient
      .readContract({ address: token, abi: erc20Abi, functionName: 'symbol' })
      .catch(() => 'TOKEN'),
    giwaPublicClient
      .readContract({ address: token, abi: erc20Abi, functionName: 'decimals' })
      .catch(() => 9),
  ]);
  return {
    name: String(name),
    symbol: String(symbol),
    decimals: Number(decimals),
  };
}

const configSnapshotCache = new Map<string, AmmoraV4ConfigSnapshot>();

async function readCachedConfig(
  registry: Address,
  configId: bigint,
  blockNumber: bigint
): Promise<AmmoraV4ConfigSnapshot | null> {
  const key = `${registry.toLowerCase()}:${configId.toString()}`;
  const cached = configSnapshotCache.get(key);
  if (cached) return cached;
  try {
    const snap = await getAmmoraV4ConfigAtBlock(giwaPublicClient, registry, configId, blockNumber);
    configSnapshotCache.set(key, snap);
    return snap;
  } catch {
    return null;
  }
}

export async function inspectCurveMarket(
  curveAddress: Address,
  stackHint?: LaunchStackId,
  metadataURIHint?: string,
  createdBlockHint?: bigint,
  pinnedBlockNumber?: bigint
): Promise<DiscoveredMarket> {
  if (!isAddress(curveAddress)) {
    throw new Error('Invalid curve address format.');
  }

  const blockNumber = pinnedBlockNumber ?? (await giwaPublicClient.getBlockNumber());
  // If stackHint is explicitly known from factory logs, query only that stack first
  const stacksToTry: LaunchStackId[] = stackHint
    ? [stackHint]
    : ['hardened', 'auto-route'];

  let resolvedStack: StackCoreAddresses | null = null;
  let state: AmmoraV4LaunchCurveState | null = null;
  let progress: DiscoveredMarket['progress'] | null = null;
  let lastError: unknown = null;

  for (const sid of stacksToTry) {
    const stack = LAUNCH_STACKS[sid];
    try {
      const curveClient = new AmmoraV4LaunchCurveClient(giwaPublicClient, curveAddress, {
        launchFactory: stack.launchFactory,
        feePolicy: stack.feePolicy,
      });
      const [s, p] = await Promise.all([
        curveClient.getStateAtBlock(blockNumber),
        curveClient.getMigrationProgressAtBlock(blockNumber),
      ]);
      resolvedStack = stack;
      state = s;
      progress = p;
      break;
    } catch (err) {
      lastError = err;
    }
  }

  if (!resolvedStack || !state || !progress) {
    const msg =
      lastError instanceof Error
        ? lastError.message
        : 'Curve could not be authenticated against GIWA Sepolia pinned deployments.';
    throw new Error(msg);
  }

  const [erc20Meta, configSnapshot] = await Promise.all([
    readErc20Metadata(state.baseToken),
    readCachedConfig(resolvedStack.configRegistry, state.configId, blockNumber),
  ]);

  const inlineMeta = metadataURIHint ? parseInlineMetadataUri(metadataURIHint) : {};
  const creatorShareBps = configSnapshot?.config.creatorShareOfNonProtocolBps ?? 3000;
  const postMigFeeBps = configSnapshot?.config.postMigrationFeeBps ?? 100;
  const migrationMode = configSnapshot?.config.migrationMode ?? 0;
  const fees = computeEffectiveFeeRates(
    state.currentFeeBps,
    creatorShareBps,
    postMigFeeBps
  );

  const surplusRaw = previewSurplus(state);
  const migrationFeePreview = previewAmmoraLiquidityMigrationFee(state.quoteReserve);
  const isQuarantined = isQuarantinedConfig(
    resolvedStack.configRegistry,
    state.configId,
    configSnapshot?.configHash
  );
  const migrationReserveShortfall =
    state.status === 2 &&
    state.migrationBaseThreshold > 0n &&
    state.baseReserve < state.migrationBaseThreshold;

  return {
    curve: curveAddress,
    token: state.baseToken,
    creator: state.creator,
    stackId: resolvedStack.id,
    stackLabel: resolvedStack.label,
    configId: state.configId,
    configHash: configSnapshot?.configHash,
    createdBlock: createdBlockHint,
    metadata: {
      name: inlineMeta.name || erc20Meta.name,
      symbol: inlineMeta.symbol || erc20Meta.symbol,
      decimals: erc20Meta.decimals,
      description: inlineMeta.description,
      image: inlineMeta.image,
      website: inlineMeta.website,
      twitter: inlineMeta.twitter,
      metadataURI: metadataURIHint,
    },
    state,
    progress,
    configSnapshot,
    fees,
    creatorShareOfNonProtocolBps: creatorShareBps,
    migrationMode,
    surplusRaw,
    migrationFeePreview,
    isQuarantined,
    migrationReserveShortfall,
  };
}

/**
 * Discovers live on-chain launches on GIWA Sepolia using bounded <=8,000-block log queries
 * (respecting GIWA Sepolia's 10,000-block RPC eth_getLogs limit).
 */
export async function discoverRecentLaunches(limit = 6): Promise<{
  blockNumber: bigint;
  markets: DiscoveredMarket[];
}> {
  const blockNumber = await giwaPublicClient.getBlockNumber();
  const fromBlock = blockNumber > 8_000n ? blockNumber - 8_000n : 0n;

  if (!LAUNCH_CREATED_EVENT) {
    return { blockNumber, markets: [] };
  }

  const [hardenedLogs, autoRouteLogs] = await Promise.all([
    giwaPublicClient
      .getLogs({
        address: PINNED_HARDENED_DEPLOYMENT.contracts.launchFactory,
        event: LAUNCH_CREATED_EVENT as any,
        fromBlock,
        toBlock: blockNumber,
      })
      .catch(() => []),
    giwaPublicClient
      .getLogs({
        address: PINNED_AUTOROUTE_DEPLOYMENT.contracts.launch.factory,
        event: LAUNCH_CREATED_EVENT as any,
        fromBlock,
        toBlock: blockNumber,
      })
      .catch(() => []),
  ]);

  type RawLaunchLog = {
    curve: Address;
    stackId: LaunchStackId;
    metadataURI: string;
    blockNumber: bigint;
  };

  const combined: RawLaunchLog[] = [];
  for (const l of hardenedLogs as Array<{ args?: Record<string, unknown>; blockNumber: bigint }>) {
    if (typeof l.args?.curve === 'string') {
      combined.push({
        curve: l.args.curve as Address,
        stackId: 'hardened',
        metadataURI: typeof l.args.metadataURI === 'string' ? l.args.metadataURI : '',
        blockNumber: l.blockNumber,
      });
    }
  }
  for (const l of autoRouteLogs as Array<{ args?: Record<string, unknown>; blockNumber: bigint }>) {
    if (typeof l.args?.curve === 'string') {
      combined.push({
        curve: l.args.curve as Address,
        stackId: 'auto-route',
        metadataURI: typeof l.args.metadataURI === 'string' ? l.args.metadataURI : '',
        blockNumber: l.blockNumber,
      });
    }
  }

  // Sort newest first & deduplicate by curve address
  combined.sort((a, b) => (a.blockNumber > b.blockNumber ? -1 : 1));
  const seen = new Set<string>();
  const unique = combined.filter((item) => {
    const key = item.curve.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  // Hydrate sequentially at the same pinned block to avoid GIWA Sepolia RPC 429 bursts
  const slice = unique.slice(0, limit);
  const markets: DiscoveredMarket[] = [];
  for (const entry of slice) {
    try {
      const market = await inspectCurveMarket(
        entry.curve,
        entry.stackId,
        entry.metadataURI,
        entry.blockNumber,
        blockNumber
      );
      markets.push(market);
    } catch {
      // Skip curves that cannot be authenticated
    }
  }

  return { blockNumber, markets };
}

export async function readWalletTokenBalances(
  account: Address,
  tokenAddress?: Address
): Promise<{
  ethRaw: bigint;
  wethRaw: bigint;
  tokenRaw: bigint;
}> {
  const [ethRaw, wethRaw, tokenRaw] = await Promise.all([
    giwaPublicClient.getBalance({ address: account }),
    giwaPublicClient
      .readContract({
        address: GIWA_SEPOLIA_WETH,
        abi: erc20Abi,
        functionName: 'balanceOf',
        args: [account],
      })
      .catch(() => 0n),
    tokenAddress && isAddress(tokenAddress)
      ? giwaPublicClient
          .readContract({
            address: tokenAddress,
            abi: erc20Abi,
            functionName: 'balanceOf',
            args: [account],
          })
          .catch(() => 0n)
      : Promise.resolve(0n),
  ]);

  return { ethRaw, wethRaw, tokenRaw };
}

export async function quoteCurveTrade(
  market: DiscoveredMarket,
  side: 'buy' | 'sell',
  includedAmountIn: bigint,
  slippageBps: number
): Promise<TradeQuoteResult> {
  const stack = LAUNCH_STACKS[market.stackId];
  const blockNumber = await giwaPublicClient.getBlockNumber();
  const curveClient = new AmmoraV4LaunchCurveClient(giwaPublicClient, market.curve, {
    launchFactory: stack.launchFactory,
    feePolicy: stack.feePolicy,
  });

  const baseForQuote = side === 'sell';
  const quote = await curveClient.quoteExactInputAtBlock(
    includedAmountIn,
    baseForQuote,
    blockNumber
  );
  const fill = classifyAmmoraV4ExactInputFill(quote, baseForQuote);
  const feeBreakdown = previewAmmoraLaunchFeeDistribution(
    quote.fee,
    market.creatorShareOfNonProtocolBps,
    false
  );
  const minimumAmountOut =
    quote.amountOut > 0n ? minOutFromSlippage(quote.amountOut, BigInt(slippageBps)) : 0n;

  let blockedReason: string | null = null;
  if (market.state.status === 2) {
    blockedReason =
      'This curve has reached its graduation threshold (Ready to Migrate). Bonding-curve trading is closed; proceed to the Graduation tab to migrate liquidity.';
  } else if (market.state.status === 3) {
    blockedReason =
      'This token has already graduated to a liquidity pool. Bonding-curve swaps are permanently closed.';
  } else if (fill.kind === 'terminal-dust') {
    blockedReason =
      'Zero-output terminal dust fill detected by Ammora SDK. Increase or adjust your trade amount before signing.';
  } else if (fill.kind === 'partial' && baseForQuote) {
    blockedReason =
      'Partial sells are blocked by default to protect against unintended partial fills. Enter a smaller token sell amount.';
  } else if (quote.amountOut <= 0n) {
    blockedReason = 'Quote returned 0 output tokens. Increase your trade size.';
  }

  return {
    side,
    asOfBlock: quote.asOfBlock,
    inputSymbol: side === 'buy' ? 'WETH' : market.metadata.symbol,
    inputDecimals: side === 'buy' ? 18 : market.metadata.decimals,
    outputSymbol: side === 'buy' ? market.metadata.symbol : 'WETH',
    outputDecimals: side === 'buy' ? market.metadata.decimals : 18,
    quote,
    fill,
    feeBreakdown,
    // V4 collectFeeMode 0 collects fees in QuoteToken (WETH)
    feeTokenSymbol: 'WETH',
    feeTokenDecimals: 18,
    minimumAmountOut,
    slippageBps,
    blockedReason,
  };
}

export async function prepareCreateTokenPreview(params: {
  readonly preset: ApprovedLaunchPreset;
  readonly name: string;
  readonly symbol: string;
  readonly description: string;
  readonly imageUrl?: string;
  readonly website?: string;
  readonly twitter?: string;
  readonly account: Address | null;
}): Promise<TransactionPreviewPlan> {
  const { preset, name, symbol, description, imageUrl, website, twitter, account } = params;

  if (isQuarantinedConfig(preset.registry, preset.configId, preset.configHash)) {
    throw new Error(
      'Blocked: Quarantined Config #6 cannot be used for new launches due to insufficient graduation base reserve.'
    );
  }

  const blockNumber = await giwaPublicClient.getBlockNumber();
  const metadataObj: Record<string, string> = {
    name: name.trim(),
    symbol: symbol.trim().toUpperCase(),
    launchpad: PROJECT_PREFERENCES.name,
  };
  if (description.trim()) metadataObj.description = description.trim();
  if (imageUrl?.trim()) metadataObj.image = imageUrl.trim();
  if (website?.trim()) metadataObj.website = website.trim();
  if (twitter?.trim()) metadataObj.twitter = twitter.trim();

  const metadataURI = `data:application/json,${encodeURIComponent(JSON.stringify(metadataObj))}`;
  const launchInput = {
    name: name.trim(),
    symbol: symbol.trim().toUpperCase(),
    metadataURI,
    creatorMetadataURI: '',
    tokenDecimals: preset.tokenDecimals,
  };

  const creationFeeSplit = previewAmmoraPoolCreationFeeDistribution(preset.poolCreationFee);
  const feeLines: PreviewFeeLine[] = [
    {
      label: 'Pool Creation Fee',
      value: `${formatTokenAmount(preset.poolCreationFee, 18, 6)} ETH`,
      detail: `Protocol: ${formatTokenAmount(creationFeeSplit.protocolFee, 18, 6)} ETH · Partner: ${formatTokenAmount(creationFeeSplit.partnerFee, 18, 6)} ETH`,
    },
    {
      label: 'Bonding Curve Total Trade Fee',
      value: `${preset.fees.totalTradeFeePercent}% (${preset.fees.totalTradeFeeBps} bps)`,
      detail: `Protocol ${preset.fees.protocolFeePercent}% · Creator ${preset.fees.creatorFeePercent}% · Owner/Partner ${preset.fees.ownerPartnerFeePercent}%`,
    },
    {
      label: 'Post-Graduation Pool Fee',
      value: `${preset.fees.postMigrationFeePercent}%`,
      detail: `Liquidity migration protocol fee: ${preset.fees.liquidityMigrationFeePercent}%`,
    },
  ];

  const warnings: string[] = [
    'Review the predicted token/curve addresses and approved Config hash carefully. Token economics are immutable once created on-chain.',
  ];

  // If wallet connected, use full simulated planAmmoraHardenedLaunchCreate
  if (account) {
    const feeData = await giwaPublicClient
      .estimateFeesPerGas()
      .catch(() => ({ maxFeePerGas: 1_000_000_000n }));
    const maxFeePerGas = feeData.maxFeePerGas ?? 1_000_000_000n;

    const createPlan = await planAmmoraHardenedLaunchCreate(giwaPublicClient, {
      blockNumber,
      stack: PINNED_HARDENED_STACK,
      account,
      configId: preset.configId,
      expectedConfigHash: preset.configHash,
      launch: launchInput,
      expectedPoolCreationFeeNativeRaw: preset.poolCreationFee,
      gas: {
        maxFeePerGasNativeRaw: maxFeePerGas > 0n ? maxFeePerGas : 1_000_000_000n,
        safetyMarginBps: 2000n,
      },
    });

    const cappedGas = gasWithinCap(createPlan.estimatedGasUnits);
    feeLines.push({
      label: 'Estimated Gas (with 20% GIWA cap buffer)',
      value: `${cappedGas.toLocaleString()} gas`,
      detail: `Max fee cap: ${formatTokenAmount(createPlan.maxFeePerGasNativeRaw, 9, 4)} gwei`,
    });

    return {
      kind: 'CREATE_LAUNCH',
      title: `Create Token: ${launchInput.name} (${launchInput.symbol})`,
      subtitle: `Hardened V4 LaunchFactory · Approved Config #${preset.configId.toString()}`,
      chainId: GIWA_SEPOLIA_CHAIN_ID,
      asOfBlock: createPlan.asOfBlock,
      stackLabel: LAUNCH_STACKS.hardened.label,
      requiresWalletConnection: false,
      createPlan,
      expectedToken: createPlan.predictedToken,
      expectedCurve: createPlan.predictedCurve,
      summaryRows: [
        { label: 'Token Name / Symbol', value: `${launchInput.name} (${launchInput.symbol})` },
        { label: 'Approved Config', value: `#${preset.configId.toString()} (${preset.migrationModeLabel})` },
        { label: 'Config Hash', value: shortenAddress(preset.configHash, 8), mono: true },
        { label: 'Predicted Token', value: createPlan.predictedToken, mono: true },
        { label: 'Predicted Curve', value: createPlan.predictedCurve, mono: true },
        {
          label: 'Total Supply',
          value: `${formatTokenAmount(preset.totalSupply, preset.tokenDecimals, 0)} ${launchInput.symbol}`,
        },
        {
          label: 'Graduation Target',
          value: `${formatTokenAmount(preset.migrationQuoteThreshold, 18, 4)} WETH net reserve`,
        },
        { label: 'LaunchFactory Target', value: createPlan.transaction.to, mono: true },
      ],
      feeLines,
      warnings,
      steps: [
        {
          id: 'create-launch',
          label: 'Create Token & Bonding Curve',
          description: `Calls createLaunchWithTokenConfig on pinned Hardened LaunchFactory (${shortenAddress(createPlan.transaction.to)})`,
          to: createPlan.transaction.to,
          data: createPlan.transaction.data,
          value: createPlan.transaction.value ?? 0n,
          gasLimit: cappedGas,
          estimatedGasUnits: createPlan.estimatedGasUnits,
          kind: 'CREATE_LAUNCH',
        },
      ],
    };
  }

  // Read-only preview when no wallet is connected yet
  const previewAccount = preset.owner;
  const predicted = await getAmmoraV4PredictedLaunchAtBlock(
    giwaPublicClient,
    preset.launchFactory,
    previewAccount,
    preset.configId,
    metadataURI,
    blockNumber
  );
  const built = buildCreateAmmoraV4Launch(launchInput, preset.configId, preset.poolCreationFee);
  warnings.unshift(
    'Read-only preview mode: connect a wallet on GIWA Sepolia to simulate from your address and enable transaction signing.'
  );

  return {
    kind: 'CREATE_LAUNCH',
    title: `Preview Token Creation: ${launchInput.name} (${launchInput.symbol})`,
    subtitle: `Hardened V4 LaunchFactory · Approved Config #${preset.configId.toString()}`,
    chainId: GIWA_SEPOLIA_CHAIN_ID,
    asOfBlock: predicted.asOfBlock,
    stackLabel: LAUNCH_STACKS.hardened.label,
    requiresWalletConnection: true,
    expectedToken: predicted.token,
    expectedCurve: predicted.curve,
    summaryRows: [
      { label: 'Token Name / Symbol', value: `${launchInput.name} (${launchInput.symbol})` },
      { label: 'Approved Config', value: `#${preset.configId.toString()} (${preset.migrationModeLabel})` },
      { label: 'Config Hash', value: shortenAddress(preset.configHash, 8), mono: true },
      { label: 'LaunchFactory Target', value: preset.launchFactory, mono: true },
      {
        label: 'Total Supply',
        value: `${formatTokenAmount(preset.totalSupply, preset.tokenDecimals, 0)} ${launchInput.symbol}`,
      },
      {
        label: 'Graduation Target',
        value: `${formatTokenAmount(preset.migrationQuoteThreshold, 18, 4)} WETH net reserve`,
      },
    ],
    feeLines,
    warnings,
    steps: [
      {
        id: 'create-launch',
        label: 'Create Token & Bonding Curve',
        description: 'Connect your wallet to simulate with your sender address and confirm.',
        to: preset.launchFactory,
        data: built.data,
        value: built.value,
        kind: 'CREATE_LAUNCH',
      },
    ],
  };
}

export async function prepareTradePreview(params: {
  readonly market: DiscoveredMarket;
  readonly quoteResult: TradeQuoteResult;
  readonly account: Address | null;
  readonly deadlineMinutes?: number;
}): Promise<TransactionPreviewPlan> {
  const { market, quoteResult, account, deadlineMinutes = 15 } = params;
  if (quoteResult.blockedReason) {
    throw new Error(quoteResult.blockedReason);
  }

  const stack = LAUNCH_STACKS[market.stackId];
  const curveClient = new AmmoraV4LaunchCurveClient(giwaPublicClient, market.curve, {
    launchFactory: stack.launchFactory,
    feePolicy: stack.feePolicy,
  });

  const baseForQuote = quoteResult.side === 'sell';
  const deadline = BigInt(Math.floor(Date.now() / 1000) + deadlineMinutes * 60);
  // SDK requires a non-zero recipient address; when disconnected use a read-only preview recipient
  // (never broadcast: the preview modal requires connecting a wallet and rebuilding/signing as account)
  const recipient: Address =
    account ??
    (market.creator.toLowerCase() !== zeroAddress
      ? market.creator
      : ('0x000000000000000000000000000000000000dEaD' as Address));

  const swapPlan = await curveClient.planSwapExactInput({
    includedAmountIn: quoteResult.quote.amountIn,
    baseForQuote,
    allowPartialFill: quoteResult.fill.allowPartialFill,
    slippageBps: quoteResult.slippageBps,
    recipient,
    deadline,
  });

  const steps: PreviewTransactionStep[] = [];
  const warnings: string[] = [];

  if (quoteResult.fill.kind === 'graduation-boundary') {
    warnings.push(
      `Graduation boundary fill: the curve will consume ${formatTokenAmount(quoteResult.fill.consumedAmountIn, quoteResult.inputDecimals, 6)} ${quoteResult.inputSymbol} and refund ${formatTokenAmount(quoteResult.fill.refundableAmountIn, quoteResult.inputDecimals, 6)} ${quoteResult.inputSymbol} to your wallet. Migration to the liquidity pool is a separate transaction.`
    );
  }

  if (account) {
    const approvalPlans = await planERC20Approvals(
      giwaPublicClient,
      account,
      swapPlan.approvalRequirements
    );
    for (const plan of approvalPlans) {
      for (const tx of plan.transactions) {
        let gasLimit: bigint | undefined;
        let estimatedGasUnits: bigint | undefined;
        try {
          estimatedGasUnits = await giwaPublicClient.estimateGas({
            account,
            to: tx.to,
            data: tx.data,
            value: tx.value ?? 0n,
          });
          gasLimit = gasWithinCap(estimatedGasUnits);
        } catch {
          // Leave gas undefined if wallet has zero ETH for gas estimation
        }
        steps.push({
          id: `approve-${plan.requirement.token}`,
          label: `Approve Exact ${quoteResult.inputSymbol} Spend`,
          description: `Grants exact allowance of ${formatTokenAmount(plan.requirement.amount, quoteResult.inputDecimals, 6)} ${quoteResult.inputSymbol} (never unlimited) to curve ${shortenAddress(plan.requirement.spender)}`,
          to: tx.to,
          data: tx.data,
          value: tx.value ?? 0n,
          gasLimit,
          estimatedGasUnits,
          kind: 'APPROVE',
        });
      }
    }
  } else {
    warnings.push(
      'Read-only preview mode: connect a wallet on GIWA Sepolia to check your exact ERC-20 allowance and sign.'
    );
  }

  let swapGasLimit: bigint | undefined;
  let swapEstimatedGas: bigint | undefined;
  if (account && steps.length === 0) {
    try {
      swapEstimatedGas = await giwaPublicClient.estimateGas({
        account,
        to: swapPlan.transaction.to,
        data: swapPlan.transaction.data,
        value: swapPlan.transaction.value ?? 0n,
      });
      swapGasLimit = gasWithinCap(swapEstimatedGas);
    } catch {
      warnings.push(
        `Swap simulation could not estimate gas right now (verify you hold at least ${formatTokenAmount(quoteResult.quote.amountIn, quoteResult.inputDecimals, 6)} ${quoteResult.inputSymbol} and ETH for gas).`
      );
    }
  } else if (steps.length > 0) {
    warnings.push(
      'Two-step plan: Step 1 approves exact ERC-20 spend, then Step 2 executes the bonding-curve swap. Each signature requires your confirmation.'
    );
  }

  steps.push({
    id: 'bonding-curve-swap',
    label:
      quoteResult.side === 'buy'
        ? `Buy ${market.metadata.symbol} on Bonding Curve`
        : `Sell ${market.metadata.symbol} on Bonding Curve`,
    description: `Executes swapExactInput on verified V4 curve ${shortenAddress(market.curve)}`,
    to: swapPlan.transaction.to,
    data: swapPlan.transaction.data,
    value: swapPlan.transaction.value ?? 0n,
    gasLimit: swapGasLimit,
    estimatedGasUnits: swapEstimatedGas,
    kind: 'SWAP',
  });

  const feeLines: PreviewFeeLine[] = [
    {
      label: `Expected Curve Trade Fee (${market.fees.totalTradeFeePercent}%)`,
      value: `${formatTokenAmount(quoteResult.quote.fee, quoteResult.feeTokenDecimals, 6)} ${quoteResult.feeTokenSymbol}`,
      detail: `Protocol: ${formatTokenAmount(quoteResult.feeBreakdown.protocolFeeNet, quoteResult.feeTokenDecimals, 6)} · Creator: ${formatTokenAmount(quoteResult.feeBreakdown.creatorFee, quoteResult.feeTokenDecimals, 6)} · Owner/Partner: ${formatTokenAmount(quoteResult.feeBreakdown.partnerFee, quoteResult.feeTokenDecimals, 6)} ${quoteResult.feeTokenSymbol}`,
    },
    {
      label: 'Slippage Tolerance',
      value: `${(quoteResult.slippageBps / 100).toFixed(2)}%`,
      detail: `Minimum guaranteed output: ${formatTokenAmount(swapPlan.quote.minimumAmountOut, quoteResult.outputDecimals, 6)} ${quoteResult.outputSymbol}`,
    },
  ];
  if (swapGasLimit) {
    feeLines.push({
      label: 'Estimated Swap Gas Limit (GIWA cap-safe)',
      value: `${swapGasLimit.toLocaleString()} gas`,
    });
  }

  return {
    kind: quoteResult.side === 'buy' ? 'BUY' : 'SELL',
    title:
      quoteResult.side === 'buy'
        ? `Buy ${market.metadata.symbol} with WETH`
        : `Sell ${market.metadata.symbol} for WETH`,
    subtitle: `${market.stackLabel} · Curve ${shortenAddress(market.curve)}`,
    chainId: GIWA_SEPOLIA_CHAIN_ID,
    asOfBlock: swapPlan.quote.asOfBlock,
    stackLabel: market.stackLabel,
    requiresWalletConnection: !account,
    market,
    expectedCurve: market.curve,
    expectedToken: market.token,
    expectedSwapMeta: {
      baseForQuote,
      requestedAmountIn: quoteResult.quote.amountIn,
      minimumAmountOut: swapPlan.quote.minimumAmountOut,
    },
    summaryRows: [
      {
        label: 'Input Amount',
        value: `${formatTokenAmount(quoteResult.quote.amountIn, quoteResult.inputDecimals, 6)} ${quoteResult.inputSymbol}`,
      },
      {
        label: 'Expected Output',
        value: `${formatTokenAmount(quoteResult.quote.amountOut, quoteResult.outputDecimals, 6)} ${quoteResult.outputSymbol}`,
      },
      {
        label: 'Minimum Received',
        value: `${formatTokenAmount(swapPlan.quote.minimumAmountOut, quoteResult.outputDecimals, 6)} ${quoteResult.outputSymbol}`,
      },
      { label: 'Fill Classification', value: quoteResult.fill.kind },
      { label: 'Target Curve', value: market.curve, mono: true },
      { label: 'Deadline', value: new Date(Number(deadline) * 1000).toLocaleTimeString() },
    ],
    feeLines,
    warnings,
    steps,
  };
}

export async function prepareMigratePreview(
  market: DiscoveredMarket,
  account: Address | null
): Promise<TransactionPreviewPlan> {
  if (market.isQuarantined) {
    throw new Error(
      'This curve uses quarantined Config #6 and cannot safely migrate due to insufficient reserved base inventory.'
    );
  }
  if (market.state.status !== 2) {
    throw new Error(
      market.state.status === 3
        ? 'This curve has already migrated to its canonical liquidity pool.'
        : 'Curve is not yet Ready to Migrate (status 2). Continue bonding-curve buys until the quote threshold is reached.'
    );
  }

  const stack = LAUNCH_STACKS[market.stackId];
  const blockNumber = await giwaPublicClient.getBlockNumber();
  const curveClient = new AmmoraV4LaunchCurveClient(giwaPublicClient, market.curve, {
    launchFactory: stack.launchFactory,
    feePolicy: stack.feePolicy,
  });

  const plan = await curveClient.planMigrateAtBlock(blockNumber);
  const migFee = previewAmmoraLiquidityMigrationFee(market.state.quoteReserve);

  let gasLimit: bigint | undefined;
  let estimatedGasUnits: bigint | undefined;
  const warnings: string[] = [];

  if (account) {
    try {
      estimatedGasUnits = await giwaPublicClient.estimateGas({
        account,
        to: plan.transaction.to,
        data: plan.transaction.data,
        value: plan.transaction.value ?? 0n,
      });
      gasLimit = gasWithinCap(estimatedGasUnits);
    } catch (err) {
      warnings.push(
        `Migration simulation warning: ${err instanceof Error ? err.message : 'Unable to estimate gas.'}`
      );
    }
  } else {
    warnings.push(
      'Connect any funded wallet on GIWA Sepolia to execute this permissionless graduation migration.'
    );
  }

  return {
    kind: 'MIGRATE',
    title: `Graduate & Migrate ${market.metadata.symbol}`,
    subtitle: `Permissionless migrate() on ${market.stackLabel}`,
    chainId: GIWA_SEPOLIA_CHAIN_ID,
    asOfBlock: plan.asOfBlock,
    stackLabel: market.stackLabel,
    requiresWalletConnection: !account,
    market,
    expectedCurve: market.curve,
    expectedToken: market.token,
    summaryRows: [
      { label: 'Token', value: `${market.metadata.name} (${market.metadata.symbol})` },
      { label: 'Curve Address', value: market.curve, mono: true },
      {
        label: 'Quote Reserve to Seed',
        value: `${formatTokenAmount(market.state.quoteReserve, 18, 6)} WETH`,
      },
      {
        label: 'Base Reserve Available',
        value: `${formatTokenAmount(market.state.baseReserve, market.metadata.decimals, 2)} ${market.metadata.symbol}`,
      },
      {
        label: 'Destination Pool Mode',
        value: market.migrationMode === 1 ? 'Compounding V4' : 'Concentrated V4',
      },
      { label: 'Graduation Adapter', value: market.state.graduationAdapter, mono: true },
    ],
    feeLines: [
      {
        label: `Protocol Liquidity Migration Fee (${market.fees.liquidityMigrationFeePercent}%)`,
        value: `${formatTokenAmount(migFee.protocolFee, 18, 6)} WETH`,
        detail: `Net quote after migration fee: ${formatTokenAmount(migFee.amountAfterFee, 18, 6)} WETH`,
      },
      ...(gasLimit
        ? [{ label: 'Estimated Migration Gas Limit', value: `${gasLimit.toLocaleString()} gas` }]
        : []),
    ],
    warnings,
    steps: [
      {
        id: 'migrate-curve',
        label: 'Execute Permissionless Graduation Migration',
        description: `Migrates bonding-curve reserves into the canonical ${market.migrationMode === 1 ? 'Compounding' : 'Concentrated'} pool.`,
        to: plan.transaction.to,
        data: plan.transaction.data,
        value: plan.transaction.value ?? 0n,
        gasLimit,
        estimatedGasUnits,
        kind: 'MIGRATE',
      },
    ],
  };
}

export async function prepareWrapEthPreview(
  amountRaw: bigint,
  account: Address | null
): Promise<TransactionPreviewPlan> {
  const blockNumber = await giwaPublicClient.getBlockNumber();
  const tx = planWrapNative(GIWA_SEPOLIA_WETH, amountRaw);
  let gasLimit: bigint | undefined;
  let estimatedGasUnits: bigint | undefined;
  if (account) {
    try {
      estimatedGasUnits = await giwaPublicClient.estimateGas({
        account,
        to: tx.to,
        data: tx.data,
        value: tx.value,
      });
      gasLimit = gasWithinCap(estimatedGasUnits);
    } catch {
      // ignore
    }
  }

  return {
    kind: 'WRAP',
    title: `Wrap ${formatTokenAmount(amountRaw, 18, 6)} ETH → WETH`,
    subtitle: 'GIWA Sepolia Wrapped Ether (0x4200…0006)',
    chainId: GIWA_SEPOLIA_CHAIN_ID,
    asOfBlock: blockNumber,
    stackLabel: 'GIWA Sepolia Native Wrapper',
    requiresWalletConnection: !account,
    summaryRows: [
      { label: 'Send Native ETH', value: `${formatTokenAmount(amountRaw, 18, 6)} ETH` },
      { label: 'Receive Quote Asset', value: `${formatTokenAmount(amountRaw, 18, 6)} WETH` },
      { label: 'WETH Contract', value: GIWA_SEPOLIA_WETH, mono: true },
    ],
    feeLines: [
      {
        label: 'Protocol Wrap Fee',
        value: '0 ETH (1:1 wrap)',
        detail: 'Standard GIWA Sepolia network gas only.',
      },
      ...(gasLimit
        ? [{ label: 'Estimated Gas Limit', value: `${gasLimit.toLocaleString()} gas` }]
        : []),
    ],
    warnings: [
      'Ammora V4 bonding curves use WETH (ERC-20) as the quote asset. Keep a small ETH balance for transaction gas.',
    ],
    steps: [
      {
        id: 'wrap-eth',
        label: 'Deposit ETH to WETH',
        description: `Calls deposit() on GIWA Sepolia WETH (${shortenAddress(GIWA_SEPOLIA_WETH)})`,
        to: tx.to,
        data: tx.data,
        value: tx.value,
        gasLimit,
        estimatedGasUnits,
        kind: 'WRAP',
      },
    ],
  };
}

export function reconcileTransactionReceipt(
  plan: TransactionPreviewPlan,
  receipt: TransactionReceipt,
  txHash: Hex
): ReconciledTxResult {
  if (plan.kind === 'CREATE_LAUNCH') {
    if (plan.createPlan) {
      const resolved = resolveAmmoraHardenedLaunchCreateReceipt(
        receipt,
        plan.createPlan,
        txHash,
        PINNED_HARDENED_STACK
      );
      return {
        txHash,
        blockNumber: resolved.receiptBlockNumber,
        summary: `Token launched at ${shortenAddress(resolved.token)} with bonding curve ${shortenAddress(resolved.curve)} (Config #${resolved.configId.toString()}).`,
        launchReceipt: {
          token: resolved.token,
          curve: resolved.curve,
          creator: resolved.creator,
          configId: resolved.configId,
          configHash: resolved.configHash,
          protocolVersion: 4,
          metadataURI: resolved.metadataURI,
          receiptBlockNumber: resolved.receiptBlockNumber,
        },
      };
    }
    const parsed = parseAmmoraV4LaunchCreatedReceipt(
      receipt,
      PINNED_HARDENED_DEPLOYMENT.contracts.launchFactory
    );
    return {
      txHash,
      blockNumber: parsed.receiptBlockNumber,
      summary: `Token launched at ${shortenAddress(parsed.token)} with curve ${shortenAddress(parsed.curve)}.`,
      launchReceipt: parsed,
    };
  }

  if ((plan.kind === 'BUY' || plan.kind === 'SELL') && plan.expectedCurve && plan.market) {
    const parsed = parseAmmoraV4SwapReceipt(receipt, plan.expectedCurve, {
      baseForQuote: plan.expectedSwapMeta?.baseForQuote,
      requestedAmountIn: plan.expectedSwapMeta?.requestedAmountIn,
      minimumAmountOut: plan.expectedSwapMeta?.minimumAmountOut,
    });
    const outDec = plan.kind === 'BUY' ? plan.market.metadata.decimals : 18;
    const outSym = plan.kind === 'BUY' ? plan.market.metadata.symbol : 'WETH';
    return {
      txHash,
      blockNumber: parsed.receiptBlockNumber,
      summary: `Swap confirmed: received ${formatTokenAmount(parsed.amountOut, outDec, 6)} ${outSym} (fee paid: ${formatTokenAmount(parsed.fee, 18, 6)} WETH).`,
      swapReceipt: parsed,
    };
  }

  if (plan.kind === 'MIGRATE' && plan.expectedCurve) {
    const parsed = parseAmmoraV4MigratedReceipt(receipt, plan.expectedCurve);
    return {
      txHash,
      blockNumber: parsed.receiptBlockNumber,
      summary: `Graduation migration confirmed! Canonical pool deployed at ${shortenAddress(parsed.canonicalPool)}.`,
      migrationReceipt: parsed,
    };
  }

  return {
    txHash,
    blockNumber: receipt.blockNumber,
    summary: `Transaction confirmed in block #${receipt.blockNumber.toString()}.`,
  };
}
