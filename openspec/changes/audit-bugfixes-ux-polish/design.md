# Design

## Context

This change addresses the 7 UI/data bugs and 4 UX/accessibility gaps documented in [proposal.md](./proposal.md) and formalized across four capability delta specs (`dashboard-wow-ux`, `smart-split-exit`, `cache-and-demo-resilience`, and `token-mode-discovery`). All issues were observed directly on live Solana mainnet wallets and deterministic demo fallback routes without changing external API endpoints or adding new npm dependencies.

## Goals / Non-Goals

**Goals:**
- Ensure every status badge, route diagram, Time-Risk explanation, and USD proceed value is internally consistent and truthful across both live mainnet data and demo fallback data.
- Prevent horizontal label collisions and awkward wrapping at desktop (`1280×800`) and mobile viewports.
- Provide clear transition feedback when switching CoinGecko discovery tabs or Token Mode position sizes.
- Preserve existing `data-testid` attributes, API contracts, and deterministic demo wallet baseline totals.

**Non-Goals:**
- Changing CoinGecko, Jupiter Swap V2, or Helius RPC endpoints or response schemas.
- Altering core exit math thresholds (`TRAPPED_PRICE_IMPACT_THRESHOLD = 0.95`), drain-radar detection logic, or Solana Blink transaction payloads.
- Archiving `exit-value-mvp` or `ux-redesign-english` in this change.

## Decisions

### 1. Parallel split stage grouping in `SwapRouteDiagram` (`src/components/ui/SwapRouteDiagram.tsx`)
**Decision:** Transform `hops: SwapRouteHop[]` into ordered `RouteStage[]` keyed by `${hop.inputMint}->${hop.outputMint}` (preserving first-seen stage order). Within each stage, accumulate venues (`dexLabel`, `ammKey`, `percent`), merging duplicate AMM/DEX keys only when `dexLabel` and `ammKey` both match (otherwise keeping separate allocation badges rounded to integer `%`, e.g. `Obsidian (47%) · BisonFi (7%) · Obsidian (45%)`).
- **Header count:** Show `${stages.length} hop${stages.length === 1 ? '' : 's'}` and append `· ${venueCount} venues` when any stage splits across multiple venues (`GoonFi V2 39% · Quantum 61%`).
- **Intermediate tokens:** Render `stage.outputSymbol` node arrows only between sequential stages (`idx < stages.length - 1`), never between parallel legs of the same stage.
- **Alternative considered:** Rendering only the top-weighted venue per hop. Rejected because losing secondary split allocations hides partial routing paths and reduces Solscan link transparency.

### 2. Mutually exclusive freshness pills & 3-tier haircut severity (`src/components/WowHeroCards.tsx`)
**Decision:**
- **Origin vs. Cache pill:** When `isSimulatedDemo` (`portfolio.dataSource === 'demo_fallback'`) is true, render `Simulated Demo` in the header and render `Cached` (if `cacheHit`) or `Preset` (neutral slate pill) in the freshness strip — never `Live`. Reserve `Live` solely for non-cached live mainnet scans.
- **3-tier `Real Exit Value` card severity:** Compute `severity: 'gain' | 'warn' | 'loss'` from `haircutPct`:
  - `loss`: `paperUsd > 0 && lossUsd > 0 && haircutPct >= 15` (red `border-loss/45 bg-loss/5`, `ShieldAlert`, `text-loss` haircut badge)
  - `warn`: `paperUsd > 0 && lossUsd > 0 && haircutPct >= 5 && haircutPct < 15` (amber `border-warn/45 bg-warn/5`, `AlertTriangle`, `text-warn` haircut badge)
  - `gain`: `haircutPct < 5` or `lossUsd === 0` (emerald `border-gain/45 bg-gain/5`, `CheckCircle2`)
  Existing tests in `WowHeroCards.test.tsx` test `66.9%` (`>= 15%` -> `border-loss`) and `0%` (`< 5%` -> `border-gain`), so both pass cleanly while healthy wallets like `-2.1%` stay emerald.
