export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' as const;
export const SOL_MINT = 'So11111111111111111111111111111111111111112' as const;

export const MAX_PORTFOLIO_TOKENS = 25;
export const COINGECKO_PRICE_BATCH_SIZE = 30;
export const TRAPPED_PRICE_IMPACT_THRESHOLD = 0.95;

export type DemoWalletId =
  | 'heavy-meme-bag'
  | 'drained-liquidity-pool'
  | 'long-tail-portfolio';

export type DemoWalletLabel =
  | 'Heavy Meme Bag'
  | 'Drained Liquidity Pool'
  | 'Long-Tail Portfolio';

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
    address: 'GBMXAXAcXDtuGmJwpXUuHQZ34KwhoXDNi7obP3Adkwyj',
    description:
      'High paper valuation memecoin bag with severe slippage and thin exit liquidity.',
  },
  {
    id: 'drained-liquidity-pool',
    label: 'Drained Liquidity Pool',
    address: '56yR5rr5kGeEsQtvf2hY1BbdkLpjze1tnFVFdjhTVNwy',
    description:
      'Positions exposed to recently drained PumpSwap and Meteora DAMM v2 pools.',
  },
  {
    id: 'long-tail-portfolio',
    label: 'Long-Tail Portfolio',
    address: 'F63Dkgwhge5QwjbFiZ9cNKvyRvX4UhY9DVWvPQaPeSfw',
    description:
      'Mixed wallet holding USDC, SOL, and illiquid NO_ROUTE / trapped long-tail tokens.',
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
  paperValueUsd: number;
  realExitValueUsd: number;
  lossUsd: number;
  haircutPct: number;
  priceImpactPct: number;
  routeFound: boolean;
  status: TokenLiquidityStatus;
  statusLabel: string;
  primaryPool?: PoolDrainSummary;
}

export interface PortfolioExitValueResponse {
  walletAddress: string;
  scannedAt: string;
  cacheHit: boolean;
  degradedCache: boolean;
  totalPaperValueUsd: number;
  totalRealExitValueUsd: number;
  totalLossUsd: number;
  liquidityHaircutPct: number;
  totalFungibleTokensFound: number;
  analyzedTokenCount: number;
  truncated: boolean;
  tokens: TokenExitBreakdown[];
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
}

export interface SmartSplitResponse {
  inputMint: string;
  paperValueUsd: number;
  volume24hUsd: number;
  recommendedSplits: 1 | 4 | 10;
  options: [SmartSplitOption, SmartSplitOption, SmartSplitOption];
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
