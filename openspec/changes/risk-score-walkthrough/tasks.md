# Tasks

## 1. Shared scoring rule constants

- [x] 1.1 Export `RISK_RULES`, `RISK_SCORE_CAP`, `RISK_TRAPPED_FLOOR`, `RISK_LEVEL_BANDS` and `PRICE_COLLAPSE_RULES` from `src/lib/exit-math.ts`, and refactor `computeExitRiskAssessment` / `assessPriceCollapse` to use them; verify the existing `exit-math.test.ts` passes unchanged and new tests pin each bracket boundary (GT 45/70, holders 25/50, collapse 30/50, levels 20/40/65)
- [x] 1.2 Export `DRAIN_RULES` from `src/lib/types.ts` and refactor the liquidity-events and reserve-delta severity logic to use it; verify `coingecko.test.ts` and the drain-radar route tests pass unchanged

## 2. Risk score step builder

- [x] 2.1 Extend `WalkthroughStep` with `rules`, `formulaLines` and the `unavailable` / `context` statuses, plus `risk-*` focus keys; verify `bun run typecheck` passes and the existing calc-walkthrough tests still pass
- [x] 2.2 Implement `buildRiskScoreSteps(report)`: 7 signal steps (raw value, source, why-it-matters, rule table with matched row, points), unavailable handling, `score-sum`, `score-cap` (cap + trapped minimum + level band) and the `pool-activity` context step; add the copy to `src/lib/copy.ts`; verify unit tests cover the GT bracket, authority flags, missing security data, the 140 → 100 cap, the trapped minimum to 65, and 4/189 → 97.9% sells
- [x] 2.3 Add the Pool Drain derivation (liquidity events net ÷ reserve with the triggering rule; reserve delta; heuristic fallback) and the Price Collapse derivation (candles vs 24h change, larger one used); verify tests reproduce the spec examples ($19,400 ÷ $25,000 = 77.6%; 70.0% reserve drop; 92.5% candle drop)
- [x] 2.4 Add a parity test asserting that the step points summed, after the cap and minimum, equal `riskAssessment.score`, and that the level matches, for all 4 demo scenarios; verify it passes

## 3. Walkthrough UI

- [x] 3.1 Extend `StepRail` to render rule tables (matched row highlighted), multi-line formulas, greyed `unavailable` steps and a "Not scored" badge for `context` steps; verify with component tests
- [x] 3.2 Add the `risk-score` variant to `CalcWalkthroughSheet` (title "How we scored this token's risk", subtitle, steps from `buildRiskScoreSteps`); verify a component test renders all signal steps for the RUGPEPE demo and focuses `risk-score` when requested

## 4. Report integration

- [x] 4.1 Make each security signal card, the risk badge and the 24h Pool Activity row buttons (`risk-trigger-<id>`, `risk-trigger-score`, `risk-trigger-pool-activity`) with a "See how →" hover/focus hint, opening the `risk-score` sheet focused on the right step; verify with integration tests in `TokenReportClient.walkthrough.test.tsx`
- [x] 4.2 Run `bun test`, `tsc --noEmit` and `eslint .`; verify all pass

## 5. Integration check

- [x] 5.1 In the browser on the RUGPEPE (Active LP Drain) and GHOST demos, open the walkthrough from a signal card, the badge and the pool-activity row; confirm the step points match the cards, the sum/cap steps match the badge, and the layout works on desktop and mobile widths
