# Spec Delta

## Purpose

Defines the 4-tier "Khoảnh khắc Wow" dashboard layout, contrasting Paper vs. Real Exit valuation displays, Drain Radar table, Smart Split panel, Vietnamese UX terminology, color semantics, and complete UI states.

## ADDED Requirements

### Requirement: Tier 1 instant wallet input and demo wallet triggers
The dashboard SHALL provide a prominent read-only Solana wallet address input, a top-right `Connect Wallet` button supporting Phantom and Solflare via Solana Wallet Adapter, and three quick-select Demo Wallet buttons (`"Heavy Meme Bag"`, `"Drained Liquidity Pool"`, `"Long-Tail Portfolio"`) directly below the input.

#### Scenario: Read-only inspection without wallet connection
- **WHEN** a user pastes a valid Solana wallet address into the Tier 1 input and submits without connecting a wallet
- **THEN** the dashboard calls `POST /api/portfolio/exit-value` in read-only mode and renders the 10-second Wow comparison without requiring a wallet signature

#### Scenario: One-click Demo Wallet launch
- **WHEN** a user clicks `"Heavy Meme Bag"`, `"Drained Liquidity Pool"`, or `"Long-Tail Portfolio"`
- **THEN** the dashboard populates the corresponding demo wallet address and immediately displays its warm-cached portfolio exit valuation

#### Scenario: Connecting a Solana wallet for signing
- **WHEN** a user clicks the top-right `Connect Wallet` button and selects Phantom or Solflare
- **THEN** the connected public key can be scanned directly and used to sign `Exit Now` or `Smart Split` transactions

### Requirement: Tier 2 dual contrasting Hero Cards and Haircut bar
At the top of the scan results, the dashboard SHALL display side-by-side contrasting Hero Cards for `Paper Value` (`Trên giấy`) and `Real Exit Value` (`Bán được thật`), paired with a difference badge formatted as `-$X (-Y% Liquidity Haircut)` and a Haircut comparison bar visualizing recoverable exit proceeds versus liquidity loss.

#### Scenario: Portfolio exhibits positive liquidity haircut
- **WHEN** `POST /api/portfolio/exit-value` returns `Paper Value` greater than `Real Exit Value` (for example `$12,400` vs. `$4,100`)
- **THEN** the left card shows `Paper Value` (`Trên giấy`) with the spot-price calculation caption, the right card shows `Real Exit Value` (`Bán được thật`) in alert red/orange styling, and the badge displays `-$8,300 (-66.9% Liquidity Haircut)` alongside the Haircut bar

#### Scenario: Zero-haircut or zero-paper-value portfolio
- **WHEN** a portfolio contains only `USDC` or has `Paper Value === 0`
- **THEN** the Haircut badge displays `$0 (0% Liquidity Haircut)` without `NaN` or division-by-zero artifacts

### Requirement: Tier 3 five-column Token Breakdown and Drain Radar table
Below the Hero Cards, the dashboard SHALL render a 5-column Token Breakdown & Drain Radar table sorted by USD haircut descending by default: `Token & Balance`, `Paper vs. Exit`, `Pool & Drain Status`, `Liquidity Status`, and `Actions` (`Smart Split` and `Exit Now`).

#### Scenario: Default sort order and column contents
- **WHEN** portfolio scan results load for multiple tokens
- **THEN** rows are ordered from highest USD haircut (`Paper Value - Real Exit Value`) to lowest, displaying logo/symbol/balance in column 1, paper value, real exit value, and `% Price Impact` in column 2, DEX name (`PumpSwap`, `Meteora DAMM v2`, `Raydium`), pool `Liquidity`, and drain warnings in column 3

#### Scenario: Recent pool drain detected
- **WHEN** `GET /api/pools/[poolAddress]/drain-radar` indicates recent large liquidity removals on a token's primary pool
- **THEN** column 3 displays a red `Liquidity Drained` alert indicator and `Rút thanh khoản gần đây` warning label

