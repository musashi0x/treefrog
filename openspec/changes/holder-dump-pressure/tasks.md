# Tasks

## 1. Domain Types & CoinGecko Holder/Trader Clients

- [x] 1.1 Add `DumpCohortId`, `DumpPressureHolder`, `DumpCohortScenario`, `DumpPressureUnavailableReason` (`PLAN_UNAVAILABLE` | `UPSTREAM_ERROR` | `POOL_DEPTH_UNAVAILABLE` | `BASELINE_UNSELLABLE` | `NO_DEMO_DATA`), and `DumpPressureResponse` to `src/lib/types.ts`; add `CACHE_TTLS.dumpPressure = 60` and `dumpPressureKey(mint)` to `src/lib/redis.ts`. Verify with `bun run typecheck`.
- [x] 1.2 Implement `fetchTokenTopHolders` (`holders=40&include_pnl_details=true`) and `fetchTokenTopTraders` (`traders=50&sort=token_balance_desc`) with parsers in `src/lib/coingecko.ts`, mapping `401`/`403` to a typed `PLAN_UNAVAILABLE` error. Verify that new cases in `src/lib/coingecko.test.ts` (happy-path parse, null PnL fields, 403 mapping, timeout) pass.
- [x] 1.3 Probe both endpoints against 3–5 live mints with the real key (one-off script in the scratch dir, not committed), record the observed LP/CEX label vocabulary, and finalize the exclusion regex.

## 2. Pure Dump Pressure Math & Escalation

- [x] 2.1 Create `src/lib/dump-pressure.ts` with pure `excludeNonDumpingHolders`, `buildDumpCohorts` (Top 1/5/10 + deduplicated In-Profit top 10), and UI-to-raw amount conversion. Verify `src/lib/dump-pressure.test.ts` covers pool-address/incinerator/label exclusion, empty cohorts, and dedup by address.
- [x] 2.2 Implement `computeDumpCohortScenario` (effective-depth calibration, post-dump `y'`/`p1`, calibrated trader exit, `exhaustsLiquidity` floor) per design Decision 1. Verify unit tests: no-dump identity (`exitValueDropPct ≈ 0`), monotonic drop as the cohort grows, no-route floor, and a hand-computed fixture matching to 2 decimals.
- [x] 2.3 Add `DUMP_PRESSURE_RULES` and `applyDumpPressureEscalation` to `src/lib/exit-math.ts`. Verify `exit-math.test.ts` cases: SAFE→CAUTION at ≥50%, CAUTION→HIGH_RISK, HIGH_RISK ceiling, TRAP_UNSELLABLE passthrough, informational reason at 25–50%, and no change when unavailable.

## 3. Orchestration, Demo Fixtures & API Route

- [x] 3.1 Implement `getDumpPressureInputs(mint)` (holders + traders + pools, cohort building, cohort dump quotes via Jupiter `quoteTokenExitToUsd` at concurrency 2, deduped) wrapped in `cache.withSingleFlight` with `shouldCache` only on full success, plus `computeDumpPressure({ mint, buyUsd, forceRefresh })`, which combines it with `generateTokenGuardReport`. Verify unit tests with mocked fetchers cover cache hit/miss, the `PLAN_UNAVAILABLE` / `UPSTREAM_ERROR` / `BASELINE_UNSELLABLE` / `POOL_DEPTH_UNAVAILABLE` paths, and the result not being cached on error.
- [x] 3.2 Add `getDemoDumpPressure(mint, buyUsd)` fixtures for the 4 curated scenarios in `src/lib/demo-wallets.ts`, run through the pure math (targets: Safe ≈12%, High Round-Trip ≈38%, Active LP Drain ≈68%, Honeypot → `BASELINE_UNSELLABLE`). Verify a test asserts each scenario's escalation outcome.
- [x] 3.3 Create `src/app/api/guard/dump-pressure/route.ts` (`GET`, `mint`/`size`/`refresh` params, `400 INVALID_MINT`, `200` with `available:false` for degraded states). Verify `route.test.ts` passes for valid, invalid-mint, demo-no-keys, and plan-gated cases.

## 4. Report UI & Walkthrough

- [x] 4.1 Add `buildDumpPressureSteps` to `src/lib/calc-walkthrough.ts` (cohort balance → dump quote → effective depth → post-dump pool → trader projected exit → escalation rule) with sources tagged. Verify `calc-walkthrough.test.ts` has a snapshot-style assertion on step order, sources, and values for a demo fixture.
- [x] 4.2 Build `src/components/ui/HolderDumpPressurePanel.tsx`, containing:
  - a loading skeleton and unavailable states
  - cohort chips (default `Top 5`)
  - a before/after exit bar with `CountUp`
  - a collapsible holder table (rank, label, % supply, unrealized PnL, explorer link, `Excluded` marker)
  - a walkthrough button

  Verify a component test renders the loading, available, and unavailable states, and that chip switching works without refetching.
- [x] 4.3 Wire the panel into `src/components/TokenReportClient.tsx`: fetch `/api/guard/dump-pressure` after the report loads (one retry after 2s on `UPSTREAM_ERROR`), apply `applyDumpPressureEscalation` to the displayed verdict badge and reasons, and refetch on size change. Verify the updated `TokenReportClient` tests pass, and manually confirm with `bun run dev` on the `Active LP Drain` demo that the verdict steps up.

## 5. OG Card

- [x] 5.1 Update `src/app/api/og/route.tsx` to race the dump-pressure core with a 1500ms budget and render the `Top-N dump → your exit −X%` line plus the escalated verdict, omitting them on timeout or unavailability. Verify `src/app/api/og/route.test.ts` covers the with-line and without-line cases and returns a PNG.

## 6. Docs & Integration Check

- [ ] 6.1 Document Holder Dump Pressure (feature bullet, the `GET /api/guard/dump-pressure` endpoint, the Analyst-plan note) in `README.md` and `treefrog_guard_architecture.md`. Verify the documented endpoint example returns a demo payload with `bun run dev`.
- [ ] 6.2 Run `bun run typecheck`, `bun run lint`, `bun test`, and `bun run build`, and confirm all pass with zero errors.
