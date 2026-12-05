# Proposal

## Why

Live mainnet (`G5DW...3R39`: `BB84`, `QI`, `PQC`, `STONK`, `QEPE`) and simulated demo-fallback (`14Xz...FJ35`: `FROGWIF`, `RUGPEPE`, `DAMMDOG`) browser audits revealed 7 UI/data bugs and 4 UX/accessibility gaps across the wallet dashboard, Smart Split drawer, Jupiter swap route diagram, Landing pool discovery, Token Mode exit report, and deterministic demo fallback fixtures. Resolving these issues before the CoinGecko Long Tail Hackathon submission (`2026-12-15`) eliminates contradictory status badges, overlapping labels, misleading parallel-route and decay copy, and demo simulation inconsistencies.

## What Changes

### Bug & Visual Glitch Fixes
- **Mutually exclusive `Simulated Demo` vs. `Live` freshness badge (`src/components/WowHeroCards.tsx`):** When `portfolio.dataSource === 'demo_fallback'` and `cacheHit === false`, suppress the redundant `Live` pill (displaying `Preset` / `Simulated` instead, or `Cached` when cached) so `Simulated Demo` and `Live` never contradict one another.
- **Non-overlapping `1x (100%)` interval row in `SmartSplitDrawer` (`src/components/SmartSplitDrawer.tsx`):** Add explicit flex gap, `shrink-0`, and concise wording (`Now (1 tx)` / `0m (Now)`) so `"Interval"` never collides with the clock icon and timing text on narrow 3-column strategy cards.
- **Parallel split stage grouping in `SwapRouteDiagram` (`src/components/ui/SwapRouteDiagram.tsx`):** Group Jupiter Swap V2 multi-venue split legs sharing the same `(inputMint, outputMint)` pair into a single split stage instead of flattening parallel allocations into sequential intermediate hops (e.g., `SOL -> [GoonFi V2 39% · Quantum 61%] -> USDC`), while updating the header count to accurately reflect stage and venue count.
- **Accurate Time-Risk copy for positive-drift high-volatility tokens (`src/lib/exit-math.ts`, `src/components/SmartSplitDrawer.tsx`, `src/components/TokenReportClient.tsx`):** When `adverseDriftPerHour <= 0` and `!isDrainedPool` (time risk is driven by variance rather than downward price drift or active LP drain), replace `"expected decay"` / `"decay > slippage"` with `"volatility risk"` / `"vol risk > slippage"` (or `"time risk > slippage"`).
- **Compact Landing pool card footers (`src/components/LandingClient.tsx`):** Format 6- and 7-figure pool reserves compactly (`$149.8k`, `$1.2M`) and apply `whitespace-nowrap` to the `Simulate $... →` CTA so 4-column CoinGecko discovery footers remain single-line.
- **Single-line address/badge wrapping & 3-tier haircut severity styling (`src/components/ui/Address.tsx`, `src/components/TokenExitTable.tsx`, `src/components/WowHeroCards.tsx`):**
  - Add `whitespace-nowrap` to truncated `Address` chips and table status badges (`High Impact`) so short mint hashes and badges never split onto 2 lines at `1280×800`.
  - Apply 3-tier severity styling on the `Real Exit Value` hero card (`< 5%` haircut keeps `gain`/green healthy styling, `5%–15%` uses `warn`/amber, and `>= 15%` uses `loss`/red) so `Grade A` healthy portfolios with minor slippage no longer display alarming red card borders.
- **Demo-fallback & 1x quote consistency (`src/lib/demo-wallets.ts`, `src/components/LandingClient.tsx`, `src/components/SmartSplitDrawer.tsx`):**
  - Scale demo AMM price impact and smart-split proceeds dynamically by `positionUsd` (`k = x * y` anchored depth) in `getDemoTokenExitReport` and `getDemoSmartSplitFallback` rather than returning a static `-77.4%` across `$1k / $5k / $25k`.
  - Reconcile `recentRemoveCount` and `recentRemoveTotalUsd` with `events.filter(e => e.type === 'remove')` in demo Drain Radar fixtures (`RUGPEPE`, `GHOST`).
  - Surface a subtle `Simulated Demo` badge alongside `Powered by CoinGecko Onchain` when `/api/tokens/discovery` serves `dataSource: 'demo_fallback'`.
  - Reconcile `1x` quote USD rounding between `SmartSplitDrawer` strategy cards and `SwapRouteDiagram` (e.g., demo `FROGWIF` `$1,853.20` vs. `$1,850` and `DAMMDOG` `$919.60` vs. `$920`).

