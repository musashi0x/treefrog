# Proposal

## Why

A full-codebase accuracy audit of `src/lib/`, `src/app/`, `src/components/`, and `scripts/` uncovered **37 concrete data, math, API-integration, caching, and UI presentation bugs** (7 High, 17 Medium, 13 Low). Left unfixed, these bugs can misclassify healthy swaps as trapped (`$0 Real Exit`), fabricate cash proceeds on trapped What-If intervals, erase real portfolio losses via unpriced/stale-spot tokens, return stale cache entries on `forceRefresh`, silently swap synthetic Token Mode balances or full wallet balances on malformed Action params, and display contradictory pool/impact/sign readouts.

## Summary Table by Severity

| Severity | Core Math & Data (`src/lib/`, `scripts/`) | API Routes & UI (`src/app/`, `src/components/`) | Total |
| :--- | :---: | :---: | :---: |
| **High** | 4 | 3 | **7** |
| **Medium** | 9 | 8 | **17** |
| **Low** | 8 | 5 | **13** |
| **Total** | **21** | **16** | **37** |

---

## What Changes

### 1. Core Math, Valuation & External API Clients (`src/lib/`)

#### High Severity
1. **Jupiter `normalizePriceImpact()` unit/sign mishandling & empty-string shadowing (`src/lib/jupiter.ts:177-191`)**
   - *Root cause:* Empty string `""` coerces to `Number("") === 0`, shadowing `data.priceImpact`; `Math.abs()` turns favorable price improvement into adverse impact; `Math.min(1, parsed)` clamps percentage-point `priceImpactPct` values `> 1` (e.g. `"-1.2"` or `"-15.3"` from Swap V2 `/order`) to `1.0` (100%), falsely trapping liquid tokens.
   - *Fix:* Ignore empty/whitespace strings, treat favorable positive Swap V2 price improvement as `0` adverse impact, and normalize percentage-point vs fractional values cleanly.
2. **Jupiter 401/5xx/timeout errors silently misclassified as `ILLIQUID_TRAPPED` and cached (`src/lib/jupiter.ts:428-461`, `src/lib/portfolio-scan.ts:283-291`)**
   - *Root cause:* Only `RATE_LIMITED` sets `degradedRateLimit: true`; `TIMEOUT` and `UPSTREAM_ERROR` return `{ routeFound: false, trapped: true, outUsd: 0, priceImpactPct: 1 }` with `status: 'ok'`, caching bogus `$0` portfolios for 30s.
   - *Fix:* Add `degradedError?: 'RATE_LIMITED' | 'TIMEOUT' | 'UPSTREAM_ERROR'` on `JupiterOrderQuoteResult` and mark the `Exit Quotes` scan stage `'degraded'` on any upstream error.
3. **`simulateWhatIfExit()` fake cash on trapped intervals & flatline for `sellPct < 10%` (`src/lib/trace-utils.ts:626-675`)**
   - *Root cause:* Clamping interpolated impact to `0.95` on trapped segments (`75%–100%`) returns `isTrapped: false` with 5% fake cash; `sellPct < sorted[0].sellPct` flatlines at the 10% point; exact hits use `expectedOutUsd` while neighbors switch to `chunkPaperUsd * (1 - impactPct)`.
   - *Fix:* Return `isTrapped: true` (`$0`) when bracketing points are unavailable or interpolated impact `> 0.95`; anchor `(0%, 0)` for `sellPct < sorted[0].sellPct`; interpolate proceeds ratios smoothly.
