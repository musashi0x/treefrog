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

/**
 * Step-by-step calculation walkthrough copy ("How we got this number").
 * All values passed in are already formatted strings.
 */
export const WALKTHROUGH_COPY = {
  SHEET_TITLE: 'How we got this number',
  ROUND_TRIP_SUBTITLE:
    'We simulate buying the token and immediately selling it back, using live Jupiter quotes. Every number below comes from that round trip.',
  MAX_SAFE_BUY_TITLE: 'How we got the Max Safe Buy',
  MAX_SAFE_BUY_SUBTITLE:
    'We quote several buy sizes as full round trips, then find the largest size whose round-trip loss stays within each tolerance.',
  SEE_HOW: 'See how',
  HOW: 'How?',
  SHOW_ALL: 'Show all',
  REPLAY: 'Replay',
  CLICKED_TAG: 'This is the number you clicked',
  DEMO_BANNER: 'Demo data — not a live quote',
  NOT_RECORDED: 'not recorded',
  SCANNED_AT: (when: string) => `Quotes taken ${when}`,
  SLIPPAGE_AUTO: "Jupiter's automatic slippage",
  SLIPPAGE_BPS: (bps: number) => `${(bps / 100).toFixed(2)}% max slippage`,
  ROUTE_LABEL: 'Route',
  SOURCE_LABELS: {
    input: 'Your input',
    jupiter: 'Jupiter quote',
    coingecko: 'CoinGecko',
    calculated: 'Calculated',
  },
  STEP_SPEND: {
    title: 'You spend',
    sentence: (usd: string, asset: string, symbol: string) =>
      `We simulate spending ${usd} of ${asset} to buy ${symbol}.`,
    solFormula: (usd: string, solPrice: string, sol: string) =>
      `${usd} ÷ ${solPrice} per SOL = ${sol} SOL`,
  },
  STEP_BUY: {
    title: 'Buy quote',
    sentence: (tokens: string, symbol: string, usd: string, impact: string) =>
      `Jupiter says your ${usd} buys ${tokens} ${symbol}. Your own buy pushes the price up by ${impact} (entry impact).`,
    failed: (symbol: string, asset: string) =>
      `Jupiter found no route to buy ${symbol} with ${asset}, so the whole position is counted as a 100% loss.`,
    failedResult: 'No route',
  },
  STEP_SELL: {
    title: 'Sell-back quote',
    sentence: (tokens: string, symbol: string, out: string, impact: string) =>
      `We then ask Jupiter to sell those ${tokens} ${symbol} straight back. You would receive ${out}. Your sell pushes the price down by ${impact} (exit impact).`,
    failedNoRoute: (tokens: string, symbol: string) =>
      `We asked Jupiter to sell ${tokens} ${symbol} back, but no sell route was found. The token can't be exited, so it's counted as a 100% loss.`,
    failedHighImpact: (impact: string) =>
      `The sell-back quote has ${impact} exit impact (above the 95% trap limit). Selling would return almost nothing, so it's counted as a 100% loss.`,
    failedResult: '100% loss',
  },
  STEP_VERDICT_TRAP: {
    title: 'Unsellable trap verdict',
    sentence: (reason: string) =>
      `${reason} Because of this, the Guard treats the position as unsellable and counts it as a 100% loss.`,
  },
  STEP_SOL: {
    title: 'Convert SOL to USD',
    sentence: (sol: string, solPrice: string) =>
      `The sell-back paid out ${sol} SOL. We convert it with the SOL price of ${solPrice} from CoinGecko.`,
    formula: (sol: string, solPrice: string, usd: string) =>
      `${sol} SOL × ${solPrice} = ${usd}`,
  },
  STEP_LOSS_USD: {
    title: 'Dollar loss',
    sentence: 'The difference between what you put in and what you get back is lost to price impact and fees.',
    formula: (spent: string, back: string, loss: string) =>
      `${spent} − ${back} = ${loss}`,
  },
  STEP_LOSS_PCT: {
    title: 'Round-Trip Cost',
    sentence: 'Divide the dollar loss by what you spent to get the Round-Trip Cost.',
    formula: (loss: string, spent: string, pct: string) =>
      `${loss} ÷ ${spent} × 100 = ${pct}`,
  },
  STEP_SAMPLES: {
    title: 'Quote several buy sizes',
    sentence: (count: number) =>
      `We ran ${count} full buy→sell round trips on Jupiter at different sizes and recorded the round-trip loss of each.`,
  },
  STEP_TOLERANCE: {
    title: (label: string) => `${label} threshold`,
    interpolated: (
      tol: string,
      lowUsd: string,
      lowPct: string,
      highUsd: string,
      highPct: string,
    ) =>
      `A ${tol} loss falls between ${lowUsd} (${lowPct} loss) and ${highUsd} (${highPct} loss), so we draw a straight line between those two sizes.`,
    interpolatedFormula: (
      lowUsd: string,
      tol: string,
      lowPct: string,
      highPct: string,
      highUsd: string,
      result: string,
    ) =>
      `${lowUsd} + (${tol} − ${lowPct}) ÷ (${highPct} − ${lowPct}) × (${highUsd} − ${lowUsd}) = ${result}`,
    firstExceeds: (tol: string, usd: string, pct: string) =>
      `Even the smallest size we tested (${usd}) loses ${pct}, which is more than ${tol}. No buy size is safe at this tolerance.`,
    trappedNext: (usd: string, nextUsd: string) =>
      `${usd} stays within tolerance, but at ${nextUsd} the token becomes unsellable, so we stop at ${usd}.`,
    exceedsSampledMax: (tol: string, usd: string, pct: string) =>
      `Every size we tested stays under ${tol}. Even the largest, ${usd}, only loses ${pct}, so the real limit is at least ${usd}.`,
    noRoute: 'No tested size had a working sell route, so no buy size is safe.',
  },
} as const;
