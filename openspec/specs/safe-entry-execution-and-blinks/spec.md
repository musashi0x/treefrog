# safe-entry-execution-and-blinks Specification

## Purpose

Enables traders to act directly on Treefrog Guard's sizing recommendation via non-custodial Safe-Sized Buy and Smart Split Entry transactions on Solana, shareable Solana Action Blinks, and dynamic Pre-Trade Safety OG cards.

## Requirements

### Requirement: Non-Custodial Safe-Sized Buy and Smart Split Entry Execution
The system SHALL build unsigned Jupiter Swap V2 `VersionedTransaction` payloads to buy the target token from `USDC` (or `SOL`), supporting both a single `Safe-Sized Buy` (pre-filled at `Max Safe Buy` or the user's chosen size) and `Smart Split Entry` (`1x`, `4x`, `10x` tranches with recommended wait intervals derived from pool 24h volume).

#### Scenario: Executing a Safe-Sized Buy
- **WHEN** a connected user clicks `Buy Safe Max` in the execution sheet for a safe/caution token
- **THEN** the system requests an unsigned `USDC -> Token` (or `SOL -> Token`) swap transaction for the `Max Safe Buy` amount, shows a pre-sign summary, and submits via the user's non-custodial wallet adapter

#### Scenario: Blocking execution on unsellable traps
- **WHEN** a token has a `TRAP_UNSELLABLE` verdict
- **THEN** the system disables one-click Safe Buy actions and displays an explicit warning explaining that no viable exit route exists

### Requirement: Solana Actions / Blinks "Safe Entry Check"
The system SHALL expose Solana Actions-compliant metadata (`GET /actions.json`, `GET /api/actions/guard`) and transaction construction (`POST /api/actions/guard`) for any token mint and target USD size, allowing users on X or Blink clients to inspect round-trip cost and execute a capped Safe Buy or Split Entry tranche.

#### Scenario: Rendering a Safe Entry Blink for a viable token
- **WHEN** a Blink client requests `GET /api/actions/guard?mint=<mint>&size=<usd>` for a token with a viable round-trip route
- **THEN** the system returns an Action card showing the Pre-Trade OG icon, `Round-Trip Cost`, `Max Safe Buy`, and action buttons for `Buy Safe Max` and `Split Entry (4x)`

#### Scenario: Rendering a Safe Entry Blink for an unsellable trap
- **WHEN** a Blink client requests `GET /api/actions/guard?mint=<mint>&size=<usd>` for a token with a `TRAP_UNSELLABLE` verdict
- **THEN** the system returns a disabled Action card warning that the token is unsellable / trapped with `$0` executable exit

### Requirement: Dynamic Pre-Trade Safety OG Card
The system SHALL generate a `1200x630` PNG Open Graph image at `GET /api/og?mint=<mint>&size=<usd>` displaying the token symbol, target buy size, `Round-Trip Cost`, `Max Safe Buy`, `Trap Verdict`, and Drain Radar status.

#### Scenario: Sharing a token guard report link
- **WHEN** a user shares `/token/<mint>?size=<usd>` on X or Discord
- **THEN** the page metadata resolves `og:image` and `twitter:image` to `/api/og?mint=<mint>&size=<usd>` and renders a valid PNG card with Treefrog Guard branding
