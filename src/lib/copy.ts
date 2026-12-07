import type { TrapVerdict } from './types';

export const BRAND_NAME = 'Treefrog Guard' as const;
export const BRAND_TAGLINE =
  'Pre-Trade Liquidity & Max Safe Buy Guard for Solana' as const;

export const GUARD_TERMS = {
  ROUND_TRIP_COST: 'Round-Trip Cost',
  ENTRY_IMPACT: 'Entry Impact',
  EXIT_IMPACT: 'Exit Impact',
  MAX_SAFE_BUY: 'Max Safe Buy',
  TRAP_VERDICT: 'Trap Verdict',
  LP_DRAIN_STRESS_TEST: 'LP Drain Stress Test',
  COMBINED_BAG_IMPACT: 'Combined-Bag Impact',
  RECENTLY_DRAINED: 'Recently Drained',
  UNSELLABLE_TRAP: 'Unsellable Trap',
} as const;

export type GuardTermKey = keyof typeof GUARD_TERMS;

export const GUARD_TERM_DEFINITIONS: Record<GuardTermKey, string> = {
  ROUND_TRIP_COST:
    'Total USD and percentage lost if you buy this size right now and immediately sell the resulting tokens back into USDC/SOL via Jupiter Swap V2.',
  ENTRY_IMPACT:
    'Estimated execution price impact and route slippage incurred on the buy leg when entering the position.',
  EXIT_IMPACT:
    'Estimated execution price impact incurred on the chained sell-back leg if you exited immediately after buying.',
  MAX_SAFE_BUY:
    'Largest USD buy size the pool can absorb while keeping total Round-Trip Cost within a 2%, 5%, or 10% loss tolerance.',
  TRAP_VERDICT:
    'Pre-trade safety classification (Safe Entry, Caution, High Risk, or Unsellable Trap) combining chained round-trip friction, LP Drain Radar, and token authorities.',
  LP_DRAIN_STRESS_TEST:
    'Interactive AMM reserve-drop simulation projecting your exit proceeds and slippage if 25%, 50%, 75% (or up to 90%) of pool liquidity disappears while you hold.',
  COMBINED_BAG_IMPACT:
    'Exit footprint of your connected wallet’s existing balance plus the simulated new buy, showing your Max Safe Additional Buy.',
  RECENTLY_DRAINED:
    'Large liquidity removals or a sharp pool reserve drop detected recently via CoinGecko Onchain, elevating exit trap risk.',
  UNSELLABLE_TRAP:
    'A buy route exists but selling back returns no viable route or exceeds 95% impact — capital would be trapped on entry.',
};

export const TRAP_VERDICT_LABELS: Record<TrapVerdict, string> = {
  SAFE: 'Safe Entry',
  CAUTION: 'Caution',
  HIGH_RISK: 'High Risk',
  TRAP_UNSELLABLE: 'Unsellable Trap',
};

/**
 * Canonical Treefrog Guard terminology registry (used by InfoTip and UI surfaces).
 */
export const TERMS = {
  ...GUARD_TERMS,
  TRAPPED: 'Trapped / No Route',
  PRICE_IMPACT: 'Price Impact',
} as const;

export type TermKey = keyof typeof TERMS;

export const TERM_DEFINITIONS: Record<TermKey, string> = {
  ...GUARD_TERM_DEFINITIONS,
  TRAPPED:
    'No viable swap route exists or selling causes >95% price impact, making the position effectively unexitable.',
  PRICE_IMPACT:
    'Estimated percentage drop in execution price caused by trading your position size into available pool liquidity.',
};
