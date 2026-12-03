## RENAMED Requirements

- FROM: `### Requirement: Required Vietnamese UX copy and tiered color semantics`
- TO: `### Requirement: Required English UX terminology and tiered color semantics`

## MODIFIED Requirements

### Requirement: Tier 1 instant wallet input and demo wallet triggers
The dashboard SHALL provide a slim sticky top bar containing the product mark, a read-only Solana wallet address search input, and a `Connect Wallet` control supporting Phantom and Solflare via Solana Wallet Adapter. Three quick-select Demo Wallet chips (`"Heavy Meme Bag"`, `"Drained Liquidity Pool"`, `"Long-Tail Portfolio"`) SHALL be displayed directly below the search input, and the active chip SHALL be visually distinguished.

#### Scenario: Read-only inspection without wallet connection
- **WHEN** a user pastes a valid Solana wallet address into the top-bar search and submits without connecting a wallet
- **THEN** the dashboard calls `POST /api/portfolio/exit-value` in read-only mode and renders the Paper → Real Exit comparison without requiring a wallet signature

#### Scenario: One-click Demo Wallet launch
- **WHEN** a user clicks the `"Heavy Meme Bag"`, `"Drained Liquidity Pool"`, or `"Long-Tail Portfolio"` chip
- **THEN** the dashboard populates the corresponding demo wallet address, marks that chip active, and immediately displays its warm-cached portfolio exit valuation

#### Scenario: Connecting a Solana wallet for signing
- **WHEN** a user clicks `Connect Wallet` in the top bar and selects Phantom or Solflare
- **THEN** the connected public key can be scanned directly via a `Scan Connected` action and used to sign `Exit Now` or `Smart Split` transactions

#### Scenario: Top bar remains reachable while scrolling
- **WHEN** the user scrolls down through the token table
- **THEN** the top bar with the search input and wallet control stays pinned to the top of the viewport

### Requirement: Tier 2 dual contrasting Hero Cards and Haircut bar
At the top of the scan results, the dashboard SHALL display a single wide summary panel that contrasts `Paper Value` and `Real Exit Value` side by side. The panel SHALL include a difference badge formatted as `-$X (-Y% Liquidity Haircut)`, a Haircut bar showing recoverable exit proceeds versus liquidity loss, and three KPIs: tokens scanned, trapped token count, and drained pool count.

#### Scenario: Portfolio exhibits positive liquidity haircut
- **WHEN** `POST /api/portfolio/exit-value` returns `Paper Value` greater than `Real Exit Value` (for example `$12,400` vs. `$4,100`)
- **THEN** the panel shows `Paper Value` with the spot-price calculation caption, `Real Exit Value` in loss styling, and the badge `-$8,300 (-66.9% Liquidity Haircut)` alongside the Haircut bar

#### Scenario: Zero-haircut or zero-paper-value portfolio
- **WHEN** a portfolio contains only `USDC` or has `Paper Value === 0`
- **THEN** the Haircut badge displays `$0 (0% Liquidity Haircut)` without `NaN` or division-by-zero artifacts

#### Scenario: KPI counts reflect scan results
- **WHEN** a scan returns 12 analyzed tokens, of which 3 have status `ILLIQUID_TRAPPED` and 2 have a drained primary pool
- **THEN** the KPIs display `12` tokens scanned, `3` trapped, and `2` drained pools

#### Scenario: Headline values animate on load
- **WHEN** new scan results arrive and the user has not requested reduced motion
- **THEN** the `Paper Value` and `Real Exit Value` figures count up from zero to their final values, and the final rendered text equals the exact formatted USD value

### Requirement: Tier 3 five-column Token Breakdown and Drain Radar table
Below the summary panel, the dashboard SHALL render a full-width Token Breakdown & Drain Radar table with columns `Token & Balance`, `Paper vs. Exit`, `Pool & Drain Status`, `Liquidity Status`, and `Actions` (`Smart Split` and `Exit Now`). By default, rows SHALL be sorted by USD haircut descending. The table header SHALL stay visible while the table scrolls.

#### Scenario: Default sort order and column contents
- **WHEN** portfolio scan results load for multiple tokens
- **THEN** rows are ordered from highest USD haircut (`Paper Value - Real Exit Value`) to lowest:
  - column 1 shows logo, symbol, and balance
  - column 2 shows paper value, real exit value, and `% Price Impact`
  - column 3 shows DEX name (`PumpSwap`, `Meteora DAMM v2`, `Raydium`), pool `Liquidity`, and drain warnings

#### Scenario: Recent pool drain detected
- **WHEN** `GET /api/pools/[poolAddress]/drain-radar` indicates recent large liquidity removals on a token's primary pool
- **THEN** column 3 displays a red `Liquidity Drained` indicator and a `Recently Drained` warning label

#### Scenario: Trapped or no-route token displayed transparently
- **WHEN** a token has `NO_ROUTE` or `priceImpactPct > 0.95`
- **THEN** the row remains visible with `Liquidity Status` badged `Trapped / No Route` and `$0 Real Exit`, and swap execution actions prevent invalid routing

