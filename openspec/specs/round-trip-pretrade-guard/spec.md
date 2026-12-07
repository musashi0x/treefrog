# round-trip-pretrade-guard Specification

## Purpose

Simulates a true pre-trade buy-to-sell round trip on Solana via Jupiter Swap V2 so traders know their exact round-trip friction, unsellable/honeypot trap risk, and Max Safe Buy size before committing capital.

## Requirements

### Requirement: Chained Buy-to-Sell Round-Trip Simulation
The system SHALL simulate a chained round-trip swap for a requested Solana token mint and target USD buy size: first quoting `USDC -> Token` (or `SOL -> Token` fallback converted to USD) to obtain executable token output after buy impact, and then immediately quoting selling that exact token output back into `USDC` (or `SOL` fallback) to compute executable round-trip proceeds, `Entry Impact`, `Exit Impact`, and total `Round-Trip Cost` (USD and percentage).

#### Scenario: Liquid token round-trip simulation
- **WHEN** a user requests a pre-trade guard report for a liquid Solana token mint with a `$1,000` target buy size
- **THEN** the system returns the buy quote output, the chained sell-back USD proceeds, `Entry Impact`, `Exit Impact`, `Round-Trip Cost` in USD and %, and a `SAFE` or `CAUTION` trap verdict

#### Scenario: Unsellable or honeypot trap detection
- **WHEN** a token has a valid buy quote but the chained sell-back quote returns no route or exceeds `95%` price impact
- **THEN** the system sets round-trip recoverable proceeds to `$0`, sets `Round-Trip Cost` to `100%`, and returns a `TRAP_UNSELLABLE` verdict with an explicit warning badge

### Requirement: Multi-Size Round-Trip Curve and Max Safe Buy Size
The system SHALL evaluate a multi-point round-trip curve across representative position sizes (anchored around the user's target buy size and pool liquidity) and derive `Max Safe Buy` USD thresholds for `2%`, `5%`, and `10%` maximum acceptable round-trip loss.

#### Scenario: Oversized buy exceeds safe threshold
- **WHEN** a user simulates a `$5,000` buy that incurs `16%` round-trip loss while the pool supports `$1,200` at `5%` round-trip loss
- **THEN** the system highlights that the requested buy exceeds the `5%` tolerance and displays `$1,200` as the recommended `Max Safe Buy`

#### Scenario: Unsellable token has zero Max Safe Buy
- **WHEN** a token fails sell-back routing at every curve point
- **THEN** the system reports `$0` for `Max Safe Buy` across all tolerances

### Requirement: Optional Connected-Wallet Combined-Bag Impact
When a user's Solana wallet address is provided alongside a token mint and new buy size, the system SHALL query the wallet's existing balance of that mint and compute the combined exit footprint (`Existing Bag + New Buy`) and `Max Safe Additional Buy`.

#### Scenario: Wallet already holds the target token
- **WHEN** a connected wallet holding `$2,000` of a token simulates buying an additional `$3,000`
- **THEN** the system quotes the sell-back leg for the combined `$5,000` token position and reports both standalone and combined round-trip impact plus `Max Safe Additional Buy`

#### Scenario: Wallet holds zero of the target token or is disconnected
- **WHEN** no wallet is connected or the connected wallet holds `0` of the target mint
- **THEN** the system omits combined-bag adjustments and reports the standalone pre-trade simulation without error
