# Design

## Context

- The guard report (`generateTokenGuardReport`, 30s Redis single-flight cache) already produces:
  - the trader's chained round-trip quote (`quote.tokenOutUi`, `quote.roundTripProceedsUsd`, `quote.exitImpactPct`)
  - the token's spot price
  - `primaryPool.reserveUsd` from CoinGecko Onchain
- `computeLpDrainStressScenario` (`src/lib/exit-math.ts`) models reserve depletion with a constant-product approximation where `singleSideReserve = reserveUsd / 2`. This design keeps that convention so both stress tools agree.
- `classifyTrapVerdict` already has `upgradeVerdict` / `stepUpVerdict` helpers, and a `top10HolderPct ≥ 50 → CAUTION` rule based on CoinGecko token info.
- CoinGecko top-holders (max 40 on Solana, optional PnL fields) and top-traders (max 50, `token_balance` and PnL fields) are Analyst-plan endpoints. The user confirmed the key is on a paid Pro plan, but the code must still degrade cleanly.
- Jupiter calls go through the bounded-concurrency client (`DEFAULT_JUPITER_CONCURRENCY = 4`, `2500ms` timeout, 429 retry). The main report already spends ~10 quotes, so dump pressure must not run inside the report request.

## Goals / Non-Goals

**Goals:**
- One pure, unit-testable math module that turns `(cohort balances, dump quote, pool depth, trader quote)` into scenario numbers that a walkthrough sheet can explain step by step.
- At most 2 CoinGecko + 4 Jupiter calls per uncached mint. Repeat views within 60s are free.
- The same escalation logic in the UI, OG card, and MCP, from one helper.

**Non-Goals:**
- Simulating sequential multi-wallet dumps, time-weighted selling, or holders' actual intent.
- Changing `POST /api/guard/report`, Max Safe Buy, or the existing verdict rules.
- Holder history charts or sniper/dev-wallet detection.

## Decisions

### 1. Hybrid model: calibrated effective depth + constant product
For a cohort holding `A` tokens worth `V = A · p0` at spot, Jupiter returns proceeds `P` and impact `i_d`.

- **Effective depth.** Infer the USD-side depth that Jupiter's routing actually used, from the constant-product identity `i = V / (V + y)`:
  - `y_eff = V · (1 − i_d) / i_d`
  - then floor it at the primary pool side: `y_eff = max(y_eff, primaryPool.reserveUsd / 2)`
  - this captures multi-pool routing that a single-pool AMM would miss
- **Post-dump state.**
  - `y' = max(y_eff − P, 0.1 · y_eff)`
  - `p1 = p0 · (y' / y_eff)²`
  - the 10% floor mirrors the LP drain slider's 90% clamp
- **Trader exit.** With `q = quote.tokenOutUi`, the constant-product exit is:
  - `ammOut(y, p) = y · q·p / (y + q·p)`
  - `projected = ammOut(y', p1) · c`
  - the calibration factor `c = min(1, quote.roundTripProceedsUsd / ammOut(y_eff, p0))` carries over real fees and route losses from the actual quote, so `projected ≤ baseline` when there is no dump
- **Headline.** `exitValueDropPct = 1 − projected / quote.roundTripProceedsUsd`
- **No sell route.** If the dump quote has no route or an impact above 95%, set `exhaustsLiquidity`, use `y' = 0.1 · y_eff`, and skip calibration.

*Alternatives considered:*
- Pure constant product on the primary pool: ignores routing, and overstates pressure on multi-pool tokens.
- A combined Jupiter quote of cohort + trader: not decomposable, and hard to explain.

The user chose the hybrid model.

### 2. Data fetching & filtering
- **Requests.**
  - `fetchTokenTopHolders(mint)` calls `holders=40&include_pnl_details=true`, which supplies PnL for holders without a separate trader call.
  - `fetchTokenTopTraders(mint)` calls `traders=50&sort=token_balance_desc`.
  - Both use the existing `coingecko.ts` fetch/timeout/error conventions and map `401`/`403` to a typed `PLAN_UNAVAILABLE` error.
- **Exclusion rules** (pure function, unit-tested):
  - the address equals any pool address from `fetchTokenPools(mint)` (already cached)
  - the address is the incinerator (`1nc1nerator11111111111111111111111111111111`)
  - `label` matches `/raydium|orca|meteora|pump|lp|pool|vault|bonding|program|authority|exchange|binance|okx|bybit|coinbase|kraken|gate|mexc/i`
- **Cohorts.**
  - Top N holders are taken after exclusion.
  - `In-Profit Traders` = union of holders and traders with `unrealized_pnl_usd > 0` and a positive balance, deduplicated by address, top 10 by unrealized PnL.
- **Amount unit.** Holder `amount` is a UI amount. Convert it to raw with the token's `decimals` from the report meta, via `BigInt` math (reuse the `usdToRawBalance` pattern).

