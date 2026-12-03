export const TERMS = {
  PAPER_VALUE: 'Paper Value',
  REAL_EXIT_VALUE: 'Real Exit Value',
  LIQUIDITY_HAIRCUT: 'Liquidity Haircut',
  RECENTLY_DRAINED: 'Recently Drained',
  TRAPPED: 'Trapped / No Route',
  PRICE_IMPACT: 'Price Impact',
} as const;

export type TermKey = keyof typeof TERMS;

export const TERM_DEFINITIONS: Record<TermKey, string> = {
  PAPER_VALUE:
    'Theoretical spot valuation calculated as Token Balance × Spot Price USD, ignoring order-book or AMM pool depth.',
  REAL_EXIT_VALUE:
    'Executable USD proceeds returned by Jupiter Swap V2 quotes if you sold your entire balance right now after slippage and route fees.',
  LIQUIDITY_HAIRCUT:
    'Percentage of paper value lost to price impact, slippage, and missing liquidity when attempting to exit.',
  RECENTLY_DRAINED:
    'Large liquidity removals or a sharp reserve drop detected on this pool recently, signaling elevated rug or exit-trap risk.',
  TRAPPED:
    'No viable swap route exists or selling causes >95% price impact, making the position effectively unexitable ($0 Real Exit).',
  PRICE_IMPACT:
    'Estimated percentage drop in execution price caused by selling your position size into the available pool liquidity.',
};
