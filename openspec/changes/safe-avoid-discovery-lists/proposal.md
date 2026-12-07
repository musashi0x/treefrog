# Proposal

## Why

The landing page's Trending / New Pools discovery feed lists Solana pools with no safety signal, so users still have to open each token one by one to find out whether it is safe to trade. Classifying the feed into "Safe to Trade" vs "Avoid / Traps" at the user's chosen buy size turns discovery into a pre-trade screener and makes the Guard's core value visible on first load.

## What Changes

- Add a lightweight per-token **quick verdict** scan: one chained round-trip quote at a reference buy size + CoinGecko token security (mint/freeze authority, holder concentration) + LP drain flags, classified with the existing `classifyTrapVerdict` rules.
- New endpoint `GET /api/guard/quick-verdict?mint=&size=` returning a compact verdict payload, Redis-cached per mint + snapped size for 60s.
- New endpoint `GET /api/guard/safe-list?kind=&size=` returning the active discovery feed grouped into `safe`, `caution`, `avoid`, `unverified` (for future Telegram bot / MCP reuse).
- Scan sizes snap to the nearest buy preset (`$500`, `$1,000`, `$5,000`, `$10,000`) for list scans; the full token report keeps the exact amount.
- Transport failures (Jupiter 429 / timeout / upstream error) produce an **Unverified** state, never a safe verdict; a definitive "no sell route" stays `TRAP_UNSELLABLE`.
- Landing page discovery feed is regrouped into **Safe to Trade**, **Caution** (collapsed), **Avoid / Traps**, and **Unverified** (with retry). Rows render immediately with "scanning…" placeholders and move into groups as client-side scans (concurrency 4) resolve. Re-scan when the buy size changes.
- Each row shows symbol/logo, verdict badge, round-trip cost %, liquidity, 24h volume and the top reason; it links to `/token/[mint]?size=`.
- Sorting: Safe by lowest round-trip cost; Avoid by severity (TRAP first) then highest cost.
- Demo mode (no API keys): demo discovery pools are drawn from the curated Guard demo profiles so every group is populated deterministically.

## Capabilities

### New Capabilities
- `discovery-safety-lists`: Quick-verdict scanning of discovery pools at a snapped buy size, the quick-verdict and safe-list APIs, and the grouped Safe / Caution / Avoid / Unverified discovery UI.

### Modified Capabilities
<!-- None: the existing landing requirement still holds (Trending / New feed linking to /token/[mint]); grouping is additive. -->

## Impact

- New: `src/lib/quick-verdict.ts`, `src/app/api/guard/quick-verdict/route.ts`, `src/app/api/guard/safe-list/route.ts`, `src/components/ui/DiscoverySafetyBoard.tsx` (+ tests).
- Modified: `src/components/LandingClient.tsx` (discovery section), `src/lib/demo-wallets.ts` (demo discovery pools + demo quick verdicts), `src/lib/types.ts` (quick-verdict types).
- Upstream load: up to ~20 extra Jupiter round-trips per discovery tab per size, mitigated by 60s Redis cache shared across users and concurrency limit 4.
