# Spec Delta

## ADDED Requirements

### Requirement: Non-overlapping 1x strategy interval row
Inside the `SmartSplitDrawer` strategy cards, the `1x (100%)` card's `Interval` row SHALL separate the `"Interval"` label and the immediate timing indicator with flex gap and `shrink-0` concise text (`"Now (1 tx)"` or `"0m (Now)"`) so labels never collide horizontally across desktop or mobile widths.

#### Scenario: 1x card renders clean interval spacing
- **WHEN** `SmartSplitDrawer` renders the `1x (100%)`, `4x (25%)`, and `10x (10%)` cards
- **THEN** the `1x (100%)` card displays its interval value without colliding with the `"Interval"` label

### Requirement: Drift-aware vs volatility-driven Time-Risk wording
When `buildSmartSplitResponse` generates an `EXIT_NOW` recommendation with `adverseDriftPerHour <= 0` and `!isDrainedPool` (time risk driven by price volatility rather than negative price drift or active LP drain), the verdict reason and negative net-savings badge SHALL refer to `"volatility risk"` / `"vol risk > slippage"` instead of `"expected decay"` / `"decay > slippage"`.

#### Scenario: Positive-drift high-volatility token uses volatility risk copy
- **WHEN** a token exhibits non-negative hourly drift (`hourlyDriftPct >= 0`), no active pool drain, and high OHLCV volatility causing `1x` to outperform `4x`/`10x`
- **THEN** the Time-Risk reason states `"volatility risk"` over the waiting window rather than `"expected decay"`, and negative split savings badges reflect `"vol risk > slippage"` (or `"time risk > slippage"`)

#### Scenario: Negative-drift or drained token retains expected decay copy
- **WHEN** a token exhibits downward drift (`hourlyDriftPct < 0`) or an active LP drain pool causing `1x` to outperform splits
- **THEN** the Time-Risk verdict continues to identify expected decay / active LP drain risk

### Requirement: Strategy 1x USD parity with SwapRouteDiagram in SmartSplitDrawer
Within `SmartSplitDrawer`, the `1x (100%)` strategy card's single-order USD output and the `SwapRouteDiagram` destination USD pill MUST display consistent USD proceeds for the active simulation.

#### Scenario: 1x strategy card matches SwapRouteDiagram output USD
- **WHEN** `SmartSplitDrawer` renders a live or demo token whose `1x` simulated quote succeeds
- **THEN** the USD figure shown on the `1x (100%)` card agrees with the destination USD figure rendered inside the drawer's `SwapRouteDiagram`
