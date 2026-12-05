# Spec Delta

## ADDED Requirements

### Requirement: Position-size-responsive AMM scaling in Demo Token Mode
`getDemoTokenExitReport` and `getDemoSmartSplitFallback` SHALL scale price impact and expected swap outputs dynamically with `positionUsd / effectiveDepthUsd` along a deterministic constant-product AMM curve anchored to each demo token's pool depth, rather than returning a static price impact across `$1,000`, `$5,000`, and `$25,000` simulations.

#### Scenario: Demo Token Mode impact increases strictly across $1k, $5k, and $25k
- **WHEN** `getDemoTokenExitReport` is queried for `FROGWIF` at `$1,000`, `$5,000`, and `$25,000`
- **THEN** larger position sizes produce strictly higher `priceImpactPct` and strictly lower executable recovery % than smaller sizes, while matching the wallet preset baseline at its preset bag size

### Requirement: Internal count and event parity in Demo Drain Radar fixtures
Every preset pool entry in demo Drain Radar fallback (`buildDemoDrainMap`) MUST ensure `recentRemoveCount` equals `events.filter(e => e.type === 'remove').length` and `recentRemoveTotalUsd` equals the sum of those removal event amounts (for `liquidity_events`-based fixtures such as `RUGPEPE` and `GHOST`).

#### Scenario: Demo RUGPEPE and GHOST removal counts match their event timelines
- **WHEN** a user inspects Drain Radar for demo `RUGPEPE` or `GHOST`
- **THEN** the displayed `Recent Removals` count and USD total equal the exact count and sum of `"remove"` items shown in the liquidity event list

### Requirement: Demo Fallback signaling on Landing pool discovery
When `GET /api/tokens/discovery` serves deterministic demo fallback pools (`dataSource === 'demo_fallback'`), the Landing discovery header SHALL display a visible `Simulated Demo` indicator alongside `Powered by CoinGecko Onchain`.

#### Scenario: Landing discovery shows Simulated Demo badge during offline/fallback mode
- **WHEN** `LandingClient` receives a discovery response with `dataSource === 'demo_fallback'`
- **THEN** a `Simulated Demo` badge renders next to the CoinGecko attribution badge; when live CoinGecko pools are returned (`dataSource === 'live'`), no `Simulated Demo` badge appears
