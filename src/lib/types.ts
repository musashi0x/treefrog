export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' as const;
export const SOL_MINT = 'So11111111111111111111111111111111111111112' as const;

export const MAX_PORTFOLIO_TOKENS = 25;
export const COINGECKO_PRICE_BATCH_SIZE = 30;
export const TRAPPED_PRICE_IMPACT_THRESHOLD = 0.95;

export type DemoWalletId =
  | 'heavy-meme-bag'
  | 'drained-liquidity-pool'
  | 'long-tail-portfolio'
  | 'meteora-drained-bag'
  | 'meme-trencher';

export type DemoWalletLabel =
  | 'Heavy Meme Bag'
  | 'Drained Liquidity Pool'
  | 'Long-Tail Portfolio'
  | 'Meteora Drained Bag'
  | 'Meme Trencher';

export interface DemoWalletPreset {
  id: DemoWalletId;
  label: DemoWalletLabel;
  address: string;
  description: string;
}

export const DEMO_WALLET_PRESETS: readonly DemoWalletPreset[] = [
  {
    id: 'heavy-meme-bag',
    label: 'Heavy Meme Bag',
    address: 'G5DWbYaRv3JnhWNAWKH3JxHqxSg7gqy221saYTa93R39',
    description:
      'Live mainnet PumpSwap memecoin position showing real AMM slippage impact vs. spot valuation.',
  },
  {
    id: 'drained-liquidity-pool',
    label: 'Drained Liquidity Pool',
    address: '14XzRH71Qb5KBGktunQMJMtL7kzHYHcV97KcjwvoFJ35',
    description:
      'Live mainnet PumpSwap holder illustrating pool reserve depth and recent LP withdrawals.',
  },
  {
    id: 'long-tail-portfolio',
    label: 'Long-Tail Portfolio',
    address: 'GooabfPAN3qF6RTiz72xfCxDLJ3xPfcu1MwTzg4gViC4',
    description:
      'Active multi-token mainnet wallet (top 25 analyzed) mixing liquid bags with trapped positions.',
  },
  {
    id: 'meteora-drained-bag',
    label: 'Meteora Drained Bag',
    address: '6QJV79KqdBxntDqmsCHqvZTyENiJjP5iWzhknuabB7Kd',
    description:
      'Multi-token mainnet wallet holding PumpSwap and Meteora DAMM v2 long-tail positions.',
  },
  {
    id: 'meme-trencher',
    label: 'Meme Trencher',
    address: '7PSfe7RfpnddugK9MKiYqsxpMi37uqCZ4DTZtj5E4jnQ',
    description:
      'Active trencher wallet combining liquid SOL/memecoin bags with illiquid long-tail tokens.',
  },
] as const;

export interface PortfolioExitValueRequest {
  walletAddress: string;
  forceRefresh?: boolean;
}

export type TokenLiquidityStatus =
  | 'LIQUID'
  | 'HIGH_IMPACT'
  | 'ILLIQUID_TRAPPED';

export type ExitRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type PriceCollapseSeverity = 'NONE' | 'WARNING' | 'CRITICAL';

export interface CoinGeckoTokenSecurity {
  gtScore?: number;
  holderCount?: number;
  top10HolderPct?: number;
  mintAuthorityActive?: boolean;
  freezeAuthorityActive?: boolean;
  source: 'coingecko_token_info';
}

export interface ExitRiskFactor {
  id:
    | 'gt_score'
    | 'top_holders'
    | 'mint_authority'
    | 'freeze_authority'
    | 'pool_drain'
    | 'price_collapse'
    | 'liquidity_depth';
  label: string;
  detail: string;
  points: number;
  maxPoints: number;
  severity: 'ok' | 'warn' | 'danger';
}

export interface ExitRiskAssessment {
  score: number;
  level: ExitRiskLevel;
  label: string;
  provider: 'CoinGecko';
  factors: ExitRiskFactor[];
  security?: CoinGeckoTokenSecurity;
}

export type PortfolioDataSource = 'live' | 'demo_fallback';
export type TokenPriceSource = 'coingecko' | 'helius' | 'none';

