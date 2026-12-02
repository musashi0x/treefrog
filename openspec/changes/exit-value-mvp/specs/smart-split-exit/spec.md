# Spec Delta

## Purpose

Defines Smart Split exit simulation across 1x, 4x, and 10x tranches, pool-volume-based interval recommendations, and non-custodial step-by-step Solana swap transaction preparation.

## ADDED Requirements

### Requirement: Three-option exit split simulation
`POST /api/exit/smart-split` SHALL simulate exiting a specified token balance across three fixed strategies—1x (100% single order), 4x (25% per order), and 10x (10% per order)—returning expected USD output, percentage price impact, and USD saved relative to the 1x strategy for each option.

#### Scenario: Successful simulation for a position with price impact
- **WHEN** a client submits a valid token mint, token balance, pool metrics, and target output asset to `POST /api/exit/smart-split`
- **THEN** the system returns all three options (1x, 4x, 10x) with each option's expected USD output, price impact percentage, recommended interval in minutes, and USD saved versus the 1x 100% exit

#### Scenario: Token has no route or extreme slippage during simulation
- **WHEN** the Jupiter Swap V2 quote for a simulated exit returns `NO_ROUTE` or `priceImpactPct > 0.95`
- **THEN** the response reports `$0` expected USD output (`$0 Real Exit`), `0` USD saved, and an explicit `Trapped / No Route` status instead of omitting the option or fabricating proceeds

#### Scenario: Invalid simulation payload
- **WHEN** a request to `POST /api/exit/smart-split` omits required fields or provides a non-positive token amount or invalid mint address
- **THEN** the endpoint returns HTTP `400` with a structured validation error message

### Requirement: Pool-volume-based tranche interval calculation
The system SHALL calculate the recommended waiting interval in minutes between split tranches using `clamp((ChunkUSD / (Volume24h / 1440)) * 0.5, 5, 60)`, where `ChunkUSD` is the USD value per split tranche and `Volume24h` is the pool's 24-hour trading volume in USD.

#### Scenario: Standard 24-hour pool volume within clamping range
- **WHEN** `Volume24h` is positive and `(ChunkUSD / (Volume24h / 1440)) * 0.5` evaluates between `5` and `60`
- **THEN** the system returns that computed interval in minutes for the 4x and 10x options

#### Scenario: High pool volume relative to chunk size
- **WHEN** `Volume24h` is positive and `(ChunkUSD / (Volume24h / 1440)) * 0.5` evaluates below `5`
- **THEN** the interval clamps to the lower bound of `5` minutes

#### Scenario: Zero or negative 24-hour pool volume
- **WHEN** `Volume24h <= 0` or pool volume is unavailable
- **THEN** the system avoids division by zero and clamps the recommended interval to the upper bound of `60` minutes

#### Scenario: Single-tranche 1x exit
- **WHEN** evaluating the 1x (100%) strategy
- **THEN** the recommended interval is `0` minutes because only one transaction is executed

### Requirement: Non-custodial unsigned swap transaction generation
`POST /api/exit/swap-tx` SHALL obtain an unsigned Jupiter Swap V2 transaction for a user's wallet public key, input token mint, tranche amount, and output mint (`USDC` or `SOL`), and MUST return the unsigned serialized transaction without holding private keys or submitting transactions on the user's behalf.

#### Scenario: Valid unsigned swap transaction request
- **WHEN** a client posts a valid wallet public key, input mint, amount, and slippage configuration to `POST /api/exit/swap-tx`
- **THEN** the endpoint returns HTTP `200` containing the base64-encoded unsigned transaction and quoted output summary ready for client-side signing

#### Scenario: Missing or invalid swap transaction parameters
- **WHEN** a client sends an invalid Solana public key, unsupported output mint, or non-positive amount to `POST /api/exit/swap-tx`
- **THEN** the endpoint returns HTTP `400` and does not request a transaction from Jupiter

#### Scenario: Route unavailable or extreme price impact at transaction build time
- **WHEN** Jupiter Swap V2 returns `NO_ROUTE` or `priceImpactPct > 0.95` while building a swap transaction
- **THEN** `POST /api/exit/swap-tx` returns a structured error indicating `Trapped / No Route` and `$0 Real Exit` with no unsigned transaction payload

### Requirement: Client-guided step-by-step execution and Exit Now flow
The system SHALL support client-guided step-by-step execution of 4x and 10x Smart Split tranches as well as immediate 1x `Exit Now` execution, requiring explicit pre-sign confirmation and wallet signing via Solana Wallet Adapter (Phantom or Solflare) for every on-chain swap.

#### Scenario: Step-by-step signing across split tranches
- **WHEN** a user selects a 4x or 10x plan and initiates execution with a connected Phantom or Solflare wallet
- **THEN** the client fetches one unsigned transaction per active tranche from `POST /api/exit/swap-tx`, displays pre-sign confirmation details, prompts the wallet to sign and submit that tranche, and advances to the next tranche step with the recommended interval guidance

#### Scenario: Immediate single-transaction Exit Now execution
- **WHEN** a user triggers `Exit Now` for a swappable token with a connected wallet
- **THEN** the client displays a pre-sign confirmation summarizing input amount, expected USD output, and price impact before requesting a single signature from Phantom or Solflare

#### Scenario: User rejects wallet signature
- **WHEN** the user cancels or rejects a signature prompt in Phantom or Solflare during either `Exit Now` or a Smart Split tranche
- **THEN** the client halts submission for that step, displays a non-destructive cancellation notice, and preserves progress so the user can retry the step
