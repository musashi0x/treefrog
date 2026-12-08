export interface LiquidityFlowEvent {
  type: 'add' | 'remove';
  amountUsd: number;
  /** ISO-8601 timestamp. */
  timestamp: string;
}

/**
 * How far pool liquidity has fallen from its highest point inside the event window.
 *
 * Events are replayed in time order, so order matters: liquidity added and later
 * pulled is a full drawdown (the rug pattern), while liquidity pulled and later put
 * back is none. A plain "removes minus adds" total cannot tell these apart.
 */
export function computeLiquidityDrawdownUsd(
  events: readonly LiquidityFlowEvent[],
): number {
  const ordered = [...events].sort(
    (a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp),
  );

  let level = 0;
  let peak = 0;
  for (const event of ordered) {
    level += event.type === 'add' ? event.amountUsd : -event.amountUsd;
    peak = Math.max(peak, level);
  }
  return Math.max(0, peak - level);
}
