import type { TrapVerdict } from './types';

export const BRAND_NAME = 'Treefrog Guard' as const;
export const BRAND_TAGLINE =
  'Mount Myōboku Pre-Trade Liquidity & Safe Strike Scroll for Solana' as const;

export const GUARD_TERMS = {
  ROUND_TRIP_COST: 'Jutsu Round-Trip Cost',
  ENTRY_IMPACT: 'Entry Chakra Impact',
  EXIT_IMPACT: 'Exit Chakra Impact',
  MAX_SAFE_BUY: 'Safe Strike Cap',
  TRAP_VERDICT: 'Shinobi Threat Seal',
  LP_DRAIN_STRESS_TEST: 'Chakra Drain Stress Test',
  COMBINED_BAG_IMPACT: 'Combined-Bag Chakra',
  RECENTLY_DRAINED: 'Chakra Drained',
  UNSELLABLE_TRAP: 'Genjutsu Trap',
} as const;

export type GuardTermKey = keyof typeof GUARD_TERMS;

export const GUARD_TERM_DEFINITIONS: Record<GuardTermKey, string> = {
  ROUND_TRIP_COST:
    'Total USD and percentage lost if you strike at this buy size right now and immediately sell the resulting tokens back into USDC/SOL via Jupiter Swap V2.',
  ENTRY_IMPACT:
    'Estimated execution price impact and route slippage absorbed on the buy leg when entering the position.',
  EXIT_IMPACT:
    'Estimated execution price impact absorbed on the chained sell-back leg if you retreated immediately after buying.',
  MAX_SAFE_BUY:
    'Largest USD buy size (Safe Strike Cap) the pool can absorb while keeping total Jutsu Round-Trip Cost within a 2%, 5%, or 10% loss tolerance.',
  TRAP_VERDICT:
    'Shinobi Threat Seal (Clear Path · 忍, Tread Lightly · 警, High Danger · 危, or Genjutsu Trap · 封) combining chained round-trip friction, Chakra Drain Scroll, and token authorities.',
  LP_DRAIN_STRESS_TEST:
    'Interactive AMM reserve-drop simulation projecting your exit proceeds and slippage if 25%, 50%, 75% (or up to 90%) of pool liquidity vanishes while you hold.',
  COMBINED_BAG_IMPACT:
    'Exit footprint of your connected wallet’s existing balance plus the simulated new strike, showing your remaining Safe Additional Strike.',
  RECENTLY_DRAINED:
    'Large liquidity removals or a sharp pool reserve drop scouted recently via CoinGecko Onchain, elevating Genjutsu Trap risk.',
  UNSELLABLE_TRAP:
    'A buy route exists but selling back returns no viable route or exceeds 95% impact — a Genjutsu Trap that seals capital on entry.',
};

/** Verdict names without the kanji seal, for UI badges that already show the kanji in their own chip. */
export const TRAP_VERDICT_NAMES: Record<TrapVerdict, string> = {
  SAFE: 'Clear Path',
  CAUTION: 'Tread Lightly',
  HIGH_RISK: 'High Danger',
  TRAP_UNSELLABLE: 'Genjutsu Trap',
};

/** Full verdict labels with the kanji seal, for API responses, share text and OG cards. */
export const TRAP_VERDICT_LABELS: Record<TrapVerdict, string> = {
  SAFE: 'Clear Path · 忍',
  CAUTION: 'Tread Lightly · 警',
  HIGH_RISK: 'High Danger · 危',
  TRAP_UNSELLABLE: 'Genjutsu Trap · 封',
};

/**
 * Canonical Treefrog Guard terminology registry (used by InfoTip and UI surfaces).
 */
export const TERMS = {
  ...GUARD_TERMS,
  TRAPPED: 'Sealed / No Exit Route',
  PRICE_IMPACT: 'Chakra Price Impact',
} as const;

export type TermKey = keyof typeof TERMS;

export const TERM_DEFINITIONS: Record<TermKey, string> = {
  ...GUARD_TERM_DEFINITIONS,
  TRAPPED:
    'No viable swap route exists or selling causes >95% price impact, sealing the position inside a Genjutsu Trap with no clean exit.',
  PRICE_IMPACT:
    'Estimated percentage drop in execution price caused by striking your position size into available pool liquidity.',
};