- **Accessible calculation disclosure:** Track `const [detailsOpen, setDetailsOpen] = useState(false)` synced via `<details open={detailsOpen} onToggle={(e) => setDetailsOpen(e.currentTarget.open)}>` and pass `aria-expanded={detailsOpen}` on the `<summary>`.

### 3. Volatility-driven Time-Risk phrasing (`src/lib/exit-math.ts`, `src/components/SmartSplitDrawer.tsx`, `src/components/TokenReportClient.tsx`)
**Decision:** In `buildSmartSplitResponse`, inspect `const isVolatilityDrivenOnly = adverseDriftPerHour <= 0 && !isDrainedPool;`.
- When `recommendedSplits === 1` and `bestRawSplit.timeRiskCostUsd > 0`:
  - If `isVolatilityDrivenOnly`: `"Don't split — exit now: volatility risk over <window> ($X) exceeds slippage saved ($Y)."`
  - Else (negative drift or active LP drain): keep `"Don't split — exit now: expected decay over <window> ($X) exceeds slippage saved ($Y)."`
- In `SmartSplitDrawer.tsx` and `TokenReportClient.tsx`, inspect `timeRisk` on the negative-net-savings pill (`netSavings < 0`): display `(vol risk > slippage)` when `(simulation.timeRisk?.hourlyDriftPct ?? 0) >= 0 && !simulation.timeRisk?.isDrainedPool`, otherwise `(decay > slippage)`.
- **Alternative considered:** Changing all copy globally to `"time risk"`. Rejected because negative-drift / LP-draining tokens genuinely suffer expected decay, whereas positive-drift tokens (`+295%/hr`) suffer variance-induced volatility risk.

### 4. `SmartSplitDrawer` interval row & `1x` quote reconciliation (`src/components/SmartSplitDrawer.tsx`, `src/lib/demo-wallets.ts`)
**Decision:**
- **Interval row:** Add `gap-2` on the `Interval` flex container, `shrink-0` on the label and value spans, and render `'Now (1 tx)'` (instead of `'0 min (Immediate)'`) when `opt.intervalMinutes === 0` so narrow 3-column desktop cards and mobile views never overlap.
- **1x Quote vs. `SwapRouteDiagram` parity:** Support an optional `displayOutUsd?: number` prop on `SwapRouteDiagram` (falling back to `token.realExitValueUsd`) and pass `simulation?.options[0]?.totalExpectedOutUsd` from `SmartSplitDrawer`, AND align demo `FROGWIF` / `DAMMDOG` preset `outUsd` / `impact1x` math (`roundTo(paperUsd * (1 - impact1x), 2)` or adjust demo preset `impact1x` so `4100000 * 0.002 * (1 - impact1x)` produces consistent values across wallet and drawer). Passing `displayOutUsd` in `SmartSplitDrawer` also guarantees live Jupiter refreshes between portfolio scan and drawer simulation never diverge from the `1x` card.

### 5. Constant-product AMM scaling & Demo Drain Radar consistency (`src/lib/demo-wallets.ts`)
**Decision:**
- **Position-size scaling in `getDemoSmartSplitFallback` & `getDemoTokenExitReport`:** Anchor each non-trapped demo token's effective pool depth `D` from its preset bag `baseUsd` (`8200` for `FROGWIF`, `3100` for `BONKCAT`, `3800` for `DAMMDOG`, etc.) and `profile.impact1x`:
  $$D = \text{baseUsd} \cdot \frac{1 - \text{impact1x}}{\text{impact1x}}$$
  For any simulated `paperUsd` (from `$1,000`, `$5,000`, `$25,000`, or custom input), compute tranche impact for `splits` ($1, 4, 10$) via:
  $$\text{impact}(\text{paperUsd}, \text{splits}) = \frac{\text{paperUsd} / \text{splits}}{D + \text{paperUsd} / \text{splits}}$$
  Notice that when `paperUsd === baseUsd` and `splits === 1`, `impact === profile.impact1x` identically (or when a direct wallet scan uses preset bag size, preset `impact4x`/`impact10x` anchors can remain exact or blend cleanly via constant-product depth), ensuring Token Mode `$1k < $5k < $25k` yields strictly increasing impact (for example `FROGWIF`: ~`29.5%` at `$1k`, ~`67.7%` at `$5k`, ~`91.3%` at `$25k`). Trapped tokens above threshold (`RUGPEPE`, `GHOST`, `MICRO99`) or dynamic `positionUsd` exceeding `95%` impact fall back cleanly to `Trapped / No Route`.
