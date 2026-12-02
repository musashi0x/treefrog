# Spec Delta

## Purpose

Protects external API rate limits and guarantees sub-3-second live demo reliability through Upstash Redis TTL caching, single-flight request coalescing, graceful degradation, and warm-cached Demo Wallets.

## ADDED Requirements

### Requirement: Upstash Redis Tiered TTL Caching
The system SHALL cache upstream responses in Upstash Redis using dataset-specific time-to-live values: `60s` for CoinGecko spot prices and token pools, `120s` for pool liquidity events and drain assessments, and `30s` for wallet portfolio exit scans.

#### Scenario: Cached portfolio scan returns within 30-second TTL
- **WHEN** `POST /api/portfolio/exit-value` is called for a wallet address scanned within the last 30 seconds
- **THEN** the system serves the cached valuation payload from Upstash Redis without re-querying Helius, CoinGecko, or Jupiter

#### Scenario: Spot prices, pools, and liquidity events honor distinct TTLs
- **WHEN** the backend stores spot prices, pool metadata, and liquidity events in Upstash Redis
- **THEN** spot price and pool entries expire after `60s` while liquidity event entries expire after `120s`

### Requirement: Single-Flight Request Coalescing and Locking
The system SHALL coordinate concurrent identical cache-miss requests using short-lived Upstash Redis locks so duplicate in-flight requests coalesce instead of multiplying upstream calls.

#### Scenario: Concurrent uncached requests for the same wallet coalesce
- **WHEN** multiple clients concurrently request `POST /api/portfolio/exit-value` for the same uncached wallet address
- **THEN** only one upstream pipeline execution acquires the coalescing lock while concurrent callers wait for and reuse the populated result

#### Scenario: Stale or crashed lock does not deadlock future scans
- **WHEN** an upstream execution holding a coalescing lock fails or times out
- **THEN** the lock expires via its short safety TTL or explicit release so subsequent requests proceed cleanly

### Requirement: Rate-Limit Mitigation and Graceful Redis Fallback
The system SHALL mitigate upstream `429 Too Many Requests` errors through caching, request coalescing, and bounded retries, and MUST degrade gracefully without crashing if Upstash Redis is unreachable.

#### Scenario: Redis outage falls back to direct upstream execution
- **WHEN** Upstash Redis returns a connection error or is unavailable during a scan or drain check
- **THEN** the system logs the cache bypass and executes the request directly against upstream APIs without returning HTTP `500`

#### Scenario: Upstream 429 rate limit degrades gracefully
- **WHEN** CoinGecko or Jupiter responds with HTTP `429 Too Many Requests`
- **THEN** the system bounds retries or surfaces a partial/degraded status for the affected token or pool instead of failing the entire portfolio response

### Requirement: Warm-Cached Demo Wallets Presets
The system SHALL provide three pre-configured Demo Wallets labeled `"Heavy Meme Bag"`, `"Drained Liquidity Pool"`, and `"Long-Tail Portfolio"` with warm-cache support for instant live-demo loading.

#### Scenario: Demo wallet warm-cache primes all three presets
- **WHEN** the demo cache-warming routine runs prior to or during a live session
- **THEN** Upstash Redis is populated with portfolio exit valuations, pool metadata, and drain-radar entries for `"Heavy Meme Bag"`, `"Drained Liquidity Pool"`, and `"Long-Tail Portfolio"`

#### Scenario: Selecting a warm-cached Demo Wallet returns immediately
- **WHEN** a user triggers a scan for any of `"Heavy Meme Bag"`, `"Drained Liquidity Pool"`, or `"Long-Tail Portfolio"` while warm-cached
- **THEN** `POST /api/portfolio/exit-value` serves the warm-cached result in under 3 seconds without upstream rate-limit risk