export interface ExitCurvePoint {
  sellPct: 10 | 25 | 50 | 75 | 100;
  rawAmount: string;
  expectedOutUsd: number;
  priceImpactPct: number;
  routeAvailable: boolean;
}

export interface OhlcvCandle {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volumeUsd: number;
}

export type DrainStatus = 'Liquidity Drained' | 'Healthy' | 'Unknown';
export type DrainSeverity = 'NONE' | 'WARNING' | 'CRITICAL';
export type DrainDetectionMethod = 'liquidity_events' | 'reserve_delta' | 'none';

export interface PoolDrainSummary {
  poolAddress: string;
  dex: string;
  reserveInUsd: number;
  volume24hUsd: number;
  status?: DrainStatus;
  isDrained: boolean;
  drainSeverity: DrainSeverity;
  recentRemoveUsd: number;
  detectionMethod: DrainDetectionMethod | 'reserve_heuristic';
  summaryLabel?: string;
  baselineReserveInUsd?: number;
  reserveDropPct?: number;
  poolCreatedAt?: string;
  priceChange24hPct?: number;
  isPriceCollapsed?: boolean;
  priceCollapseSeverity?: PriceCollapseSeverity;
  priceDrop24hPct?: number;
  txns24hBuys?: number;
  txns24hSells?: number;
  fdvUsd?: number;
}

export interface SwapRouteHop {
  ammKey?: string;
  dexLabel: string;
  inputMint: string;
  outputMint: string;
  inputSymbol?: string;
  outputSymbol?: string;
  percent: number;
}

export interface TokenQuoteTrace {
  outputMint: string;
  outputSymbol: 'USDC' | 'SOL' | string;
  outAmountRaw?: string;
  solPriceUsd?: number;
  hops: SwapRouteHop[];
  source: 'jupiter_v2' | 'usdc_direct' | 'spot_fallback' | 'none';
}

export type ScanStageId = 'discover' | 'pricing' | 'routing' | 'drain';

export interface ScanStageTrace {
  id: ScanStageId;
  label: string;
  provider: string;
  durationMs: number;
  count: number;
  detail: string;
  status: 'ok' | 'degraded' | 'skipped';
}

export interface PortfolioScanTrace {
  totalDurationMs: number;
  stages: ScanStageTrace[];
}

export interface TokenExitBreakdown {
  mint: string;
  symbol: string;
  name: string;
  logoUri?: string;
  tokenProgram: 'spl-token' | 'token-2022';
  decimals: number;
  rawBalance: string;
  uiBalance: number;
  spotPriceUsd: number;
  priceSource?: TokenPriceSource;
  paperValueUsd: number;
  realExitValueUsd: number;
  lossUsd: number;
  haircutPct: number;
  priceImpactPct: number;
  routeFound: boolean;
  status: TokenLiquidityStatus;
  statusLabel: string;
  primaryPool?: PoolDrainSummary;
  quoteTrace?: TokenQuoteTrace;
  exitRisk?: ExitRiskAssessment;
}

export interface PortfolioExitValueResponse {
  walletAddress: string;
  scannedAt: string;
  cacheHit: boolean;
  degradedCache: boolean;
  dataSource?: PortfolioDataSource;
  totalPaperValueUsd: number;
  totalRealExitValueUsd: number;
  totalLossUsd: number;
  liquidityHaircutPct: number;
  totalFungibleTokensFound: number;
  analyzedTokenCount: number;
  truncated: boolean;
  tokens: TokenExitBreakdown[];
  scanTrace?: PortfolioScanTrace;
}

export interface LiquidityRemoveEvent {
  txHash?: string;
  timestamp: string;
  type: 'remove' | 'add';
  amountUsd: number;
}

export interface DrainRadarResponse {
  poolAddress: string;
  dex: string;
  status: DrainStatus;
  isDrained: boolean;
  drainSeverity: DrainSeverity;
  detectionMethod: DrainDetectionMethod;
  reserveInUsd: number;
  reserveUsd: number;
  baselineReserveInUsd?: number;
  reserveDropPct?: number;
  volume24hUsd: number;
  recentRemoveCount: number;
  recentRemoveTotalUsd: number;
  events: LiquidityRemoveEvent[];
  cacheHit: boolean;
  degraded?: boolean;
  dataSource?: PortfolioDataSource;
  poolCreatedAt?: string;
  priceChange24hPct?: number;
  isPriceCollapsed?: boolean;
  priceCollapseSeverity?: PriceCollapseSeverity;
  priceDrop24hPct?: number;
  txns24hBuys?: number;
  txns24hSells?: number;
  fdvUsd?: number;
  ohlcv24h?: OhlcvCandle[];
  checkedAt: string;
}

