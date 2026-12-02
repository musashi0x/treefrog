# Proposal

## Why

Solana wallets and portfolio trackers display "Paper Value" (`Balance × Spot Price`), hiding how thinly traded long-tail tokens collapse under price impact, pool liquidity drains, or missing swap routes when a holder actually tries to exit. Exit Value solves this for the 2-week Solana x CoinGecko hackathon MVP (submission deadline `2026-12-15`) by comparing **Paper Value** (`Trên giấy`) against executable **Real Exit Value** (`Bán được thật`) in under 3 seconds, surfacing recent liquidity removals, and simulating non-custodial Smart Split exits.

## What Changes

- Introduce a greenfield Next.js (App Router) + TypeScript application managed with `bun`/`bunx` that measures executable portfolio exit value for any Solana wallet address in read-only mode or via connected non-custodial wallets (Phantom, Solflare).
- Standardize four Next.js Route Handlers reconciling Section 1.2 and Section 1.5 of the architecture document:
  1. `POST /api/portfolio/exit-value` (`src/app/api/portfolio/exit-value/route.ts`)
  2. `GET /api/pools/[poolAddress]/drain-radar` (`src/app/api/pools/[poolAddress]/drain-radar/route.ts`, reconciling Section 1.5's `drain/route.ts` path)
  3. `POST /api/exit/smart-split` (`src/app/api/exit/smart-split/route.ts`)
  4. `POST /api/exit/swap-tx` (`src/app/api/exit/swap-tx/route.ts`)
- Integrate Helius DAS (`getAssetsByOwner`), CoinGecko Onchain API (batched spot prices, token pools, and `liquidity_events`), Jupiter Swap V2 API (quotes and unsigned swap transactions), and Upstash Redis caching/coalescing.
- Deliver a 4-tier "Khoảnh khắc Wow" dashboard with 3 warm-cached Demo Wallets (`"Heavy Meme Bag"`, `"Drained Liquidity Pool"`, `"Long-Tail Portfolio"`) and Vietnamese core UX terminology (`Trên giấy`, `Bán được thật`, `Hao hụt thanh khoản`, `Rút thanh khoản gần đây`, `Kẹt thanh khoản`).

### Scope, Non-Goals, and Key Assumptions

- **Scope (2-Week Hackathon MVP, Deadline `2026-12-15`):**
  - Read-only wallet exit valuation capped at 25 fungible SPL and Token-2022 tokens per scan, excluding NFTs (`decimals === 0`).
  - Pool drain detection for PumpSwap and Meteora DAMM v2 via CoinGecko `liquidity_events` with a `reserve_in_usd` delta fallback heuristic for other DEX pools.
  - Smart Split simulator (`1x` 100%, `4x` 25%, `10x` 10%) and non-custodial step-by-step transaction signing via Solana Wallet Adapter.
  - Upstash Redis caching and single-flight request coalescing for sub-3s live demo latency and rate-limit protection.
- **Non-Goals:**
  - No custodial private-key storage, backend signing, or automated scheduled/DCA execution bots (client-guided signing only).
  - No persistent historical analytics database (PostgreSQL/ClickHouse/time-series store); Redis serves purely as an ephemeral TTL cache.
  - No NFT floor-price valuation or cNFT appraisal (`decimals === 0` assets are excluded).
- **Key Assumptions:**
  - Runtime, package management, script execution, and tests MUST use `bun`/`bunx` (never `npm`/`npx`) and TypeScript across all application modules and route handlers.
  - Route reconciliation: Section 1.5's `pools/[poolAddress]/drain/route.ts` is unified into `src/app/api/pools/[poolAddress]/drain-radar/route.ts` (`GET /api/pools/[poolAddress]/drain-radar`), and `POST /api/exit/swap-tx` (`src/app/api/exit/swap-tx/route.ts`) is explicitly included in the `src/` tree to match Section 1.2 and Section 1.1's non-custodial transaction requirement.
  - External API credentials (`HELIUS_API_KEY`, `COINGECKO_API_KEY`, `JUPITER_API_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`) are configured via environment variables, with graceful degradation if Redis is temporarily unreachable.

## Capabilities

### New Capabilities
- `portfolio-exit-valuation`: Helius DAS token discovery (SPL & Token-2022, excluding `decimals === 0` NFTs, capped at 25 tokens), CoinGecko batched spot pricing (`<= 30` tokens), Jupiter Swap V2 exit quoting, `USDC`/`SOL` valuation rules, `NO_ROUTE` / `priceImpactPct > 0.95` illiquid trapping (`$0` Real Exit Value), and portfolio `Liquidity Haircut (%)` calculation.
- `drain-radar`: Pool-level liquidity drain detection via CoinGecko `liquidity_events` for PumpSwap and Meteora DAMM v2 pools, plus `reserve_in_usd` delta fallback heuristics for other Solana DEXes, powering `GET /api/pools/[poolAddress]/drain-radar`.
- `smart-split-exit`: Smart Split simulation across 1x (100%), 4x (25%), and 10x (10%) exit tranches with recommended execution intervals (clamped to `[5, 60]` minutes, `Volume_24h <= 0 -> 60`), USD savings estimation, and non-custodial unsigned transaction generation via `POST /api/exit/swap-tx` for Phantom/Solflare client signing.
- `cache-and-demo-resilience`: Upstash Redis TTL caching (`60s` Spot & Pools, `120s` Liquidity Events, `30s` Portfolio Scan), single-flight request coalescing locks, graceful cache-bypass fallback, and pre-warmed cache readiness for the 3 Demo Wallets (`"Heavy Meme Bag"`, `"Drained Liquidity Pool"`, `"Long-Tail Portfolio"`).
- `dashboard-wow-ux`: 4-tier "Khoảnh khắc Wow" Next.js dashboard featuring instant address input & non-custodial Wallet Adapter connection, 3 Demo Wallet quick-select triggers, contrasting Paper vs. Real Exit Hero Cards with Haircut bar, Token Breakdown & Drain Radar table sorted by USD loss descending, Smart Split comparison drawer, required Vietnamese UX copy, and skeleton/empty/trapped/signing confirmation states.

### Modified Capabilities

None (greenfield project; no existing capabilities in `openspec/specs/`).

## Impact

- **Application Code (`src/`):** Greenfield Next.js App Router codebase under `src/app/`, `src/lib/`, and `src/components/` built with TypeScript and `bun`.
- **HTTP APIs:** Introduces `POST /api/portfolio/exit-value`, `GET /api/pools/[poolAddress]/drain-radar`, `POST /api/exit/smart-split`, and `POST /api/exit/swap-tx`.
- **External Dependencies:** Helius DAS API, CoinGecko Onchain API, Jupiter Swap V2 API (`/order` / quote & swap endpoints), Upstash Redis (`@upstash/redis`), and Solana Wallet Adapter (`@solana/wallet-adapter-*`, Phantom, Solflare).