4. **Negative `haircutPct` & unpriced/stale-spot tokens erasing real portfolio losses (`src/lib/exit-math.ts:99-111, 231-235, 481-498`, `src/lib/trace-utils.ts:226-231, 311-320`)**
   - *Root cause:* `computeLiquidityHaircutPct` is unclamped below `0`; `aggregatePortfolioExitValue` nets unpriced (`paper = $0, real = $500`) or positive-spread tokens against real trapped/slippage losses, and `trace-utils.ts` scales `trappedLossUsd` down to match.
   - *Fix:* Clamp `computeLiquidityHaircutPct` to `[0, 100]` (and clamp `trace-utils.ts` fallback), and compute `totalLossUsd` from per-token capped losses (excluding unpriced tokens' excess exit value from offsetting losses).

#### Medium Severity
5. **`usdToRawBalance()` `NaN` crash, 53-bit microcap overflow & low-decimal drift (`src/lib/exit-math.ts:524-552`, `src/lib/token-report.ts:99-170`)** — Guard `!Number.isFinite(decimals)`, scale to `BigInt` via string arithmetic without `Number.MAX_SAFE_INTEGER` overflow, and derive `uiBalance` from `rawBalance` so `token` and `smartSplit` always match.
6. **`buildSmartSplitResponse()` Time-Risk uses 2-decimal-rounded `perChunkExpectedOutUsd` (`src/lib/exit-math.ts:847-897`)** — Use unrounded `sample.perChunkOutUsd` in the decay loop so `netExpectedOutUsd <= totalExpectedOutUsd` and zero decay never produces phantom time-risk cost.
7. **Trapped tokens with `hasTimeRisk` get `verdict: 'EXIT_NOW'` with misleading reason (`src/lib/exit-math.ts:935-961`)** — Emit a trapped-specific reason when all 3 options (`1x`, `4x`, `10x`) have `routeAvailable: false`.
8. **`parseLiquidityEvents()` treats numeric-string or missing timestamps as `nowMs` (`src/lib/coingecko.ts:500-517`)** — Parse numeric epoch strings before `Date.parse()` and skip events with unparseable/missing timestamps.
9. **`assessPoolDrain()` ignores `add` events on LP rebalances (`src/lib/coingecko.ts:683-706`)** — Require positive net outflow (`recentRemoveTotalUsd - recentAddTotalUsd > 0`) and evaluate drain thresholds against net outflow so LP rebalances that increase TVL are not false-flagged.
10. **`fetchTokenMetadata()` hardcodes `decimals: 6` fallback, breaking `SOL_MINT` (9) in Token Mode (`src/lib/coingecko.ts:1200-1203`, `src/lib/token-report.ts:91`)** — Make `TokenMetadataInfo.decimals` optional when upstream omits it so `token-report.ts` can apply `mint === SOL_MINT ? 9 : 6`.
11. **`warmDemoWalletCache()` poisons `exit:pools:v1:<mint>` with stripped pool records (`src/lib/demo-wallets.ts:1201-1212`)** — Preserve `poolCreatedAt`, `priceChange24hPct`, `txns24hBuys`, `txns24hSells`, and `fdvUsd` when warming `tokenPoolsKey`.
12. **`withSingleFlight` with `forceRefresh: true` can return stale cached data under lock contention (`src/lib/redis.ts:340-428`)** — When `forceRefresh: true`, skip polling stale cache entries under lock contention and execute a fresh fetch.
13. **`computeExitRiskAssessment()` rates trapped tokens `MEDIUM` (20/100) when CoinGecko data is missing + `0.1` boundary mismatch (`src/lib/exit-math.ts:403-444`)** — Enforce a minimum `CRITICAL` score floor (`65`) when `trapped` is true, and align `priceImpactPct >= 0.1`.

#### Low Severity
14. **AMM reserve fallback uses total TVL instead of single-side reserve (`reserve / 2`) (`src/lib/exit-math.ts:624-627`, `src/lib/trace-utils.ts:646-650`).**
15. **`computeOhlcvRiskParams()` off-by-1h span (`23h` vs `24h`) & unnormalized multi-hour gaps (`src/lib/exit-math.ts:730-759`).**
16. **SOL fallback skipped when USDC route is trapped (`>95%`), and `buildUnsignedSwapTx` returns `expectedOutUsd: 0` on SOL fallback if `solPriceUsd` is omitted (`src/lib/jupiter.ts:406-417, 519-568`).**
17. **4-decimal vs 2-decimal `lossUsd` rounding mismatch in `valuateTokenExit` (`src/lib/exit-math.ts:231, 259-260`).**
18. **`forceRefresh: true` does not bypass Redis cache for spot prices, pools, or token info (`src/lib/portfolio-scan.ts:118, 151-154`, `src/lib/coingecko.ts`).**
19. **`RedisCacheClient.del()` does not delete from `memoryFallback` (`src/lib/redis.ts:267-281`).**
20. **`summarySentence` trailing `". ."` when `totalLossUsd >= 1` but both `trappedLossUsd <= 1` and `slippageLossUsd <= 1` (`src/lib/trace-utils.ts:366-377`).**
21. **Helius DAS single-page limit (`page: 1, limit: 1000`) can miss fungible tokens behind >1,000 cNFTs/NFTs (`src/lib/helius.ts:181-182`).**

---

### 2. API Routes & UI Presentation (`src/app/`, `src/components/`)

#### High Severity
22. **Cache key omits pool/drain/risk inputs in `POST /api/exit/smart-split` (`src/app/api/exit/smart-split/route.ts:171-174`, `src/lib/redis.ts:46-48`)** — Extend `smartSplitKey(mint, rawBalance, variant?)` with a deterministic fingerprint of pool/drain/risk inputs.
23. **Malformed `amount` query param in Solana Actions POST silently swaps user's wallet balance (`src/app/api/actions/exit/route.ts:315-323, 372`)** — Return `400` on invalid `amount` and fix confirmation copy when `explicitAmount` is used.
24. **Token Mode (`TokenReportClient`) sends synthetic simulated `rawBalance` to live `SmartSplitDrawer` swaps (`src/components/TokenReportClient.tsx:910-916`, `src/components/SmartSplitDrawer.tsx:281-300`)** — Guard/reconcile against the connected wallet's actual balance before executing live swaps.

#### Medium Severity
25. **Solana Actions POST forces `outputMint: USDC_MINT`, breaking SOL-only routes (`src/app/api/actions/exit/route.ts:355-373`).**
26. **Missing `try/catch` in 3 API routes causing unhandled HTML 500s (`smart-split/route.ts`, `drain-radar/route.ts`, `tokens/discovery/route.ts`).**
27. **`TokenTracePanel` contradicts `reserve_delta`, prints `-$0` / `No LP drain`, and mislabels `Unknown` pools as `Pool Healthy` (`src/components/ui/TokenTracePanel.tsx`).**
28. **`OhlcvSparkline` collapses sub-`$0.000001` prices to `$0.000000` and assumes sorted candles (`src/components/ui/DrainRadarCharts.tsx`).**
29. **`ExitImpactCurveChart` distorts X-axis scale for non-uniform `[10, 25, 50, 75, 100]` (`src/components/ui/ExitCurveChart.tsx`).**
30. **Race condition in `DashboardClient` Drain Radar inspection (`src/components/DashboardClient.tsx:241-276`).**
31. **Token Mode hides Verdict & Trapped banner when `smartSplit.timeRisk` is undefined (`src/components/TokenReportClient.tsx:582-611`).**
32. **Math Receipt sign inversion and `-$0` formatting in `WowHeroCards` & `/api/og` (`src/components/WowHeroCards.tsx:950-954`, `src/app/api/og/route.tsx:471-473, 596-599`).**

#### Low Severity
33. **`TokenExitTable` duplicate ternary colors `<5%` impact amber instead of green (`src/components/TokenExitTable.tsx:879-885`).**
34. **Inconsistent `isDrained` predicate across `WowHeroCards`, `TokenExitTable`, and `/api/og` — unify via shared `isTokenDrained()` in `src/lib/trace-utils.ts`.**
35. **Mobile `onFocusToken` scroll target missing (`#token-row-${mint}` only on desktop `<tr>`).**
36. **Dead `tokenAddress` param in `drain-radar/route.ts` & `/api/og` download filename mismatch.**
37. **Minor metadata/formatting in `src/app/token/[mint]/page.tsx` and `ExitCurveChart.tsx` `formatCompactUsd`.**

## Impact

- **Code:** All modules in `src/lib/`, API routes in `src/app/api/**`, and dashboard/chart/drawer components in `src/components/`.
- **Tests:** Expanded unit test coverage across `src/lib/*.test.ts`, `src/app/**/*.test.*`, and `src/components/**/*.test.*`.
- **Dependencies:** Zero new npm dependencies; backward-compatible API response shapes.