- **Drain Radar parity (`buildDemoDrainMap`):** Ensure `RUGPEPE` and `GHOST` `events[]` lists contain the exact number of `type: 'remove'` entries whose amounts sum to `recentRemoveTotalUsd`, and derive `recentRemoveCount` from the array (e.g., adding the 3rd historical removal event on `RUGPEPE` summing to `$48,500`, and adding the 2nd removal event or setting `GHOST` `recentRemoveCount: 1` if single event).

### 6. Compact Landing footers, transition loading states, table alignment & balanced Exit Risk grid
**Decision:**
- **Compact USD formatter (`formatCompactUsd`):** Add `formatCompactUsd(amount)` (e.g., `$149.8k`, `$593.4k`, `$1.2M` for `>= $1,000`, delegating `< $1,000` to `formatUsd`) and use it for Landing pool `Liq:` labels alongside `whitespace-nowrap` on `Simulate $... →`.
- **Discovery `demo_fallback` & loading states:** Track `discoveryDataSource` from `DiscoveryPoolsResponse.dataSource` in `LandingClient.tsx` to render a `Simulated Demo` pill when `demo_fallback`. During `isLoadingDiscovery && discoveredPools.length > 0`, apply subtle opacity dimming + pulsing `Updating pools...` badge (or skeleton state). In `TokenReportClient.tsx`, when `isLoading && report` is true (size switch / custom size / refresh), show a subtle `Recalculating...` indicator and dim the report container (`opacity-65 pointer-events-none transition-opacity`).
- **Address & table urgency alignment:** Add `whitespace-nowrap` in `Address.tsx` and table status badges in `TokenExitTable.tsx`. For non-trapped rows where `drained || token.primaryPool?.isPriceCollapsed`, render `"Exit now recommended"` in `Liquidity Status` and elevate `Exit Now` button visual emphasis (`border-loss/55 bg-loss/15 text-loss` for active urgency vs secondary muted styling for `Smart Split`).
- **Balanced Exit Risk grid:** Helper `getExitRiskGridColsClass(count: number)`: return `'sm:grid-cols-2 lg:grid-cols-3'` when `count === 3 || count === 5 || count === 6`, else `'sm:grid-cols-2 lg:grid-cols-4'`. Apply identically in `TokenReportClient.tsx` and `TokenTracePanel.tsx`.

## Risks / Trade-offs

- **Existing unit test assertions may match updated UI strings or demo numbers** -> Audit and update targeted assertions in `WowHeroCards.test.tsx`, `SmartSplitDrawer.test.tsx`, `TokenExitTable.test.tsx`, `VisualTracing.test.tsx`, `exit-math.test.ts`, and `wallet-routes.test.tsx` in the same PR.
- **Anchored AMM curve vs. fixed preset 4x/10x factors on wallet scans** -> Guard `getDemoSmartSplitFallback`: only apply dynamic `D = baseUsd * (1 - impact1x) / impact1x` when `Math.abs(paperUsd - baseUsd) > 1` (Token Mode custom sizing), preserving exact wallet-mode demo calibration when `paperUsd` equals the wallet preset bag size.
- **Sandbox CLI wrappers (`bunx`/`bun run`) fail on `/Users/maverick/Personal/`** -> Execute checks directly via `./node_modules/.bin/tsc --noEmit`, `./node_modules/.bin/eslint .`, `bun test`, and `./node_modules/.bin/next build --webpack`.
