# Tasks

## 1. Domain types and core logic

- [x] 1.1 Add `QuickVerdictStatus`, `QuickVerdictResult`, `SafeListEntry`, `SafeListGroups`, and `SafeListResponse` types to `src/lib/types.ts`
- [x] 1.2 Create `src/lib/quick-verdict.ts` with `snapScanSize`, `groupQuickVerdicts`, and `computeQuickVerdict` (live path with Redis single-flight 60s cache, UNVERIFIED on transport errors, demo path via `getDemoTokenGuardReport`)
- [x] 1.3 Unit tests for snapping, grouping/sorting, UNVERIFIED on degraded quote, TRAP on definitive no-sell-route, and demo verdicts

## 2. Demo data

- [x] 2.1 Rebuild `getDemoDiscoveryPools` from the Guard demo profiles so every demo pool has a deterministic verdict (Safe and TRAP entries present in both tabs)

## 3. API endpoints

- [x] 3.1 Add `GET /api/guard/quick-verdict` with mint validation (400 `INVALID_MINT`) and size parsing
- [x] 3.2 Add `GET /api/guard/safe-list` that scans the discovery feed (live or demo) with concurrency 4 and returns grouped results
- [x] 3.3 Route tests for both endpoints (demo mode)

## 4. Landing UI

- [x] 4.1 Create `DiscoverySafetyBoard` component with progressive client-side scanning (concurrency 4, abort on change), grouped Safe / Caution (collapsed) / Avoid / Unverified sections, retry, and row details
- [x] 4.2 Wire the board into the `LandingClient` discovery section, passing the snapped scan size and exact-size row links
- [x] 4.3 Component test for grouping and retry

## 5. Verification

- [x] 5.1 Run `bun test`, `bun run typecheck`, and `bun run lint` and fix issues
