# lp-drain-stress-test Specification

## Purpose

Combines live CoinGecko Onchain pool drain intelligence with an interactive AMM LP-drain stress simulator so traders can see how a sudden liquidity pull would impact their exit before entering a position.

## Requirements

### Requirement: Interactive LP Drain Stress Test
The system SHALL provide an interactive LP-drain stress simulator for the token's primary liquidity pool, computing projected exit proceeds, additional slippage, and trap risk under `25%`, `50%`, and `75%` reserve-removal scenarios (as well as a continuous drain slider from `0%` to `90%`).

#### Scenario: Stress-testing a 50% LP drain
- **WHEN** a user selects or slides the LP drain stress test to `50%` on a token report with a `$5,000` target buy size
- **THEN** the system updates the projected post-drain reserve, projected exit proceeds, projected round-trip loss %, and displays whether the position becomes high-impact or trapped

#### Scenario: Pool with missing reserve data
- **WHEN** no primary pool reserve data is available from CoinGecko Onchain
- **THEN** the system displays an explicit "Pool depth unavailable for stress test" state instead of fabricated numbers

### Requirement: Live Drain Radar and Token Security Signals
The system SHALL display live CoinGecko Onchain Drain Radar signals for the token's primary pool—including recent LP removals (`liquidity_events`), reserve drop delta, pool age, 24h OHLCV price sparkline, 24h buy/sell ratio, and token security factors (GT score, top-10 holder concentration, mint authority, freeze authority).

#### Scenario: Active LP drain warning
- **WHEN** CoinGecko Onchain reports recent liquidity removals or a reserve drop exceeding the drain threshold
- **THEN** the system surfaces a `Liquidity Drained` / `Recently Drained` alert banner, upgrades the overall pre-trade verdict severity, and lists the recent removal events in the Drain Radar panel