#### Scenario: Trapped or no-route token displayed transparently
- **WHEN** a token has `NO_ROUTE` or `priceImpactPct > 0.95`
- **THEN** the row remains visible in the table with `Liquidity Status` explicitly badged `Trapped / No Route` (`Kẹt thanh khoản`) and `$0 Real Exit`, and swap execution actions prevent invalid routing

### Requirement: Tier 4 Smart Split Exit comparison and signing panel
Clicking `Smart Split` on a token row SHALL open the Tier 4 `Smart Split Exit` panel displaying the 3-option comparison from `POST /api/exit/smart-split`—1x (100% immediate), 4x (25% per order), and 10x (10% per order)—with expected USD output, `%` price impact, recommended interval, USD saved versus 1x, and step-by-step non-custodial signing controls.

#### Scenario: Comparing 1x, 4x, and 10x exit strategies
- **WHEN** the user opens `Smart Split` for a token with high price impact
- **THEN** the panel shows expected USD proceeds and price impact for 1x, 4x, and 10x, the interval in minutes for 4x and 10x, and the additional USD saved highlighted as positive savings

#### Scenario: Executing a chosen split strategy
- **WHEN** the user selects 4x or 10x with a connected Phantom or Solflare wallet and confirms a tranche
- **THEN** the panel steps sequentially through each tranche signature via `POST /api/exit/swap-tx` and updates per-tranche completion state

### Requirement: Required Vietnamese UX copy and tiered color semantics
The dashboard MUST surface the required Vietnamese UX terminology (`Trên giấy`, `Bán được thật`, `Hao hụt thanh khoản`, `Rút thanh khoản gần đây`, `Kẹt thanh khoản`) and MUST apply green tones to executable `Real Exit Value` / `Smart Split` savings and red/orange tones to high `Liquidity Haircut`, high `Price Impact`, and drain alerts.

#### Scenario: Consistent terminology and color hierarchy across dashboard tiers
- **WHEN** a portfolio containing both liquid value and high-impact or drained positions is rendered
- **THEN** Vietnamese labels `Trên giấy`, `Bán được thật`, `Hao hụt thanh khoản`, `Rút thanh khoản gần đây`, and `Kẹt thanh khoản` appear on their corresponding metrics and warnings, with green emphasizing recoverable exit value/savings and red/orange emphasizing losses and drain risks

### Requirement: Complete dashboard UI states and guardrails
The dashboard SHALL implement explicit UI states for skeleton loading, empty wallets, `Trapped / No Route` tokens, API failures, pre-sign on-chain transaction confirmation, and a >25-token scan truncation notice.

#### Scenario: Skeleton loading during portfolio scan
- **WHEN** a scan request to `POST /api/portfolio/exit-value` is in flight
- **THEN** the dashboard displays skeleton placeholders for the Hero Cards and Token Breakdown table

#### Scenario: Empty wallet state
- **WHEN** a scanned wallet has zero fungible SPL or Token-2022 balances above `0`
- **THEN** the dashboard displays a clear empty-wallet notice instead of an empty table or error banner

#### Scenario: API error recovery state
- **WHEN** `POST /api/portfolio/exit-value` or `POST /api/exit/smart-split` returns an error response or network failure
- **THEN** the dashboard renders a descriptive error banner with a retry action

#### Scenario: Pre-sign confirmation before wallet prompt
- **WHEN** a user clicks `Exit Now` or starts a `Smart Split` tranche with a connected wallet
- **THEN** the UI presents a pre-sign confirmation summary showing token amount, estimated USD received, and price impact before opening Phantom or Solflare

#### Scenario: Portfolio exceeding 25 fungible tokens
- **WHEN** the backend reports that the wallet holds more than 25 fungible tokens and the scan was capped at 25
- **THEN** the dashboard displays a visible truncation notice informing the user that only the top 25 fungible tokens were analyzed