export interface SmartSplitRequest {
  inputMint: string;
  decimals: number;
  rawBalance: string;
  spotPriceUsd: number;
  poolAddress?: string;
  volume24hUsd: number;
  reserveInUsd?: number;
  priceChange24hPct?: number;
  isDrained?: boolean;
}

export interface SmartSplitOption {
  splits: 1 | 4 | 10;
  splitPct: 100 | 25 | 10;
  chunkRawAmount: string;
  chunkUsdPaper: number;
  perChunkExpectedOutUsd: number;
  totalExpectedOutUsd: number;
  estimatedPriceImpactPct: number;
  intervalMinutes: number;
  savingsUsdVsSingle: number;
  routeAvailable: boolean;
  totalWindowMinutes?: number;
  timeRiskCostUsd?: number;
  netExpectedOutUsd?: number;
  netSavingsUsdVsSingle?: number;
}

export interface SmartSplitTimeRiskSummary {
  provider: 'CoinGecko';
  candlesAnalyzed: number;
  hourlyDriftPct: number;
  hourlyVolatilityPct: number;
  isDrainedPool: boolean;
  verdict: 'EXIT_NOW' | 'SPLIT_4X' | 'SPLIT_10X';
  reason: string;
}

export interface SmartSplitResponse {
  inputMint: string;
  paperValueUsd: number;
  volume24hUsd: number;
  recommendedSplits: 1 | 4 | 10;
  options: [SmartSplitOption, SmartSplitOption, SmartSplitOption];
  curve?: ExitCurvePoint[];
  timeRisk?: SmartSplitTimeRiskSummary;
  cacheHit?: boolean;
}

export interface SwapTxRequest {
  userPublicKey: string;
  inputMint: string;
  outputMint?: string;
  amount: string;
  slippageBps?: number;
}

export interface SwapTxResponse {
  unsignedTransactionBase64: string;
  requestId?: string;
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  expectedOutUsd: number;
  priceImpactPct: number;
  lastValidBlockHeight?: number;
}

export interface ApiErrorResponse {
  error: string;
  code?: string;
  details?: Record<string, unknown>;
}

export type DiscoveryPoolKind = 'trending' | 'new';

export interface DiscoveredSolanaPool {
  poolAddress: string;
  mint: string;
  symbol: string;
  name: string;
  logoUri?: string;
  decimals: number;
  dex: string;
  priceUsd: number;
  reserveInUsd: number;
  volume24hUsd: number;
  priceChange24hPct?: number;
  poolCreatedAt?: string;
}

export interface DiscoveryPoolsResponse {
  kind: DiscoveryPoolKind;
  pools: DiscoveredSolanaPool[];
  dataSource: PortfolioDataSource;
  cacheHit: boolean;
}

export interface TokenExitReportRequest {
  mint: string;
  positionUsd: number;
  forceRefresh?: boolean;
}

export interface TokenExitReportResponse {
  mint: string;
  positionUsd: number;
  scannedAt: string;
  dataSource: PortfolioDataSource;
  token: TokenExitBreakdown;
  smartSplit: SmartSplitResponse;
  ohlcv24h?: OhlcvCandle[];
}

// ============================================================================
// Treefrog Guard — Pre-Trade Liquidity & Max Safe Buy Domain Types
// ============================================================================

export const GUARD_BUY_SIZE_PRESETS = [500, 1000, 5000, 10000] as const;
export const GUARD_CURVE_ANCHOR_USD = [250, 1000, 2500, 10000, 25000] as const;

export type GuardInputAsset = 'USDC' | 'SOL';

export type TrapVerdict =
  | 'SAFE'
  | 'CAUTION'
  | 'HIGH_RISK'
  | 'TRAP_UNSELLABLE';