#### Scenario: Inspecting drain radar inline
- **WHEN** the user triggers drain inspection on a token row's pool
- **THEN** the drain radar detail (reserve, 24h volume, recent removals, detection method) expands directly beneath that row without moving other sections of the page, and can be collapsed again

### Requirement: Tier 4 Smart Split Exit comparison and signing panel
Clicking `Smart Split` or `Exit Now` on a token row SHALL open a modal slide-over sheet: from the right edge on desktop, as a bottom sheet on narrow viewports. The sheet SHALL show the 3-option comparison from `POST /api/exit/smart-split`: 1x (100% immediate), 4x (25% per order), and 10x (10% per order). For each option it SHALL show expected USD output, `%` price impact, recommended interval, and USD saved versus 1x, plus step-by-step non-custodial signing controls. The sheet SHALL trap focus, close on `Esc` or backdrop click, and return focus to the triggering button.

#### Scenario: Comparing 1x, 4x, and 10x exit strategies
- **WHEN** the user opens `Smart Split` for a token with high price impact
- **THEN** the sheet shows expected USD proceeds and price impact for 1x, 4x, and 10x, the interval in minutes for 4x and 10x, and the additional USD saved highlighted as positive savings

#### Scenario: Executing a chosen split strategy
- **WHEN** the user selects 4x or 10x with a connected Phantom or Solflare wallet and confirms a tranche
- **THEN** the sheet steps sequentially through each tranche signature via `POST /api/exit/swap-tx` and updates per-tranche completion state

#### Scenario: Dismissing the sheet with the keyboard
- **WHEN** the sheet is open and the user presses `Esc`
- **THEN** the sheet closes and keyboard focus returns to the `Smart Split` or `Exit Now` button that opened it

### Requirement: Required English UX terminology and tiered color semantics
All user-facing copy MUST be English and MUST use exactly one term per concept: `Paper Value`, `Real Exit Value`, `Liquidity Haircut`, `Recently Drained`, and `Trapped / No Route`. No Vietnamese text SHALL appear in the UI. Green MUST be reserved for recoverable `Real Exit Value` and `Smart Split` savings. Amber MUST be used for warnings. Red MUST be used for high `Liquidity Haircut`, high `Price Impact`, and drain alerts. The brand accent MUST NOT be one of these semantic colors.

#### Scenario: Consistent terminology and color hierarchy across dashboard tiers
- **WHEN** a portfolio containing both liquid value and high-impact or drained positions is rendered
- **THEN** the labels `Paper Value`, `Real Exit Value`, `Liquidity Haircut`, `Recently Drained`, and `Trapped / No Route` appear on their corresponding metrics and warnings, green emphasizes recoverable value and savings, and red/amber emphasize losses, warnings, and drain risks

#### Scenario: No Vietnamese copy remains
- **WHEN** any dashboard state is rendered (loading, results, empty, trapped, drained, error, sheet open)
- **THEN** the rendered text contains none of `Trên giấy`, `Bán được thật`, `Hao hụt thanh khoản`, `Rút thanh khoản gần đây`, or `Kẹt thanh khoản`

### Requirement: Complete dashboard UI states and guardrails
The dashboard SHALL implement explicit UI states for:
- skeleton loading
- empty wallets
- `Trapped / No Route` tokens
- API failures surfaced as toast notifications with a retry action
- pre-sign on-chain transaction confirmation
- a >25-token scan truncation notice

#### Scenario: Skeleton loading during portfolio scan
- **WHEN** a scan request to `POST /api/portfolio/exit-value` is in flight
- **THEN** the dashboard displays skeleton placeholders for the summary panel and Token Breakdown table

#### Scenario: Empty wallet state
- **WHEN** a scanned wallet has zero fungible SPL or Token-2022 balances above `0`
- **THEN** the dashboard displays a clear empty-wallet notice instead of an empty table or error message

#### Scenario: API error recovery state
- **WHEN** `POST /api/portfolio/exit-value`, `GET /api/pools/[poolAddress]/drain-radar`, or `POST /api/exit/smart-split` returns an error response or network failure
- **THEN** the dashboard shows an error toast with a descriptive message, and portfolio scan failures include a `Retry` action that re-runs the scan

#### Scenario: Transaction result feedback
- **WHEN** a signed `Exit Now` or `Smart Split` tranche transaction is confirmed, or the user rejects the signature
- **THEN** the dashboard shows a success toast linking the transaction signature to Solscan, or a non-destructive notice that the signature was rejected

#### Scenario: Pre-sign confirmation before wallet prompt
- **WHEN** a user clicks `Exit Now` or starts a `Smart Split` tranche with a connected wallet
- **THEN** the UI presents a pre-sign confirmation summary showing token amount, estimated USD received, and price impact before opening Phantom or Solflare