### UX & Accessibility Improvements
- **Clear loading/transition states (`src/components/LandingClient.tsx`, `src/components/TokenReportClient.tsx`):** Show visible loading/dimmed transition feedback when toggling `Trending Pools` ↔ `New Pools` on Landing and when switching `$1k / $5k / $25k` or custom position sizes in Token Mode.
- **Align Verdict #1 urgency with table row CTAs (`src/components/TokenExitTable.tsx`):** For non-trapped tokens with actively draining (`isDrained`) or price-collapsing (`isPriceCollapsed`) pools, show `"Exit now recommended"` in `Liquidity Status` and elevate `Exit Now` styling cleanly alongside `Smart Split`.
- **Balanced CoinGecko Exit Risk grid (`src/components/TokenReportClient.tsx`, `src/components/ui/TokenTracePanel.tsx`):** Choose responsive column counts dynamically based on factor count (`lg:grid-cols-3` for `5–6` factors, `lg:grid-cols-4` for `4` or `7–8` factors) so 5-factor live responses never leave a single orphan card.
- **Accessible disclosure state (`src/components/WowHeroCards.tsx`):** Track open state and set `aria-expanded` on the `"How we calculated this"` `<details data-testid="calculation-details">` disclosure trigger.

## Capabilities

### New Capabilities
- `token-mode-discovery`: CoinGecko pool discovery cards, compact USD reserve formatting, `Simulated Demo` discovery badge, transition loading indicators for pool tabs and Token Mode position sizes, and balanced Exit Risk factor grids.

### Modified Capabilities
- `dashboard-wow-ux`: Mutually exclusive demo vs. live freshness indicators, 3-tier `Real Exit Value` severity thresholds, parallel split stage rendering in `SwapRouteDiagram`, single-line address/badge wrapping, Verdict-aligned `Exit Now` row urgency cues, and `aria-expanded` on the calculation details disclosure.
- `smart-split-exit`: Non-overlapping `1x` interval layout, drift-aware vs. volatility-driven Time-Risk verdict/badge phrasing, and USD parity between `1x` option cards and `SwapRouteDiagram`.
- `cache-and-demo-resilience`: Position-size-responsive constant-product AMM scaling in `getDemoTokenExitReport` / `getDemoSmartSplitFallback`, strict `recentRemoveCount` / `recentRemoveTotalUsd` vs. `events[]` consistency in demo Drain Radar fixtures, and Landing discovery `demo_fallback` signaling.

> Note: `openspec/specs/` currently contains only `.gitkeep` because the earlier completed changes (`exit-value-mvp` and `ux-redesign-english`) have not been archived yet. Archive those changes before archiving `audit-bugfixes-ux-polish` so `MODIFIED` deltas have synced base specs.

## Impact

- **Code:**
  - `src/components/WowHeroCards.tsx` (freshness badges, `formatCompactUsd`, 3-tier haircut styling, `aria-expanded` disclosure)
  - `src/components/SmartSplitDrawer.tsx` (`1x` interval spacing/label, volatility badge copy, `1x` quote reconciliation)
  - `src/components/ui/SwapRouteDiagram.tsx` (stage grouping by `(inputMint, outputMint)`)
  - `src/lib/exit-math.ts` (positive-drift volatility Time-Risk wording)
  - `src/components/LandingClient.tsx` (compact reserve display, `whitespace-nowrap` CTA, discovery loading state, `demo_fallback` badge)
  - `src/components/TokenReportClient.tsx` (size-switch loading feedback, balanced Exit Risk grid, volatility badge copy)
  - `src/components/TokenExitTable.tsx` & `src/components/ui/Address.tsx` (`whitespace-nowrap`, `Exit now recommended` alignment)
  - `src/components/ui/TokenTracePanel.tsx` (balanced Exit Risk factor grid)
  - `src/lib/demo-wallets.ts` (position-size AMM curve scaling for Token Mode, `RUGPEPE`/`GHOST` removal count parity, `1x` quote precision parity)
- **Tests:** Update and expand assertions in `src/components/WowHeroCards.test.tsx`, `src/components/SmartSplitDrawer.test.tsx`, `src/components/TokenExitTable.test.tsx`, `src/components/ui/VisualTracing.test.tsx`, `src/components/ui/Address.test.tsx`, `src/lib/exit-math.test.ts`, `src/app/wallet-routes.test.tsx`, plus targeted unit tests for `getDemoTokenExitReport` / demo Drain Radar consistency (`src/lib/demo-wallets.test.ts` or `src/app/api/token/exit-report/route.test.ts`).
- **APIs & Dependencies:** No breaking HTTP API schema changes (only `timeRisk.reason` text refinement and `demo_fallback` calculation scaling); zero new npm dependencies.
