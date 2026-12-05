# Tasks

## 1. Shared Formatting, Time-Risk Copy, and Demo Data Consistency

- [x] 1.1 Update `buildSmartSplitResponse` in `src/lib/exit-math.ts` so `EXIT_NOW` recommendations with `adverseDriftPerHour <= 0 && !isDrainedPool` use `"volatility risk"` instead of `"expected decay"`, and verify with `bun test src/lib/exit-math.test.ts` covering both positive-drift high-volatility and negative-drift tokens.
- [x] 1.2 Add `formatCompactUsd` (`$149.8k`, `$1.2M` for amounts `>= $1,000`) and shared `getExitRiskGridColsClass` helper (`lg:grid-cols-3` for `3, 5, 6` factors; `lg:grid-cols-4` otherwise) in `src/lib/trace-utils.ts` (or `src/components/WowHeroCards.tsx`), and verify with `bun test src/lib/trace-utils.test.ts`.
- [x] 1.3 Update `getDemoSmartSplitFallback` and `getDemoTokenExitReport` in `src/lib/demo-wallets.ts` to scale non-trapped AMM price impact dynamically via constant-product pool depth (`D = baseUsd * (1 - impact1x) / impact1x`) when `positionUsd` differs from preset bag value, align `FROGWIF` / `DAMMDOG` 1x `outUsd` rounding, and verify monotonic impact (`$1,000 < $5,000 < $25,000`) in `bun test src/app/api/token/exit-report/route.test.ts` and `src/app/api/exit/smart-split/route.test.ts`.
- [x] 1.4 Reconcile `buildDemoDrainMap` in `src/lib/demo-wallets.ts` so `RUGPEPE` and `GHOST` `recentRemoveCount` and `recentRemoveTotalUsd` exactly match `events.filter(e => e.type === 'remove')`, and verify in `bun test src/app/api/pools/[poolAddress]/drain-radar/route.test.ts`.

## 2. Dashboard Hero, Badges, Address Wrapping, and Table Urgency

- [x] 2.1 In `src/components/WowHeroCards.tsx`, suppress the conflicting `Live` freshness pill when `portfolio.dataSource === 'demo_fallback'` (showing `Preset` when uncached or `Cached` when cached), apply 3-tier `Real Exit Value` severity classes (`< 5%` gain, `5%–15%` warn, `>= 15%` loss), and wire `aria-expanded` on the `<details data-testid="calculation-details">` summary trigger; verify via `bun test src/components/WowHeroCards.test.tsx`.
- [x] 2.2 Add `whitespace-nowrap` to `src/components/ui/Address.tsx` and table status badges (`High Impact`) in `src/components/TokenExitTable.tsx`, plus elevate `Exit Now` and `"Exit now recommended"` in `Liquidity Status` for non-trapped tokens with `isDrained` or `isPriceCollapsed`; verify via `bun test src/components/ui/Address.test.tsx` and `bun test src/components/TokenExitTable.test.tsx`.
- [x] 2.3 Update `SwapRouteDiagram` in `src/components/ui/SwapRouteDiagram.tsx` to group parallel split legs sharing `(inputMint, outputMint)` into single split stages with rounded `%` venue allocations and optional `displayOutUsd` override, while preserving intermediate token chips strictly between sequential hops; verify via `bun test src/components/ui/VisualTracing.test.tsx`.

## 3. Smart Split Drawer Polish

- [x] 3.1 Fix horizontal collision in `src/components/SmartSplitDrawer.tsx` inside the `1x (100%)` card `Interval` row (`gap-2`, `shrink-0`, `"Now (1 tx)"`), update the negative net-savings pill to show `(vol risk > slippage)` for non-negative drift non-drained tokens, and pass `simulation.options[0]?.totalExpectedOutUsd` to `SwapRouteDiagram` so card proceeds and diagram proceeds match; verify via `bun test src/components/SmartSplitDrawer.test.tsx`.

## 4. Landing Discovery and Token Mode Polish

- [x] 4.1 In `src/components/LandingClient.tsx`, format CoinGecko pool reserves with `formatCompactUsd`, add `whitespace-nowrap` to `Simulate $... →`, show a `Simulated Demo` badge alongside `Powered by CoinGecko Onchain` when `/api/tokens/discovery` returns `dataSource === 'demo_fallback'`, and display visible loading feedback when toggling `Trending Pools` ↔ `New Pools`; verify via `bun test src/app/wallet-routes.test.tsx`.
- [x] 4.2 In `src/components/TokenReportClient.tsx` and `src/components/ui/TokenTracePanel.tsx`, apply `getExitRiskGridColsClass(token.exitRisk.factors.length)` so 5-factor live CoinGecko breakdowns use 3 columns without orphan cards, add position-size transition dimming + `"Recalculating..."` status in `TokenReportClient`, and align negative net-savings badge wording with volatility vs. decay; verify via `bun test src/app/wallet-routes.test.tsx` and `bun test src/components/ui/VisualTracing.test.tsx`.

## 5. End-to-End Verification

- [x] 5.1 Run full static checks (`./node_modules/.bin/tsc --noEmit`, `./node_modules/.bin/eslint .`), full unit test suite (`bun test`), and production build (`./node_modules/.bin/next build --webpack`) and confirm zero errors or test failures.
- [x] 5.2 Verify visually in browser across both live mainnet (`G5DWbYaRv3JnhWNAWKH3JxHqxSg7gqy221saYTa93R39`, plus CoinGecko Trending/New Token Mode) and offline demo fallback (`14Xz...FJ35`, `FROGWIF`, `RUGPEPE`, `DAMMDOG`), confirming no badge conflicts, no `1x` interval overlaps, grouped split routes, single-line card footers/badges, balanced Exit Risk grids, and clean loading states.

## Workflow follow-up

- Archive `exit-value-mvp` and `ux-redesign-english` before archiving `audit-bugfixes-ux-polish` so `openspec/specs/` holds synced base capabilities.