// ----------------------------------------------------------------------------
// Safe / Avoid Discovery Lists — Quick Verdict Domain Types
// ----------------------------------------------------------------------------

export type QuickVerdictStatus = TrapVerdict | 'UNVERIFIED';

export type QuickVerdictUnverifiedReason =
  | 'RATE_LIMITED'
  | 'TIMEOUT'
  | 'UPSTREAM_ERROR'
  | 'NO_DEMO_DATA';

export interface QuickVerdictResult {
  mint: string;
  /** Snapped scan size (nearest buy preset) in USD. */
  sizeUsd: number;
  status: QuickVerdictStatus;
  label: string;
  /** Round-trip cost in percentage points (0..100); absent when UNVERIFIED. */
  roundTripLossPct?: number;
  topReason: string;
  unverifiedReason?: QuickVerdictUnverifiedReason;
  dataSource: PortfolioDataSource;
  cacheHit: boolean;
  scannedAt: string;
}

export interface SafeListEntry {
  pool: DiscoveredSolanaPool;
  verdict: QuickVerdictResult;
}

export interface SafeListGroups<T = SafeListEntry> {
  safe: T[];
  caution: T[];
  avoid: T[];
  unverified: T[];
}

export interface SafeListResponse {
  kind: DiscoveryPoolKind;
  sizeUsd: number;
  dataSource: PortfolioDataSource;
  groups: SafeListGroups;
  scannedAt: string;
}

export interface RoundTripQuotePoint {
  buyUsd: number;
  buyRouteAvailable: boolean;
  sellRouteAvailable: boolean;
  tokenOutRaw: string;
  tokenOutUi: number;
  /** Entry slippage/price impact in percentage points (0..100). */
  entryImpactPct: number;
  /** Exit slippage/price impact in percentage points (0..100). */
  exitImpactPct: number;
  roundTripProceedsUsd: number;
  roundTripLossUsd: number;
  /** Total round-trip loss in percentage points (0..100). */
  roundTripLossPct: number;
  trapped: boolean;
  quoteAsset: GuardInputAsset;
  buyHops?: SwapRouteHop[];
  sellHops?: SwapRouteHop[];
}

export interface MaxSafeBuyThreshold {
  tolerancePct: 2 | 5 | 10;
  maxBuyUsd: number;
  /** True when even the largest sampled curve point stays at or below tolerancePct. */
  exceedsSampledMax: boolean;
}

export interface MaxSafeBuyThresholds {
  at2Pct: MaxSafeBuyThreshold;
  at5Pct: MaxSafeBuyThreshold;
  at10Pct: MaxSafeBuyThreshold;
  /** Recommended Max Safe Buy USD (anchored to the 5% round-trip loss tolerance). */
  recommendedMaxBuyUsd: number;
  sampledMaxUsd: number;
}

export interface LpDrainStressScenario {
  /** Simulated LP reserve drop in percentage points (0..90). */
  drainPct: number;
  baselineReserveUsd: number;
  postDrainReserveUsd: number;
  /** Projected exit impact under post-drain depth in percentage points (0..100). */
  projectedExitImpactPct: number;
  /** Additional exit slippage vs. baseline in percentage points (0..100). */
  additionalSlippagePct: number;
  projectedProceedsUsd: number;
  projectedRoundTripLossUsd: number;
  /** Projected round-trip loss under post-drain depth in percentage points (0..100). */
  projectedRoundTripLossPct: number;
  verdict: TrapVerdict;
  becomesHighImpact: boolean;
  becomesTrapped: boolean;
}

export interface LpDrainStressSummary {
  available: boolean;
  unavailableReason?: string;
  baselineReserveUsd: number;
  /** Precomputed 25%, 50%, and 75% LP drain stress scenarios. */
  presets: LpDrainStressScenario[];
}

export interface CombinedBagImpact {
  walletAddress: string;
  existingRawBalance: string;
  existingUiBalance: number;
  existingValueUsd: number;
  newBuyUsd: number;
  combinedPositionUsd: number;
  standaloneExitImpactPct: number;
  combinedExitImpactPct: number;
  standaloneRoundTripLossPct: number;
  combinedRoundTripLossPct: number;
  combinedExitProceedsUsd: number;
  maxSafeAdditionalBuyUsd: number;
  trapped: boolean;
}

