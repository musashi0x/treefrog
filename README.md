# Treefrog Guard

**Pre-Trade Liquidity & Max Safe Buy Guard for Solana.**

Before you ape into a Solana token, Treefrog Guard simulates a true chained round-trip swap (`USDC -> Token -> USDC`, with automatic `SOL` leg fallback) via Jupiter Swap V2, computes your exact **Round-Trip Cost** (`Entry Impact` + `Exit Impact`), derives **Max Safe Buy** thresholds (`2%`, `5%`, `10%`), runs an interactive **0%–90% LP Drain Stress Test**, and layers live **CoinGecko Onchain Drain Radar** + token security signals.

## Key Features

- **Chained Round-Trip Pre-Trade Guard**: Quotes `USDC -> Token` to capture real buy impact and immediately quotes selling that exact token output back to `USDC` (or `SOL` fallback). Flags unsellable / honeypot tokens (`TRAP_UNSELLABLE`) when sell-back routing fails or exceeds `95%` impact.
- **Max Safe Buy Thresholds**: Evaluates a 5-point round-trip curve and interpolates maximum safe USD buy sizes for `2%`, `5%`, and `10%` round-trip loss tolerances.
- **Interactive LP Drain Stress Test**: Simulates `0%`–`90%` primary pool reserve drops (`25%`, `50%`, `75%` quick presets + continuous slider) to show post-drain exit proceeds and trap risk before entry.
- **Holder Dump Pressure**: Uses CoinGecko Onchain `top_holders` and `top_traders` (requires a CoinGecko Analyst plan or above; degrades gracefully otherwise) plus a real Jupiter sell quote and constant-product post-dump projection to estimate how much of your exit survives if `Top 1`, `Top 5`, `Top 10`, or `In-Profit` cohorts sell first, with capped verdict escalation (`SAFE → CAUTION`, `CAUTION → HIGH_RISK`) and a step-by-step calculation walkthrough.
- **Live Drain Radar & Token Security**: Surfaces CoinGecko Onchain recent LP removals, reserve drop delta, pool age, 24h OHLCV sparkline, buy/sell ratio, GT score, top-10 holder concentration, and mint/freeze authority flags.
- **Optional Connected-Wallet Combined-Bag Check**: When a Solana wallet is connected, queries existing holdings via Helius to compute combined exit footprint (`Existing Bag + New Buy`) and `Max Safe Additional Buy`.
- **Safe-Sized Buy & Smart Split Entry**: Non-custodial Jupiter Swap V2 unsigned transaction builder (`Buy Safe Max`, `1x` / `4x` / `10x` entry tranches, `USDC` / `SOL` input selector) that blocks execution on `TRAP_UNSELLABLE` mints.
- **Solana Actions / Blinks & Dynamic Pre-Trade OG Cards**: Shareable Safe Entry Check Blinks (`/actions.json`, `/api/actions/guard`) and `1200x630` PNG OG cards (`/api/og?mint=<mint>&size=<usd>`).
- **4 Curated Demo Scenarios**: `Safe Liquid Entry`, `High Round-Trip Trap`, `Active LP Drain`, and `Unsellable / Honeypot` work deterministically even without upstream API keys.

## Quick Start

```bash
bun install
cp .env.example .env
bun run dev
```

Open [http://localhost:3000](http://localhost:3000) and enter any Solana token mint (or pick a curated demo scenario or live CoinGecko discovery pool).

## Scripts

| Command | Description |
| --- | --- |
| `bun run dev` | Start Next.js development server (`next dev --webpack`) |
| `bun run build` | Production build (`next build --webpack`) |
| `bun run typecheck` | TypeScript typecheck (`bunx tsc --noEmit`) |
| `bun run lint` | Run ESLint across the repo |
| `bun test` | Run unit, route, and component tests |

## API Endpoints

- `POST /api/guard/report` (alias: `POST /api/token/exit-report`) — Full `TokenGuardReportResponse` with 5-point round-trip curve, `Max Safe Buy`, Drain Radar, LP Drain Stress Test, Smart Split Entry plan, and optional connected-wallet combined-bag impact (Redis 30s cache).
- `GET /api/guard/dump-pressure?mint=<mint>&size=<usd>` — Lazy Holder Dump Pressure endpoint returning sell-first cohort scenarios (`Top 1`, `Top 5`, `Top 10`, `In-Profit`), filtered holder list, and capped escalation outcome (Redis 60s cache; supports `refresh=1`; requires CoinGecko Analyst+ plan for live tokens, degrading cleanly to `PLAN_UNAVAILABLE` otherwise). Example demo call: `/api/guard/dump-pressure?mint=BzQQPVM9coDxuagwGh9zEnvg1hkvhcJzTPLeAqnZQyqb&size=2500`.
- `POST /api/exit/swap-tx` — Builds unsigned Jupiter Swap V2 `USDC`/`SOL -> Token` Safe Buy & Split Entry transactions; rejects `TRAP_UNSELLABLE` mints with HTTP `422`.
- `GET /api/tokens/discovery` — Live CoinGecko Solana `Trending` and `New Pools` feed.
- `GET /api/pools/[poolAddress]/drain-radar` — Live CoinGecko Onchain LP drain & OHLCV analysis.
- `GET /actions.json` & `GET|POST /api/actions/guard` — Solana Actions / Blinks Safe Entry Check metadata and transaction builder.
- `GET /api/og?mint=<mint>&size=<usd>` — Dynamic `1200x630` Treefrog Guard Pre-Trade Safety PNG card.

## Architecture

See [treefrog_guard_architecture.md](./treefrog_guard_architecture.md) for the full system architecture and data-flow overview.