#### Scenario: Portfolio exceeding 25 fungible tokens
- **WHEN** the backend reports that the wallet holds more than 25 fungible tokens and the scan was capped at 25
- **THEN** the dashboard displays a visible truncation notice informing the user that only the top 25 fungible tokens were analyzed

## ADDED Requirements

### Requirement: Token table filtering and sorting
The token table SHALL provide filter chips `All`, `Trapped`, `Drained`, and `Healthy`, each showing its match count. Users SHALL be able to sort by token symbol, paper value, real exit value, haircut, and price impact by activating a column header. Activating it again SHALL toggle the direction. The active sort SHALL be exposed via `aria-sort`.

#### Scenario: Filtering to trapped tokens
- **WHEN** the user selects the `Trapped` chip
- **THEN** only tokens with status `ILLIQUID_TRAPPED` are listed and the chip shows the count of such tokens

#### Scenario: Filter with no matches
- **WHEN** the selected filter matches no tokens
- **THEN** the table shows an inline "No tokens match this filter" message with a control to reset to `All`

#### Scenario: Toggling sort direction
- **WHEN** the user activates the `Price Impact` header twice
- **THEN** rows are first sorted by price impact descending, then ascending, and the header's `aria-sort` reflects the current direction

### Requirement: Mobile token cards
Below the `md` viewport breakpoint, the dashboard SHALL render each token as a stacked card instead of a table row. Each card SHALL show symbol, balance, Paper → Real Exit values, haircut, liquidity status badge, drain indicator, and the `Smart Split` / `Exit Now` actions. The page SHALL NOT require horizontal scrolling.

#### Scenario: Narrow viewport rendering
- **WHEN** the dashboard is viewed at a 390px-wide viewport with scan results loaded
- **THEN** tokens appear as stacked cards with all listed fields and actions, and the document has no horizontal overflow

### Requirement: Jargon explainer tooltips
The dashboard SHALL provide accessible explainer tooltips for `Paper Value`, `Real Exit Value`, `Liquidity Haircut`, `Recently Drained`, `Trapped / No Route`, and `Price Impact`. Each tooltip SHALL open on hover and on keyboard focus of its trigger, and close on `Esc`.

#### Scenario: Keyboard user reads a definition
- **WHEN** a keyboard user tabs onto the info trigger next to `Liquidity Haircut`
- **THEN** a tooltip appears explaining that it is the percentage of paper value lost to slippage and missing liquidity when exiting, and the trigger references it via `aria-describedby`

### Requirement: Address display utilities
Wallet, mint, and pool addresses SHALL be displayed truncated (first 4 and last 4 characters), with a copy-to-clipboard control and an external link to the corresponding Solscan page. Copying SHALL give visible confirmation.

#### Scenario: Copying a mint address
- **WHEN** the user activates the copy control next to a token's truncated mint address
- **THEN** the full mint address is written to the clipboard and a "Copied" confirmation appears briefly

#### Scenario: Opening an address on Solscan
- **WHEN** the user activates the Solscan link for a pool address
- **THEN** `https://solscan.io/account/<poolAddress>` opens in a new tab with `rel="noopener noreferrer"`

### Requirement: Shareable scan URL
The currently scanned wallet SHALL be reflected in the page URL as a `wallet` query parameter. Loading the dashboard with a valid `?wallet=<address>` SHALL scan that address instead of the default demo wallet.

#### Scenario: Deep link to a wallet scan
- **WHEN** a user opens `/?wallet=<validAddress>`
- **THEN** the search input is prefilled with that address and its exit valuation is scanned on load

#### Scenario: Scanning updates the URL
- **WHEN** the user scans a different wallet
- **THEN** the URL's `wallet` parameter is replaced with the new address without adding a full page reload

#### Scenario: Invalid deep-link address
- **WHEN** the `wallet` parameter is not a valid Solana address
- **THEN** the dashboard falls back to the default demo wallet and shows a warning toast that the linked address was invalid

### Requirement: Scan freshness indicator
Next to the refresh control, the dashboard SHALL display when the current results were scanned, as relative time derived from `scannedAt`, and whether they came from cache (`cacheHit`). It SHALL also show when the shared cache is degraded (`degradedCache`). Activating refresh SHALL force a fresh scan.

#### Scenario: Cached result display
- **WHEN** a scan response has `cacheHit: true` and `scannedAt` 20 seconds ago
- **THEN** the indicator shows a "Cached" marker and "Scanned 20s ago" (updating over time)

#### Scenario: Forcing a refresh
- **WHEN** the user activates the refresh control
- **THEN** the dashboard re-requests `POST /api/portfolio/exit-value` with `forceRefresh: true`

### Requirement: Reduced motion support
All non-essential animation (count-up values, sheet slide, row expansion, toast entrance) MUST be disabled or reduced to instant opacity changes when the user's `prefers-reduced-motion: reduce` setting is active.

#### Scenario: Reduced motion preference
- **WHEN** the user's OS requests reduced motion and scan results load
- **THEN** headline values render immediately at their final values and the sheet opens without a slide transition
