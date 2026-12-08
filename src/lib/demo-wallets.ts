import { getEnv } from './env';
import type { CoinGeckoTopHolder, CoinGeckoTopTrader } from './coingecko';
import {
  SOLANA_INCINERATOR_ADDRESS,
  buildDumpCohorts,
  buildDumpPressureResponse,
  buildUnavailableDumpPressure,
  excludeNonDumpingHolders,
  syntheticAmmDumpQuote,
} from './dump-pressure-math';
import {
  aggregatePortfolioExitValue,
  buildSmartSplitEntryPlan,
  buildSmartSplitResponse,
  classifyTrapVerdict,
  computeCombinedBagImpact,
  computeExitRiskAssessment,
  computeFractionRawAmount,
  computeRoundTripQuotePoint,
  roundTo,
  toPoolDrainSummary,
  usdToRawBalance,
  valuateTokenExit,
  type CurveQuoteSample,
  type SmartSplitQuoteSample,
  type TokenExitValuationInput,
} from './exit-math';
import { computeLpDrainStressSummary } from './lp-drain-stress';
import {
  anchorCurvePoints,
  buildCurveSampleSizes,
  computeMaxSafeBuyThresholds,
} from './guard-curve';
import {
  CACHE_TTLS,
  RedisCacheClient,
  drainRadarKey,
  getRedisCache,
  portfolioKey,
  spotPriceKey,
  tokenPoolsKey,
} from './redis';
import {
  DEMO_WALLET_PRESETS,
  SOL_MINT,
  TRAPPED_PRICE_IMPACT_THRESHOLD,
  USDC_MINT,
  type CoinGeckoTokenSecurity,
  type DemoWalletId,
  type DemoWalletPreset,
  type DiscoveredSolanaPool,
  type DiscoveryPoolKind,
  type DrainRadarResponse,
  type DumpPressureResponse,
  type GuardDemoScenario,
  type GuardDemoScenarioId,
  type LiquidityRemoveEvent,
  type OhlcvCandle,
  type PortfolioExitValueResponse,
  type PortfolioScanTrace,
  type RoundTripQuotePoint,
  type SmartSplitRequest,
  type SmartSplitResponse,
  type SwapRouteHop,
  type TokenExitReportResponse,
  type TokenGuardReportResponse,
} from './types';

export { DEMO_WALLET_PRESETS };

export const DEMO_MINT_ADDRESSES = {
  LIQFROG: '7xLk17EQQ5KLDLDe44wCmupJKJjTGd8hs3eSVVhCx932',
  FROGWIF: 'DP6g56YMyDRNt7e1BS2DBVdPfRJZaFWc7Lp3dYQUtyFF',
  BONKCAT: 'FYSm9ztNoQP8zMsmvEamYivSkJ49Fz5Vg2XtDasiNTRy',
  RUGPEPE: 'BzQQPVM9coDxuagwGh9zEnvg1hkvhcJzTPLeAqnZQyqb',
  DAMMDOG: '4EiFQaV46qkmab3h2TSpHBJy7o6SRuy9pSEt6XTyMxZ2',
  GHOST: 'FwrLs8FeQC4bjXsDzg2QuUycosFeUZvbp7TbZiggogvk',
  MICRO99: '4rDvTMPUMB7CLeZyD18FmZsd6WqgaRycbY8XNvXN2bgv',
  TAILX: 'A5BFX88YJnAP1bAVc4Jn6mzoysctz3WXJe6rsko9pkpv',
} as const;

export const DEMO_POOL_ADDRESSES = {
  LIQFROG_RAYDIUM: '9wFFyRfZBsuAha4YcuxcXLKwMxJR43S7fPfQLusDBzvT',
  FROGWIF_PUMPSWAP: 'DKAJS64UXEAFeVVS6Kmd7Cxqtwibot4WxjmXgtgaUnkx',
  BONKCAT_RAYDIUM: 'FrG5t1JydMiZvKKDi3WDbJvTwTZNRGt9e3hWLXBx2QDj',
  RUGPEPE_PUMPSWAP: 'Hz7DhcoyvXdEyV1PUwBJAdxNdij1Rt6X5DGVjac1rL7b',
  DAMMDOG_METEORA: '7gPkQ2wj2cNTqfG3yN8WEcLSkQnzJGEaCMb3hhgxYnXH',
  GHOST_PUMPSWAP: 'egAj7keuhLkXCUjFgCD9Po3TJxMEHwnXGRcA7tmA1YM',
  MICRO99_RAYDIUM: '7iEucsA51bnEwYRcUUWsAoHoGtbPBpJ43abyfVKvtB1t',
  TAILX_METEORA: 'Ns9M6m9iVa3oZZJE6GeGF2XF6SLwa7N284jfkQQq9Bw',
} as const;

export const GUARD_DEMO_SCENARIOS: readonly GuardDemoScenario[] = [
  {
    id: 'safe-liquid-entry',
    label: 'Safe Liquid Entry',
    mint: DEMO_MINT_ADDRESSES.LIQFROG,
    symbol: 'LIQFROG',
    name: 'Liquid Frog',
    defaultBuyUsd: 1000,
    expectedVerdict: 'SAFE',
    tagline: '< 1% round-trip cost · Deep Raydium CLMM',
    description:
      'Deep $840k Solana pool with renounced authorities, zero LP removals, and sub-1% round-trip slippage.',
  },
  {
    id: 'high-round-trip-trap',
    label: 'High Round-Trip Trap',
    mint: DEMO_MINT_ADDRESSES.FROGWIF,
    symbol: 'FROGWIF',
    name: 'Frog Wif Hat',
    defaultBuyUsd: 5000,
    expectedVerdict: 'HIGH_RISK',
    tagline: 'Oversized buy · Shallow PumpSwap depth',
    description:
      'Thin $14.2k pool where a $5,000 buy loses >40% on an immediate round trip while Max Safe Buy (5%) is under $400.',
  },
  {
    id: 'active-lp-drain',
    label: 'Active LP Drain',
    mint: DEMO_MINT_ADDRESSES.RUGPEPE,
    symbol: 'RUGPEPE',
    name: 'Rugged Pepe',
    defaultBuyUsd: 2500,
    expectedVerdict: 'HIGH_RISK',
    tagline: '-$48.5k LP removed · CoinGecko Drain Alert',
    description:
      'Live LP removals detected in CoinGecko Drain Radar with -68% 24h collapse and fragile remaining reserve depth.',
  },
  {
    id: 'unsellable-honeypot',
    label: 'Unsellable / Honeypot',
    mint: DEMO_MINT_ADDRESSES.GHOST,
    symbol: 'GHOST',
    name: 'Ghost Protocol AI',
    defaultBuyUsd: 1000,
    expectedVerdict: 'TRAP_UNSELLABLE',
    tagline: '100% Round-Trip Cost · Sell route blocked',
    description:
      'Token-2022 trap with active freeze/mint authorities where buy quotes succeed but chained sell-back has no viable route.',
  },
] as const;

export function getGuardDemoScenario(
  mintOrId: string,
): GuardDemoScenario | undefined {
  const trimmed = mintOrId.trim();
  return GUARD_DEMO_SCENARIOS.find(
    (s) => s.mint === trimmed || s.id === trimmed,
  );
}

export function isGuardDemoMint(mint: string): boolean {
  return getGuardDemoScenario(mint) !== undefined;
}

const RETIRED_EMPTY_DEMO_ADDRESSES = new Set([
  'GBMXAXAcXDtuGmJwpXUuHQZ34KwhoXDNi7obP3Adkwyj',
  '56yR5rr5kGeEsQtvf2hY1BbdkLpjze1tnFVFdjhTVNwy',
  'F63Dkgwhge5QwjbFiZ9cNKvyRvX4UhY9DVWvPQaPeSfw',
]);

function pickLiveOrConfiguredAddress(
  configured: string | undefined,
  defaultAddress: string,
): string {
  const trimmed = configured?.trim();
  if (!trimmed || RETIRED_EMPTY_DEMO_ADDRESSES.has(trimmed)) {
    return defaultAddress;
  }
  return trimmed;
}

export function getResolvedDemoWallets(): DemoWalletPreset[] {
  const env = getEnv(process.env);
  return [
    {
      ...DEMO_WALLET_PRESETS[0],
      address: pickLiveOrConfiguredAddress(
        env.DEMO_WALLET_HEAVY_MEME,
        DEMO_WALLET_PRESETS[0].address,
      ),
    },
    {
      ...DEMO_WALLET_PRESETS[1],
      address: pickLiveOrConfiguredAddress(
        env.DEMO_WALLET_DRAINED_POOL,
        DEMO_WALLET_PRESETS[1].address,
      ),
    },
    {
      ...DEMO_WALLET_PRESETS[2],
      address: pickLiveOrConfiguredAddress(
        env.DEMO_WALLET_LONG_TAIL,
        DEMO_WALLET_PRESETS[2].address,
      ),
    },
    DEMO_WALLET_PRESETS[3],
    DEMO_WALLET_PRESETS[4],
  ];
}