### 3. Endpoint & caching
- **Route.** `GET /api/guard/dump-pressure` (`runtime` default Node). It:
  1. validates `mint` with `isValidSolanaAddress` and snaps `size` with the existing parser (default `1000`)
  2. calls `generateTokenGuardReport({ mint, buyUsd })`, which is a cache hit right after page load, to get `quote`, `token`, `primaryPool`, and `verdict`
  3. loads `getDumpPressureInputs(mint)` through `cache.withSingleFlight` (key `exit:dump:v1:<mint>`, TTL `CACHE_TTLS.dumpPressure = 60`, `shouldCache` only for full successes). This returns the filtered holders, cohorts, and per-cohort dump quotes, all independent of trader size.
  4. computes per-size scenarios with the pure math (cheap)
- **Dedup.** Cohort quotes are deduplicated: e.g. Top 10 equals Top 5 when only 5 holders are eligible. They run with concurrency 2, to leave Jupiter headroom.
- **Why lazy.** Keeps the main report under its current latency (the user chose this). The client renders the baseline verdict immediately and escalates once the data arrives.

### 4. Shared escalation helper
`applyDumpPressureEscalation({ verdict, reasons, dumpPressure })` in `exit-math.ts`:
- returns the new `{ verdict, reasons, escalated }`
- worst of Top 1/Top 5 ≥ 50% → `stepUpVerdict`, capped at `HIGH_RISK`
- ≥ 25% → informational reason only
- `TRAP_UNSELLABLE` is passed through untouched

The UI (`TokenReportClient`), the OG route, and the MCP `check_dump_pressure`/`check_token_guard` tools all call it. The thresholds live in a `DUMP_PRESSURE_RULES` const, so the walkthrough can render them like `RISK_RULES`.

### 5. UI
- **Panel.** New `HolderDumpPressurePanel.tsx` under the LP Drain Stress section:
  - chips `Top 1 · Top 5 · Top 10 · In-Profit`
  - two horizontal bars, "Your exit now" vs "After they sell", with `CountUp`
  - a collapsible holder table built from existing `Address`/`InfoTip`
- **Walkthrough.** Reuses `CalcWalkthroughSheet` with a new `buildDumpPressureSteps` in `calc-walkthrough.ts` (sources: `coingecko`, `jupiter`, `calculated`).
- **Verdict.** The verdict badge animates its step-up and shows the new reason at the top of the reasons list.

### 6. OG card
- `/api/og` calls the dump-pressure core with a 1500ms budget, using `Promise.race`.
- On timeout or unavailability it renders without the line, so the card never fails.

### 7. Demo fixtures
- `getDemoDumpPressure(mint, size)` in `demo-wallets.ts` returns hand-tuned holders and cohort quotes per scenario. The fixtures go through the same pure math, so the numbers stay internally consistent.
- Target drops (Top 5) at the default size:
  - Safe ≈ 12%
  - High Round-Trip ≈ 38%
  - Active LP Drain ≈ 68% (escalates)
  - Honeypot → `BASELINE_UNSELLABLE`

## Risks / Trade-offs

- [Holder labels incomplete, so unlabeled LP vaults get counted as whales] → pool-address exclusion catches most cases. The holder list shows every wallet with an explorer link and an `Excluded` marker, so judges can see the filtering.
- [Constant-product model is approximate for CLMM/DLMM pools] → depth is calibrated from a real Jupiter quote. The walkthrough labels the result "estimate". The UI copy says "if they sell first".
- [Analyst endpoints rate-limited or plan-gated in production] → 60s cache, `PLAN_UNAVAILABLE` state, and the verdict is untouched on failure.
- [Jupiter 429 when the main report and dump pressure run back-to-back] → dump quotes are capped at concurrency 2, and the panel retries once after 2s on `UPSTREAM_ERROR`.
- [Cohort sell quote for huge balances returns no route] → treated as `exhaustsLiquidity`, which is a meaningful signal, not an error.

## Migration Plan

Additive only:
- a new endpoint, a new panel, and new optional fields
- no schema or contract changes to existing endpoints

Rollback = remove the panel mount and the route.

## Open Questions

_None remaining._

## Implementation Notes (live probe, 2026-12-07)

- Probed 4 trending pump/Meteora tokens and BONK against the Pro key. Both endpoints return 200 for long-tail tokens; `top_traders` returns **404 for large/older tokens (BONK)**, so it is treated as an empty trader list, not an error.
- Label vocabulary is sparse: pool vaults are labeled exactly `"LP"` (and are sometimes **not** in the `/pools` list, so the label rule is required); occasional generic labels like `"Wallet 3"`. Trader rows carry no `label`/`type`/`name`.
- The exclusion rule is therefore: pool-address match, the incinerator, a label matching `/\blp\b|pool|vault|bonding|curve|program|authority|raydium|orca|meteora|pump|exchange|binance|okx|bybit|coinbase|kraken|gate|mexc/i`, plus a small static list of well-known CEX hot wallets.
- `unrealized_pnl_usd` can arrive as a very high-precision decimal string; `Number()` parsing is sufficient.
- Module split: pure math lives in `src/lib/dump-pressure-math.ts` (client-safe, no Redis/env imports); server orchestration lives in `src/lib/dump-pressure.ts`. The calibration factor `c` is applied in the no-route case too, so `projected ≤ baseline` holds everywhere.
- `uiAmountToRaw` uses `toFixed(decimals)` + `BigInt`, not the 12-significant-digit `usdToRawBalance` path, so large balances keep full precision.
