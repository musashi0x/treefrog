# Tasks

## 1. Shared Contracts & Cache Helpers (`src/lib/redis.ts`, `src/lib/trace-utils.ts`)

- [x] 1.1 Export `isTokenDrained(poolOrToken)` from `src/lib/trace-utils.ts` returning `Boolean(target.isDrained || target.status === 'Liquidity Drained' || target.drainSeverity === 'CRITICAL')`.
- [x] 1.2 Extend `smartSplitKey(inputMint, rawBalance, variant?)` in `src/lib/redis.ts` with an optional 3rd `variant` parameter (backward-compatible when omitted).
- [x] 1.3 Fix `RedisCacheClient.del()` to evict `memoryFallback` entries, and fix `withSingleFlight` with `forceRefresh: true` so contended refreshers do not return stale cached data.

## 2. Core Exit Math & Valuation (`src/lib/exit-math.ts`, `src/lib/trace-utils.ts`, `src/lib/token-report.ts`)

- [x] 2.1 Clamp `computeLiquidityHaircutPct` to `[0, 100]` (and `trace-utils.ts` fallback), align `lossUsd` to 2-decimal rounded `paperValueUsd`/`realExitValueUsd`, and prevent unpriced or positive-spread tokens from erasing real portfolio losses in `aggregatePortfolioExitValue`.
- [x] 2.2 Fix `usdToRawBalance` to guard `NaN` decimals, scale to `BigInt` without 53-bit overflow on microcaps, and derive `uiBalance` from `rawBalance` for `token`/`smartSplit` parity.
- [x] 2.3 Fix `buildSmartSplitResponse` Time-Risk loop to use unrounded `sample.perChunkOutUsd`, and emit a trapped-specific reason instead of `"Exit now: single order already minimizes..."` when all 3 options are trapped.
- [x] 2.4 Fix `computeExitRiskAssessment` to enforce a `CRITICAL` floor when `trapped` is true and align `priceImpactPct >= 0.1`.
- [x] 2.5 Fix AMM reserve fallback in `computeAmmImpactCurvePoints` and `simulateWhatIfExit` to use single-side reserve (`reserve / 2`), and fix `computeOhlcvRiskParams` 24h span and gap-normalized volatility.
- [x] 2.6 Fix `simulateWhatIfExit` to mark trapped curve intervals as `isTrapped: true` (`$0`), extrapolate `sellPct < sorted[0].sellPct` from `(0%, 0)`, and interpolate proceeds ratios smoothly; fix `summarySentence` trailing `". ."`.

## 3. External API Clients & Demo Cache (`src/lib/jupiter.ts`, `src/lib/coingecko.ts`, `src/lib/helius.ts`, `src/lib/portfolio-scan.ts`, `src/lib/demo-wallets.ts`)

- [x] 3.1 Fix `normalizePriceImpact` in `src/lib/jupiter.ts` (empty-string shadowing, sign handling, Swap V2 percentage-point vs fraction normalization), add `degradedError` for `TIMEOUT`/`UPSTREAM_ERROR`/`RATE_LIMITED`, and attempt SOL fallback when USDC route is trapped.
- [x] 3.2 Fix `parseLiquidityEvents` numeric-string/missing timestamp handling, use net liquidity outflow in `assessPoolDrain`, make `TokenMetadataInfo.decimals` optional when omitted upstream (preserving `SOL_MINT` 9 decimals), and support `forceRefresh` in CoinGecko fetchers.
- [x] 3.3 Thread `forceRefresh` in `src/lib/portfolio-scan.ts`, reflect all Jupiter `degradedError` statuses in `scanTrace`, and preserve full `TokenPoolInfo` fields in `warmDemoWalletCache` (`src/lib/demo-wallets.ts`).
- [x] 3.4 Add bounded pagination (`<= 3` pages) in `fetchWalletFungibleTokens` (`src/lib/helius.ts`) when `items.length === 1000`.

## 4. API Routes & UI Presentation (`src/app/`, `src/components/`)

- [x] 4.1 Pass pool/drain/risk fingerprint to `smartSplitKey` in `src/app/api/exit/smart-split/route.ts`, add `try/catch` to `smart-split`, `drain-radar`, and `tokens/discovery` routes, and clean up unused `tokenAddress` param.
- [x] 4.2 Fix Solana Actions POST `amount` validation, confirmation message, and SOL fallback (`src/app/api/actions/exit/route.ts`).
- [x] 4.3 Guard Token Mode live swap execution against synthetic `rawBalance` (`TokenReportClient.tsx`, `SmartSplitDrawer.tsx`) and show Verdict/Trapped banner even when `timeRisk` is undefined.
- [x] 4.4 Fix `TokenTracePanel` `reserve_delta`/`Unknown` states, `OhlcvSparkline` microcap formatting & sorting, `ExitImpactCurveChart` proportional X-axis & compact USD, `DashboardClient` Drain Radar `AbortController`, `WowHeroCards`/`/api/og` sign & `-$0` formatting, `TokenExitTable` `<5%` color & mobile scroll target, and unify `isTokenDrained`.

## 5. Verification

- [x] 5.1 Add/update unit tests across `src/lib/*.test.ts`, `src/app/**/*.test.*`, and `src/components/**/*.test.*` covering every fixed bug.
- [x] 5.2 Run `bun test`, `./node_modules/.bin/tsc --noEmit`, and `./node_modules/.bin/eslint .` with zero errors.
