# Proposal

## Why

The "Token Security & Rug Signals" card shows a risk badge (e.g. "CRITICAL RISK (100/100)") and seven red/yellow/green signals, but users can't see how a signal becomes points or how the points become the score. For example, today the raw points add up to 140 and are capped at 100, which nobody can guess. The card needs the same click-to-explain treatment the round-trip numbers now have.

## What Changes

- Each of the seven signal cards becomes clickable. The cards are CoinGecko GT Score, Top 10 Holders, Mint Authority, Freeze Authority, Pool Drain Radar, Price Collapse (24h) and Exit Liquidity. So do the risk badge and the "24h Pool Activity" row.
- They all open one shared **Risk Score Walkthrough** side sheet that uses the existing walkthrough sheet, step rail and auto-play. The sheet highlights the step behind whatever the user clicked: a card highlights its signal's step, and the badge highlights the final score step.
- Each signal step shows:
  - the raw value and where it came from
  - a plain-English "why it matters" sentence
  - a mini rule table (thresholds → points) with the matched row highlighted
  - the points awarded
- Pool Drain Radar and Price Collapse also show their inner math with real values. Pool Drain shows net LP removed against the reserve, or the reserve drop against the baseline. Price Collapse shows the price change from the first 24h candle to the last.
- If a signal has no data, its step appears greyed out as "Data unavailable — not scored".
- After the signals come two final steps: "Add up points" (each signal's points → raw total) and "Cap & level". The second applies the cap of 100 and the 65-point minimum for trapped tokens, then maps the score to Low, Moderate, High or Critical.
- The last step, marked "Not scored", explains the 24h buys and sells and the share of trades that were sells. It states that this doesn't change the score.
- Scoring thresholds move into shared exported constants. The real scoring and the walkthrough read the same numbers, so the explanation can't drift from the scoring.

## Capabilities

### New Capabilities
- `risk-score-walkthrough`: Step-by-step explanation of how the token security and rug signals are scored and combined into the risk score.

### Modified Capabilities
- (none; the scoring stays the same and the thresholds are only refactored into constants)

## Impact

- UI: the security card section of `src/components/TokenReportClient.tsx` (card and badge triggers). `CalcWalkthroughSheet` gets a new `risk-score` variant, and `StepRail` gets rule-table rendering plus a "not scored" step style.
- Logic: new `buildRiskScoreSteps(report)` in `src/lib/calc-walkthrough.ts`, and scoring threshold constants exported from `src/lib/exit-math.ts` and `src/lib/coingecko.ts`.
- Copy: `src/lib/copy.ts`.
- There are no API changes. Everything needed is already in the report (`riskAssessment`, `primaryPool`, `drainRadar`, `ohlcv24h`).
