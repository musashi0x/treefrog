# discovery-safety-lists Specification

## ADDED Requirements

### Requirement: Quick Verdict Scan at a Snapped Buy Size
The system SHALL compute a quick Trap Verdict for a Solana token mint by simulating one chained round-trip swap (`USDC -> Token -> USDC`, with `SOL` leg fallback) at a reference buy size, combined with token security signals (mint authority, freeze authority, top-10 holder concentration) and primary-pool LP drain flags, using the same verdict thresholds as the full Pre-Trade Guard report (`SAFE`, `CAUTION`, `HIGH_RISK`, `TRAP_UNSELLABLE`). The reference size SHALL be the requested size snapped to the nearest buy preset (`$500`, `$1,000`, `$5,000`, `$10,000`).

#### Scenario: Custom size is snapped to a preset
- **WHEN** a quick verdict is requested for size `3200`
- **THEN** the scan runs at `$5,000` and the response reports `sizeUsd: 5000`

#### Scenario: Liquid token
- **WHEN** the round-trip cost at the snapped size is below 5% and no security or drain flags are raised
- **THEN** the verdict is `SAFE` and includes the round-trip cost percentage

#### Scenario: Definitively unsellable token
- **WHEN** the buy leg routes but the sell-back leg returns no route (not caused by a transport error) or exceeds 95% exit impact
- **THEN** the verdict is `TRAP_UNSELLABLE`

### Requirement: Unverified State on Transport Failure
The system SHALL NOT report a token as `SAFE`, `CAUTION`, `HIGH_RISK`, or `TRAP_UNSELLABLE` when the round-trip quote failed due to a transport-level error (rate limiting, timeout, or upstream error); it SHALL instead report the token as `UNVERIFIED` with the failure reason.

#### Scenario: Jupiter rate limit
- **WHEN** the round-trip quote is degraded by a `429` rate limit
- **THEN** the quick verdict status is `UNVERIFIED` with reason `RATE_LIMITED` and the result is not cached

### Requirement: Quick Verdict API
The system SHALL expose `GET /api/guard/quick-verdict?mint=<mint>&size=<usd>` returning the mint, snapped size, status (`SAFE` | `CAUTION` | `HIGH_RISK` | `TRAP_UNSELLABLE` | `UNVERIFIED`), verdict label, round-trip cost %, top reason, data source and cache hit flag. Successful (non-`UNVERIFIED`) live results SHALL be cached per mint and snapped size for 60 seconds. Invalid mints SHALL return HTTP `400`.

#### Scenario: Valid request
- **WHEN** a client requests a quick verdict for a valid mint
- **THEN** the API returns HTTP `200` with the verdict payload

#### Scenario: Invalid mint
- **WHEN** the `mint` parameter is missing or not a valid base58 Solana address
- **THEN** the API returns HTTP `400` with code `INVALID_MINT`

### Requirement: Safe List API
The system SHALL expose `GET /api/guard/safe-list?kind=trending|new&size=<usd>` that scans the corresponding discovery feed and returns pools grouped into `safe` (`SAFE`), `caution` (`CAUTION`), `avoid` (`HIGH_RISK`, `TRAP_UNSELLABLE`), and `unverified` (`UNVERIFIED`), each entry carrying its pool data and quick verdict, with the snapped size and data source.

#### Scenario: Grouped list for bots
- **WHEN** a client requests `/api/guard/safe-list?kind=trending&size=1000`
- **THEN** the response contains the four groups, sorted per the grouping rules, with every scanned pool in exactly one group

### Requirement: Grouped Safe / Avoid Discovery Feed
The landing page discovery feed SHALL group the active tab's (`Trending` or `New Pools`) pools into **Safe to Trade**, **Caution** (collapsed by default), **Avoid / Traps**, and **Unverified** (with a retry control). Pools SHALL render immediately in a scanning state and move into their group as each quick verdict resolves, with at most 4 scans in flight. Changing the buy size SHALL re-scan at the new snapped size. Each row SHALL show symbol, verdict badge, round-trip cost %, liquidity, 24h volume, and the top reason, and SHALL link to `/token/[mint]?size=<selected size>`.

#### Scenario: Progressive classification
- **WHEN** the discovery feed loads
- **THEN** pools appear as "scanning" and are placed into Safe / Caution / Avoid / Unverified groups as results arrive

#### Scenario: Sorting within groups
- **WHEN** groups are rendered
- **THEN** Safe to Trade is sorted by lowest round-trip cost, and Avoid / Traps lists `TRAP_UNSELLABLE` first, then by highest round-trip cost

#### Scenario: Retrying an unverified pool
- **WHEN** a user clicks retry on an Unverified pool
- **THEN** its quick verdict is requested again and the row moves to the resulting group

### Requirement: Deterministic Demo Classification
When upstream API keys are absent, the discovery feed and quick verdicts SHALL use the curated Guard demo token profiles so that the Safe, Caution-or-Avoid, and Avoid groups are deterministically populated (including the `Safe Liquid Entry` and `Unsellable / Honeypot` scenarios).

#### Scenario: Demo mode
- **WHEN** the app runs without `COINGECKO_API_KEY` / `JUPITER_API_KEY`
- **THEN** the discovery feed shows demo pools with fixed verdicts, including at least one Safe to Trade and one `TRAP_UNSELLABLE` entry
