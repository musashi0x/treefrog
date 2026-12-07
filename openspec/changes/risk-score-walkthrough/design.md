# Design

## Context

Scoring lives in `computeExitRiskAssessment` (`exit-math.ts`). It produces 7 `ExitRiskFactor`s with `points`/`maxPoints`, sums them, applies `min(100, trapped ? max(65, raw) : raw)`, and maps the result to a level. The thresholds are inline literals. Drain severity is decided upstream in `coingecko.ts`, either by `liquidity_events` (net removed vs reserve, plus a large-single-removal rule for reserves under $50k) or by `reserve_delta` (baseline vs current). Price collapse comes from `assessPriceCollapse` (max of the |24h change| and the OHLCV first-open→last-close drop; WARNING ≥ 30%, CRITICAL ≥ 50%). The report already carries `riskAssessment` (factors + `security`), `primaryPool`, `drainRadar` (events, reserve, baseline) and `ohlcv24h`. The previous change delivered `CalcWalkthroughSheet`, `StepRail`, `useStepPlayback`, and `buildRoundTripSteps` / `buildMaxSafeBuySteps`.

## Goals / Non-Goals

**Goals:**
- Use the same sheet and the same playback UX as the round-trip walkthrough.
- Make threshold drift between scoring and explanation impossible.
- Explain every number on the card, including the cap and the trapped minimum.

**Non-Goals:**
- Changing any score weights or thresholds.
- Explaining the Drain Radar panel's charts (LP event timeline, OHLCV sparkline).

## Decisions

1. **Shared rule tables as constants.**
   - Export `RISK_RULES` from `exit-math.ts`, one entry per factor id. Each entry has `maxPoints` and an ordered list of `{ label, points, test }` brackets, for example GT: `≥ 70 → 0`, `45–70 → 12`, `< 45 → 25`.
   - Also export `RISK_SCORE_CAP = 100`, `RISK_TRAPPED_FLOOR = 65` and `RISK_LEVEL_BANDS`.
   - Export `DRAIN_RULES` (20% / 45% / 35% ratios, the $50k reserve and $5k single-removal limits, and the 25% / 45% reserve-delta limits) from `types.ts` (client-safe; `coingecko.ts` imports server-only env), and `PRICE_COLLAPSE_RULES` (30 / 50) from `exit-math.ts`.
   - `computeExitRiskAssessment`, `assessPoolDrain` and `assessPriceCollapse` are refactored to read these constants, which keeps the behavior the same (existing tests guard this).
   - *Alternative:* duplicate the thresholds in the copy. Rejected because it would drift.
2. **`buildRiskScoreSteps(report): WalkthroughStep[]`** goes in `calc-walkthrough.ts`.
   - It always emits 7 signal steps in card order. A factor is matched by id from `riskAssessment.factors`; if it's missing, the step gets `status: 'unavailable'`.
   - Then come `score-sum`, `score-cap` and, when buy/sell counts exist, `pool-activity` (`status: 'context'`).
   - Focus keys are `risk-<factorId>`, `risk-score` and `risk-pool-activity`.
   - Step results reuse `factor.points` and the factor's own detail text, so they match the card exactly.
   - A parity test checks that the sum of step points, after the cap and minimum, equals `riskAssessment.score` and `level` for every demo scenario.
3. **Extending the step model.**
   - `WalkthroughStep` gains an optional `rules?: { label: string; points: number; matched: boolean }[]`, `formulaLines?: string[]` for multi-line inner math, and `status` widened to `'ok' | 'failed' | 'unavailable' | 'context'`.
   - `StepRail` renders the rules as a compact two-column table with the matched row highlighted, `unavailable` steps greyed with a dashed border, and `context` steps with a "Not scored" badge.
   - The existing round-trip and Max Safe Buy steps are unaffected.
4. **Drain derivation, rebuilt client-side from `drainRadar`.**
   - For `liquidity_events`: compute removed, added and net from `events`, and the largest single removal. Show the ratio `net ÷ reserve` and name the triggering rule, which is the first rule in `DRAIN_RULES` order that matches.
   - For `reserve_delta`: show `(baseline − reserve) ÷ baseline`.
   - For `reserve_heuristic` (no events or baseline), show the reserve and a sentence saying the drain wasn't measured directly.
   - The severity shown always comes from `primaryPool.drainSeverity`. The math only explains it.
5. **Price-collapse derivation.** Reuse the `assessPriceCollapse` math on `report.ohlcv24h` and `primaryPool.priceChange24hPct`, show both candidate drops, and mark the larger one as "used".
6. **Triggers.**
   - Each signal card becomes a `<button>`, since the cards have no nested interactive elements. It gets a "See how →" hover hint and `data-testid="risk-trigger-<id>"`.
   - The badge and the pool-activity row become buttons too.
   - All of them open `CalcWalkthroughSheet` with `variant="risk-score"`.

## Risks / Trade-offs

- [Refactoring thresholds changes the score by accident] → The existing exit-math, coingecko and route tests must pass unchanged, and new tests pin each bracket boundary.
- [Client-side drain math disagrees with the cached server severity, e.g. events trimmed] → Always display the server's severity. If the recomputed ratio wouldn't trigger the shown severity, show the numbers without a "≥" claim.
- [Long sheet (10 steps)] → "Show all", the auto-scroll to the focused step, and the sticky header from the previous change cover this.
