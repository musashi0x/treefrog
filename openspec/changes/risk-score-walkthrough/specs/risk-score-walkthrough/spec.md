# Spec Delta

## Purpose

Lets traders see, step by step and with their own token's numbers, how each security and rug signal is turned into risk points and how those points become the Token Security risk score and level.

## ADDED Requirements

### Requirement: Clickable security signals and risk badge
The token report SHALL make each security signal card, the risk score badge, and the 24h Pool Activity row keyboard-accessible controls that open the Risk Score Walkthrough. Each control SHALL highlight its own step: a signal card highlights that signal's step, the badge highlights the final score step, and the 24h Pool Activity row highlights the not-scored context step.

#### Scenario: Open from a signal card
- **WHEN** the user clicks the "Mint Authority" card
- **THEN** a side sheet opens with the Risk Score Walkthrough and the Mint Authority step is highlighted as the one clicked

#### Scenario: Open from the badge
- **WHEN** the user clicks the "CRITICAL RISK (100/100)" badge
- **THEN** the walkthrough opens and the final "Cap & level" step is highlighted

### Requirement: Signal step content
Each signal step SHALL show the raw value with its data source, a plain-language explanation of why the signal matters, a rule table listing every threshold bracket and its points with the matched bracket highlighted, and the points awarded out of the signal's maximum. Points and thresholds SHALL equal those used to compute the displayed score.

#### Scenario: GT score bracket
- **GIVEN** a CoinGecko GT score of 29.0
- **WHEN** the GT Score step is shown
- **THEN** the rule table lists "≥ 70 → 0", "45–70 → 12", "< 45 → 25", highlights "< 45 → 25", and the step result is "25 / 25 pts"

#### Scenario: Authority flag
- **GIVEN** mint authority is active
- **WHEN** the Mint Authority step is shown
- **THEN** it explains that the creator can mint new tokens and dilute holders, and awards 15 / 15 pts

### Requirement: Pool drain derivation
The Pool Drain Radar step SHALL show how drain severity was decided using real values. For LP-event detection, it SHALL show net LP removed (removed minus added) compared with the pool reserve, along with the rule that triggered. For reserve-change detection, it SHALL show the current reserve compared with the baseline reserve as a percentage drop.

#### Scenario: Critical LP removal
- **GIVEN** net LP removed of $19,400 against a $25,000 reserve
- **WHEN** the Pool Drain step is shown
- **THEN** it shows "$19,400 ÷ $25,000 = 77.6% ≥ 45% → CRITICAL" and awards 20 / 20 pts

#### Scenario: Reserve-delta detection
- **GIVEN** a reserve of $6,000 against a baseline of $20,000
- **WHEN** the Pool Drain step is shown
- **THEN** it shows "($20,000 − $6,000) ÷ $20,000 = 70.0% drop ≥ 45% → CRITICAL"

### Requirement: Price collapse derivation
The Price Collapse step SHALL show the 24h price drop computed from the first and last 24h candles, and the reported 24h price change when available. It SHALL show which of the two was used (the larger drop) and the severity bracket it falls into.

#### Scenario: Candle-based collapse
- **GIVEN** a first 24h candle open of $0.0040 and a last close of $0.0003
- **WHEN** the Price Collapse step is shown
- **THEN** it shows "($0.004000 − $0.000300) ÷ $0.004000 = 92.5% drop" and "Larger drop used: 92.5% ≥ 50% → CRITICAL" and awards 20 / 20 pts

### Requirement: Missing signal data
When a signal's source data is unavailable, the walkthrough SHALL still list that signal as a greyed "Data unavailable — not scored" step contributing 0 points. The final score step SHALL state that only signals with data were counted.

#### Scenario: No CoinGecko security data
- **GIVEN** a report without GT score or holder data
- **WHEN** the walkthrough plays
- **THEN** the GT Score and Top 10 Holders steps appear as "Data unavailable — not scored"

### Requirement: Score total and level
The walkthrough SHALL end the scored section with a step that adds each signal's points into a raw total. A following step SHALL apply the 100-point cap and the 65-point minimum for trapped tokens, then map the score to its level band (Low < 20, Moderate 20–39, High 40–64, Critical ≥ 65). The resulting score and level SHALL equal the badge.

#### Scenario: Raw total above 100
- **GIVEN** signal points 25 + 25 + 15 + 15 + 20 + 20 + 20
- **WHEN** the score steps are shown
- **THEN** the sum step shows "= 140" and the cap step shows "min(100, 140) = 100 → Critical (≥ 65)", matching "CRITICAL RISK (100/100)"

#### Scenario: Trapped floor
- **GIVEN** a trapped token whose raw total is 40
- **WHEN** the cap step is shown
- **THEN** it shows the score raised to 65 because the token is trapped, with level Critical

### Requirement: Not-scored pool activity context
When 24h buy and sell counts are available, the walkthrough SHALL include a final step marked "Not scored". It SHALL show buys, sells, and the sell share (sells ÷ total trades), explain what heavy one-sided trading means, and state that it does not change the score.

#### Scenario: Heavy selling
- **GIVEN** 4 buys and 189 sells
- **WHEN** the context step is shown
- **THEN** it shows "189 ÷ 193 = 97.9% sells" with a "Not scored" label
