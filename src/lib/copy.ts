import type { TrapVerdict } from './types';

export const BRAND_NAME = 'Treefrog Guard' as const;
export const BRAND_TAGLINE =
  'Shinobi Pre-Trade Liquidity & Max Safe Buy Scroll for Solana' as const;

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
    'Shinobi pre-trade safety seal (Clear Path, Tread Lightly, High Danger, or Ambush Trap) combining chained round-trip friction, Pool Drain Scroll, and token authorities.',
  LP_DRAIN_STRESS_TEST:
    'Interactive AMM reserve-drop simulation projecting your exit proceeds and slippage if 25%, 50%, 75% (or up to 90%) of pool liquidity disappears while you hold.',
  COMBINED_BAG_IMPACT:
    'Exit footprint of your connected wallet’s existing balance plus the simulated new buy, showing your Max Safe Additional Buy.',
  RECENTLY_DRAINED:
    'Large liquidity removals or a sharp pool reserve drop scouted recently via CoinGecko Onchain, elevating ambush trap risk.',
  UNSELLABLE_TRAP:
    'A buy route exists but selling back returns no viable route or exceeds 95% impact — an ambush trap that locks capital on entry.',
};

export const TRAP_VERDICT_LABELS: Record<TrapVerdict, string> = {
  SAFE: 'Clear Path',
  CAUTION: 'Tread Lightly',
  HIGH_RISK: 'High Danger',
  TRAP_UNSELLABLE: 'Ambush Trap',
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
    'We scout the pool by simulating a buy and immediate sell-back using live Jupiter quotes. Every number on this scroll comes from that round trip.',
  MAX_SAFE_BUY_TITLE: 'How we got the Max Safe Buy',
  MAX_SAFE_BUY_SUBTITLE:
    'We scout several buy sizes as full round trips, then chart the largest size whose round-trip loss stays within each tolerance.',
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
    title: 'Ambush Trap seal',
    sentence: (reason: string) =>
      `${reason} Because of this, the Guard seals the position as an Ambush Trap and counts it as a 100% loss.`,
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

/** Risk score walkthrough copy ("How we scored this token's risk"). */
export const RISK_WALKTHROUGH_COPY = {
  SHEET_TITLE: "How we scored this token's risk",
  SHEET_SUBTITLE:
    'We scout 7 security and ambush signals. Each one adds risk points based on a fixed rule. The points are added up, capped at 100, and mapped to a risk level.',
  CHECKED_AT: (when: string) => `Signals scouted ${when}`,
  SOURCES: 'CoinGecko token info · Drain Scroll · Jupiter',
  UNAVAILABLE_RESULT: 'Not scored',
  UNAVAILABLE_SENTENCE: (source: string) =>
    `${source} did not return this data for this token, so this signal adds 0 points and is left out of the score.`,
  NOT_SCORED_BADGE: 'Not scored',
  POINTS_RESULT: (points: number, max: number) => `${points} / ${max} pts`,
  RULE_TABLE_LABEL: 'Scoring rule',
  SIGNALS: {
    gt_score: {
      title: 'CoinGecko GT Score',
      value: (gt: string) => `CoinGecko rates this token ${gt} / 100.`,
      why: "GT Score is CoinGecko's trust rating, based on pool liquidity, holder spread, trading activity and how complete the token's info is. A low score means the token looks unproven or unsafe.",
    },
    top_holders: {
      title: 'Top 10 Holders',
      value: (pct: string) => `The 10 largest wallets hold ${pct} of the supply.`,
      why: 'When a few wallets own most of the supply, they can dump at any time and crash the price before you can get out.',
    },
    mint_authority: {
      title: 'Mint Authority',
      value: (active: boolean) =>
        active
          ? 'Mint authority is still active.'
          : 'Mint authority has been renounced.',
      why: 'An active mint authority lets the creator print new tokens whenever they want, diluting holders or dumping the new supply on the market.',
    },
    freeze_authority: {
      title: 'Freeze Authority',
      value: (active: boolean) =>
        active
          ? 'Freeze authority is still active.'
          : 'Freeze authority has been renounced.',
      why: "An active freeze authority lets the creator freeze your token account, so you can't sell or transfer — a classic honeypot setup.",
    },
    pool_drain: {
      title: 'Pool Drain Scroll',
      why: "Liquidity providers pulling money out of the pool (a 'rug pull') leaves less money for you to sell into.",
      eventsValue: (net: string) => `${net} of liquidity was pulled from the main pool in the last 24h (net).`,
      deltaValue: (drop: string) => `The pool's reserve fell ${drop} versus its recent baseline.`,
      heuristicValue: (reserve: string) =>
        `Drain Scroll couldn't measure LP withdrawals directly for this pool. Current reserve: ${reserve}.`,
      eventsLine: (removed: string, added: string, net: string) =>
        `LP removed ${removed} − LP added ${added} = ${net} net removed`,
      deltaLine: (baseline: string, reserve: string, drop: string) =>
        `(${baseline} − ${reserve}) ÷ ${baseline} = ${drop} drop`,
    },
    price_collapse: {
      title: 'Price Collapse (24h)',
      why: 'A huge price drop within a day is a common sign of a rug pull or a coordinated dump in progress.',
      value: (drop: string) => `The price fell ${drop} in the last 24h.`,
      noDropValue: 'No severe price drop in the last 24h.',
      candleLine: (first: string, last: string, drop: string) =>
        `24h candles: (${first} − ${last}) ÷ ${first} = ${drop} drop`,
      changeLine: (drop: string) => `CoinGecko 24h price change: −${drop}`,
      usedLine: (drop: string) => `Larger drop used: ${drop}`,
      usedSingleLine: (drop: string) => `Drop used: ${drop}`,
    },
    liquidity_depth: {
      title: 'Exit Liquidity',
      why: "Even without other red flags, a thin pool means your sell pushes the price down hard — or can't be filled at all.",
      trappedValue: 'Jupiter found no viable route to sell this token back.',
      thinValue: (reserve: string) => `The main pool only holds ${reserve}.`,
      impactValue: (impact: string) => `Selling your position back would move the price ${impact}.`,
      deepValue: 'The pool is deep enough to exit with low price impact.',
    },
  },
  STEP_SUM: {
    title: 'Add up the points',
    sentence: (count: number) =>
      `We add the points from the ${count} signal${count === 1 ? '' : 's'} that had data.`,
    partial: (count: number) =>
      ` Only ${count} of 7 signals had data, so the score only reflects those.`,
  },
  STEP_CAP: {
    title: 'Cap & risk level',
    sentence:
      'The total is capped at 100. Unsellable (trapped) tokens never score below 65. The final score is then mapped to a risk level.',
    capLine: (raw: number, score: number) => `min(100, ${raw}) = ${score}`,
    floorLine: (raw: number, score: number) =>
      `Token is trapped (no exit) → max(65, ${raw}) = ${score}`,
    levelLine: (score: number, band: string, label: string) =>
      `${score} ${band} → ${label}`,
  },
  STEP_ACTIVITY: {
    title: '24h pool activity',
    formula: (sells: number, buys: number, pct: string) =>
      `${sells} sells ÷ (${buys} buys + ${sells} sells) = ${pct} sells`,
    heavySell:
      'Almost all recent trades are sells — holders are rushing for the exit, which often comes before or during a rug.',
    heavyBuy: 'Most recent trades are buys, so buying pressure dominates right now.',
    balanced: 'Buys and sells are fairly balanced right now.',
    notScored: 'This is context only and does not change the risk score.',
  },
} as const;
