# Proposal

## Why

Users see the Round-Trip Cost, Sell-Back, Entry/Exit Impact and Max Safe Buy numbers on the token report but cannot tell where they come from, so they don't trust them. The `(?)` tooltips give a definition, not the derivation. Users need to see, step by step and with their own numbers, how each figure was produced from live quotes.

## What Changes

- The **Immediate Sell-Back**, **Round-Trip Cost** and **Entry + Exit Impact** KPI tiles become clickable (whole tile, with a "See how →" hint on hover and focus). Clicking one opens a shared **Round-Trip Walkthrough** side sheet. The `(?)` InfoTip stays as the short definition. **Target Buy Size** does not open a walkthrough because it is the user's own input.
- A new **"How?"** button next to "Max Safe Buy Thresholds" opens a **Max Safe Buy Walkthrough** sheet. It covers all three tolerances (2/5/10%): the sampled-curve table and a mini curve chart, then the bracket search, then the interpolation for each tolerance. Clicking a badge still sets the buy size.
- In the walkthrough, steps auto-play one at a time (about 600 ms per step) on an animated progress rail. A **Show all** control skips to the end. Users who prefer reduced motion see every step at once. When playback ends, the sheet stays open as a readable receipt.
- Each step shows a plain-English sentence, the real numbers plugged into the formula, and a source badge (`Jupiter quote` / `CoinGecko` / `Calculated`). Route hops and the scan timestamp appear as evidence.
- The Round-Trip Walkthrough ends on, and highlights, the step that produced the number the user clicked.
- Edge cases:
  - **Trapped tokens:** the steps stop at a red failure step ("Sell route failed / >95% impact → counted as 100% loss").
  - **SOL fallback routes:** an extra step shows the SOL leg and the SOL price used.
  - **Demo scenarios:** a "Demo data — not a live quote" banner appears at the top.
- The guard report API response gets a new optional `calcTrace` field: SOL price used, raw sell output amount, quote timestamp, and slippage setting. This is a non-breaking, additive change.

## Capabilities

### New Capabilities
- `calculation-walkthrough`: Interactive step-by-step explanations that show how each pre-trade guard number is derived from quotes and calculations.

### Modified Capabilities
- (none; the existing report numbers and their calculations stay the same)

## Impact

- UI: `src/components/TokenReportClient.tsx` (tile buttons, "How?" button, sheet state). There will be new components under `src/components/ui/` (walkthrough sheet, step rail), and `Sheet.tsx` and `RoundTripCurveChart` will be reused.
- Logic: a new pure step-builder module in `src/lib/` with unit tests.
- API: `src/lib/types.ts` (`calcTrace?` on `TokenGuardReportResponse`), `src/lib/token-report.ts` (populate it), and the demo scenarios (populate a deterministic trace).
- Copy: `src/lib/copy.ts` (step text).
- There are no new dependencies.
