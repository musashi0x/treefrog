# Treefrog Guard — Architecture & UX Overview

## Product Positioning

**Treefrog Guard** is a 100% token-first **Pre-Trade Liquidity & Max Safe Buy Guard for Solana**. Traders paste any Solana token mint (or pick a live CoinGecko `Trending` / `New Pools` token) and target USD buy size to inspect real round-trip execution cost, honeypot/unsellable trap risk, `Max Safe Buy` thresholds, and LP drain resilience **before** committing capital.

Wallet connection is strictly optional and scoped to two pre-trade actions:
1. Checking combined-bag exit impact (`Existing Bag + New Buy`) via Helius when the wallet already holds the mint.
2. Signing non-custodial Safe-Sized Buy or Smart Split Entry (`1x` / `4x` / `10x`) transactions via Jupiter Swap V2.

## Canonical Terminology

- **Round-Trip Cost**: Total USD and % lost executing `Buy -> Immediate Sell` at the target size.
- **Entry Impact**: Price impact on the `USDC -> Token` (or `SOL -> Token`) buy leg.
- **Exit Impact**: Price impact on the chained `Token -> USDC` (or `Token -> SOL`) sell-back leg.
- **Max Safe Buy**: Maximum USD buy size staying within `2%`, `5%`, or `10%` round-trip cost.
- **Trap Verdict**: `SAFE`, `CAUTION`, `HIGH_RISK`, or `TRAP_UNSELLABLE`.
- **LP Drain Stress Test**: Interactive AMM simulation of `0%`–`90%` pool reserve removal (`25%`, `50%`, `75%` presets + continuous slider).
- **Holder Dump Pressure**: Sell-first cohort simulation (`Top 1`, `Top 5`, `Top 10`, `In-Profit`) combining CoinGecko Onchain holder/trader data, a real Jupiter dump quote, and constant-product post-dump exit projection, with capped verdict escalation (`SAFE → CAUTION`, `CAUTION → HIGH_RISK`).

## System Architecture

```
Landing (/) ──► Token Guard Report (/token/[mint]?size=<usd>)
                    │
                    ▼
        POST /api/guard/report (30s Redis cache)
            ├── Jupiter Swap V2 (src/lib/jupiter.ts)
            │     └── Chained USDC -> Token -> USDC (SOL fallback) across 5 curve sizes
            ├── CoinGecko Onchain (src/lib/coingecko.ts)
            │     └── Token metadata, security info, Drain Radar LP events, 24h OHLCV
            ├── Helius RPC (src/lib/helius.ts, optional)
            │     └── Existing wallet balance for Combined-Bag Impact
            └── Pure Guard Math (src/lib/exit-math.ts)
                  └── Max Safe Buy interpolation, TrapVerdict, LP Drain Stress, Smart Split Entry

        GET /api/guard/dump-pressure?mint=<mint>&size=<usd> (lazy, 60s Redis cache)
            ├── CoinGecko Onchain (top_holders + top_traders, Analyst+ plan)
            ├── Jupiter Swap V2 (cohort dump sell quotes, concurrency 2)
            └── Pure Dump Math & Escalation (src/lib/dump-pressure-math.ts, src/lib/exit-math.ts)
                  └── Filtered cohorts, calibrated AMM post-dump exit, capped verdict step-up
```

## Key Modules

- `src/lib/types.ts` & `src/lib/copy.ts` — Shared Guard domain types and canonical pre-trade terminology.
- `src/lib/exit-math.ts` — Pure round-trip math, piecewise-linear `Max Safe Buy` interpolation (`2%` / `5%` / `10%`), `TrapVerdict` classification, AMM `LP Drain Stress Test`, `CombinedBagImpact`, and `SmartSplitEntryPlan`.
- `src/lib/demo-wallets.ts` — 4 deterministic demo scenarios (`Safe Liquid Entry`, `High Round-Trip Trap`, `Active LP Drain`, `Unsellable / Honeypot`).
- `src/lib/jupiter.ts` — Bounded-concurrency Jupiter Swap V2 client with `quoteTokenBuyFromUsd`, `quoteRoundTrip`, and `quoteRoundTripsBatch`.
- `src/lib/token-report.ts` — Orchestrates Jupiter, CoinGecko, Helius, and Redis caching into `TokenGuardReportResponse`.
- `src/lib/dump-pressure-math.ts` & `src/lib/dump-pressure.ts` — Client-safe sell-first cohort math and server orchestration for Holder Dump Pressure.
- `src/app/api/guard/dump-pressure/route.ts` — Lazy `GET /api/guard/dump-pressure` handler.
- `src/app/api/exit/swap-tx/route.ts` — Builds unsigned `USDC`/`SOL -> Token` Safe Buy & Split Entry transactions while rejecting `TRAP_UNSELLABLE` mints.
- `src/app/api/actions/guard/route.ts` & `src/app/actions.json/route.ts` — Solana Actions / Blinks "Safe Entry Check".
- `src/app/api/og/route.tsx` — Dynamic `1200x630` PNG Pre-Trade Safety card.
- `src/components/LandingClient.tsx`, `src/components/TokenReportClient.tsx`, `src/components/SmartSplitDrawer.tsx`, `src/components/ui/ExitCurveChart.tsx`, `src/components/ui/WhatIfExitSlider.tsx`, `src/components/ui/HolderDumpPressurePanel.tsx` — Token-first Treefrog Guard UI.
