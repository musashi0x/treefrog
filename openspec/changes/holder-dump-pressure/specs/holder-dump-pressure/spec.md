# Spec Delta

## ADDED Requirements

### Requirement: Sell-First Cohort Identification
The system SHALL build four sell-first cohorts for a token from CoinGecko Onchain holder and trader data: `Top 1`, `Top 5`, `Top 10` holders, and `In-Profit Traders`. Non-tradeable or non-dumping accounts SHALL be excluded before ranking.

#### Scenario: LP vault and burn addresses are excluded
- **WHEN** the top-holders list contains a known pool address of the token, the Solana incinerator address, or a holder labeled as an LP/pool/vault/bonding-curve/program/CEX account
- **THEN** those holders are excluded from every cohort and appear in the holder list marked `Excluded` with a reason

#### Scenario: In-profit traders cohort
- **WHEN** top traders and top holders with PnL details are available
- **THEN** the `In-Profit Traders` cohort contains up to 10 non-excluded wallets with a positive unrealized PnL and a remaining token balance, ranked by unrealized PnL USD, with their combined balance deduplicated by address

#### Scenario: Cohort has no eligible wallets
- **WHEN** a cohort has zero eligible wallets after filtering
- **THEN** that cohort is reported as empty with zero dump amount and does not affect the verdict

### Requirement: Cohort Dump Simulation
For each non-empty cohort, the system SHALL measure the cohort's dump with a real swap quote that sells the cohort's combined balance to USD, and SHALL project the trader's post-buy exit proceeds at the requested buy size after that dump, using the primary pool's depth.

#### Scenario: Projecting exit after a Top-5 dump
- **WHEN** a trader requests dump pressure for a mint at a `$1,000` buy size and the Top-5 cohort holds tokens whose sell quote returns `$40,000` proceeds against a `$120,000` primary pool
- **THEN** the response includes the Top-5 dump size (tokens, USD at spot, % of supply), the dump proceeds and impact, the trader's baseline exit proceeds, projected post-dump exit proceeds, and `exitValueDropPct`

#### Scenario: Cohort dump exhausts sell routes
- **WHEN** the cohort's sell quote returns no route or an impact above 95%
- **THEN** the cohort scenario is marked `exhaustsLiquidity: true`, and the trader's projected post-dump exit proceeds are reported at the AMM floor, not as a quote failure

#### Scenario: Primary pool depth unavailable
- **WHEN** no primary pool reserve is available
- **THEN** the response is `available: false` with reason `POOL_DEPTH_UNAVAILABLE`, and no projected numbers are fabricated

### Requirement: Dump Pressure API
The system SHALL expose `GET /api/guard/dump-pressure?mint=<mint>&size=<usd>` returning the cohort scenarios, the filtered holder list, data timestamps, `dataSource`, and `cacheHit`. Holder data and cohort dump quotes SHALL be cached per mint for 60 seconds, and `refresh=1` SHALL bypass the cache.

#### Scenario: Invalid mint
- **WHEN** the request has a missing or invalid Solana mint
- **THEN** the endpoint returns HTTP `400` with code `INVALID_MINT`

#### Scenario: Holder data not available on the API plan
- **WHEN** CoinGecko responds `401`/`403` to the holder or trader request
- **THEN** the endpoint returns HTTP `200` with `available: false` and reason `PLAN_UNAVAILABLE`

#### Scenario: Upstream failure
- **WHEN** CoinGecko or Jupiter times out or errors for reasons other than plan gating
- **THEN** the endpoint returns HTTP `200` with `available: false` and reason `UPSTREAM_ERROR`, and the result is not cached

#### Scenario: Unsellable baseline
- **WHEN** the token's baseline verdict is `TRAP_UNSELLABLE`
- **THEN** the endpoint returns `available: false` with reason `BASELINE_UNSELLABLE`

### Requirement: Capped Dump Pressure Verdict Escalation
When dump-pressure data is available, the system SHALL escalate the Trap Verdict by one level (`SAFE → CAUTION`, `CAUTION → HIGH_RISK`) if the worst `exitValueDropPct` across the `Top 1` and `Top 5` cohorts is at least 50%. It SHALL never produce `TRAP_UNSELLABLE`, and SHALL append a reason naming the cohort and the drop.

#### Scenario: Escalating a SAFE token
- **WHEN** a token's baseline verdict is `SAFE` and the Top-5 cohort scenario shows a 62% exit value drop
- **THEN** the displayed verdict becomes `CAUTION` with a reason like "If the top 5 holders sell first, your exit loses 62%."

#### Scenario: HIGH_RISK is the ceiling
- **WHEN** a token's baseline verdict is `HIGH_RISK` and the Top-1 cohort shows a 90% drop
- **THEN** the verdict stays `HIGH_RISK`, and the dump reason is still appended

#### Scenario: Moderate pressure is informational
- **WHEN** the worst Top-1/Top-5 drop is at least 25% but below 50%
- **THEN** the verdict is unchanged, and an informational dump-pressure reason is appended

### Requirement: Holder Dump Pressure Report Panel
The token report SHALL show a Holder Dump Pressure panel that loads after the main report. It SHALL contain cohort selector chips, a before/after exit value comparison for the selected cohort, a holder list (rank, label, % of supply, unrealized PnL, explorer link, excluded marker), and an entry point to a step-by-step calculation walkthrough.

#### Scenario: Panel loading and selection
- **WHEN** a user opens a token report
- **THEN** the panel shows a loading state while the main report is already visible, and on load defaults to the `Top 5` cohort; selecting another chip updates the comparison without a new request

#### Scenario: Unavailable state
- **WHEN** the endpoint returns `available: false`
- **THEN** the panel shows a reason-specific unavailable message, and the verdict is not escalated

#### Scenario: Calculation walkthrough
- **WHEN** the user opens the walkthrough for a cohort
- **THEN** the sheet lists each step with its source (`coingecko`, `jupiter`, `calculated`): cohort balance, dump quote, post-dump pool state, the trader's projected proceeds, and the escalation rule outcome

### Requirement: Deterministic Demo Dump Pressure
The four curated demo scenarios SHALL return deterministic dump-pressure results without upstream API keys: `Safe Liquid Entry` stays below the 25% informational threshold; `High Round-Trip Trap` shows informational pressure; `Active LP Drain` crosses the 50% escalation threshold; `Unsellable / Honeypot` returns `BASELINE_UNSELLABLE`.

#### Scenario: Demo mode without keys
- **WHEN** `COINGECKO_API_KEY` or `JUPITER_API_KEY` is absent and a demo scenario mint is requested
- **THEN** the endpoint returns the scenario's fixture with `dataSource: "demo_fallback"`
