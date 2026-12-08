import type { GuardDemoScenario } from './types';

/**
 * The curated training scrolls and their addresses: plain data, safe to import from
 * client components. The demo reports themselves are built in `demo-wallets.ts`, which
 * is server-side (it reads env and the cache).
 */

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