/**
 * Step-by-step calculation walkthrough copy ("How the jutsu calculated this").
 * All values passed in are already formatted strings.
 */
export const WALKTHROUGH_COPY = {
  SHEET_TITLE: 'Unseal the Jutsu Math',
  ROUND_TRIP_SUBTITLE:
    'We weave a chained buy and immediate sell-back using live Jupiter quotes. Every number on this scroll comes straight from that round trip.',
  MAX_SAFE_BUY_TITLE: 'How we forged the Safe Strike Cap',
  MAX_SAFE_BUY_SUBTITLE:
    'We scout multiple buy sizes as full round trips, then chart the largest strike whose Jutsu Round-Trip Cost stays within each tolerance.',
  SEE_HOW: 'Unseal math',
  HOW: 'How?',
  SHOW_ALL: 'Unseal all',
  REPLAY: 'Replay jutsu',
  CLICKED_TAG: 'This is the seal you tapped',
  DEMO_BANNER: 'Training scroll data — not a live quote',
  NOT_RECORDED: 'not recorded',
  SCANNED_AT: (when: string) => `Quotes scouted ${when}`,
  SLIPPAGE_AUTO: "Jupiter's automatic slippage",
  SLIPPAGE_BPS: (bps: number) => `${(bps / 100).toFixed(2)}% max slippage`,
  ROUTE_LABEL: 'Jutsu Route',
  SOURCE_LABELS: {
    input: 'Your strike',
    jupiter: 'Jupiter quote',
    coingecko: 'CoinGecko',
    calculated: 'Calculated',
  },
  STEP_SPEND: {
    title: 'Strike capital',
    sentence: (usd: string, asset: string, symbol: string) =>
      `We simulate spending ${usd} of ${asset} to buy ${symbol}.`,
    solFormula: (usd: string, solPrice: string, sol: string) =>
      `${usd} ÷ ${solPrice} per SOL = ${sol} SOL`,
  },
  STEP_BUY: {
    title: 'Entry buy quote',
    sentence: (tokens: string, symbol: string, usd: string, impact: string) =>
      `Jupiter says your ${usd} buys ${tokens} ${symbol}. Your own buy pushes the price up by ${impact} (Entry Chakra Impact).`,
    failed: (symbol: string, asset: string) =>
      `Jupiter found no route to buy ${symbol} with ${asset}, so the entire strike is counted as a 100% loss.`,
    failedResult: 'No route',
  },
  STEP_SELL: {
    title: 'Retreat sell-back quote',
    sentence: (tokens: string, symbol: string, out: string, impact: string) =>
      `We then ask Jupiter to sell those ${tokens} ${symbol} straight back. You would recover ${out}. Your sell pushes the price down by ${impact} (Exit Chakra Impact).`,
    failedNoRoute: (tokens: string, symbol: string) =>
      `We asked Jupiter to sell ${tokens} ${symbol} back, but no sell route was found. The token can't be exited, so it's sealed as a 100% loss.`,
    failedHighImpact: (impact: string) =>
      `The sell-back quote has ${impact} exit impact (above the 95% Genjutsu Trap limit). Selling would return almost nothing, so it's counted as a 100% loss.`,
    failedResult: '100% loss',
  },
  STEP_VERDICT_TRAP: {
    title: 'Genjutsu Trap seal',
    sentence: (reason: string) =>
      `${reason} Because of this, the Guard stamps the position as a Genjutsu Trap and counts it as a 100% loss.`,
  },
  STEP_SOL: {
    title: 'Convert SOL to USD',
    sentence: (sol: string, solPrice: string) =>
      `The sell-back returned ${sol} SOL. We convert it with the SOL price of ${solPrice} from CoinGecko.`,
    formula: (sol: string, solPrice: string, usd: string) =>
      `${sol} SOL × ${solPrice} = ${usd}`,
  },
  STEP_LOSS_USD: {
    title: 'Dollar chakra drain',
    sentence: 'The difference between what you put in and what you recover is lost to price impact and swap fees.',
    formula: (spent: string, back: string, loss: string) =>
      `${spent} − ${back} = ${loss}`,
  },
  STEP_LOSS_PCT: {
    title: 'Jutsu Round-Trip Cost',
    sentence: 'Divide the dollar loss by what you spent to get the Jutsu Round-Trip Cost.',
    formula: (loss: string, spent: string, pct: string) =>
      `${loss} ÷ ${spent} × 100 = ${pct}`,
  },
  STEP_SAMPLES: {
    title: 'Scout multiple strike sizes',
    sentence: (count: number) =>
      `We ran ${count} full buy→sell round trips on Jupiter at different sizes and recorded the round-trip loss of each.`,
  },
  STEP_TOLERANCE: {
    title: (label: string) => `${label} tolerance seal`,
    interpolated: (
      tol: string,
      lowUsd: string,
      lowPct: string,
      highUsd: string,
      highPct: string,
    ) =>
      `A ${tol} loss falls between ${lowUsd} (${lowPct} loss) and ${highUsd} (${highPct} loss), so we interpolate linearly between those two sizes.`,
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
      `Even the smallest strike we tested (${usd}) loses ${pct}, which exceeds ${tol}. No buy size is safe at this tolerance.`,
    extrapolatedBelowMin: (
      tol: string,
      lowUsd: string,
      lowPct: string,
      highUsd: string,
      highPct: string,
    ) =>
      `Even the smallest strike we tested (${lowUsd}) loses ${lowPct}, above ${tol}. Loss shrinks with size, so we follow the line through ${lowUsd} (${lowPct}) and ${highUsd} (${highPct}) back down to ${tol}. This is a cautious estimate, not a tested size.`,
    extrapolatedBelowMinFormula: (
      lowUsd: string,
      lowPct: string,
      tol: string,
      highPct: string,
      highUsd: string,
      resultUsd: string,
    ) =>
      `${lowUsd} − (${lowPct} − ${tol}) ÷ (${highPct} − ${lowPct}) × (${highUsd} − ${lowUsd}) = ${resultUsd}`,
    trappedNext: (usd: string, nextUsd: string) =>
      `${usd} stays within tolerance, but at ${nextUsd} the token becomes a Genjutsu Trap (unsellable), so we cap at ${usd}.`,
    exceedsSampledMax: (tol: string, usd: string, pct: string) =>
      `Every size we tested stays under ${tol}. Even the largest, ${usd}, only loses ${pct}, so the real Safe Strike Cap is at least ${usd}.`,
    noRoute: 'No tested size had a working sell route, so no buy size is safe.',
  },
} as const;