export interface SmartSplitEntryOption {
  splits: 1 | 4 | 10;
  trancheBuyUsd: number;
  /** USDC raw amount per tranche (6 decimals). */
  trancheInputRaw: string;
  estimatedEntryImpactPct: number;
  estimatedRoundTripLossPct: number;
  estimatedProceedsUsd: number;
  savingsUsdVsSingle: number;
  intervalMinutes: number;
  totalWindowMinutes: number;
  routeAvailable: boolean;
}

export interface SmartSplitEntryPlan {
  targetBuyUsd: number;
  safeBuyUsd: number;
  recommendedSplits: 1 | 4 | 10;
  options: [
    SmartSplitEntryOption,
    SmartSplitEntryOption,
    SmartSplitEntryOption,
  ];
  blocked: boolean;
  blockReason?: string;
}

export type GuardDemoScenarioId =
  | 'safe-liquid-entry'
  | 'high-round-trip-trap'
  | 'active-lp-drain'
  | 'unsellable-honeypot';

export type GuardDemoScenarioLabel =
  | 'Safe Liquid Entry'
  | 'High Round-Trip Trap'
  | 'Active LP Drain'
  | 'Unsellable / Honeypot';

export interface GuardDemoScenario {
  id: GuardDemoScenarioId;
  label: GuardDemoScenarioLabel;
  mint: string;
  symbol: string;
  name: string;
  defaultBuyUsd: number;
  expectedVerdict: TrapVerdict;
  tagline: string;
  description: string;
}

export interface TokenGuardTokenMeta {
  mint: string;
  symbol: string;
  name: string;
  logoUri?: string;
  tokenProgram: 'spl-token' | 'token-2022';
  decimals: number;
  spotPriceUsd: number;
  priceSource?: TokenPriceSource;
}

export interface TokenGuardReportRequest {
  mint: string;
  buyUsd: number;
  walletAddress?: string;
  forceRefresh?: boolean;
}

/**
 * Optional raw inputs behind the headline round-trip numbers, so the UI can
 * show a step-by-step calculation walkthrough. All fields are additive.
 */
export interface GuardCalcTrace {
  /** SOL/USD price used to convert SOL legs to USD (when quote asset is SOL). */
  solPriceUsd?: number;
  /** Raw sell-back output amount (USDC 6dp or SOL lamports) for the selected quote. */
  sellOutRaw?: string;
  /** ISO timestamp when the round-trip quotes were taken. */
  quotedAt: string;
  /** Explicit slippage in bps, if set. Undefined = Jupiter's automatic slippage. */
  slippageBps?: number;
}

export interface TokenGuardReportResponse {
  mint: string;
  buyUsd: number;
  scannedAt: string;
  cacheHit: boolean;
  dataSource: PortfolioDataSource;
  token: TokenGuardTokenMeta;
  quote: RoundTripQuotePoint;
  curve: RoundTripQuotePoint[];
  maxSafeBuy: MaxSafeBuyThresholds;
  verdict: TrapVerdict;
  verdictLabel: string;
  verdictReasons: string[];
  exceedsSafeBuy5Pct: boolean;
  primaryPool?: PoolDrainSummary;
  drainRadar?: DrainRadarResponse;
  lpDrainStress: LpDrainStressSummary;
  riskAssessment?: ExitRiskAssessment;
  smartSplitEntry: SmartSplitEntryPlan;
  combinedBag?: CombinedBagImpact;
  ohlcv24h?: OhlcvCandle[];
  demoScenarioId?: GuardDemoScenarioId;
  calcTrace?: GuardCalcTrace;
}


/**
 * LP drain detection thresholds (shared with the risk score walkthrough).
 * Ratios are fractions of the current pool reserve (or baseline reserve).
 */
