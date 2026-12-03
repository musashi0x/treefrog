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
    'Theoretical wallet display value: Token Balance × Spot Price USD. Standard wallets show this number even when pools lack liquidity to cash out.',
  REAL_EXIT_VALUE:
    'Actual cash (USD) you would receive right now by swapping your entire balance via Jupiter Swap V2 after price impact and route fees.',
  LIQUIDITY_HAIRCUT:
    'The dollar and percentage gap between displayed Paper Value and Real Exit Value caused by shallow pools, price impact, or trapped tokens.',
  RECENTLY_DRAINED:
    'Large liquidity removals or a sharp pool reserve drop detected recently, meaning LP providers pulled depth and exit risk is elevated.',
  TRAPPED:
    'No viable swap route exists or selling causes >95% price impact, making the position effectively unexitable ($0 Real Exit).',
  PRICE_IMPACT:
    'Estimated percentage drop in execution price caused by selling your position size into the available pool liquidity.',
};