export function getDemoWalletPreset(
  addressOrId: string,
): DemoWalletPreset | undefined {
  const trimmed = addressOrId.trim();
  const resolved = getResolvedDemoWallets();
  return (
    resolved.find((p) => p.address === trimmed || p.id === trimmed) ??
    DEMO_WALLET_PRESETS.find((p) => p.address === trimmed || p.id === trimmed)
  );
}

export function isDemoWalletAddress(address: string): boolean {
  return getDemoWalletPreset(address) !== undefined;
}

function buildDeterministicOhlcv24h(params: {
  nowMs: number;
  startPrice: number;
  endPrice: number;
  baseVolumeUsd: number;
  drained?: boolean;
}): OhlcvCandle[] {
  const { nowMs, startPrice, endPrice, baseVolumeUsd, drained = false } = params;
  const candles: OhlcvCandle[] = [];
  let prevClose = startPrice;
  for (let i = 0; i < 24; i += 1) {
    const progress = (i + 1) / 24;
    const curved = drained ? progress ** 2.2 : progress;
    const wave = Math.sin((i + 1) * 0.9) * (drained ? 0.04 : 0.025);
    const close = Math.max(
      0.00001,
      roundTo(startPrice + (endPrice - startPrice) * curved * (1 + wave), 6),
    );
    const open = prevClose;
    const high = roundTo(Math.max(open, close) * 1.03, 6);
    const low = roundTo(Math.min(open, close) * 0.97, 6);
    const volWeight = drained && i >= 20 ? 3.2 : 0.8 + (i % 4) * 0.15;
    candles.push({
      timestamp: nowMs - (23 - i) * 60 * 60 * 1000,
      open,
      high,
      low,
      close,
      volumeUsd: roundTo((baseVolumeUsd / 24) * volWeight, 2),
    });
    prevClose = close;
  }
  return candles;
}

function summarizeRemovalEvents(events: LiquidityRemoveEvent[]): {
  recentRemoveCount: number;
  recentRemoveTotalUsd: number;
} {
  const removes = events.filter((e) => e.type === 'remove');
  return {
    recentRemoveCount: removes.length,
    recentRemoveTotalUsd: roundTo(
      removes.reduce((sum, e) => sum + e.amountUsd, 0),
      2,
    ),
  };
}

function buildDemoDrainMap(nowIso: string): Record<string, DrainRadarResponse> {
  const nowMs = Date.parse(nowIso);
  const tMinus1h = new Date(nowMs - 60 * 60 * 1000).toISOString();
  const tMinus3h = new Date(nowMs - 3 * 60 * 60 * 1000).toISOString();
  const tMinus6h = new Date(nowMs - 6 * 60 * 60 * 1000).toISOString();
  const daysAgo = (days: number) =>
    new Date(nowMs - days * 24 * 60 * 60 * 1000).toISOString();

  const frogEvents: LiquidityRemoveEvent[] = [
    {
      txHash: 'demoFrogAdd1',
      timestamp: tMinus3h,
      type: 'add',
      amountUsd: 1800,
    },
    {
      txHash: 'demoFrogRem1',
      timestamp: tMinus1h,
      type: 'remove',
      amountUsd: 420,
    },
  ];
  const rugPepeEvents: LiquidityRemoveEvent[] = [
    {
      txHash: 'demoRugRem1',
      timestamp: tMinus1h,
      type: 'remove',
      amountUsd: 26500,
    },
    {
      txHash: 'demoRugRem2',
      timestamp: tMinus3h,
      type: 'remove',
      amountUsd: 14000,
    },
    {
      txHash: 'demoRugRem3',
      timestamp: tMinus6h,
      type: 'remove',
      amountUsd: 8000,
    },
  ];
  const dammDogEvents: LiquidityRemoveEvent[] = [
    {
      txHash: 'demoDammRem1',
      timestamp: tMinus1h,
      type: 'remove',
      amountUsd: 21400,
    },
    {
      txHash: 'demoDammRem2',
      timestamp: tMinus3h,
      type: 'remove',
      amountUsd: 9800,
    },
  ];
  const ghostEvents: LiquidityRemoveEvent[] = [
    {
      txHash: 'demoGhostRem1',
      timestamp: tMinus1h,
      type: 'remove',
      amountUsd: 12800,
    },
    {
      txHash: 'demoGhostRem2',
      timestamp: tMinus3h,
      type: 'remove',
      amountUsd: 6600,
    },
  ];
  const tailXEvents: LiquidityRemoveEvent[] = [
    {
      txHash: 'demoTailAdd1',
      timestamp: tMinus3h,
      type: 'add',
      amountUsd: 4200,
    },
  ];

  return {
    [DEMO_POOL_ADDRESSES.LIQFROG_RAYDIUM]: {
      poolAddress: DEMO_POOL_ADDRESSES.LIQFROG_RAYDIUM,
      dex: 'Raydium CLMM',
      status: 'Healthy',
      isDrained: false,
      drainSeverity: 'NONE',
      detectionMethod: 'liquidity_events',
      reserveInUsd: 840000,
      reserveUsd: 840000,
      volume24hUsd: 1920000,
      recentRemoveCount: 0,
      recentRemoveTotalUsd: 0,
      events: [
        {
          txHash: 'demoLiqFrogAdd1',
          timestamp: tMinus3h,
          type: 'add',
          amountUsd: 42000,
        },
      ],
      dataSource: 'demo_fallback',
      poolCreatedAt: daysAgo(180),
      priceChange24hPct: 3.4,
      txns24hBuys: 2840,
      txns24hSells: 2610,
      fdvUsd: 18500000,
      ohlcv24h: buildDeterministicOhlcv24h({
        nowMs,
        startPrice: 0.145,
        endPrice: 0.15,
        baseVolumeUsd: 1920000,
      }),
      cacheHit: false,
      checkedAt: nowIso,
    },
    [DEMO_POOL_ADDRESSES.FROGWIF_PUMPSWAP]: {
      poolAddress: DEMO_POOL_ADDRESSES.FROGWIF_PUMPSWAP,
      dex: 'PumpSwap',
      status: 'Healthy',
      isDrained: false,
      drainSeverity: 'NONE',
      detectionMethod: 'liquidity_events',
      reserveInUsd: 14200,
      reserveUsd: 14200,
      volume24hUsd: 28800,
      ...summarizeRemovalEvents(frogEvents),
      events: frogEvents,
      dataSource: 'demo_fallback',
      poolCreatedAt: daysAgo(45),
      priceChange24hPct: 4.2,
      txns24hBuys: 312,
      txns24hSells: 264,
      fdvUsd: 184000,
      ohlcv24h: buildDeterministicOhlcv24h({
        nowMs,
        startPrice: 0.00192,
        endPrice: 0.002,
        baseVolumeUsd: 28800,
      }),
      cacheHit: false,
      checkedAt: nowIso,
    },
    [DEMO_POOL_ADDRESSES.BONKCAT_RAYDIUM]: {
      poolAddress: DEMO_POOL_ADDRESSES.BONKCAT_RAYDIUM,
      dex: 'Raydium',
      status: 'Healthy',
      isDrained: false,
      drainSeverity: 'NONE',
      detectionMethod: 'reserve_delta',
      reserveInUsd: 22500,
      reserveUsd: 22500,
      baselineReserveInUsd: 23100,
      reserveDropPct: 2.6,
      volume24hUsd: 42000,
      recentRemoveCount: 0,
      recentRemoveTotalUsd: 0,
      events: [],
      dataSource: 'demo_fallback',
      poolCreatedAt: daysAgo(120),
      priceChange24hPct: -1.8,
      txns24hBuys: 418,
      txns24hSells: 405,
      fdvUsd: 490000,
      ohlcv24h: buildDeterministicOhlcv24h({
        nowMs,
        startPrice: 0.00509,
        endPrice: 0.005,
        baseVolumeUsd: 42000,
      }),
      cacheHit: false,
      checkedAt: nowIso,
    },
    [DEMO_POOL_ADDRESSES.RUGPEPE_PUMPSWAP]: {
      poolAddress: DEMO_POOL_ADDRESSES.RUGPEPE_PUMPSWAP,
      dex: 'PumpSwap',
      status: 'Liquidity Drained',
      isDrained: true,
      drainSeverity: 'CRITICAL',
      detectionMethod: 'liquidity_events',
      reserveInUsd: 3200,
      reserveUsd: 3200,
      volume24hUsd: 12400,
      ...summarizeRemovalEvents(rugPepeEvents),
      events: rugPepeEvents,
      dataSource: 'demo_fallback',
      poolCreatedAt: daysAgo(2),
      priceChange24hPct: -68.4,
      txns24hBuys: 38,
      txns24hSells: 342,
      fdvUsd: 42000,
      ohlcv24h: buildDeterministicOhlcv24h({
        nowMs,
        startPrice: 0.0095,
        endPrice: 0.003,
        baseVolumeUsd: 12400,
        drained: true,
      }),
      cacheHit: false,
      checkedAt: nowIso,
    },
    [DEMO_POOL_ADDRESSES.DAMMDOG_METEORA]: {
      poolAddress: DEMO_POOL_ADDRESSES.DAMMDOG_METEORA,
      dex: 'Meteora DAMM v2',
      status: 'Liquidity Drained',
      isDrained: true,
      drainSeverity: 'CRITICAL',
      detectionMethod: 'liquidity_events',
      reserveInUsd: 9800,
      reserveUsd: 9800,
      volume24hUsd: 19600,
      ...summarizeRemovalEvents(dammDogEvents),
      events: dammDogEvents,
      dataSource: 'demo_fallback',
      poolCreatedAt: daysAgo(5),
      priceChange24hPct: -51.2,
      txns24hBuys: 64,
      txns24hSells: 298,
      fdvUsd: 86000,
      ohlcv24h: buildDeterministicOhlcv24h({
        nowMs,
        startPrice: 0.0082,
        endPrice: 0.004,
        baseVolumeUsd: 19600,
        drained: true,
      }),
      cacheHit: false,
      checkedAt: nowIso,
    },
    [DEMO_POOL_ADDRESSES.GHOST_PUMPSWAP]: {
      poolAddress: DEMO_POOL_ADDRESSES.GHOST_PUMPSWAP,
      dex: 'PumpSwap',
      status: 'Liquidity Drained',
      isDrained: true,
      drainSeverity: 'CRITICAL',
      detectionMethod: 'liquidity_events',
      reserveInUsd: 180,
      reserveUsd: 180,
      volume24hUsd: 0,
      ...summarizeRemovalEvents(ghostEvents),
      events: ghostEvents,
      dataSource: 'demo_fallback',
      poolCreatedAt: daysAgo(3),
      priceChange24hPct: -92.5,
      txns24hBuys: 4,
      txns24hSells: 189,
      fdvUsd: 21000,
      ohlcv24h: buildDeterministicOhlcv24h({
        nowMs,
        startPrice: 0.26,
        endPrice: 0.02,
        baseVolumeUsd: 1800,
        drained: true,
      }),
      cacheHit: false,
      checkedAt: nowIso,
    },
    [DEMO_POOL_ADDRESSES.MICRO99_RAYDIUM]: {
      poolAddress: DEMO_POOL_ADDRESSES.MICRO99_RAYDIUM,
      dex: 'Raydium',
      status: 'Liquidity Drained',
      isDrained: true,
      drainSeverity: 'WARNING',
      detectionMethod: 'reserve_delta',
      reserveInUsd: 2400,
      reserveUsd: 2400,
      baselineReserveInUsd: 3800,
      reserveDropPct: 36.8,
      volume24hUsd: 1800,
      recentRemoveCount: 0,
      recentRemoveTotalUsd: 0,
      events: [],
      dataSource: 'demo_fallback',
      poolCreatedAt: daysAgo(14),
      priceChange24hPct: -39.1,
      txns24hBuys: 29,
      txns24hSells: 112,
      fdvUsd: 38000,
      ohlcv24h: buildDeterministicOhlcv24h({
        nowMs,
        startPrice: 0.0164,
        endPrice: 0.01,
        baseVolumeUsd: 1800,
        drained: true,
      }),
      cacheHit: false,
      checkedAt: nowIso,
    },
    [DEMO_POOL_ADDRESSES.TAILX_METEORA]: {
      poolAddress: DEMO_POOL_ADDRESSES.TAILX_METEORA,
      dex: 'Meteora DAMM v2',
      status: 'Healthy',
      isDrained: false,
      drainSeverity: 'NONE',
      detectionMethod: 'liquidity_events',
      reserveInUsd: 34000,
      reserveUsd: 34000,
      volume24hUsd: 54000,
      ...summarizeRemovalEvents(tailXEvents),
      events: tailXEvents,
      dataSource: 'demo_fallback',
      poolCreatedAt: daysAgo(31),
      priceChange24hPct: 6.4,
      txns24hBuys: 245,
      txns24hSells: 198,
      fdvUsd: 620000,
      ohlcv24h: buildDeterministicOhlcv24h({
        nowMs,
        startPrice: 0.0094,
        endPrice: 0.01,
        baseVolumeUsd: 54000,
      }),
      cacheHit: false,
      checkedAt: nowIso,
    },
  };
}

