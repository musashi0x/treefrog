# Proposal

## Why

Another hackathon project shares the same core "Paper Value vs. Real Exit Value" Solana wallet portfolio calculator premise. With the Solana x CoinGecko hackathon deadline approaching (`2026-12-15`), Treefrog needs a decisive pivot that eliminates overlap while preserving our existing Helius, CoinGecko Onchain, Jupiter Swap V2, Upstash Redis, and Solana Actions/Blinks infrastructure. Flipping from post-mortem wallet valuation to **Treefrog Guard** — a 100% token-first **Pre-Trade "Max Safe Position" & Round-Trip Liquidity Guard** — solves an earlier, sharper trader pain point ("before you ape $X into a Solana token, how much can you actually get back out, and what is your max safe buy size?").

## What Changes

- **BREAKING**: Remove the wallet portfolio "Paper vs. Real Exit Value" valuation dashboard (`/wallet/[address]`, `/?wallet=` redirect, `DashboardClient`, `TokenExitTable`, and `POST /api/portfolio/exit-value`) so the product is 100% token-first with zero conceptual overlap.
- **Rebrand to Treefrog Guard**: Replace "Exit Value", `Paper Value`, `Real Exit Value`, and `Liquidity Haircut` copy/metadata/branding with **Treefrog Guard** ("Pre-Trade Liquidity & Max Safe Buy Guard for Solana") and canonical pre-trade terms (`Round-Trip Cost`, `Entry Impact`, `Exit Impact`, `Max Safe Buy`, `Trap Verdict`).
- **True Round-Trip Simulation Engine**: Upgrade token simulation (`src/lib/token-report.ts` and `src/lib/jupiter.ts`) from one-way sell quotes to chained **Buy (`USDC`/`SOL` -> Token) -> Immediate Sell (`Token` -> `USDC`/`SOL`)** Jupiter Swap V2 quotes, detecting unsellable/honeypot traps, computing a multi-size round-trip friction curve, and deriving **Max Safe Buy** sizes for 2%, 5%, and 10% round-trip loss tolerances.
- **Connected-Wallet Combined-Bag Awareness**: When a Solana wallet is connected on `/token/[mint]`, optionally fetch the user's existing balance of that mint via Helius to compute combined exit footprint (`Existing Bag + New Buy`) and `Max Safe Additional Buy`.
- **LP Drain Stress Test + Live Drain Radar**: Pair CoinGecko Onchain pool `liquidity_events`, `ohlcv`, and token security signals with an interactive AMM **LP Drain Stress Test** ("What if 25% / 50% / 75% of pool liquidity drains while you hold?").
- **Safe-Sized Buy & Smart Split Entry Execution + Blinks**: Pivot the execution drawer (`SmartSplitDrawer`), `POST /api/exit/swap-tx` (or new `POST /api/guard/buy-tx`), and Solana Actions/Blinks (`/api/actions/...`) from selling bags to executing **Safe-Sized Buy** (auto-capped at Max Safe Buy or custom `$X`) and **Smart Split Entry** (1x / 4x / 10x tranches), blocking unsellable traps.
- **Token-First Landing Page & Shareable Pre-Trade OG Card**: Rebuild `/` around a "Check Before You Ape" mint + buy-size search bar, 4 curated demo scenarios (`Safe Liquid Entry`, `High Round-Trip Trap`, `Active LP Drain`, `Unsellable / Honeypot`), and the live CoinGecko Trending/New Solana pools discovery feed; update `/api/og` to render a shareable **Pre-Trade Safety Report** card.

## Capabilities

### New Capabilities
- `round-trip-pretrade-guard`: Chained Jupiter buy-to-sell round-trip simulation, honeypot/unsellable trap verdict, multi-size round-trip curve, Max Safe Buy calculator (2% / 5% / 10% thresholds), and optional connected-wallet combined-bag impact.
- `lp-drain-stress-test`: Interactive AMM LP-drain stress simulator (25% / 50% / 75% reserve drop scenarios) integrated with live CoinGecko Onchain Drain Radar (`liquidity_events`, reserve delta, 24h OHLCV, and token security factors).
- `safe-entry-execution-and-blinks`: Non-custodial Safe-Sized Buy and Smart Split Entry (1x / 4x / 10x) transaction building via Jupiter Swap V2, Solana Actions/Blinks "Safe Entry Check" cards, and dynamic Pre-Trade Safety OG share cards.
- `token-first-guard-ux`: Treefrog Guard branding, canonical pre-trade terminology, removal of the wallet portfolio valuation mode, token-first landing page with 4 demo scenarios + live CoinGecko Trending/New pools discovery, and token guard report UI.

### Modified Capabilities
<!-- No pre-existing main specs in openspec/specs/ -->

## Impact

- **Core Domain (`src/lib/`)**: `types.ts`, `exit-math.ts` (round-trip math, Max Safe Buy interpolation, LP drain stress math), `jupiter.ts` (buy + sell quote helpers), `token-report.ts` (round-trip report generator + combined-bag lookup), `copy.ts`, `demo-wallets.ts` (replaced with 4 curated token demo scenarios), `wallet-url.ts`, `solana-actions.ts`.
- **API Routes (`src/app/api/`)**: Update `/api/token/exit-report` (or add `/api/guard/report`), `/api/exit/swap-tx` (support `USDC`/`SOL` -> token buy execution), `/api/actions/exit` + `/actions.json` (Safe Entry Blink), `/api/og` (Pre-Trade Safety card); remove `/api/portfolio/exit-value` and unused wallet-only endpoints.
- **Pages & UI (`src/app/`, `src/components/`)**: Update `page.tsx`, `LandingClient.tsx`, `token/[mint]/page.tsx`, `TokenReportClient.tsx`, `SmartSplitDrawer.tsx`, charts/cards; remove `wallet/[address]/`, `DashboardClient.tsx`, `TokenExitTable.tsx`, and wallet-only hero components.
- **Tests & Docs**: Replace wallet-scanner tests with round-trip guard, Max Safe Buy, LP drain stress-test, Safe Entry Blink, and token-first UI tests; update `package.json` name/metadata and architecture docs.
