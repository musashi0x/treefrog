# Design

## Context

The report (`TokenGuardReportResponse`) already carries most of the derivation inputs: `quote` (`buyUsd`, `tokenOutUi`, entry/exit impact, proceeds, loss, `quoteAsset`, `buyHops`/`sellHops`, `trapped`), the 5-point `curve`, `maxSafeBuy`, `scannedAt`, `dataSource` and `demoScenarioId`. The only things missing are the SOL price used for SOL-leg conversion (it is computed server-side in `token-report.ts` as `solPriceUsd` but never returned), the raw sell output, and the slippage setting. The calculations themselves live in `exit-math.ts` (`buildRoundTripQuotePoint`, `interpolateMaxSafeBuyUsd`). The UI already has `Sheet.tsx` (Radix dialog with motion and reduced-motion handling), `RoundTripCurveChart`, `InfoTip`, and `CountUp`.

## Goals / Non-Goals

**Goals:**
- A deterministic, testable mapping from a report to the walkthrough steps.
- Walkthrough numbers that are identical to the tile numbers. They use the same fields and formatters, with no recomputation drift.
- Reuse the existing Sheet and chart components.

**Non-Goals:**
- Walkthroughs for Combined Bag, LP Drain Stress, Drain Radar, or security signals. These are a possible follow-up.
- Re-fetching or re-quoting from the walkthrough. It explains the current report only.
- Exposing raw Jupiter responses or explorer deep-links per AMM.

## Decisions

1. **A pure step builder in `src/lib/calc-walkthrough.ts`.**
   - `buildRoundTripSteps(report): WalkthroughStep[]` and `buildMaxSafeBuySteps(report): MaxSafeBuyWalkthrough`.
   - `WalkthroughStep = { id, title, sentence, formula?, result?, source: 'jupiter' | 'coingecko' | 'calculated', status: 'ok' | 'failed', hops?, targetKeys: Array<'sell-back' | 'round-trip-cost' | 'entry-exit-impact'> }`.
   - The UI only renders the steps. The builder is unit-tested against the demo scenarios plus hand-built liquid, trapped and SOL reports.
   - *Alternative:* build the steps server-side. Rejected because it couples copy and presentation to the API and bloats the cache payload.
2. **Reuse the displayed values, don't recompute them.** Steps read `quote.roundTripLossUsd` and `roundTripLossPct` and format them with the same `formatUsd` / `toFixed(1)` used by the tiles, and the formula string is built from those values. A test asserts that the step result strings equal the tile strings for every demo scenario. Max Safe Buy steps re-run the bracket search by calling the exported `interpolateMaxSafeBuyUsd` logic in a variant that also returns the bracket (`interpolateMaxSafeBuyUsdWithTrace`). The existing function becomes a thin wrapper around it, so there is a single source of truth.
3. **One sheet component, `CalcWalkthroughSheet`, with a `variant` prop (`'round-trip' | 'max-safe-buy'`) and a `focus` key.**
   - Built on `Sheet` / `SheetContent`.
   - Contains a `StepRail` component: a vertical numbered rail with a progress fill.
   - A playback hook, `useStepPlayback(count, { intervalMs: 600, instant })`, returns `visibleCount`, `isPlaying` and `showAll()`. `instant` is true when `useReducedMotion()` or `NODE_ENV === 'test'`, following the existing pattern.
   - The focused step gets an accent ring and an "↳ This is the number you clicked" tag. When playback finishes, the rail scrolls the focused step into view.
4. **Tile interaction.**
   - Each tile wraps its body in a `<button>` (`data-testid="walkthrough-trigger-<key>"`) with a "See how →" hint that is shown on hover and focus-visible.
   - The `InfoTip` sits outside the button element. It is a sibling positioned in the header row, which avoids nested interactive elements.
   - For Max Safe Buy, a small `How?` text button goes next to the existing `InfoTip`.
5. **`calcTrace` on the API.**
   - `calcTrace?: { solPriceUsd?: number; sellOutRaw?: string; quotedAt: string; slippageBps?: number }`, populated in `token-report.ts`. The SOL price is already in scope as `solPriceUsd`.
   - Demo scenarios get fixed values.
   - The field is optional, so older Redis-cached entries (30 s TTL) still render, and missing values show "not recorded".
6. **Trapped and SOL handling in the builder.**
   - Trapped: emit steps up to and including the failing one, with `status: 'failed'`, then stop.
   - SOL: insert a `sol-conversion` step after the sell quote when `quoteAsset === 'SOL'`.
   - Demo: the sheet shows the banner when `demoScenarioId` is set or `dataSource === 'demo_fallback'`.
7. **Mini chart.** Render `RoundTripCurveChart` in a compact container inside the Max Safe Buy sheet, without `onSelectBuyUsd`. The interpolated threshold markers come from the existing `maxSafeBuy` prop. Points are revealed in step with playback by passing a sliced curve.

## Risks / Trade-offs

- [The walkthrough math drifts from the tile values because of rounding] → Steps format stored values rather than recomputing them, and a parity test runs across all demo scenarios.
- [Nested interactive elements in tiles hurt accessibility] → Keep the InfoTip outside the tile button and cover it with Testing Library role queries.
- [The sheet feels slow for repeat users] → Provide "Show all", honor reduced motion, and keep the 600 ms step interval short.
- [`RoundTripCurveChart` may not fit a narrow sheet] → Wrap it in a responsive container. If its layout breaks, fall back to the table only. That is covered in the tasks as a visual check.