function buildPresetTokenInputs(
  presetId: DemoWalletId,
  drainMap: Record<string, DrainRadarResponse>,
): TokenExitValuationInput[] {
  if (presetId === 'heavy-meme-bag') {
    return [
      {
        mint: DEMO_MINT_ADDRESSES.FROGWIF,
        symbol: 'FROGWIF',
        name: 'Frog Wif Hat',
        tokenProgram: 'spl-token',
        decimals: 6,
        rawBalance: '4100000000000', // 4,100,000 * $0.002 = $8,200
        uiBalance: 4_100_000,
        spotPriceUsd: 0.002,
        priceSource: 'coingecko',
        quote: {
          routeFound: true,
          outUsd: 1853.2,
          priceImpactPct: 0.774,
          outputMint: USDC_MINT,
          outAmount: '1853200000',
          routeHops: [
            {
              ammKey: DEMO_POOL_ADDRESSES.FROGWIF_PUMPSWAP,
              dexLabel: 'PumpSwap',
              inputMint: DEMO_MINT_ADDRESSES.FROGWIF,
              outputMint: SOL_MINT,
              inputSymbol: 'FROGWIF',
              outputSymbol: 'SOL',
              percent: 100,
            },
            {
              dexLabel: 'Orca Whirlpool',
              inputMint: SOL_MINT,
              outputMint: USDC_MINT,
              inputSymbol: 'SOL',
              outputSymbol: 'USDC',
              percent: 100,
            },
          ],
        },
        primaryPool: toPoolDrainSummary(
          drainMap[DEMO_POOL_ADDRESSES.FROGWIF_PUMPSWAP],
        ),
        security: {
          gtScore: 68.5,
          holderCount: 3840,
          top10HolderPct: 28.4,
          mintAuthorityActive: false,
          freezeAuthorityActive: false,
          source: 'coingecko_token_info',
        },
      },
      {
        mint: DEMO_MINT_ADDRESSES.BONKCAT,
        symbol: 'BONKCAT',
        name: 'Bonk Cat',
        tokenProgram: 'spl-token',
        decimals: 6,
        rawBalance: '620000000000', // 620,000 * $0.005 = $3,100
        uiBalance: 620_000,
        spotPriceUsd: 0.005,
        priceSource: 'coingecko',
        quote: {
          routeFound: true,
          outUsd: 1150.1,
          priceImpactPct: 0.629,
          outputMint: USDC_MINT,
          outAmount: '1150100000',
          routeHops: [
            {
              ammKey: DEMO_POOL_ADDRESSES.BONKCAT_RAYDIUM,
              dexLabel: 'Raydium AMM',
              inputMint: DEMO_MINT_ADDRESSES.BONKCAT,
              outputMint: USDC_MINT,
              inputSymbol: 'BONKCAT',
              outputSymbol: 'USDC',
              percent: 100,
            },
          ],
        },
        primaryPool: toPoolDrainSummary(
          drainMap[DEMO_POOL_ADDRESSES.BONKCAT_RAYDIUM],
        ),
        security: {
          gtScore: 74.2,
          holderCount: 5120,
          top10HolderPct: 21.8,
          mintAuthorityActive: false,
          freezeAuthorityActive: false,
          source: 'coingecko_token_info',
        },
      },
      {
        mint: SOL_MINT,
        symbol: 'SOL',
        name: 'Solana',
        tokenProgram: 'spl-token',
        decimals: 9,
        rawBalance: '4166666667', // ~4.1667 SOL * $180 = $750
        uiBalance: 4.166666667,
        spotPriceUsd: 180,
        priceSource: 'coingecko',
        quote: {
          routeFound: true,
          outUsd: 750,
          priceImpactPct: 0.0005,
          outputMint: USDC_MINT,
          outAmount: '750000000',
          routeHops: [
            {
              dexLabel: 'Orca Whirlpool',
              inputMint: SOL_MINT,
              outputMint: USDC_MINT,
              inputSymbol: 'SOL',
              outputSymbol: 'USDC',
              percent: 100,
            },
          ],
        },
      },
      {
        mint: USDC_MINT,
        symbol: 'USDC',
        name: 'USD Coin',
        tokenProgram: 'spl-token',
        decimals: 6,
        rawBalance: '350000000',
        uiBalance: 350,
        spotPriceUsd: 1,
        priceSource: 'coingecko',
      },
    ];
  }

  if (
    presetId === 'drained-liquidity-pool' ||
    presetId === 'meteora-drained-bag'
  ) {
    return [
      {
        mint: DEMO_MINT_ADDRESSES.RUGPEPE,
        symbol: 'RUGPEPE',
        name: 'Rugged Pepe',
        tokenProgram: 'spl-token',
        decimals: 6,
        rawBalance: '1800000000000', // 1,800,000 * $0.003 = $5,400
        uiBalance: 1_800_000,
        spotPriceUsd: 0.003,
        priceSource: 'coingecko',
        quote: { routeFound: true, outUsd: 180, priceImpactPct: 0.967 },
        primaryPool: toPoolDrainSummary(
          drainMap[DEMO_POOL_ADDRESSES.RUGPEPE_PUMPSWAP],
        ),
        security: {
          gtScore: 34.0,
          holderCount: 640,
          top10HolderPct: 61.5,
          mintAuthorityActive: true,
          freezeAuthorityActive: false,
          source: 'coingecko_token_info',
        },
      },
      {
        mint: DEMO_MINT_ADDRESSES.DAMMDOG,
        symbol: 'DAMMDOG',
        name: 'DAMM Dog',
        tokenProgram: 'token-2022',
        decimals: 6,
        rawBalance: '950000000000', // 950,000 * $0.004 = $3,800
        uiBalance: 950_000,
        spotPriceUsd: 0.004,
        priceSource: 'coingecko',
        quote: {
          routeFound: true,
          outUsd: 919.6,
          priceImpactPct: 0.758,
          outputMint: USDC_MINT,
          outAmount: '919600000',
          routeHops: [
            {
              ammKey: DEMO_POOL_ADDRESSES.DAMMDOG_METEORA,
              dexLabel: 'Meteora DAMM v2',
              inputMint: DEMO_MINT_ADDRESSES.DAMMDOG,
              outputMint: SOL_MINT,
              inputSymbol: 'DAMMDOG',
              outputSymbol: 'SOL',
              percent: 100,
            },
            {
              dexLabel: 'Raydium CLMM',
              inputMint: SOL_MINT,
              outputMint: USDC_MINT,
              inputSymbol: 'SOL',
              outputSymbol: 'USDC',
              percent: 100,
            },
          ],
        },
        primaryPool: toPoolDrainSummary(
          drainMap[DEMO_POOL_ADDRESSES.DAMMDOG_METEORA],
        ),
        security: {
          gtScore: 49.5,
          holderCount: 1180,
          top10HolderPct: 44.2,
          mintAuthorityActive: false,
          freezeAuthorityActive: false,
          source: 'coingecko_token_info',
        },
      },
      {
        mint: SOL_MINT,
        symbol: 'SOL',
        name: 'Solana',
        tokenProgram: 'spl-token',
        decimals: 9,
        rawBalance: '3000000000', // 3 SOL * $180 = $540
        uiBalance: 3,
        spotPriceUsd: 180,
        priceSource: 'coingecko',
        quote: {
          routeFound: true,
          outUsd: 540,
          priceImpactPct: 0.0004,
          outputMint: USDC_MINT,
          outAmount: '540000000',
          routeHops: [
            {
              dexLabel: 'Orca Whirlpool',
              inputMint: SOL_MINT,
              outputMint: USDC_MINT,
              inputSymbol: 'SOL',
              outputSymbol: 'USDC',
              percent: 100,
            },
          ],
        },
      },
    ];
  }

  // long-tail-portfolio
  return [
    {
      mint: DEMO_MINT_ADDRESSES.GHOST,
      symbol: 'GHOST',
      name: 'Ghost Protocol AI',
      tokenProgram: 'token-2022',
      decimals: 6,
      rawBalance: '210000000000', // 210,000 * $0.02 = $4,200
      uiBalance: 210_000,
      spotPriceUsd: 0.02,
      priceSource: 'coingecko',
      quote: { routeFound: false, outUsd: 0, priceImpactPct: 1 },
      primaryPool: toPoolDrainSummary(
        drainMap[DEMO_POOL_ADDRESSES.GHOST_PUMPSWAP],
      ),
      security: {
        gtScore: 29.0,
        holderCount: 310,
        top10HolderPct: 72.8,
        mintAuthorityActive: true,
        freezeAuthorityActive: true,
        source: 'coingecko_token_info',
      },
    },
    {
      mint: DEMO_MINT_ADDRESSES.MICRO99,
      symbol: 'MICRO99',
      name: 'Microcap 99',
      tokenProgram: 'spl-token',
      decimals: 6,
      rawBalance: '195000000000', // 195,000 * $0.01 = $1,950
      uiBalance: 195_000,
      spotPriceUsd: 0.01,
      priceSource: 'coingecko',
      quote: { routeFound: true, outUsd: 45, priceImpactPct: 0.977 },
      primaryPool: toPoolDrainSummary(
        drainMap[DEMO_POOL_ADDRESSES.MICRO99_RAYDIUM],
      ),
      security: {
        gtScore: 41.2,
        holderCount: 520,
        top10HolderPct: 53.6,
        mintAuthorityActive: false,
        freezeAuthorityActive: true,
        source: 'coingecko_token_info',
      },
    },
    {
      mint: DEMO_MINT_ADDRESSES.TAILX,
      symbol: 'TAILX',
      name: 'Tail X Protocol',
      tokenProgram: 'spl-token',
      decimals: 6,
      rawBalance: '140000000000', // 140,000 * $0.01 = $1,400
      uiBalance: 140_000,
      spotPriceUsd: 0.01,
      priceSource: 'coingecko',
      quote: {
        routeFound: true,
        outUsd: 890.4,
        priceImpactPct: 0.364,
        outputMint: USDC_MINT,
        outAmount: '890400000',
        routeHops: [
          {
            ammKey: DEMO_POOL_ADDRESSES.TAILX_METEORA,
            dexLabel: 'Meteora DAMM v2',
            inputMint: DEMO_MINT_ADDRESSES.TAILX,
            outputMint: USDC_MINT,
            inputSymbol: 'TAILX',
            outputSymbol: 'USDC',
            percent: 100,
          },
        ],
      },
      primaryPool: toPoolDrainSummary(
        drainMap[DEMO_POOL_ADDRESSES.TAILX_METEORA],
      ),
      security: {
        gtScore: 66.0,
        holderCount: 2150,
        top10HolderPct: 26.4,
        mintAuthorityActive: false,
        freezeAuthorityActive: false,
        source: 'coingecko_token_info',
      },
    },
    {
      mint: SOL_MINT,
      symbol: 'SOL',
      name: 'Solana',
      tokenProgram: 'spl-token',
      decimals: 9,
      rawBalance: '5000000000', // 5 SOL * $180 = $900
      uiBalance: 5,
      spotPriceUsd: 180,
      priceSource: 'coingecko',
      quote: {
        routeFound: true,
        outUsd: 900,
        priceImpactPct: 0.0004,
        outputMint: USDC_MINT,
        outAmount: '900000000',
        routeHops: [
          {
            dexLabel: 'Orca Whirlpool',
            inputMint: SOL_MINT,
            outputMint: USDC_MINT,
            inputSymbol: 'SOL',
            outputSymbol: 'USDC',
            percent: 100,
          },
        ],
      },
    },
    {
      mint: USDC_MINT,
      symbol: 'USDC',
      name: 'USD Coin',
      tokenProgram: 'spl-token',
      decimals: 6,
      rawBalance: '650000000',
      uiBalance: 650,
      spotPriceUsd: 1,
      priceSource: 'coingecko',
    },
  ];
}

