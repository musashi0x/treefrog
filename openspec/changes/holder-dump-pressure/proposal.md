# Proposal

## Why

Treefrog Guard already tells a trader what *their own* round trip costs and what happens if LPs pull liquidity, but on long-tail Solana tokens the most common way an exit gets destroyed is someone else selling first: a whale, the top-5 wallets, or in-profit early traders. The current guard only shows a static `top10HolderPct` number. It does not translate holder concentration into "what is my exit worth after they dump." Building this on CoinGecko Onchain `top_holders` (with PnL details) and `top_traders` makes long-tail CoinGecko data the core of a new, explainable pre-trade signal. That is the main judging axis for the CoinGecko Long Tail Hackathon (submission `2026-12-15`).

## What Changes

- Add a **Holder Dump Pressure** simulator. For each sell-first cohort it estimates how much of the trader's post-buy exit value survives after that cohort sells into the market:
  - `Top 1`, `Top 5`, `Top 10` holders (after filtering out LP pool vaults, burn/incinerator addresses, and labeled program/CEX/bonding-curve accounts)
  - `In-Profit Traders` (wallets with a positive unrealized PnL and a remaining token balance)
- Hybrid model:
  - a **real Jupiter Swap V2 sell quote** of the cohort's combined balance measures the actual dump proceeds and impact
  - a constant-product AMM model, consistent with the existing LP Drain Stress Test, then projects the trader's own exit proceeds after the dump
- New CoinGecko Onchain client functions:
  - `GET /onchain/networks/solana/tokens/{mint}/top_holders?holders=40&include_pnl_details=true`
  - `GET /onchain/networks/solana/tokens/{mint}/top_traders?traders=50&sort=token_balance_desc`
- New lazy endpoint `GET /api/guard/dump-pressure?mint=&size=`:
  - holder data and cohort dump quotes are cached in Redis per mint for `60s`
  - the trader's projected exit is computed per request from the cached guard report quote
  - an explicit `unavailable` state covers plan-gated/401/403, upstream errors, missing pool depth, or a `TRAP_UNSELLABLE` baseline
- **Capped verdict escalation**:
  - if the worst `Top 1`/`Top 5` scenario wipes out ≥ 50% of the trader's exit value, the Trap Verdict steps up one level: `SAFE → CAUTION` or `CAUTION → HIGH_RISK`
  - it never escalates to `TRAP_UNSELLABLE`, and the reason is appended to the verdict reasons
  - a shared pure helper applies this the same way in the UI, the OG card, and the MCP tools
- Token report UI: a new **Holder Dump Pressure** panel containing:
  - cohort chips, styled like the LP drain presets
  - a before/after exit value bar
  - a labeled holder list (rank, share of supply, unrealized PnL, explorer link)
  - a `CalcWalkthroughSheet` with step-by-step math (inputs from CoinGecko, Jupiter, and calculated values)
  - the panel streams in after the main report renders
- Deterministic Holder Dump Pressure fixtures for the 4 curated demo scenarios, so no-key mode and the demo video always show it.
- The OG share card adds one line, e.g. `Top-5 dump → your exit −62%`.

## Capabilities

### New Capabilities
- `holder-dump-pressure`: Sell-first cohort simulation (top holders and in-profit traders) using CoinGecko Onchain holder/trader data, Jupiter dump quotes, and AMM post-dump exit projection, including the lazy API, capped verdict escalation, report panel, walkthrough, and demo fixtures.

### Modified Capabilities
- `safe-entry-execution-and-blinks`: The Dynamic Pre-Trade Safety OG Card adds a Holder Dump Pressure line and uses the escalated verdict when dump-pressure data is available.

## Impact

- **Code**:
  - `src/lib/coingecko.ts` (2 new fetchers + parsers)
  - new `src/lib/dump-pressure.ts` (pure math + orchestration)
  - `src/lib/exit-math.ts` (verdict escalation helper)
  - `src/lib/types.ts`, `src/lib/redis.ts` (TTL + key), `src/lib/demo-wallets.ts` (fixtures)
  - `src/lib/calc-walkthrough.ts`
  - new `src/app/api/guard/dump-pressure/route.ts`
  - `src/components/TokenReportClient.tsx` + new `src/components/ui/HolderDumpPressurePanel.tsx`
  - `src/app/api/og/route.tsx`
- **APIs**: one new public GET endpoint; the existing `POST /api/guard/report` contract is unchanged.
- **Upstream cost**: per uncached mint, 2 CoinGecko calls (Analyst+ plan) + up to 4 Jupiter quotes (deduplicated, bounded concurrency).
- **Dependencies**: none new.
- **Out of scope**: dump pressure in the discovery safe/avoid list, a sniper/dev-wallet cohort, and Telegram.
