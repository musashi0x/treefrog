import { getEnv } from './env';
import {
  aggregatePortfolioExitValue,
  buildSmartSplitResponse,
  toPoolDrainSummary,
  valuateTokenExit,
  type SmartSplitQuoteSample,
  type TokenExitValuationInput,
} from './exit-math';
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
  USDC_MINT,
  type DemoWalletId,
  type DemoWalletPreset,
  type DrainRadarResponse,
  type PortfolioExitValueResponse,
  type SmartSplitRequest,
  type SmartSplitResponse,
} from './types';

export { DEMO_WALLET_PRESETS };

export const DEMO_MINT_ADDRESSES = {
  FROGWIF: 'DP6g56YMyDRNt7e1BS2DBVdPfRJZaFWc7Lp3dYQUtyFF',
  BONKCAT: 'FYSm9ztNoQP8zMsmvEamYivSkJ49Fz5Vg2XtDasiNTRy',
  RUGPEPE: 'BzQQPVM9coDxuagwGh9zEnvg1hkvhcJzTPLeAqnZQyqb',
  DAMMDOG: '4EiFQaV46qkmab3h2TSpHBJy7o6SRuy9pSEt6XTyMxZ2',
  GHOST: 'FwrLs8FeQC4bjXsDzg2QuUycosFeUZvbp7TbZiggogvk',
  MICRO99: '4rDvTMPUMB7CLeZyD18FmZsd6WqgaRycbY8XNvXN2bgv',
  TAILX: 'A5BFX88YJnAP1bAVc4Jn6mzoysctz3WXJe6rsko9pkpv',
} as const;

export const DEMO_POOL_ADDRESSES = {
  FROGWIF_PUMPSWAP: 'DKAJS64UXEAFeVVS6Kmd7Cxqtwibot4WxjmXgtgaUnkx',
  BONKCAT_RAYDIUM: 'FrG5t1JydMiZvKKDi3WDbJvTwTZNRGt9e3hWLXBx2QDj',
  RUGPEPE_PUMPSWAP: 'Hz7DhcoyvXdEyV1PUwBJAdxNdij1Rt6X5DGVjac1rL7b',
  DAMMDOG_METEORA: '7gPkQ2wj2cNTqfG3yN8WEcLSkQnzJGEaCMb3hhgxYnXH',
  GHOST_PUMPSWAP: 'egAj7keuhLkXCUjFgCD9Po3TJxMEHwnXGRcA7tmA1YM',
  MICRO99_RAYDIUM: '7iEucsA51bnEwYRcUUWsAoHoGtbPBpJ43abyfVKvtB1t',
  TAILX_METEORA: 'Ns9M6m9iVa3oZZJE6GeGF2XF6SLwa7N284jfkQQq9Bw',
} as const;

