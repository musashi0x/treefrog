# Spec Delta

## Purpose

Lets traders see, step by step and with their own live numbers, how Treefrog Guard derives each pre-trade figure (Sell-Back, Round-Trip Cost, Entry/Exit Impact, Max Safe Buy), so they can trust the result.

## ADDED Requirements

### Requirement: Clickable round-trip KPI tiles
The token report SHALL make the Immediate Sell-Back, Round-Trip Cost and Entry + Exit Impact tiles keyboard-accessible buttons that open the Round-Trip Walkthrough. The Target Buy Size tile SHALL NOT open a walkthrough. Each tile's existing definition tooltip SHALL remain usable independently of the tile click.

#### Scenario: Open walkthrough from Round-Trip Cost tile
- **WHEN** the user clicks or presses Enter on the Round-Trip Cost tile
- **THEN** a side sheet titled "How we got this number" opens with the Round-Trip Walkthrough

#### Scenario: Tooltip does not open the sheet
- **WHEN** the user activates the `(?)` icon inside a tile
- **THEN** the definition tooltip shows and the walkthrough sheet does not open

#### Scenario: Target Buy Size is not clickable
- **WHEN** the user clicks the Target Buy Size tile
- **THEN** no walkthrough opens

### Requirement: Round-Trip Walkthrough steps
The Round-Trip Walkthrough SHALL present these ordered steps using the report's own values: (1) amount spent, (2) buy quote with tokens received, entry impact and route hops, (3) sell-back quote with proceeds, exit impact and route hops, (4) loss in USD = spent − proceeds, and (5) loss % = loss ÷ spent × 100. Every displayed value SHALL match the corresponding number on the report.

#### Scenario: Liquid token arithmetic
- **GIVEN** a report with buy $500, sell-back proceeds $488.10
- **WHEN** the walkthrough completes
- **THEN** step 4 shows "$500 − $488.10 = $11.90" and step 5 shows "$11.90 ÷ $500 × 100 = 2.4%", matching the Round-Trip Cost tile

#### Scenario: Clicked number is highlighted
- **WHEN** the walkthrough is opened from the Immediate Sell-Back tile
- **THEN** the sell-back quote step is visually highlighted as the step that produced that number

### Requirement: Step evidence and source labels
Each walkthrough step SHALL show a plain-language sentence, the formula with real values substituted where a calculation is involved, and a source label of `Your input`, `Jupiter quote`, `CoinGecko`, or `Calculated`. The sheet SHALL show the scan timestamp.

#### Scenario: Quote step source
- **WHEN** the buy quote step is shown
- **THEN** it is labelled `Jupiter quote` and lists the DEX hops of the buy route

### Requirement: Progressive step playback
The walkthrough SHALL reveal steps one at a time with a progress indicator, offer a control to reveal all steps immediately, and remain open showing all steps after playback finishes. When the user prefers reduced motion, all steps SHALL be shown immediately.

#### Scenario: Skip playback
- **WHEN** the user activates "Show all" during playback
- **THEN** all remaining steps appear immediately and the progress indicator shows complete

#### Scenario: Reduced motion
- **GIVEN** the user's system requests reduced motion
- **WHEN** the walkthrough opens
- **THEN** every step is visible without animation

### Requirement: Trapped token walkthrough
When the report is trapped (no buy route, no sell route, exit impact above 95%, or zero proceeds), the walkthrough SHALL stop at the failing step, mark it as a failure, and state that the position is counted as a 100% loss.

#### Scenario: Sell route fails
- **GIVEN** a report whose sell route is unavailable
- **WHEN** the walkthrough plays
- **THEN** the sell step is shown as failed with "counted as 100% loss" and no later arithmetic steps are shown

### Requirement: SOL fallback leg disclosure
When the round trip settled in SOL, the walkthrough SHALL include a step that shows the SOL amount and the SOL/USD price used to convert it to USD.

#### Scenario: SOL quote asset
- **GIVEN** a report with quote asset SOL and a recorded SOL price
- **WHEN** the walkthrough plays
- **THEN** a conversion step shows "SOL amount × SOL price = USD proceeds"

### Requirement: Demo data disclosure
When the report comes from a curated demo scenario or demo fallback data, the walkthrough SHALL display a banner stating the values are demo data and not a live quote.

#### Scenario: Demo scenario
- **GIVEN** a report for the "High Round-Trip Trap" demo scenario
- **WHEN** any walkthrough opens
- **THEN** a "Demo data — not a live quote" banner is shown above the steps

### Requirement: Max Safe Buy Walkthrough
The token report SHALL provide a "How?" control next to the Max Safe Buy thresholds that opens a walkthrough. The walkthrough SHALL show the sampled curve sizes with their round-trip loss % in a table and on a chart. Then, for each tolerance (2%, 5%, 10%), it SHALL show the bracketing sample points and the linear interpolation with values substituted, or the reason the threshold is $0 or capped at the largest sample. Clicking a threshold badge SHALL continue to set the buy size.

#### Scenario: Interpolated threshold
- **GIVEN** curve points $1,000 → 3.0% and $5,000 → 7.0%
- **WHEN** the 5% tolerance step is shown
- **THEN** it shows "$1,000 + (5 − 3.0) ÷ (7.0 − 3.0) × ($5,000 − $1,000) = $3,000", matching the 5% badge

#### Scenario: Threshold above sampled range
- **GIVEN** every sampled point's loss is below 10%
- **WHEN** the 10% tolerance step is shown
- **THEN** it states the threshold is at least the largest sampled size, matching the "≥" badge

#### Scenario: Badge click unchanged
- **WHEN** the user clicks the 5% Recommended badge
- **THEN** the buy size is set to that threshold and no walkthrough opens

### Requirement: Calculation trace in report response
The guard report response SHALL include an optional calculation trace with the SOL/USD price used, the raw sell output amount, the quote timestamp, and the slippage setting. Clients that ignore the field SHALL be unaffected.

#### Scenario: Live report includes trace
- **WHEN** a client requests a live guard report
- **THEN** the response includes the calculation trace with a quote timestamp

#### Scenario: Older cached report without trace
- **GIVEN** a cached report lacking the calculation trace
- **WHEN** the walkthrough opens
- **THEN** steps that would use trace-only values show "not recorded" instead of failing
