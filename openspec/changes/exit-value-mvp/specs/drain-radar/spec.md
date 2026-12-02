# Spec Delta

## Purpose

Detects recent pool liquidity removals and sudden reserve drops across Solana DEX pools so users can distinguish active rug-pulls or drained pools from merely thin orderbooks before exiting.

## ADDED Requirements

### Requirement: Pool Drain Radar Endpoint
The system SHALL expose `GET /api/pools/[poolAddress]/drain-radar` accepting a Solana pool address (and optional DEX identifier) and returning the pool's drain status (`Liquidity Drained`, `Healthy`, or `Unknown`), detection method, and supporting liquidity evidence.

#### Scenario: Valid pool address returns drain assessment
- **WHEN** a client requests `GET /api/pools/[poolAddress]/drain-radar` for a valid Solana pool address
- **THEN** the endpoint returns HTTP `200` with `poolAddress`, `dex`, `status`, `detectionMethod`, current `reserveUsd`, and recent drain details

#### Scenario: Invalid pool address is rejected
- **WHEN** a client requests `GET /api/pools/[poolAddress]/drain-radar` with a malformed or missing pool address
- **THEN** the endpoint returns HTTP `400` with a validation error

### Requirement: PumpSwap and Meteora DAMM v2 Liquidity Events Detection
For PumpSwap and Meteora DAMM v2 pools, the system SHALL query CoinGecko Onchain `/pools/{pool_address}/liquidity_events` and evaluate recent `remove` events to detect active liquidity drains.

#### Scenario: Significant recent remove events trigger Liquidity Drained warning
- **WHEN** `/pools/{pool_address}/liquidity_events` for a PumpSwap or Meteora DAMM v2 pool contains significant recent `remove` events relative to remaining pool reserves
- **THEN** the system assigns status `Liquidity Drained`, sets `detectionMethod` to `liquidity_events`, and returns the recent `remove` event count and removed USD total

#### Scenario: Pool with no significant remove events is marked Healthy
- **WHEN** `/pools/{pool_address}/liquidity_events` for a PumpSwap or Meteora DAMM v2 pool returns recent activity without significant `remove` events
- **THEN** the system assigns status `Healthy` and reports `detectionMethod` as `liquidity_events`

### Requirement: Reserve Delta Fallback for Other Solana DEXs
For pools on Solana DEXs not supported by CoinGecko `liquidity_events` (including Raydium and Orca), the system SHALL evaluate negative `reserve_in_usd` deltas across cached or observed pool snapshots as a fallback drain heuristic.

#### Scenario: Large negative reserve_in_usd drop triggers Liquidity Drained warning
- **WHEN** a Raydium or Orca pool experiences a significant negative `reserve_in_usd` delta compared to its prior cached reserve snapshot
- **THEN** the system assigns status `Liquidity Drained`, sets `detectionMethod` to `reserve_delta`, and reports the observed reserve drop

#### Scenario: Stable reserve_in_usd on fallback DEX is marked Healthy
- **WHEN** a Raydium or Orca pool has a prior cached snapshot showing stable or growing `reserve_in_usd`
- **THEN** the system assigns status `Healthy` with `detectionMethod` set to `reserve_delta`

### Requirement: Unknown State on Missing Baseline or Upstream Failure
The system SHALL assign status `Unknown` rather than `Healthy` when neither `liquidity_events` nor a prior `reserve_in_usd` comparison baseline is available or when CoinGecko pool data is temporarily unavailable.

#### Scenario: First-seen fallback DEX pool without prior snapshot returns Unknown
- **WHEN** a pool on a non-`liquidity_events` DEX is queried for the first time with no prior `reserve_in_usd` baseline
- **THEN** the system records the current `reserve_in_usd` snapshot and returns status `Unknown` rather than falsely claiming `Healthy`

#### Scenario: CoinGecko upstream failure degrades to Unknown
- **WHEN** CoinGecko `/pools/{pool_address}/liquidity_events` or pool lookup fails or rate-limits with no cached entry
- **THEN** the endpoint returns status `Unknown` with degraded-mode metadata instead of failing the entire portfolio dashboard