/** Risk score walkthrough copy ("How we forged this Shinobi Threat Seal"). */
export const RISK_WALKTHROUGH_COPY = {
  SHEET_TITLE: 'How we forged this Threat Seal',
  SHEET_SUBTITLE:
    'We scout 7 security and ambush signals. Each one adds threat points based on a fixed rule. Points are summed, capped at 100, and mapped to a Shinobi Mission Rank.',
  CHECKED_AT: (when: string) => `Signals scouted ${when}`,
  SOURCES: 'CoinGecko token info · Chakra Drain Scroll · Jupiter',
  UNAVAILABLE_RESULT: 'Not scored',
  UNAVAILABLE_SENTENCE: (source: string) =>
    `${source} did not return this data for this token, so this signal adds 0 points and is left out of the threat score.`,
  NOT_SCORED_BADGE: 'Not scored',
  POINTS_RESULT: (points: number, max: number) => `${points} / ${max} pts`,
  RULE_TABLE_LABEL: 'Sealing rule',
  SIGNALS: {
    gt_score: {
      title: 'CoinGecko GT Score',
      value: (gt: string) => `CoinGecko rates this token ${gt} / 100.`,
      why: "GT Score is CoinGecko's trust rating, based on pool liquidity, holder spread, trading activity, and token metadata completeness. A low score signals an unproven or risky token.",
    },
    top_holders: {
      title: 'Top 10 Whale Concentration',
      value: (pct: string) => `The 10 largest wallets hold ${pct} of the supply.`,
      why: 'When a handful of wallets control most of the supply, they can ambush the pool and dump before you can exit.',
    },
    mint_authority: {
      title: 'Mint Authority Seal',
      value: (active: boolean) =>
        active
          ? 'Mint authority is still active (unsealed).'
          : 'Mint authority has been renounced (sealed).',
      why: 'An active mint authority lets the creator print unlimited new tokens, diluting holders or dumping fresh supply into the pool.',
    },
    freeze_authority: {
      title: 'Freeze Authority Seal',
      value: (active: boolean) =>
        active
          ? 'Freeze authority is still active (unsealed).'
          : 'Freeze authority has been renounced (sealed).',
      why: "An active freeze authority lets the creator lock your token account so you can't sell or transfer — a classic Genjutsu honeypot.",
    },
    pool_drain: {
      title: 'Chakra Drain Scroll',
      why: "Liquidity providers pulling capital out of the pool (a 'rug pull') drains exit liquidity and traps remaining holders.",
      eventsValue: (net: string) => `${net} of liquidity was pulled from the main pool in the last 24h (net).`,
      deltaValue: (drop: string) => `The pool's reserve fell ${drop} versus its recent baseline.`,
      heuristicValue: (reserve: string) =>
        `Chakra Drain Scroll couldn't measure LP withdrawals directly for this pool. Current reserve: ${reserve}.`,
      eventsLine: (removed: string, added: string, net: string) =>
        `LP removed ${removed} − LP added ${added} = ${net} net removed`,
      deltaLine: (baseline: string, reserve: string, drop: string) =>
        `(${baseline} − ${reserve}) ÷ ${baseline} = ${drop} drop`,
    },
    price_collapse: {
      title: 'Price Collapse (24h)',
      why: 'A steep price crash within 24 hours is a strong warning sign of a rug pull or coordinated whale ambush in progress.',
      value: (drop: string) => `The price fell ${drop} in the last 24h.`,
      noDropValue: 'No severe price drop in the last 24h.',
      candleLine: (first: string, last: string, drop: string) =>
        `24h candles: (${first} − ${last}) ÷ ${first} = ${drop} drop`,
      changeLine: (drop: string) => `CoinGecko 24h price change: −${drop}`,
      usedLine: (drop: string) => `Larger drop used: ${drop}`,
      usedSingleLine: (drop: string) => `Drop used: ${drop}`,
    },
    liquidity_depth: {
      title: 'Exit Liquidity Depth',
      why: "Even without other red flags, a shallow pool means your sell pushes the price down hard — or can't be filled at all.",
      trappedValue: 'Jupiter found no viable route to sell this token back.',
      thinValue: (reserve: string) => `The main pool only holds ${reserve}.`,
      impactValue: (impact: string) => `Selling your position back would move the price ${impact}.`,
      deepValue: 'The pool is deep enough to retreat with low price impact.',
    },
  },
  STEP_SUM: {
    title: 'Sum the threat seals',
    sentence: (count: number) =>
      `We add the threat points from the ${count} signal${count === 1 ? '' : 's'} that returned data.`,
    partial: (count: number) =>
      ` Only ${count} of 7 signals returned data, so the score reflects only those.`,
  },
  STEP_CAP: {
    title: 'Cap & Shinobi Threat Rank',
    sentence:
      'The total is capped at 100. Genjutsu Trap (unsellable) tokens never score below 65. The final score maps to your Shinobi Threat Seal.',
    capLine: (raw: number, score: number) => `min(100, ${raw}) = ${score}`,
    floorLine: (raw: number, score: number) =>
      `Token is trapped (no exit) → max(65, ${raw}) = ${score}`,
    levelLine: (score: number, band: string, label: string) =>
      `${score} ${band} → ${label}`,
  },
  STEP_ACTIVITY: {
    title: '24h battlefield flow',
    formula: (sells: number, buys: number, pct: string) =>
      `${sells} sells ÷ (${buys} buys + ${sells} sells) = ${pct} sells`,
    heavySell:
      'Almost all recent trades are sells — holders are retreating en masse, which often precedes or accompanies a rug.',
    heavyBuy: 'Most recent trades are buys, so buying chakra dominates right now.',
    balanced: 'Buys and sells are fairly balanced right now.',
    notScored: 'This is battlefield context only and does not change the threat score.',
  },
} as const;