export const DRAIN_RULES = {
  /** LP events: net removed ≥ 20% of reserve → drained. */
  drainedNetRemoveRatio: 0.2,
  /** LP events: small pools (< $50k reserve)... */
  smallPoolReserveUsd: 50_000,
  /** ...with a single removal and net removal ≥ $5k → drained. */
  smallPoolSingleRemoveUsd: 5_000,
  /** LP events: net removed ≥ 45% of reserve → critical. */
  criticalNetRemoveRatio: 0.45,
  /** LP events: single removal and net both ≥ 35% of reserve → critical. */
  criticalSingleRemoveRatio: 0.35,
  /** Reserve delta: drop ≥ 25% vs baseline → warning. */
  warningReserveDropRatio: 0.25,
  /** Reserve delta: drop ≥ 45% vs baseline → critical. */
  criticalReserveDropRatio: 0.45,
} as const;

// ----------------------------------------------------------------------------
// Holder Dump Pressure — Sell-First Cohort Simulation Types
// ----------------------------------------------------------------------------

export type DumpCohortId = 'top1' | 'top5' | 'top10' | 'inProfit';

export const DUMP_COHORT_ORDER: readonly DumpCohortId[] = [
  'top1',
  'top5',
  'top10',
  'inProfit',
] as const;

export const DUMP_COHORT_LABELS: Record<DumpCohortId, string> = {
  top1: 'Top 1',
  top5: 'Top 5',
  top10: 'Top 10',
  inProfit: 'In-Profit',
};

export type DumpPressureUnavailableReason =
  | 'PLAN_UNAVAILABLE'
  | 'UPSTREAM_ERROR'
  | 'POOL_DEPTH_UNAVAILABLE'
  | 'BASELINE_UNSELLABLE'
  | 'NO_DEMO_DATA';

export interface DumpPressureHolder {
  rank: number;
  address: string;
  label?: string;
  /** UI token amount held. */
  amountUi: number;
  /** Share of total supply in percentage points (0..100). */
  supplyPct?: number;
  valueUsd?: number;
  unrealizedPnlUsd?: number;
  unrealizedPnlPct?: number;
  explorerUrl?: string;
  excluded: boolean;
  excludedReason?: string;
  /** Source list(s) the wallet came from. */
  source: 'holders' | 'traders' | 'both';
}

/** Size-independent dump quote for a cohort (cacheable per mint). */
export interface DumpCohortQuote {
  cohortId: DumpCohortId;
  walletCount: number;
  addresses: string[];
  tokenAmountUi: number;
  tokenAmountRaw: string;
  supplyPct?: number;
  /** Cohort balance valued at pre-dump spot. */
  dumpValueAtSpotUsd: number;
  /** Real Jupiter sell proceeds for the cohort's combined balance. */
  dumpProceedsUsd: number;
  /** Jupiter dump price impact in percentage points (0..100). */
  dumpImpactPct: number;
  routeFound: boolean;
}

export interface DumpCohortScenario extends DumpCohortQuote {
  label: string;
  empty: boolean;
  exhaustsLiquidity: boolean;
  /** USD-side effective depth inferred from the dump quote (y_eff). */
  effectiveDepthUsd: number;
  /** USD-side depth left after the dump (y'). */
  postDumpDepthUsd: number;
  /** Post-dump spot price as a fraction of pre-dump spot (p1 / p0). */
  postDumpPriceFactor: number;
  calibrationFactor: number;
  baselineExitProceedsUsd: number;
  projectedExitProceedsUsd: number;
  /** Drop of the trader's exit value vs baseline in percentage points (0..100). */
  exitValueDropPct: number;
}

export interface DumpPressureEscalation {
  worstCohortId?: DumpCohortId;
  worstDropPct: number;
  /** 'escalate' steps verdict up one level; 'info' only appends a reason. */
  outcome: 'none' | 'info' | 'escalate';
  reason?: string;
}

export interface DumpPressureResponse {
  mint: string;
  buyUsd: number;
  available: boolean;
  unavailableReason?: DumpPressureUnavailableReason;
  unavailableMessage?: string;
  scenarios: DumpCohortScenario[];
  holders: DumpPressureHolder[];
  /** Trader inputs used for projection (for the walkthrough). */
  traderTokenOutUi?: number;
  spotPriceUsd?: number;
  primaryPoolReserveUsd?: number;
  baselineVerdict?: TrapVerdict;
  escalation?: DumpPressureEscalation;
  holdersUpdatedAt?: string;
  scannedAt: string;
  dataSource: PortfolioDataSource;
  cacheHit: boolean;
}