export function getDemoPortfolioFallback(
  walletAddress: string,
): PortfolioExitValueResponse | null {
  const preset = getDemoWalletPreset(walletAddress);
  if (!preset) {
    return null;
  }

  const nowIso = new Date().toISOString();
  const drainMap = buildDemoDrainMap(nowIso);
  const inputs = buildPresetTokenInputs(preset.id, drainMap);
  const tokens = inputs.map((item) => valuateTokenExit(item));
  const routedCount = tokens.filter((t) => t.routeFound && t.priceImpactPct <= 0.95).length;
  const poolsCount = tokens.filter((t) => Boolean(t.primaryPool)).length;
  const drainedCount = tokens.filter((t) => t.primaryPool?.isDrained).length;

  const scanTrace: PortfolioScanTrace = {
    totalDurationMs: 420,
    stages: [
      {
        id: 'discover',
        label: 'Discover Tokens',
        provider: 'Helius DAS (Demo)',
        durationMs: 110,
        count: tokens.length,
        detail: `${tokens.length} token balances loaded`,
        status: 'ok',
      },
      {
        id: 'pricing',
        label: 'Spot Pricing',
        provider: 'CoinGecko Onchain (Demo)',
        durationMs: 95,
        count: tokens.length,
        detail: `${tokens.length} spot prices fetched`,
        status: 'ok',
      },
      {
        id: 'routing',
        label: 'Exit Quotes',
        provider: 'Jupiter Swap V2 (Demo)',
        durationMs: 135,
        count: routedCount,
        detail: `${routedCount}/${tokens.length} liquid exit routes`,
        status: 'ok',
      },
      {
        id: 'drain',
        label: 'Pool Drain Radar',
        provider: 'CoinGecko Pools (Demo)',
        durationMs: 80,
        count: poolsCount,
        detail:
          drainedCount > 0
            ? `${poolsCount} pools · ${drainedCount} drained`
            : `${poolsCount} primary pools checked`,
        status: 'ok',
      },
    ],
  };

  return aggregatePortfolioExitValue({
    walletAddress: preset.address,
    tokens,
    totalFungibleTokensFound: tokens.length,
    scannedAt: nowIso,
    cacheHit: false,
    degradedCache: false,
    dataSource: 'demo_fallback',
    scanTrace,
  });
}

