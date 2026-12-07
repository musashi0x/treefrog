# Design

## Context

Treefrog currently implements a Solana wallet portfolio "Paper vs. Real Exit Value" dashboard alongside a secondary Token Mode (`/token/[mint]`), live CoinGecko discovery feed (`/api/tokens/discovery`), Drain Radar (`/api/pools/[poolAddress]/drain-radar`), Jupiter Swap V2 quoting/tx building (`src/lib/jupiter.ts`), and Solana Actions/Blinks (`/api/actions/exit`). See `proposal.md` for why we are pivoting to **Treefrog Guard** before the `2026-12-15` Solana x CoinGecko hackathon deadline.

Key existing infrastructure we can reuse directly:
- `src/lib/coingecko.ts`: batched spot pricing, token metadata, token info (security/GT score/top10 holders/authorities), pool metadata, `liquidity_events` drain detection, 24h OHLCV candles, and `trending`/`new` Solana discovery pools.
- `src/lib/jupiter.ts`: `fetchJupiterOrderRaw`, `buildUnsignedSwapTx` (already accepts arbitrary `inputMint` + `outputMint`), bounded concurrency (`4`–`5`), and route hop parsing (`parseRoutePlan`).
- `src/lib/helius.ts`: `fetchWalletFungibleTokens` (repurposed to look up a connected wallet's existing balance for a single target mint).
- `src/lib/redis.ts`: Upstash Redis TTL cache and single-flight coalescing.

## Goals / Non-Goals

**Goals:**
- Deliver a sub-3-second **Pre-Trade Round-Trip & Max Safe Buy Guard** on `/token/[mint]` backed by real chained Jupiter Buy -> Sell quotes.
- Compute accurate `Max Safe Buy` thresholds (`2%`, `5%`, `10%` round-trip loss) and an interactive `0%`–`90%` AMM LP-drain stress test without extra upstream API round-trips when sliding.
- Pivot on-chain execution and Solana Blinks cleanly to **Safe-Sized Buy** and **Smart Split Entry** (`USDC`/`SOL` -> target token), with trap blocking.
- Completely remove the legacy wallet portfolio valuation mode so there is zero conceptual or UI overlap with competing "Exit Value" projects.

**Non-Goals:**
- Automated background/custodial TWAP bots or cron-executed trades (all signing remains non-custodial via Phantom/Solflare or Blink clients).
- Cross-chain support beyond Solana mainnet.
- Persistent database/user accounts (Upstash Redis remains the only cache layer).

## Decisions

### 1. Chained Buy -> Sell Round-Trip Quoting & Rate-Limit Budget
- **Decision**: For the target `buyUsd` (and 4–5 curve anchor points such as `$250`, `$1,000`, `$2,500`, `$10,000`, `$25,000` plus the user's `buyUsd` if distinct), run `USDC -> Token` buy quotes via Jupiter V2 (`amount = Math.round(usd * 1e6)`), then chain `Token -> USDC` sell quotes using each buy quote's `outAmount` (falling back to `SOL` leg if `USDC` has no route).
- **Rationale**: Chaining the exact `outAmount` of the buy quote into the sell quote captures both buy-side and sell-side AMM impact, aggregator fees, and Token-2022 transfer-fee / honeypot asymmetry.
- **Alternative considered**: Approximating round-trip loss as `2 × sellImpact`. Rejected because asymmetric pools, Token-2022 transfer taxes, and buy-only honeypots only show up in true chained Buy -> Sell quotes.
- **Latency/rate-limit control**: Use bounded concurrency (`4` in-flight) and cache the full `TokenGuardReport` in Redis (`TTL = 30s`) keyed by `guard:${mint}:${buyUsd}:${walletAddress ?? 'anon'}`. Keep curve sample count at 5 points (max 10 Jupiter calls per cache miss, ~600–900ms with concurrency 4).

### 2. Max Safe Buy Interpolation
- **Decision**: Derive `Max Safe Buy` for `2%`, `5%`, and `10%` round-trip loss by piecewise-linear interpolation over the sorted `(buyUsd, roundTripLossPct)` curve points (clamping to `$0` if the smallest point already fails/traps or exceeds the threshold, and marking `>= maxSampledUsd` when even the largest sampled bracket stays under threshold).
- **Rationale**: Requires zero extra Jupiter calls beyond the 5-point curve already needed for the chart, while giving traders an actionable dollar cap.

### 3. Interactive LP Drain Stress Test Math (Client-Side Instant)
- **Decision**: Compute the interactive `0%`–`90%` LP drain stress test purely client-side (using shared pure helpers in `src/lib/exit-math.ts`) from the primary pool's `reserveInUsd` and the baseline Jupiter round-trip impact. For a simulated drain fraction $d \in [0, 0.9]$, effective pool reserve scales to $R' = R \cdot (1 - d)$, and additional AMM exit impact scales with constant-product depth $\Delta p_{\text{stressed}} = \frac{\text{positionUsd}}{\text{positionUsd} + R' / 2}$ (bounded to `[baselineExitImpact, 1]`).
- **Rationale**: Instant 60fps slider response with zero API latency, while anchoring the baseline (`d = 0`) to live Jupiter quotes and live CoinGecko `reserveInUsd` + `liquidity_events`.

### 4. Connected-Wallet Combined-Bag Footprint
- **Decision**: Pass optional `walletAddress` to `POST /api/guard/report` (and `/api/token/exit-report` alias if kept briefly during refactor). When present, call Helius `fetchWalletFungibleTokens` (cached `30s`) and filter for `mint`. If `existingRawBalance > 0`, quote one additional sell-back leg for `existingRawBalance + buyOutAmount` to compute `combinedExitImpactPct`, `combinedRoundTripLossPct`, and `maxSafeAdditionalBuyUsd`.
- **Rationale**: Keeps Helius actively delivering real value in the stack without turning the app back into a portfolio valuation dashboard.

### 5. Safe-Sized Buy Execution & Solana Blinks Route
- **Decision**: Add `POST /api/guard/buy-tx` (or update `POST /api/exit/swap-tx` -> `POST /api/guard/swap-tx`) accepting `{ userPublicKey, targetMint, inputAsset: 'USDC' | 'SOL', amountRaw, slippageBps }` and calling `buildUnsignedSwapTx({ inputMint, outputMint: targetMint, ... })`. Expose Solana Actions at `/api/actions/guard` (wired in `/actions.json`) with `Buy Safe Max`, `Split Entry (4x)`, and disabled trap states when `verdict === 'TRAP_UNSELLABLE'`.
- **Rationale**: Cleanly separates entry execution from legacy exit-only naming while reusing 100% of the existing Jupiter `VersionedTransaction` and Solana Actions CORS/signing plumbing.

### 6. Removal of Legacy Wallet Valuation Mode
- **Decision**: Remove `src/app/wallet/[address]/`, `src/app/api/portfolio/exit-value/`, `src/components/DashboardClient.tsx`, `src/components/TokenExitTable.tsx`, and wallet-redirect logic in `src/app/page.tsx`. Retain only shared formatting/logo/chart primitives (moving any shared helpers like `formatUsd` out of `WowHeroCards.tsx` before deleting wallet-only components).
- **Rationale**: Eliminates dead code, keeps tests fast, and guarantees judges and users see a 100% focused **Treefrog Guard** product.

## Risks / Trade-offs

- **[Jupiter 429 rate limits on 5-point chained curves]** → Mitigation: Cap curve at 5 points (at most 10 Jupiter requests with concurrency 4), short-circuit the sell leg if the buy leg has no route, cache report in Redis for 30s, and provide deterministic demo fallbacks for all 4 curated demo scenarios when keys are missing or rate-limited.
- **[USDC vs. SOL liquidity asymmetry on fresh memecoins]** → Mitigation: Try `USDC -> Token -> USDC` first; if `USDC` buy or sell returns `NO_ROUTE`, automatically fall back to `SOL -> Token -> SOL` using CoinGecko's live `SOL` spot price so newly launched PumpSwap/Meteora pools still get accurate round-trip quotes.
- **[Test churn from removing wallet mode]** → Mitigation: Migrate shared helper imports (`formatUsd`, `formatTokenAmount`) into `src/lib/trace-utils.ts` before deleting wallet-only components, and replace wallet-only tests with comprehensive unit/route tests for round-trip math, Max Safe Buy, LP drain stress test, and Safe Entry Blinks.
