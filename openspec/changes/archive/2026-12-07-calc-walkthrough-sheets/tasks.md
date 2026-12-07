# Tasks

## 1. Calculation trace in the API

- [x] 1.1 Add optional `calcTrace` (`solPriceUsd`, `sellOutRaw`, `quotedAt`, `slippageBps`) to `TokenGuardReportResponse` in `src/lib/types.ts`; verify `bun run typecheck` passes
- [x] 1.2 Populate `calcTrace` in `src/lib/token-report.ts` (live path) and with deterministic values for all 4 demo scenarios; verify `src/app/api/token/exit-report/route.test.ts` asserts `calcTrace.quotedAt` is present on a live response and on a demo response

## 2. Step builder (pure logic)

- [x] 2.1 Refactor `interpolateMaxSafeBuyUsd` into `interpolateMaxSafeBuyUsdWithTrace` (returns the bracket points and the reason: `interpolated` / `first-exceeds` / `trapped-next` / `exceeds-sampled-max` / `no-route`). Keep the original function as a wrapper; verify the existing `exit-math.test.ts` tests still pass and new tests cover each reason
- [x] 2.2 Create `src/lib/calc-walkthrough.ts` with `buildRoundTripSteps(report)` (spend → buy quote → sell quote → [SOL conversion] → loss $ → loss %, plus trapped early stop and `targetKeys`); verify `calc-walkthrough.test.ts` covers liquid, trapped (no sell route, impact > 95%), SOL fallback, and a missing `calcTrace` ("not recorded")
- [x] 2.3 Add `buildMaxSafeBuySteps(report)` (sampled-curve table rows, plus one step per tolerance with a substituted interpolation formula or reason text); verify tests reproduce the spec example ($1,000 @ 3.0%, $5,000 @ 7.0% → $3,000) and the "≥ largest sample" case
- [x] 2.4 Add a parity test that, for every demo scenario, checks the step results equal the strings shown on the tiles and badges (same formatters); verify it passes
- [x] 2.5 Add the step copy (titles, sentences, source labels, demo banner, "See how →", "How?") to `src/lib/copy.ts`; verify no hard-coded step strings remain in the builder

## 3. Walkthrough UI components

- [x] 3.1 Implement the `useStepPlayback(count, { intervalMs, instant })` hook (600 ms per step, `showAll()`, instant when reduced motion or test); verify with a fake-timer unit test
- [x] 3.2 Build `StepRail` (numbered rail, progress fill, source badge, formula line, hop chips, failed style, focus highlight with the "This is the number you clicked" tag); verify with a component test for the failed step and focus highlight
- [x] 3.3 Build `CalcWalkthroughSheet` on top of `Sheet` / `SheetContent` with `variant` (`round-trip` / `max-safe-buy`), a `focus` key, the scan timestamp, the demo banner, and the "Show all" control. The Max Safe Buy variant includes the table and a compact `RoundTripCurveChart` revealed in step with playback; verify with a component test that the demo banner renders for `demoScenarioId` and that "Show all" reveals every step

## 4. Report integration

- [x] 4.1 In `TokenReportClient.tsx`, turn the Sell-Back, Round-Trip Cost and Entry + Exit Impact tiles into buttons (`data-testid="walkthrough-trigger-<key>"`) with a "See how →" hover/focus hint, and keep the `InfoTip` outside the button; verify with tests that a tile click opens the sheet focused on the right step, that clicking the InfoTip does not, and that Target Buy Size has no trigger
- [x] 4.2 Add the "How?" button next to "Max Safe Buy Thresholds" to open the Max Safe Buy variant, leaving badge click = set buy size; verify with a test that a badge click still calls the buy-size handler and does not open the sheet
- [x] 4.3 Run `bun test`, `bun run typecheck` and `bun run lint`; verify all pass

## 5. Integration check

- [x] 5.1 Run `bun run dev`, open each of the 4 demo scenarios plus one live mint, play both walkthroughs on desktop and mobile widths, and confirm the numbers match the tiles, the trapped scenario stops at the failed step, reduced-motion shows all steps at once, and the chart fits the sheet (otherwise fall back to the table only)