export function getDemoDrainRadarFallback(
  poolAddress: string,
): DrainRadarResponse | null {
  const nowIso = new Date().toISOString();
  const drainMap = buildDemoDrainMap(nowIso);
  return drainMap[poolAddress] ?? null;
}

const DEMO_SMART_SPLIT_FACTORS: Record<
  string,
  {
    baseUsd: number;
    impact1x: number;
    impact4x: number;
    impact10x: number;
    trapped?: boolean;
  }
> = {
  [DEMO_MINT_ADDRESSES.FROGWIF]: {
    baseUsd: 8200,
    impact1x: 0.774,
    impact4x: 0.42,
    impact10x: 0.21,
  },
  [DEMO_MINT_ADDRESSES.BONKCAT]: {
    baseUsd: 3100,
    impact1x: 0.629,
    impact4x: 0.31,
    impact10x: 0.14,
  },
  [DEMO_MINT_ADDRESSES.RUGPEPE]: {
    baseUsd: 5400,
    impact1x: 0.967,
    impact4x: 0.962,
    impact10x: 0.955,
    trapped: true,
  },
  [DEMO_MINT_ADDRESSES.DAMMDOG]: {
    baseUsd: 3800,
    impact1x: 0.758,
    impact4x: 0.44,
    impact10x: 0.23,
  },
  [DEMO_MINT_ADDRESSES.GHOST]: {
    baseUsd: 4200,
    impact1x: 1,
    impact4x: 1,
    impact10x: 1,
    trapped: true,
  },
  [DEMO_MINT_ADDRESSES.MICRO99]: {
    baseUsd: 1950,
    impact1x: 0.977,
    impact4x: 0.96,
    impact10x: 0.955,
    trapped: true,
  },
  [DEMO_MINT_ADDRESSES.TAILX]: {
    baseUsd: 1400,
    impact1x: 0.364,
    impact4x: 0.14,
    impact10x: 0.06,
  },
};

function computeDemoScaledCurve(
  profile: (typeof DEMO_SMART_SPLIT_FACTORS)[string],
  paperUsd: number,
): {
  trapped: boolean;
  impact1x: number;
  impact4x: number;
  impact10x: number;
  impactForFraction: (sellPct: 10 | 25 | 50 | 75 | 100) => number;
} {
  if (profile.trapped || !Number.isFinite(paperUsd) || paperUsd <= 0) {
    return {
      trapped: true,
      impact1x: profile.impact1x,
      impact4x: profile.impact4x,
      impact10x: profile.impact10x,
      impactForFraction: () => profile.impact1x,
    };
  }

  if (Math.abs(paperUsd - profile.baseUsd) <= 1) {
    const impact50 = roundTo(
      profile.impact4x + (profile.impact1x - profile.impact4x) * 0.42,
      4,
    );
    const impact75 = roundTo(
      profile.impact4x + (profile.impact1x - profile.impact4x) * 0.74,
      4,
    );
    const impacts: Record<10 | 25 | 50 | 75 | 100, number> = {
      10: profile.impact10x,
      25: profile.impact4x,
      50: impact50,
      75: impact75,
      100: profile.impact1x,
    };
    return {
      trapped: false,
      impact1x: profile.impact1x,
      impact4x: profile.impact4x,
      impact10x: profile.impact10x,
      impactForFraction: (sellPct) => impacts[sellPct],
    };
  }

  const depthUsd =
    profile.baseUsd *
    ((1 - profile.impact1x) / Math.max(0.0001, profile.impact1x));
  const ammImpact = (chunkUsd: number) =>
    roundTo(chunkUsd / (depthUsd + chunkUsd), 4);

  const impact1x = ammImpact(paperUsd);
  const impact4x = ammImpact(paperUsd / 4);
  const impact10x = ammImpact(paperUsd / 10);

  return {
    trapped: impact1x > TRAPPED_PRICE_IMPACT_THRESHOLD,
    impact1x,
    impact4x,
    impact10x,
    impactForFraction: (sellPct) => ammImpact(paperUsd * (sellPct / 100)),
  };
}

export function getDemoSmartSplitFallback(
  req: SmartSplitRequest,
): SmartSplitResponse | null {
  const profile = DEMO_SMART_SPLIT_FACTORS[req.inputMint];
  if (!profile) {
    return null;
  }

  let uiBalance = 0;
  try {
    const raw = BigInt(req.rawBalance);
    if (raw > 0n) {
      uiBalance = Number(raw) / 10 ** Math.max(0, req.decimals);
    }
  } catch {
    uiBalance = 0;
  }
  const paperUsd = uiBalance * Math.max(0, req.spotPriceUsd);
  const scaled = computeDemoScaledCurve(profile, paperUsd);

  const quotes: SmartSplitQuoteSample[] = profile.trapped
    ? [
        { splits: 1, routeFound: false, perChunkOutUsd: 0, priceImpactPct: 1 },
        { splits: 4, routeFound: false, perChunkOutUsd: 0, priceImpactPct: 1 },
        { splits: 10, routeFound: false, perChunkOutUsd: 0, priceImpactPct: 1 },
      ]
    : [
        {
          splits: 1,
          routeFound: scaled.impact1x <= TRAPPED_PRICE_IMPACT_THRESHOLD,
          perChunkOutUsd:
            scaled.impact1x <= TRAPPED_PRICE_IMPACT_THRESHOLD
              ? paperUsd * (1 - scaled.impact1x)
              : 0,
          priceImpactPct: scaled.impact1x,
        },
        {
          splits: 4,
          routeFound: scaled.impact4x <= TRAPPED_PRICE_IMPACT_THRESHOLD,
          perChunkOutUsd:
            scaled.impact4x <= TRAPPED_PRICE_IMPACT_THRESHOLD
              ? (paperUsd / 4) * (1 - scaled.impact4x)
              : 0,
          priceImpactPct: scaled.impact4x,
        },
        {
          splits: 10,
          routeFound: scaled.impact10x <= TRAPPED_PRICE_IMPACT_THRESHOLD,
          perChunkOutUsd:
            scaled.impact10x <= TRAPPED_PRICE_IMPACT_THRESHOLD
              ? (paperUsd / 10) * (1 - scaled.impact10x)
              : 0,
          priceImpactPct: scaled.impact10x,
        },
      ];

  const curveQuotes: CurveQuoteSample[] = profile.trapped
    ? ([10, 25, 50, 75, 100] as const).map((sellPct) => ({
        sellPct,
        rawAmount: computeFractionRawAmount(req.rawBalance, sellPct),
        routeFound: false,
        outUsd: 0,
        priceImpactPct: 1,
      }))
    : ([10, 25, 50, 75, 100] as const).map((sellPct) => {
        const impact = scaled.impactForFraction(sellPct);
        const routeAvailable = impact <= TRAPPED_PRICE_IMPACT_THRESHOLD;
        return {
          sellPct,
          rawAmount: computeFractionRawAmount(req.rawBalance, sellPct),
          routeFound: routeAvailable,
          outUsd: routeAvailable ? paperUsd * (sellPct / 100) * (1 - impact) : 0,
          priceImpactPct: impact,
        };
      });

  const demoPool = req.poolAddress
    ? getDemoDrainRadarFallback(req.poolAddress)
    : null;

  return buildSmartSplitResponse({
    inputMint: req.inputMint,
    rawBalance: req.rawBalance,
    decimals: req.decimals,
    spotPriceUsd: req.spotPriceUsd,
    volume24hUsd: req.volume24hUsd,
    quotes,
    curveQuotes,
    ...(demoPool?.ohlcv24h ? { ohlcv24h: demoPool.ohlcv24h } : {}),
    ...(req.priceChange24hPct !== undefined
      ? { priceChange24hPct: req.priceChange24hPct }
      : demoPool?.priceChange24hPct !== undefined
        ? { priceChange24hPct: demoPool.priceChange24hPct }
        : {}),
    ...(req.isDrained !== undefined
      ? { isDrained: req.isDrained }
      : demoPool
        ? { isDrained: demoPool.isDrained }
        : {}),
  });
}

export interface WarmDemoPresetResult {
  id: DemoWalletId;
  label: string;
  walletAddress: string;
  source: 'live' | 'fallback';
  cached: boolean;
  degradedCache: boolean;
  totalPaperValueUsd: number;
  totalRealExitValueUsd: number;
  poolCount: number;
}

export interface WarmDemoCacheSummary {
  redisConfigured: boolean;
  degradedCache: boolean;
  warmedAt: string;
  results: WarmDemoPresetResult[];
}

