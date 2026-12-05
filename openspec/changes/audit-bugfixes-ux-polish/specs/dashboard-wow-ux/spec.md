# Spec Delta

## MODIFIED Requirements

### Requirement: Scan freshness indicator
Next to the refresh control, the dashboard SHALL display when the current results were scanned as relative time derived from `scannedAt`, along with a mutually exclusive origin/cache status pill: live uncached scans show `Live`, cached scans show `Cached`, and simulated fallback scans (`dataSource === 'demo_fallback'`) MUST NOT display `Live` alongside `Simulated Demo` (displaying `Preset` or `Simulated`, or `Cached` when cached). It SHALL also show `Degraded cache` when `degradedCache` is true. Activating refresh SHALL force a fresh scan.

#### Scenario: Cached result display
- **WHEN** a scan response has `cacheHit: true` and `scannedAt` 20 seconds ago
- **THEN** the indicator shows a `Cached` marker and `"Scanned 20s ago"` (updating over time)

#### Scenario: Simulated fallback scan avoids conflicting Live badge
- **WHEN** a scan response has `dataSource === 'demo_fallback'` and `cacheHit === false`
- **THEN** the header displays `Simulated Demo` and the freshness strip shows `Preset` (or omits `Live`), never displaying both `Simulated Demo` and `Live` simultaneously

#### Scenario: Forcing a refresh
- **WHEN** the user activates the refresh control
- **THEN** the dashboard re-requests `POST /api/portfolio/exit-value` with `forceRefresh: true`

### Requirement: Address display utilities
Wallet, mint, and pool addresses SHALL be displayed truncated (first 4 and last 4 characters) on a single non-wrapping line (`whitespace-nowrap`), with a copy-to-clipboard control and an external link to the corresponding Solscan page. Copying SHALL give visible confirmation.

#### Scenario: Copying a mint address
- **WHEN** the user activates the copy control next to a token's truncated mint address
- **THEN** the full mint address is written to the clipboard and a `"Copied"` confirmation appears briefly without wrapping the truncated address onto multiple lines

#### Scenario: Opening an address on Solscan
- **WHEN** the user activates the Solscan link for a pool address
- **THEN** `https://solscan.io/account/<poolAddress>` opens in a new tab with `rel="noopener noreferrer"`

## ADDED Requirements

### Requirement: Three-tier Real Exit Value card severity styling
The `Real Exit Value` hero summary card SHALL scale its border, label, and icon severity across three haircut tiers: healthy (`liquidityHaircutPct < 5` or `lossUsd === 0`) uses positive gain styling, moderate (`5 <= liquidityHaircutPct < 15`) uses amber warning styling, and severe (`liquidityHaircutPct >= 15`) uses red loss styling.

#### Scenario: Healthy portfolio with minor slippage does not trigger red loss chrome
- **WHEN** a scanned wallet has a positive `Paper Value` and a `2.1%` liquidity haircut
- **THEN** the `Real Exit Value` card renders healthy gain styling instead of a red loss border or alert icon

#### Scenario: Moderate haircut renders amber warning chrome
- **WHEN** a scanned wallet has a `9.5%` liquidity haircut
- **THEN** the `Real Exit Value` card renders amber warning styling

#### Scenario: Severe haircut renders red loss chrome
- **WHEN** a scanned wallet has a `66.9%` liquidity haircut
- **THEN** the `Real Exit Value` card renders red loss styling

### Requirement: Parallel split stage grouping in SwapRouteDiagram
`SwapRouteDiagram` SHALL group multi-venue Jupiter Swap V2 route legs sharing the same `(inputMint, outputMint)` pair into a single split stage rendered with parallel venue allocations, preserving distinct sequential intermediate assets only between genuinely sequential stages. Table status badges such as `High Impact` SHALL stay single-line (`whitespace-nowrap`).

#### Scenario: Multi-venue split on a single hop renders as one parallel stage
- **WHEN** Jupiter Swap V2 returns 2+ route legs both converting `SOL` to `USDC` (for example `GoonFi V2 39.38%` and `Quantum 60.62%`)
- **THEN** `SwapRouteDiagram` displays a single stage transitioning from `SOL` through both venue allocations (`39%` and `61%`) to `USDC`, without inserting misleading intermediate `USDC` nodes between parallel splits

#### Scenario: Multi-hop sequential route retains intermediate token nodes
- **WHEN** a route sequentially converts `FROGWIF` to `SOL` and then `SOL` to `USDC`
- **THEN** `SwapRouteDiagram` preserves the intermediate `SOL` token node between the first stage and the second stage

### Requirement: Verdict-aligned Exit Now urgency on draining or collapsing table rows
For non-trapped tokens whose primary pool shows active liquidity drain (`isDrained`) or price collapse (`isPriceCollapsed`), the Token Breakdown table SHALL label `Liquidity Status` as `"Exit now recommended"` rather than `"Split recommended"` and elevate `Exit Now` as the primary urgent CTA.

#### Scenario: Actively drained non-trapped token prioritizes Exit Now
- **WHEN** a non-trapped token (such as `DAMMDOG`) has `primaryPool.isDrained === true`
- **THEN** its row displays `"Exit now recommended"` in the `Liquidity Status` column and visually prioritizes the `Exit Now` action button

#### Scenario: Healthy high-impact token keeps Split recommended
- **WHEN** a non-trapped token has `priceImpactPct >= 0.05` without active LP drain or price collapse
- **THEN** its row continues displaying `"Split recommended"` and emphasizes `Smart Split`

### Requirement: Accessible calculation details disclosure state
The `"How we calculated this"` collapsible breakdown panel (`calculation-details`) SHALL track and expose its expanded state on its summary toggle via `aria-expanded`.

#### Scenario: Expanding and collapsing calculation details updates aria-expanded
- **WHEN** a user toggles `"How we calculated this"` from collapsed to expanded
- **THEN** `aria-expanded` on the summary trigger transitions from `"false"` to `"true"`