export function getResolvedDemoWallets(): DemoWalletPreset[] {
  const env = getEnv(process.env);
  return [
    {
      ...DEMO_WALLET_PRESETS[0],
      address: env.DEMO_WALLET_HEAVY_MEME,
    },
    {
      ...DEMO_WALLET_PRESETS[1],
      address: env.DEMO_WALLET_DRAINED_POOL,
    },
    {
      ...DEMO_WALLET_PRESETS[2],
      address: env.DEMO_WALLET_LONG_TAIL,
    },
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

function buildDemoDrainMap(nowIso: string): Record<string, DrainRadarResponse> {
  const tMinus1h = new Date(Date.parse(nowIso) - 60 * 60 * 1000).toISOString();
  const tMinus3h = new Date(Date.parse(nowIso) - 3 * 60 * 60 * 1000).toISOString();

  return {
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
      recentRemoveCount: 1,
      recentRemoveTotalUsd: 420,
      events: [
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
      ],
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
      recentRemoveCount: 3,
      recentRemoveTotalUsd: 48500,
      events: [
        {
          txHash: 'demoRugRem1',
          timestamp: tMinus1h,
          type: 'remove',
          amountUsd: 32000,
        },
        {
          txHash: 'demoRugRem2',
          timestamp: tMinus3h,
          type: 'remove',
          amountUsd: 16500,
        },
      ],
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
      recentRemoveCount: 2,
      recentRemoveTotalUsd: 31200,
      events: [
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
      ],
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
      recentRemoveCount: 2,
      recentRemoveTotalUsd: 19400,
      events: [
        {
          txHash: 'demoGhostRem1',
          timestamp: tMinus1h,
          type: 'remove',
          amountUsd: 19400,
        },
      ],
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
      recentRemoveCount: 0,
      recentRemoveTotalUsd: 0,
      events: [
        {
          txHash: 'demoTailAdd1',
          timestamp: tMinus3h,
          type: 'add',
          amountUsd: 4200,
        },
      ],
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
        quote: { routeFound: true, outUsd: 1850, priceImpactPct: 0.774 },
        primaryPool: toPoolDrainSummary(
          drainMap[DEMO_POOL_ADDRESSES.FROGWIF_PUMPSWAP],
        ),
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
        quote: { routeFound: true, outUsd: 1150, priceImpactPct: 0.629 },
        primaryPool: toPoolDrainSummary(
          drainMap[DEMO_POOL_ADDRESSES.BONKCAT_RAYDIUM],
        ),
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
        quote: { routeFound: true, outUsd: 750, priceImpactPct: 0.0005 },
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
      },
    ];
  }

  if (presetId === 'drained-liquidity-pool') {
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
        quote: { routeFound: true, outUsd: 180, priceImpactPct: 0.967 },
        primaryPool: toPoolDrainSummary(
          drainMap[DEMO_POOL_ADDRESSES.RUGPEPE_PUMPSWAP],
        ),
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
        quote: { routeFound: true, outUsd: 920, priceImpactPct: 0.758 },
        primaryPool: toPoolDrainSummary(
          drainMap[DEMO_POOL_ADDRESSES.DAMMDOG_METEORA],
        ),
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
        quote: { routeFound: true, outUsd: 540, priceImpactPct: 0.0004 },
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
      quote: { routeFound: false, outUsd: 0, priceImpactPct: 1 },
      primaryPool: toPoolDrainSummary(
        drainMap[DEMO_POOL_ADDRESSES.GHOST_PUMPSWAP],
      ),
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
      quote: { routeFound: true, outUsd: 45, priceImpactPct: 0.977 },
      primaryPool: toPoolDrainSummary(
        drainMap[DEMO_POOL_ADDRESSES.MICRO99_RAYDIUM],
      ),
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
      quote: { routeFound: true, outUsd: 890, priceImpactPct: 0.364 },
      primaryPool: toPoolDrainSummary(
        drainMap[DEMO_POOL_ADDRESSES.TAILX_METEORA],
      ),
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
      quote: { routeFound: true, outUsd: 900, priceImpactPct: 0.0004 },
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

  return aggregatePortfolioExitValue({
    walletAddress: preset.address,
    tokens,
    totalFungibleTokensFound: tokens.length,
    scannedAt: nowIso,
    cacheHit: false,
    degradedCache: false,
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
    impact1x: number;
    impact4x: number;
    impact10x: number;
    trapped?: boolean;
  }
> = {
  [DEMO_MINT_ADDRESSES.FROGWIF]: {
    impact1x: 0.774,
    impact4x: 0.42,
    impact10x: 0.21,
  },
  [DEMO_MINT_ADDRESSES.BONKCAT]: {
    impact1x: 0.629,
    impact4x: 0.31,
    impact10x: 0.14,
  },
  [DEMO_MINT_ADDRESSES.RUGPEPE]: {
    impact1x: 0.967,
    impact4x: 0.962,
    impact10x: 0.955,
    trapped: true,
  },
  [DEMO_MINT_ADDRESSES.DAMMDOG]: {
    impact1x: 0.758,
    impact4x: 0.44,
    impact10x: 0.23,
  },
  [DEMO_MINT_ADDRESSES.GHOST]: {
    impact1x: 1,
    impact4x: 1,
    impact10x: 1,
    trapped: true,
  },
  [DEMO_MINT_ADDRESSES.MICRO99]: {
    impact1x: 0.977,
    impact4x: 0.96,
    impact10x: 0.955,
    trapped: true,
  },
  [DEMO_MINT_ADDRESSES.TAILX]: {
    impact1x: 0.364,
    impact4x: 0.14,
    impact10x: 0.06,
  },
};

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

  const quotes: SmartSplitQuoteSample[] = profile.trapped
    ? [
        { splits: 1, routeFound: false, perChunkOutUsd: 0, priceImpactPct: 1 },
        { splits: 4, routeFound: false, perChunkOutUsd: 0, priceImpactPct: 1 },
        { splits: 10, routeFound: false, perChunkOutUsd: 0, priceImpactPct: 1 },
      ]
    : [
        {
          splits: 1,
          routeFound: true,
          perChunkOutUsd: paperUsd * (1 - profile.impact1x),
          priceImpactPct: profile.impact1x,
        },
        {
          splits: 4,
          routeFound: true,
          perChunkOutUsd: (paperUsd / 4) * (1 - profile.impact4x),
          priceImpactPct: profile.impact4x,
        },
        {
          splits: 10,
          routeFound: true,
          perChunkOutUsd: (paperUsd / 10) * (1 - profile.impact10x),
          priceImpactPct: profile.impact10x,
        },
      ];

  return buildSmartSplitResponse({
    inputMint: req.inputMint,
    rawBalance: req.rawBalance,
    decimals: req.decimals,
    spotPriceUsd: req.spotPriceUsd,
    volume24hUsd: req.volume24hUsd,
    quotes,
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