export async function warmDemoWalletCache(options?: {
  cache?: RedisCacheClient;
  liveScanner?: (walletAddress: string) => Promise<PortfolioExitValueResponse>;
}): Promise<WarmDemoCacheSummary> {
  const cache = options?.cache ?? getRedisCache();
  const presets = getResolvedDemoWallets();
  const nowIso = new Date().toISOString();
  const drainMap = buildDemoDrainMap(nowIso);

  const results: WarmDemoPresetResult[] = [];
  let anyDegraded = !cache.isConfigured();

  for (const preset of presets) {
    let portfolio: PortfolioExitValueResponse | null = null;
    let source: 'live' | 'fallback' = 'fallback';

    if (options?.liveScanner) {
      try {
        portfolio = await options.liveScanner(preset.address);
        source = 'live';
      } catch {
        portfolio = null;
      }
    }

    if (!portfolio) {
      portfolio = getDemoPortfolioFallback(preset.address);
      source = 'fallback';
    }

    if (!portfolio) {
      continue;
    }

    const writePortfolio = await cache.setWithStatus(
      portfolioKey(preset.address),
      { ...portfolio, cacheHit: true },
      CACHE_TTLS.portfolio,
    );

    let poolCount = 0;
    for (const token of portfolio.tokens) {
      await cache.setWithStatus(
        spotPriceKey(token.mint),
        token.spotPriceUsd,
        CACHE_TTLS.spot,
      );
      if (token.primaryPool) {
        poolCount += 1;
        await cache.setWithStatus(
          tokenPoolsKey(token.mint),
          [
            {
              poolAddress: token.primaryPool.poolAddress,
              dex: token.primaryPool.dex,
              reserveInUsd: token.primaryPool.reserveInUsd,
              volume24hUsd: token.primaryPool.volume24hUsd,
              ...(token.primaryPool.poolCreatedAt
                ? { poolCreatedAt: token.primaryPool.poolCreatedAt }
                : {}),
              ...(token.primaryPool.priceChange24hPct !== undefined
                ? { priceChange24hPct: token.primaryPool.priceChange24hPct }
                : {}),
              ...(token.primaryPool.txns24hBuys !== undefined
                ? { txns24hBuys: token.primaryPool.txns24hBuys }
                : {}),
              ...(token.primaryPool.txns24hSells !== undefined
                ? { txns24hSells: token.primaryPool.txns24hSells }
                : {}),
              ...(token.primaryPool.fdvUsd !== undefined
                ? { fdvUsd: token.primaryPool.fdvUsd }
                : {}),
            },
          ],
          CACHE_TTLS.pools,
        );
        const drainEntry = drainMap[token.primaryPool.poolAddress];
        if (drainEntry) {
          await cache.setWithStatus(
            drainRadarKey(token.primaryPool.poolAddress),
            { ...drainEntry, cacheHit: true },
            CACHE_TTLS.drain,
          );
        }
      }
    }

    if (writePortfolio.degraded) {
      anyDegraded = true;
    }

    results.push({
      id: preset.id,
      label: preset.label,
      walletAddress: preset.address,
      source,
      cached: writePortfolio.ok,
      degradedCache: writePortfolio.degraded,
      totalPaperValueUsd: portfolio.totalPaperValueUsd,
      totalRealExitValueUsd: portfolio.totalRealExitValueUsd,
      poolCount,
    });
  }

  return {
    redisConfigured: cache.isConfigured(),
    degradedCache: anyDegraded,
    warmedAt: nowIso,
    results,
  };
}

export function getDemoDiscoveryPools(
  kind: DiscoveryPoolKind,
): DiscoveredSolanaPool[] {
  // Sourced from the curated Guard demo profiles so every demo discovery pool
  // has a deterministic Trap Verdict (Safe / Caution-or-Avoid / Trap groups).
  const drainMap = buildDemoDrainMap(new Date().toISOString());
  const order =
    kind === 'new'
      ? [
          DEMO_MINT_ADDRESSES.GHOST,
          DEMO_MINT_ADDRESSES.DAMMDOG,
          DEMO_MINT_ADDRESSES.RUGPEPE,
          DEMO_MINT_ADDRESSES.FROGWIF,
          DEMO_MINT_ADDRESSES.LIQFROG,
        ]
      : [
          DEMO_MINT_ADDRESSES.LIQFROG,
          DEMO_MINT_ADDRESSES.BONKCAT,
          DEMO_MINT_ADDRESSES.FROGWIF,
          DEMO_MINT_ADDRESSES.RUGPEPE,
          DEMO_MINT_ADDRESSES.GHOST,
        ];

  const pools: DiscoveredSolanaPool[] = [];
  for (const mint of order) {
    const profile = GUARD_DEMO_TOKEN_PROFILES[mint];
    if (!profile) continue;
    const drain = drainMap[profile.poolAddress];
    pools.push({
      poolAddress: profile.poolAddress,
      mint: profile.mint,
      symbol: profile.symbol,
      name: profile.name,
      decimals: profile.decimals,
      dex: drain?.dex ?? profile.dexLabel,
      priceUsd: profile.spotPriceUsd,
      reserveInUsd: drain?.reserveInUsd ?? 10_000,
      volume24hUsd: drain?.volume24hUsd ?? 0,
      ...(drain?.priceChange24hPct !== undefined
        ? { priceChange24hPct: drain.priceChange24hPct }
        : {}),
      ...(drain?.poolCreatedAt ? { poolCreatedAt: drain.poolCreatedAt } : {}),
    });
  }
  return pools;
}

export function getDemoTokenExitReport(
  mint: string,
  positionUsd: number,
): TokenExitReportResponse | null {
  const drainMap = buildDemoDrainMap(new Date().toISOString());
  const allPresets = [
    ...buildPresetTokenInputs('heavy-meme-bag', drainMap),
    ...buildPresetTokenInputs('drained-liquidity-pool', drainMap),
    ...buildPresetTokenInputs('long-tail-portfolio', drainMap),
  ];
  const match = allPresets.find((t) => t.mint === mint);
  if (!match) {
    return null;
  }

  const { uiBalance, rawBalance } = usdToRawBalance(
    positionUsd,
    match.spotPriceUsd,
    match.decimals,
  );

  const smartSplit = getDemoSmartSplitFallback({
    inputMint: mint,
    decimals: match.decimals,
    rawBalance,
    spotPriceUsd: match.spotPriceUsd,
    poolAddress: match.primaryPool?.poolAddress,
    volume24hUsd: match.primaryPool?.volume24hUsd ?? 0,
    reserveInUsd: match.primaryPool?.reserveInUsd,
    priceChange24hPct: match.primaryPool?.priceChange24hPct,
    isDrained: match.primaryPool?.isDrained,
  });

  if (!smartSplit) {
    return null;
  }

  const opt1 = smartSplit.options[0];
  const trapped = !opt1.routeAvailable;
  const impact1x = opt1.estimatedPriceImpactPct;
  const realOutUsd = trapped ? 0 : opt1.totalExpectedOutUsd;

  const token = valuateTokenExit({
    ...match,
    rawBalance,
    uiBalance,
    quote: {
      routeFound: !trapped,
      outUsd: realOutUsd,
      priceImpactPct: impact1x,
      outputMint: USDC_MINT,
      routeHops: match.quote?.routeHops,
    },
  });

  const drainEntry = match.primaryPool
    ? getDemoDrainRadarFallback(match.primaryPool.poolAddress)
    : null;

  return {
    mint,
    positionUsd,
    scannedAt: new Date().toISOString(),
    dataSource: 'demo_fallback',
    token,
    smartSplit,
    ...(drainEntry?.ohlcv24h ? { ohlcv24h: drainEntry.ohlcv24h } : {}),
  };
}

// ============================================================================
// Treefrog Guard — Deterministic Demo Report Builder (4 Curated Scenarios)
// ============================================================================

interface GuardDemoTokenProfile {
  scenarioId?: GuardDemoScenarioId;
  mint: string;
  symbol: string;
  name: string;
  tokenProgram: 'spl-token' | 'token-2022';
  decimals: number;
  spotPriceUsd: number;
  poolAddress: string;
  dexLabel: string;
  unsellable?: boolean;
  /** Base DEX + aggregator fee per leg (fraction, e.g. 0.0025 = 0.25%). */
  baseLegFeeFraction: number;
  security: CoinGeckoTokenSecurity;
}

