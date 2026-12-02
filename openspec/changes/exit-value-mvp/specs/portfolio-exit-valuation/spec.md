# Spec Delta

## Purpose

Evaluates any Solana wallet's holdings to compare traditional spot Paper Value against executable Real Exit Value, surfacing Liquidity Haircut and illiquid or trapped tokens within a 3-second response budget.

## ADDED Requirements

### Requirement: Portfolio Exit Valuation Endpoint
The system SHALL expose `POST /api/portfolio/exit-value` accepting a Solana wallet address and returning portfolio-level `Paper Value`, `Real Exit Value`, `Liquidity Haircut (%)`, per-token breakdown rows, and scan truncation metadata without requiring wallet signing.

#### Scenario: Valid wallet address returns exit valuation summary
- **WHEN** a client submits `POST /api/portfolio/exit-value` with a valid Solana wallet address containing fungible tokens
- **THEN** the response returns HTTP `200` with total `Paper Value`, total `Real Exit Value`, `Liquidity Haircut (%)`, token breakdown items, and truncation metadata

#### Scenario: Invalid or missing wallet address is rejected
- **WHEN** a client submits `POST /api/portfolio/exit-value` with an empty or malformed Solana address
- **THEN** the endpoint returns HTTP `400` with a descriptive validation error and performs no upstream API calls

### Requirement: Helius DAS Fungible Token Discovery and 25-Token Cap
The system SHALL discover SPL and Token-2022 holdings with balance greater than zero in a single Helius DAS `getAssetsByOwner` call, excluding NFTs (`decimals === 0`) and capping each scan at 25 fungible tokens.

#### Scenario: NFTs are excluded from fungible token scan
- **WHEN** `getAssetsByOwner` returns both fungible tokens (`decimals > 0`) and NFTs (`decimals === 0`)
- **THEN** all assets with `decimals === 0` or zero balance are excluded before pricing and quoting

#### Scenario: Wallet exceeding 25 fungible tokens triggers truncation notice
- **WHEN** a wallet holds more than 25 fungible SPL or Token-2022 tokens with balance greater than zero
- **THEN** the system evaluates at most 25 tokens and includes a truncation flag and total discovered count in the response

### Requirement: CoinGecko Batched Spot Pricing and Pool Lookup
The system SHALL fetch USD spot prices via CoinGecko Onchain `/onchain/simple/networks/solana/token_price/{addresses}` in batches of at most 30 tokens per request and retrieve pool metadata via `/tokens/{address}/pools`.

#### Scenario: Spot prices are requested in batches of 30 or fewer
- **WHEN** the scan pipeline prices up to 25 discovered tokens via CoinGecko Onchain
- **THEN** the system requests spot prices in a single batch of at most 30 mint addresses and attaches `Spot Price USD`, primary pool address, DEX name, `reserve_in_usd`, and `volume_24h`

#### Scenario: Token lacks a CoinGecko spot price
- **WHEN** CoinGecko returns no spot price for a discovered fungible token
- **THEN** the system assigns `Spot Price USD = 0` and `Paper Value = $0` for that token without aborting the portfolio scan

### Requirement: Jupiter Swap V2 Exit Quoting
The system SHALL execute concurrency-limited parallel requests to Jupiter Swap V2 `/order` to quote selling each non-USDC token's full balance to `USDC` (or `SOL` converted to USD) and extract executable `outAmount` and `priceImpactPct`.

#### Scenario: Non-quote token resolves an executable swap route
- **WHEN** Jupiter Swap V2 `/order` returns a valid quote with `priceImpactPct <= 0.95` for a token's full balance
- **THEN** the system sets `Real Exit Value` to the quoted USD `outAmount` after price impact and pool fees and records `priceImpactPct`

#### Scenario: Concurrency limit prevents upstream saturation
- **WHEN** up to 25 tokens require Jupiter `/order` quotes during a single scan
- **THEN** the system bounds concurrent outbound Jupiter requests rather than firing all quotes unconstrained

### Requirement: USDC and SOL Quote Currency Valuation Rules
The system SHALL value `USDC` directly without a self-swap (`Real Exit Value = Paper Value`, `priceImpactPct = 0`), and SHALL price native `SOL` and `WSOL` in USD via CoinGecko spot price or Jupiter quote.

#### Scenario: USDC balance is valued without self-swap
- **WHEN** a wallet holds `USDC` with balance greater than zero
- **THEN** the system sets `Real Exit Value` equal to `Paper Value` and sets `priceImpactPct` to `0` without calling Jupiter `/order` for `USDC` to `USDC`

#### Scenario: Native SOL and WSOL are valued in USD
- **WHEN** a wallet holds native `SOL` or `WSOL`
- **THEN** the system computes `Paper Value` and `Real Exit Value` in USD using the CoinGecko/Jupiter `SOL` USD rate without marking `SOL` as illiquid

### Requirement: Paper Value, Real Exit Value, and Liquidity Haircut Formulas
The system SHALL calculate per-token `Paper Value_i = Balance_i * Spot Price USD_i`, aggregate portfolio `Paper Value` and `Real Exit Value`, and compute `Liquidity Haircut (%) = ((Paper Value - Real Exit Value) / Paper Value) * 100`, defaulting to `0%` when `Paper Value === 0`.

#### Scenario: Portfolio with positive Paper Value computes haircut percentage
- **WHEN** a wallet has total `Paper Value = $12,400` and total `Real Exit Value = $4,100`
- **THEN** the system reports `Liquidity Haircut (%)` as `66.9%` (rounded consistently) and USD loss as `$8,300`

#### Scenario: Zero Paper Value avoids divide-by-zero
- **WHEN** a wallet is empty or all scanned tokens have `Paper Value === 0`
- **THEN** the system returns `Paper Value = 0`, `Real Exit Value = 0`, and `Liquidity Haircut (%) = 0` without `NaN` or `Infinity`

### Requirement: Illiquid and Trapped Token Transparency
The system SHALL set `Real Exit Value = $0` and assign status `ILLIQUID / TRAPPED` whenever a token has `NO_ROUTE` or `priceImpactPct > 0.95`, and MUST explicitly return that token in the breakdown rather than hiding it.

#### Scenario: Token with no swap route is marked ILLIQUID / TRAPPED
- **WHEN** Jupiter Swap V2 returns no route (`NO_ROUTE`) for a token with positive balance
- **THEN** the system sets `Real Exit Value = $0`, assigns status `ILLIQUID / TRAPPED`, and includes the token in the returned breakdown

#### Scenario: Token exceeding 95% price impact is marked ILLIQUID / TRAPPED
- **WHEN** Jupiter Swap V2 returns a quote with `priceImpactPct > 0.95`
- **THEN** the system overrides `Real Exit Value` to `$0`, assigns status `ILLIQUID / TRAPPED`, and keeps the token visible in the breakdown

### Requirement: Sub-3-Second Scan Latency Target
The system SHALL complete `POST /api/portfolio/exit-value` within 3 seconds under normal cached or concurrency-limited live conditions for up to 25 tokens.

#### Scenario: Live or warm-cached 25-token wallet scan completes under 3 seconds
- **WHEN** a user submits a wallet with up to 25 fungible tokens to `POST /api/portfolio/exit-value`
- **THEN** the endpoint returns the complete exit valuation payload in under 3 seconds
