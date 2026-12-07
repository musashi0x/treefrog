# Tasks

## 1. Shared Types, Copy, and Pre-Trade Math Core

- [x] 1.1 Add Treefrog Guard domain types (`TokenGuardReportResponse`, `RoundTripQuotePoint`, `MaxSafeBuyThresholds`, `LpDrainStressScenario`, `CombinedBagImpact`, `TrapVerdict`, `GuardDemoScenario`) to `src/lib/types.ts` and update `src/lib/copy.ts` with canonical pre-trade terminology (`Round-Trip Cost`, `Entry Impact`, `Exit Impact`, `Max Safe Buy`, `Trap Verdict`, `LP Drain Stress Test`); verify with `bun run typecheck`
- [x] 1.2 Implement pure round-trip math, piecewise-linear `Max Safe Buy` interpolation (`2%`, `5%`, `10%`), `TrapVerdict` classification (`SAFE`, `CAUTION`, `HIGH_RISK`, `TRAP_UNSELLABLE`), and AMM `LP Drain Stress Test` (`0%`–`90%` reserve drop) helpers in `src/lib/exit-math.ts`, plus unit tests in `src/lib/exit-math.test.ts`; verify with `bun test src/lib/exit-math.test.ts`
- [x] 1.3 Replace wallet demo presets in `src/lib/demo-wallets.ts` with 4 curated Treefrog Guard token demo scenarios (`Safe Liquid Entry`, `High Round-Trip Trap`, `Active LP Drain`, `Unsellable / Honeypot`) and deterministic demo report builders; verify with `bun run typecheck`

## 2. Chained Jupiter Round-Trip Quoting & Token Guard Engine

- [x] 2.1 Add `quoteTokenBuyFromUsd` and `quoteRoundTrip` (chained `USDC -> Token -> USDC` with automatic `SOL` leg fallback and unsellable/honeypot short-circuiting) to `src/lib/jupiter.ts`, plus unit tests in `src/lib/jupiter.test.ts`; verify with `bun test src/lib/jupiter.test.ts`
- [x] 2.2 Upgrade `src/lib/token-report.ts` to generate full `TokenGuardReportResponse` payloads (5-point round-trip curve, `Max Safe Buy` thresholds, CoinGecko Drain Radar + token security signals, `SmartSplitEntry` 1x/4x/10x sizing, optional connected-wallet combined-bag check via Helius, and Redis 30s caching) and update `src/app/api/token/exit-report/route.ts` (plus `/api/guard/report` route if aliased) with route tests; verify with `bun test src/app/api/token/exit-report/route.test.ts`

## 3. Safe-Sized Buy Execution, Solana Blinks, and Pre-Trade OG Card

- [x] 3.1 Update `src/app/api/exit/swap-tx/route.ts` (or add `src/app/api/guard/buy-tx/route.ts`) to build unsigned Jupiter Swap V2 `USDC`/`SOL -> Token` Safe Buy and Split Entry transactions while rejecting `TRAP_UNSELLABLE` mints, with route tests; verify with `bun test src/app/api/exit/swap-tx`
- [x] 3.2 Pivot Solana Actions/Blinks (`src/app/actions.json/route.ts`, `src/app/api/actions/guard/route.ts`, `src/lib/solana-actions.ts`) to expose "Safe Entry Check" cards with `Buy Safe Max`, `Split Entry (4x)`, and disabled `TRAP_UNSELLABLE` warnings, plus unit/route tests; verify with `bun test src/app/api/actions`
- [x] 3.3 Update `src/app/api/og/route.tsx` and `src/app/opengraph-image.tsx` / `src/app/twitter-image.tsx` to render **Treefrog Guard** Pre-Trade Safety Report cards (symbol, target buy size, `Round-Trip Cost`, `Max Safe Buy`, `Trap Verdict`, Drain Radar status), and update `src/app/api/og/route.test.ts`; verify with `bun test src/app/api/og/route.test.ts`

## 4. Token-First Treefrog Guard UI & Removal of Wallet Valuation Mode

- [x] 4.1 Move shared formatting helpers (`formatUsd`, `formatTokenAmount`) out of `src/components/WowHeroCards.tsx` into `src/lib/trace-utils.ts` and remove legacy wallet portfolio valuation routes and components (`src/app/wallet/`, `src/app/api/portfolio/`, `src/components/DashboardClient.tsx`, `src/components/TokenExitTable.tsx`, `src/components/WowHeroCards.tsx`, and their wallet-only tests), removing `/?wallet=` redirect from `src/app/page.tsx`; verify with `bun run typecheck`
- [x] 4.2 Rebuild `src/components/LandingClient.tsx` and `src/app/layout.tsx` for **Treefrog Guard**: "Check Before You Ape" mint + buy-size preset search (`$500`, `$1,000`, `$5,000`, `$10,000`, custom), 4 curated demo scenario cards, and the live CoinGecko `Trending` / `New Pools` discovery feed linking to `/token/[mint]`; verify with `bun run typecheck`
- [x] 4.3 Upgrade `src/components/TokenReportClient.tsx`, `src/components/ui/ExitCurveChart.tsx`, and `src/components/ui/WhatIfExitSlider.tsx` to display the Round-Trip Cost hero (`Entry Impact` + `Exit Impact` + `Trap Verdict`), `Max Safe Buy` (`2%` / `5%` / `10%`) badges, interactive `0%`–`90%` **LP Drain Stress Test** (`25%` / `50%` / `75%` presets + slider), live Drain Radar + token security panel, and optional connected-wallet combined-bag card; verify with `bun test src/components`
- [x] 4.4 Pivot `src/components/SmartSplitDrawer.tsx` and `src/components/SmartSplitDrawer.test.tsx` to **Safe-Sized Buy & Smart Split Entry** (`Buy Safe Max`, `1x`, `4x`, `10x` entry tranches, `USDC`/`SOL` input selector, pre-sign confirmation, and trap-blocked state); verify with `bun test src/components/SmartSplitDrawer.test.tsx`

## 5. Final Integration, Documentation, and Quality Gates

- [x] 5.1 Update `package.json` metadata, `README.md`, and `exit_value_architecture_dashboard_ux_document.md` (or replace with `treefrog_guard_architecture.md`) to reflect **Treefrog Guard**; verify no stale "Paper Value" / "Real Exit Value" references remain in user-facing UI via `rg`
- [x] 5.2 Run full quality gates (`bun run typecheck`, `bun run lint`, `bun test`, and `bun run build`) and confirm zero errors across the entire project