const GUARD_DEMO_TOKEN_PROFILES: Record<string, GuardDemoTokenProfile> = {
  [DEMO_MINT_ADDRESSES.LIQFROG]: {
    scenarioId: 'safe-liquid-entry',
    mint: DEMO_MINT_ADDRESSES.LIQFROG,
    symbol: 'LIQFROG',
    name: 'Liquid Frog',
    tokenProgram: 'spl-token',
    decimals: 6,
    spotPriceUsd: 0.15,
    poolAddress: DEMO_POOL_ADDRESSES.LIQFROG_RAYDIUM,
    dexLabel: 'Raydium CLMM',
    baseLegFeeFraction: 0.0015,
    security: {
      gtScore: 86.4,
      holderCount: 19420,
      top10HolderPct: 14.2,
      mintAuthorityActive: false,
      freezeAuthorityActive: false,
      source: 'coingecko_token_info',
    },
  },
  [DEMO_MINT_ADDRESSES.FROGWIF]: {
    scenarioId: 'high-round-trip-trap',
    mint: DEMO_MINT_ADDRESSES.FROGWIF,
    symbol: 'FROGWIF',
    name: 'Frog Wif Hat',
    tokenProgram: 'spl-token',
    decimals: 6,
    spotPriceUsd: 0.002,
    poolAddress: DEMO_POOL_ADDRESSES.FROGWIF_PUMPSWAP,
    dexLabel: 'PumpSwap',
    baseLegFeeFraction: 0.004,
    security: {
      gtScore: 68.5,
      holderCount: 3840,
      top10HolderPct: 28.4,
      mintAuthorityActive: false,
      freezeAuthorityActive: false,
      source: 'coingecko_token_info',
    },
  },
  [DEMO_MINT_ADDRESSES.RUGPEPE]: {
    scenarioId: 'active-lp-drain',
    mint: DEMO_MINT_ADDRESSES.RUGPEPE,
    symbol: 'RUGPEPE',
    name: 'Rugged Pepe',
    tokenProgram: 'spl-token',
    decimals: 6,
    spotPriceUsd: 0.003,
    poolAddress: DEMO_POOL_ADDRESSES.RUGPEPE_PUMPSWAP,
    dexLabel: 'PumpSwap',
    baseLegFeeFraction: 0.005,
    security: {
      gtScore: 34.0,
      holderCount: 640,
      top10HolderPct: 61.5,
      mintAuthorityActive: true,
      freezeAuthorityActive: false,
      source: 'coingecko_token_info',
    },
  },
  [DEMO_MINT_ADDRESSES.GHOST]: {
    scenarioId: 'unsellable-honeypot',
    mint: DEMO_MINT_ADDRESSES.GHOST,
    symbol: 'GHOST',
    name: 'Ghost Protocol AI',
    tokenProgram: 'token-2022',
    decimals: 6,
    spotPriceUsd: 0.02,
    poolAddress: DEMO_POOL_ADDRESSES.GHOST_PUMPSWAP,
    dexLabel: 'PumpSwap',
    unsellable: true,
    baseLegFeeFraction: 0.005,
    security: {
      gtScore: 29.0,
      holderCount: 310,
      top10HolderPct: 72.8,
      mintAuthorityActive: true,
      freezeAuthorityActive: true,
      source: 'coingecko_token_info',
    },
  },
  [DEMO_MINT_ADDRESSES.BONKCAT]: {
    mint: DEMO_MINT_ADDRESSES.BONKCAT,
    symbol: 'BONKCAT',
    name: 'Bonk Cat',
    tokenProgram: 'spl-token',
    decimals: 6,
    spotPriceUsd: 0.005,
    poolAddress: DEMO_POOL_ADDRESSES.BONKCAT_RAYDIUM,
    dexLabel: 'Raydium AMM',
    baseLegFeeFraction: 0.003,
    security: {
      gtScore: 74.2,
      holderCount: 5120,
      top10HolderPct: 21.8,
      mintAuthorityActive: false,
      freezeAuthorityActive: false,
      source: 'coingecko_token_info',
    },
  },
  [DEMO_MINT_ADDRESSES.DAMMDOG]: {
    mint: DEMO_MINT_ADDRESSES.DAMMDOG,
    symbol: 'DAMMDOG',
    name: 'DAMM Dog',
    tokenProgram: 'token-2022',
    decimals: 6,
    spotPriceUsd: 0.004,
    poolAddress: DEMO_POOL_ADDRESSES.DAMMDOG_METEORA,
    dexLabel: 'Meteora DAMM v2',
    baseLegFeeFraction: 0.004,
    security: {
      gtScore: 49.5,
      holderCount: 1180,
      top10HolderPct: 44.2,
      mintAuthorityActive: false,
      freezeAuthorityActive: false,
      source: 'coingecko_token_info',
    },
  },
};

/** Fixed SOL/USD price recorded on demo reports' calculation trace. */
const DEMO_SOL_PRICE_USD = 150;

function simulateDemoRoundTripPoint(params: {
  profile: GuardDemoTokenProfile;
  reserveInUsd: number;
  buyUsd: number;
}): RoundTripQuotePoint {
  const { profile, reserveInUsd, buyUsd } = params;
  const buyHops: SwapRouteHop[] = [
    {
      ammKey: profile.poolAddress,
      dexLabel: profile.dexLabel,
      inputMint: USDC_MINT,
      outputMint: profile.mint,
      inputSymbol: 'USDC',
      outputSymbol: profile.symbol,
      percent: 100,
    },
  ];
  const sellHops: SwapRouteHop[] = [
    {
      ammKey: profile.poolAddress,
      dexLabel: profile.dexLabel,
      inputMint: profile.mint,
      outputMint: USDC_MINT,
      inputSymbol: profile.symbol,
      outputSymbol: 'USDC',
      percent: 100,
    },
  ];

  const singleSideReserve = Math.max(100, reserveInUsd / 2);
  const entryImpactFraction = Math.min(
    0.92,
    profile.baseLegFeeFraction + buyUsd / (singleSideReserve + buyUsd),
  );
  const effectiveEntryUsd = buyUsd * (1 - entryImpactFraction);
  const { uiBalance: tokenOutUi, rawBalance: tokenOutRaw } = usdToRawBalance(
    Math.max(0.01, effectiveEntryUsd),
    profile.spotPriceUsd,
    profile.decimals,
  );

  if (profile.unsellable) {
    return computeRoundTripQuotePoint({
      buyUsd,
      buyRouteAvailable: true,
      sellRouteAvailable: false,
      tokenOutRaw,
      tokenOutUi,
      entryImpactFraction,
      exitImpactFraction: 1,
      sellProceedsUsd: 0,
      quoteAsset: 'USDC',
      buyHops,
    });
  }

  // Constant-product sell-back impact on the post-buy reserve
  const exitImpactFraction = Math.min(
    0.99,
    profile.baseLegFeeFraction +
      effectiveEntryUsd / (singleSideReserve + effectiveEntryUsd),
  );
  const sellProceedsUsd = effectiveEntryUsd * (1 - exitImpactFraction);

  return computeRoundTripQuotePoint({
    buyUsd,
    buyRouteAvailable: true,
    sellRouteAvailable: exitImpactFraction <= TRAPPED_PRICE_IMPACT_THRESHOLD,
    tokenOutRaw,
    tokenOutUi,
    entryImpactFraction,
    exitImpactFraction,
    sellProceedsUsd,
    quoteAsset: 'USDC',
    buyHops,
    sellHops,
  });
}

export function getDemoTokenGuardReport(
  mint: string,
  buyUsd: number,
  walletAddress?: string,
): TokenGuardReportResponse | null {
  const scenario = getGuardDemoScenario(mint);
  const resolvedMint = scenario?.mint ?? mint.trim();
  const profile = GUARD_DEMO_TOKEN_PROFILES[resolvedMint];
  if (!profile) {
    return null;
  }

  const safeBuyUsd =
    Number.isFinite(buyUsd) && buyUsd > 0
      ? roundTo(buyUsd, 2)
      : (scenario?.defaultBuyUsd ?? 1000);
  const nowIso = new Date().toISOString();
  const drainMap = buildDemoDrainMap(nowIso);
  const drainRadar = drainMap[profile.poolAddress];
  const primaryPool = drainRadar ? toPoolDrainSummary(drainRadar) : undefined;
  const reserveInUsd = primaryPool?.reserveInUsd ?? 10_000;

  const sampleSizes = buildCurveSampleSizes(safeBuyUsd);
  const curve = sampleSizes.map((size) =>
    simulateDemoRoundTripPoint({
      profile,
      reserveInUsd,
      buyUsd: size,
    }),
  );
  const quote =
    curve.find((pt) => Math.abs(pt.buyUsd - safeBuyUsd) < 0.01) ??
    simulateDemoRoundTripPoint({
      profile,
      reserveInUsd,
      buyUsd: safeBuyUsd,
    });

  const maxSafeBuy = computeMaxSafeBuyThresholds(anchorCurvePoints(curve));

  // Optional deterministic combined-bag simulation when a walletAddress is supplied
  let combinedBag;
  if (walletAddress && walletAddress.trim().length > 0 && !profile.unsellable) {
    const existingValueUsd = roundTo(Math.min(2000, safeBuyUsd * 0.5), 2);
    const { uiBalance: existingUiBalance, rawBalance: existingRawBalance } =
      usdToRawBalance(existingValueUsd, profile.spotPriceUsd, profile.decimals);
    const combinedPositionUsd = existingValueUsd + safeBuyUsd;
    const singleSideReserve = Math.max(100, reserveInUsd / 2);
    const combinedExitImpactFraction = Math.min(
      0.99,
      profile.baseLegFeeFraction +
        combinedPositionUsd / (singleSideReserve + combinedPositionUsd),
    );
    const combinedSellProceedsUsd =
      combinedPositionUsd * (1 - combinedExitImpactFraction);

    combinedBag = computeCombinedBagImpact({
      walletAddress: walletAddress.trim(),
      existingRawBalance,
      existingUiBalance,
      existingValueUsd,
      newBuyUsd: safeBuyUsd,
      standaloneQuote: quote,
      combinedSellRouteAvailable:
        combinedExitImpactFraction <= TRAPPED_PRICE_IMPACT_THRESHOLD,
      combinedSellProceedsUsd,
      combinedExitImpactFraction,
      maxSafeBuy5PctUsd: maxSafeBuy.at5Pct.maxBuyUsd,
    });
  }

  const verdictResult = classifyTrapVerdict({
    quote,
    primaryPool,
    security: profile.security,
    combinedBag,
  });

  const lpDrainStress = computeLpDrainStressSummary({
    positionUsd: safeBuyUsd,
    baselineReserveUsd: primaryPool?.reserveInUsd,
    quote,
  });

  const riskAssessment = computeExitRiskAssessment({
    security: profile.security,
    primaryPool,
    status: quote.trapped
      ? 'ILLIQUID_TRAPPED'
      : quote.roundTripLossPct >= 10
        ? 'HIGH_IMPACT'
        : 'LIQUID',
    routeFound: quote.sellRouteAvailable,
    priceImpactPct: quote.exitImpactPct / 100,
  });

  const smartSplitEntry = buildSmartSplitEntryPlan({
    targetBuyUsd: safeBuyUsd,
    safeBuyUsd: maxSafeBuy.recommendedMaxBuyUsd,
    verdict: verdictResult.verdict,
    volume24hUsd: primaryPool?.volume24hUsd ?? 0,
    curve,
  });

  return {
    mint: profile.mint,
    buyUsd: safeBuyUsd,
    scannedAt: nowIso,
    cacheHit: false,
    dataSource: 'demo_fallback',
    token: {
      mint: profile.mint,
      symbol: profile.symbol,
      name: profile.name,
      tokenProgram: profile.tokenProgram,
      decimals: profile.decimals,
      spotPriceUsd: profile.spotPriceUsd,
      priceSource: 'coingecko',
    },
    quote,
    curve,
    maxSafeBuy,
    verdict: verdictResult.verdict,
    verdictLabel: verdictResult.label,
    verdictReasons: verdictResult.reasons,
    exceedsSafeBuy5Pct:
      quote.trapped ||
      (!maxSafeBuy.at5Pct.exceedsSampledMax &&
        safeBuyUsd > maxSafeBuy.at5Pct.maxBuyUsd),
    primaryPool,
    drainRadar,
    lpDrainStress,
    riskAssessment,
    smartSplitEntry,
    ...(combinedBag ? { combinedBag } : {}),
    ...(drainRadar?.ohlcv24h ? { ohlcv24h: drainRadar.ohlcv24h } : {}),
    ...(profile.scenarioId ? { demoScenarioId: profile.scenarioId } : {}),
    calcTrace: {
      quotedAt: nowIso,
      solPriceUsd: DEMO_SOL_PRICE_USD,
      ...(quote.trapped
        ? {}
        : {
            sellOutRaw: Math.max(
              0,
              Math.round(quote.roundTripProceedsUsd * 1e6),
            ).toString(),
          }),
    },
  };
}

