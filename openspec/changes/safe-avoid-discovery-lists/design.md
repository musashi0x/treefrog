# Design

## Context

The landing page already fetches `/api/tokens/discovery?kind=trending|new` (CoinGecko, ~20 pools, demo fallback with no keys) and renders a card grid with no verdict. The full Guard report (`generateTokenGuardReport`) runs a 5-point round-trip curve, drain radar, OHLCV and token info per mint, which is too heavy to run for 20 pools on page load. All building blocks for a lighter scan already exist: `quoteRoundTrip` (Jupiter, distinguishes `degradedError` transport failures from definitive `unsellable`), `fetchTokenInfo` (security, Redis-cached), `assessPoolDrain` (Redis-cached), `computeRoundTripQuotePoint` and `classifyTrapVerdict` in `exit-math.ts`, plus `RedisCache.withSingleFlight`.

## Goals / Non-Goals

**Goals:**
- One round-trip quote per mint per snapped size, shared across users via Redis.
- Identical verdict semantics to the full report (reuse `classifyTrapVerdict`).
- Never mark a token safe when the scan did not actually complete.
- Deterministic, fully populated demo.

**Non-Goals:**
- Max Safe Buy thresholds, stress tests, or combined-bag checks in the list.
- Background cron warming, streaming responses, or pagination beyond CoinGecko's first page.
- Telegram / MCP integration (the safe-list endpoint just makes it possible).

## Decisions

1. **`src/lib/quick-verdict.ts`** exports `snapScanSize(usd)`, `computeQuickVerdict({ mint, sizeUsd, pool? })` and `groupQuickVerdicts(entries)`.
   - Live path: in parallel `fetchTokenSpotPrices([SOL_MINT])` (SOL leg price), `fetchTokenInfo(mint)`, `quoteRoundTrip({ mint, buyUsd, solPriceUsd })`, and `assessPoolDrain(pool)` when a discovery pool is supplied (otherwise `fetchTokenPools(mint)[0]`). Drain/security failures degrade silently (absent flags), matching the full report.
   - If the round-trip has `degradedError` → `UNVERIFIED` with that reason (no cache). Otherwise build a `RoundTripQuotePoint` exactly like `token-report.ts` (sell available = `sellRouteFound && !unsellable`) and call `classifyTrapVerdict`.
   - Cache: `withSingleFlight` key `guard:quick:v1:<mint>:<size>`, TTL 60s, `shouldCache` only for non-UNVERIFIED live results.
   - Alternative considered: reuse the full report with a single curve point — rejected; it drags OHLCV/metadata calls and its cache key includes the exact size.
2. **Demo path** (missing `COINGECKO_API_KEY` or `JUPITER_API_KEY`): derive from `getDemoTokenGuardReport(mint, size)` (verdict, quote, reasons). Unknown mint in demo → `UNVERIFIED` with reason `NO_DEMO_DATA`. `getDemoDiscoveryPools` is rebuilt from `GUARD_DEMO_TOKEN_PROFILES` + demo drain map so every demo pool has a profile: trending = LIQFROG, BONKCAT, FROGWIF, RUGPEPE, GHOST; new = GHOST, DAMMDOG, RUGPEPE, FROGWIF, LIQFROG.
3. **Snapping**: nearest of `GUARD_BUY_SIZE_PRESETS` by absolute distance (ties → lower); non-finite/≤0 → `$1,000`.
4. **API routes**: `GET /api/guard/quick-verdict` validates with `isValidSolanaAddress` (400 `INVALID_MINT`), parses `size` (default 1000). `GET /api/guard/safe-list` reuses the discovery fetch logic (live or demo), runs `computeQuickVerdict` with concurrency 4 server-side and returns `groupQuickVerdicts` output.
5. **Grouping & sorting** (`groupQuickVerdicts`, shared by API and UI): safe = SAFE sorted by `roundTripLossPct` asc; caution = CAUTION sorted asc; avoid = HIGH_RISK + TRAP_UNSELLABLE, TRAP first then cost desc; unverified keeps feed order.
6. **UI**: new `DiscoverySafetyBoard` client component receives `pools`, `sizeUsd`, `buildHref`. It holds a `Record<mint, QuickVerdictState>` (`scanning` | result), runs a client-side queue with concurrency 4 using `fetch('/api/guard/quick-verdict')`, aborts on pools/size change, and renders the four groups (Caution collapsed via `<details>`). Pools still scanning render in a "Scanning…" strip at the top. `LandingClient` replaces the grid body with the board and passes `snapScanSize(effectiveBuyUsd)`; rows link with the exact `effectiveBuyUsd`. Existing `data-testid="discovery-pool-<mint>"` is preserved on rows.

## Risks / Trade-offs

- [Jupiter rate limits with 20 concurrent tabs] → concurrency 4 per client + 60s shared cache + single-flight; failures show as Unverified with retry rather than wrong verdicts.
- [Snapped size differs from the user's exact custom size] → the row label shows "at $X" so users know which size was judged; full report uses exact size.
- [Verdict drift between quick scan and full report at the same size] → same classifier and same quote construction; only the curve-derived extras differ.

## Migration Plan

Additive. No data migrations; new Redis key namespace `guard:quick:v1:*`. Rollback = revert landing section to the previous grid.

## Open Questions

None.