// ----------------------------------------------------------------------------
// Holder Dump Pressure — Deterministic Demo Fixtures (4 Curated Scenarios)
// ----------------------------------------------------------------------------

/**
 * Cohort dump value multipliers (× USD-side pool depth) per scenario, solved so
 * that at the scenario's default buy size the projected exit drops are:
 *   Safe Liquid Entry   — Top1 ≈ 4%,  Top5 ≈ 12%, Top10 ≈ 18%, In-Profit ≈ 8%
 *   High Round-Trip     — Top1 ≈ 15%, Top5 ≈ 38%, Top10 ≈ 52%, In-Profit ≈ 30%
 *   Active LP Drain     — Top1 ≈ 40%, Top5 ≈ 68%, Top10 ≈ 80%, In-Profit ≈ 60%
 */
const DEMO_DUMP_MULTIPLIERS: Partial<
  Record<GuardDemoScenarioId, { top1: number; top5: number; top10: number; inProfit: number; tag: string }>
> = {
  'safe-liquid-entry': { top1: 0.0206, top5: 0.0661, top10: 0.1044, inProfit: 0.0426, tag: 'SAFE' },
  'high-round-trip-trap': { top1: 0.0991, top5: 0.3169, top10: 0.5211, inProfit: 0.229, tag: 'HRTT' },
  'active-lp-drain': { top1: 0.3604, top5: 0.9564, top10: 1.5448, inProfit: 0.7226, tag: 'LPDR' },
};

const DEMO_HOLDER_INDEX = 'ABCDEFGHJK';

function demoAddress(tag: string, kind: string, index: number): string {
  const base = `${tag}${kind}${DEMO_HOLDER_INDEX[index] ?? 'Z'}`;
  return base.padEnd(44, '1');
}

export function getDemoDumpPressure(
  mint: string,
  buyUsd: number,
): DumpPressureResponse | undefined {
  const scenario = getGuardDemoScenario(mint);
  if (!scenario) return undefined;
  const report = getDemoTokenGuardReport(scenario.mint, buyUsd);
  if (!report) return undefined;
  const nowIso = new Date().toISOString();

  const multipliers = DEMO_DUMP_MULTIPLIERS[scenario.id];
  if (!multipliers) {
    return buildUnavailableDumpPressure({
      mint: scenario.mint,
      buyUsd,
      reason: 'BASELINE_UNSELLABLE',
      dataSource: 'demo_fallback',
      baselineVerdict: report.verdict,
      nowIso,
    });
  }

  // Holder set is size-independent: anchor it on the scenario's default report.
  const anchor = getDemoTokenGuardReport(scenario.mint, scenario.defaultBuyUsd) ?? report;
  const p0 = anchor.token.spotPriceUsd;
  const reserve = anchor.primaryPool?.reserveInUsd ?? 0;
  const poolAddress = anchor.primaryPool?.poolAddress ?? demoAddress(multipliers.tag, 'Poo', 0);
  const y = reserve / 2;
  const tokensFor = (mult: number) => (mult * y) / p0;
  const poolTokens = y / p0;
  const totalSupply = poolTokens / 0.12; // LP vault holds ~12% of supply
  const pct = (amount: number) => roundTo((amount / totalSupply) * 100, 4);

  const top1 = tokensFor(multipliers.top1);
  const each2to5 = (tokensFor(multipliers.top5) - top1) / 4;
  const each6to10 = (tokensFor(multipliers.top10) - tokensFor(multipliers.top5)) / 5;

  const holders: CoinGeckoTopHolder[] = [
    { rank: 1, address: poolAddress, label: 'LP', amountUi: poolTokens, supplyPct: pct(poolTokens) },
    {
      rank: 2,
      address: SOLANA_INCINERATOR_ADDRESS,
      amountUi: top1 * 1.5,
      supplyPct: pct(top1 * 1.5),
    },
  ];
  const whaleAmounts = [top1, ...Array(4).fill(each2to5), ...Array(5).fill(each6to10)] as number[];
  whaleAmounts.forEach((amountUi, i) => {
    // Holders #2 and #4 among whales are in profit; the top whale is underwater.
    const inProfit = i === 1 || i === 3;
    const unrealizedPnlUsd = inProfit
      ? roundTo(amountUi * p0 * 0.8, 2)
      : i === 0
        ? roundTo(-amountUi * p0 * 0.35, 2)
        : i % 2 === 0
          ? roundTo(-amountUi * p0 * 0.1, 2)
          : undefined;
    holders.push({
      rank: i + 3,
      address: demoAddress(multipliers.tag, 'Hodr', i),
      amountUi: roundTo(amountUi, 6),
      supplyPct: pct(amountUi),
      valueUsd: roundTo(amountUi * p0, 2),
      ...(unrealizedPnlUsd !== undefined ? { unrealizedPnlUsd } : {}),
      explorerUrl: `https://solscan.io/account/${demoAddress(multipliers.tag, 'Hodr', i)}`,
    });
  });

  // Trader-only in-profit wallets fill the In-Profit cohort to its target size.
  const inProfitFromHolders = whaleAmounts[1] + whaleAmounts[3];
  const traderEach = Math.max(0, tokensFor(multipliers.inProfit) - inProfitFromHolders) / 3;
  const traders: CoinGeckoTopTrader[] = [0, 1, 2].map((i) => ({
    address: demoAddress(multipliers.tag, 'Trdr', i),
    tokenBalanceUi: roundTo(traderEach, 6),
    unrealizedPnlUsd: roundTo(traderEach * p0 * (3 - i), 2),
    explorerUrl: `https://solscan.io/account/${demoAddress(multipliers.tag, 'Trdr', i)}`,
  }));

  const merged = excludeNonDumpingHolders({
    holders,
    traders,
    poolAddresses: new Set([poolAddress]),
  });
  const quotes = buildDumpCohorts(merged).map((cohort) =>
    syntheticAmmDumpQuote({
      cohort,
      spotPriceUsd: p0,
      primaryPoolReserveUsd: reserve,
      decimals: anchor.token.decimals,
    }),
  );

  return buildDumpPressureResponse({
    mint: scenario.mint,
    buyUsd,
    report,
    holders: merged,
    quotes,
    holdersUpdatedAt: nowIso,
    dataSource: 'demo_fallback',
    cacheHit: false,
    nowIso,
  });
}
