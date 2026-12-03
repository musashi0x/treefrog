# Architecture & UI/UX Design Document — Exit Value (2-Week MVP)

**Project:** Exit Value — Real executable exit valuation, liquidity drain detection, and exit-split optimization for long-tail tokens on Solana.  
**Context:** 2-week MVP architecture and UI/UX specification for the Solana x CoinGecko hackathon (submission deadline `2026-12-15`).

---

## Part 1: System Architecture (`docs/architecture.md`)

### 1.1. Core Design Principles
* **Sub-3-second response time:** Scan a wallet's token portfolio and compute `Paper Value` vs. `Real Exit Value` fast enough for live demos.
* **Rate-limit resilience:** All spot prices, pool metadata, and liquidity events pass through a Redis cache layer with explicit TTLs and single-flight coalescing.
* **Transparent illiquid-token display:** Tokens with no viable swap route or extreme price impact remain visible with explicit warning badges rather than being hidden.
* **Separation of read aggregation and signing:** The backend aggregates market data and returns quotes or unsigned transactions; the user's wallet signs and submits on-chain transactions non-custodially.

### 1.2. System Architecture Diagram

**Visual Diagram (Excalidraw):** [docs/architecture.excalidraw](./docs/architecture.excalidraw) — open in [excalidraw.com](https://excalidraw.com), the VS Code Excalidraw extension, or Obsidian.

```text
+-----------------------------------------------------------------------+       +---------------------------+
|                       CLIENT (Next.js App Router)                     |       |  Non-Custodial Signing    |
|  - Sticky Top Bar: Address Search + Demo Chips + Share Report         |       |  Solana Wallet Adapter    |
|  - Exit Summary Panel: Paper -> Real Exit, Demo/Live, ?wallet= Sync   | ----> |  (Phantom / Solflare)     |
|  - Filterable Token Table / Mobile Cards + Row AMM Impact Sparklines  |  Tx   +-------------+-------------+
|  - Inline Drain Radar: Pool Signals, 24h OHLCV Sparkline & Events     |                     |
|  - Slide-Over Smart Split Sheet: 5-Point Jupiter Exit Curve + Signing |                     | Signed VersionedTx
+-----------------------------------+-----------------------------------+                     v
                                    | HTTPS (JSON / PNG)                        +---------------------------+
                                    v                                           | Solana Mainnet RPC        |
+-----------------------------------------------------------------------+       | (On-Chain Settlement)     |
|                    NEXT.JS ROUTE HANDLERS (Serverless)                |       +---------------------------+
|  - POST /api/portfolio/exit-value                                     |
|  - GET  /api/pools/[poolAddress]/drain-radar                          |
|  - POST /api/exit/smart-split                                         |
|  - POST /api/exit/swap-tx                                             |
|  - GET  /api/og?wallet=<address>                                      |
+-----------------------------------+-----------------------------------+
                                    |
                                    v
+-----------------------------------------------------------------------+
|                    SHARED DOMAIN CORE (src/lib/)                      |
|  portfolio-scan · exit-math · helius · coingecko · jupiter · redis    |
+--------+--------------------+--------------------+--------------------+
         |                    |                    |                    |
         v                    v                    v                    v
+-----------------+  +-----------------+  +-------------------+  +--------------------+
| Upstash Redis   |  | Helius DAS API  |  | CoinGecko Onchain |  | Jupiter Swap V2    |
| (Cache & Lock)  |  | getAssetsByOwner|  | (Spot, Pools,     |  | (GET /swap/v2/     |
| ^  warm-demo    |  | + price_info    |  |  liquidity_events,|  |  order: Quotes &   |
| |  (3 presets)  |  +-----------------+  |  24h OHLCV)       |  |  Unsigned Swap Tx) |
+-----------------+                       +-------------------+  +--------------------+
```

### 1.3. Components & Operational Limits

| Component | Primary Responsibility | Rate-Limit & Reliability Strategy |
| :--- | :--- | :--- |
| **Next.js Frontend** | Pro-terminal dashboard supporting instant read-only address inspection, shareable `?wallet=` URLs, and wallet connection for signing exits. | Provides 3 warm-cached `Demo Wallets` (`Heavy Meme Bag`, `Drained Liquidity Pool`, `Long-Tail Portfolio`). |
| **Helius DAS API** | Calls `getAssetsByOwner` to fetch all SPL Token and Token-2022 balances `> 0` plus native `SOL` in a single request, and provides fallback `price_info` spot pricing when CoinGecko misses a mint. | Excludes NFTs (`decimals === 0`) and caps analysis at **25 fungible tokens** per scan with truncation metadata. |
| **CoinGecko Onchain API** | Fetches batched spot prices (`/onchain/simple/networks/solana/token_price/{addresses}`), token pools (`/tokens/{address}/pools` including age, 24h price change, and buys/sells), drain events (`/pools/{pool_address}/liquidity_events`), and 24h hourly OHLCV candles (`/pools/{pool_address}/ohlcv/hour`). | Batches up to 30 mints per price request; falls back to `reserve_in_usd` delta heuristics on other DEXs. |
| **Jupiter Swap V2 API** | Quotes actual executable output (`outAmount`) after slippage and route fees when exiting into `USDC` / `SOL`, quotes 5-point exit curves (`10%`–`100%`), and builds unsigned `VersionedTransaction` payloads. | Enforces bounded concurrency (`4`–`5` in-flight requests); maps missing routes or `> 95%` impact to `ILLIQUID_TRAPPED`. |
| **Upstash Redis** | Caches upstream responses and coalesces concurrent misses to avoid `429 Too Many Requests` and keep demos sub-3s. | Spot & Pools `TTL = 60s`; Liquidity Events & OHLCV `TTL = 120s`; Portfolio & Smart Split `TTL = 30s`; Graceful fallback if unavailable. |

### 1.4. Core Valuation & Split Formulas

1. **Paper Value:**
   $$\text{Paper Value}_i = \text{Balance}_i \times \text{Spot Price USD}_i$$
   Portfolio `Paper Value` is the sum of $\text{Paper Value}_i$ across all analyzed tokens.

2. **Real Exit Value:**
   * Query Jupiter Swap V2 to sell the full `Balance_i` into `USDC` (or convert `SOL` fallback quotes to USD).
   * When a valid route exists (`priceImpactPct <= 0.95`): use the executable `outAmount` USD value after price impact and pool fees.
   * When no route exists (`NO_ROUTE`) or price impact exceeds `0.95`: set $\text{Real Exit Value}_i = \$0$ and classify the token as `ILLIQUID_TRAPPED` (`Trapped / No Route`).

3. **Liquidity Haircut:**
   $$\text{Liquidity Haircut (\%)} = \frac{\text{Paper Value} - \text{Real Exit Value}}{\text{Paper Value}} \times 100$$

4. **Smart Split Exit:**
   * Simulates 3 execution strategies: **1x (100% immediate)**, **4x (25% per order)**, and **10x (10% per order)**.
   * Uses the pool's `volume_24h` and `reserve_in_usd` from CoinGecko to recommend a wait interval between tranches:
     $$\text{Interval (minutes)} = \text{clamp}\left(\frac{\text{Chunk USD}}{\text{Volume}_{24\text{h}} / 1440} \times 0.5,\ 5,\ 60\right)$$

### 1.5. Repository Structure (`src/`)

```text
src/
├── app/
│   ├── layout.tsx                               # Space Grotesk + Inter + JetBrains Mono, Wallet & App providers
│   ├── globals.css                              # Tailwind v4 @theme Treefrog canopy tokens
│   ├── page.tsx                                 # Server Component metadata unfurls + DashboardClient mount
│   └── api/
│       ├── og/route.tsx                         # Dynamic 1200x630 ?wallet= Exit Report PNG card
│       ├── portfolio/exit-value/route.ts        # Helius + CoinGecko + Jupiter pipeline
│       ├── pools/[poolAddress]/drain-radar/route.ts # Liquidity drain + 24h OHLCV inspection
│       ├── exit/smart-split/route.ts            # 1x / 4x / 10x Smart Split + 5-point Jupiter curve
│       └── exit/swap-tx/route.ts                # Non-custodial unsigned VersionedTransaction
├── lib/
│   ├── copy.ts                                  # Canonical English UX terms & tooltip definitions
│   ├── portfolio-scan.ts                        # Shared scan orchestration, Helius price fallback & OG loader
│   ├── helius.ts                                # Helius DAS fungible discovery
│   ├── coingecko.ts                             # Batched spot pricing, pools, liquidity_events, OHLCV
│   ├── jupiter.ts                               # Quotes, price impact, unsigned swap tx
│   ├── redis.ts                                 # Upstash Redis TTL cache & coalescing lock
│   ├── exit-math.ts                             # Paper/Real Exit, Haircut, Trapped, AMM & Split curves
│   └── wallet-url.ts                            # ?wallet= query parameter validation helper
└── components/
    ├── AppProviders.tsx                         # TooltipProvider + Toaster wrapper
    ├── DashboardClient.tsx                      # Interactive client dashboard & ?wallet= URL sync
    ├── WalletProviders.tsx                      # Phantom & Solflare Solana Wallet Adapter
    ├── WowHeroCards.tsx                         # TopBar + ExitSummaryPanel (Share Report, Demo/Live badge)
    ├── TokenExitTable.tsx                       # Filterable/sortable table, sparklines & inline Drain Radar
    ├── SmartSplitDrawer.tsx                     # Slide-over Sheet with Exit Impact Curve & signing
    └── ui/                                      # Sheet, InfoTip, Toaster, CountUp, Address, Charts, Logo
```

---

## Part 2: Dashboard & "Wow Moment" UX Design

### 2.1. The 10-Second Wow Moment
The moment a user pastes a wallet address, opens a shareable `/?wallet=<address>` link, or clicks a Demo Wallet chip, the dashboard highlights the gap between theoretical **Paper Value** and executable **Real Exit Value** — paired with clear pool depth, price impact, and liquidity drain explanations.

### 2.2. Pro-Terminal Visual Identity & Layout

#### Tier 1: Slim Sticky Top Bar (`TopBar`)
* **Sticky navigation bar** pinned to the top of the viewport with the **Exit Value** mark, read-only Solana **address search**, **Scan Connected** trigger, and **Connect Wallet** (Phantom / Solflare).
* **Demo Wallet chips** (`"Heavy Meme Bag"`, `"Drained Liquidity Pool"`, `"Long-Tail Portfolio"`) directly beneath the search bar, with active-chip highlighting.
* **Shareable URL sync:** Scanning updates `?wallet=<address>` via `history.replaceState` without page reloads.

#### Tier 2: Exit Summary Panel (`ExitSummaryPanel`)
A single wide pro-terminal panel (`bg-surface`, neutral borders, Treefrog canopy accent, tabular numbers via Space Grotesk + Inter + JetBrains Mono):
* **Paper Value → Real Exit Value comparison** with animated count-up figures (instant under `prefers-reduced-motion`).
* **Difference badge:** **`-$X (-Y% Liquidity Haircut)`** (or `$0 (0% Liquidity Haircut)` when zero-haircut).
* **Haircut comparison bar:** Visualizes recoverable proceeds (semantic teal/green) versus liquidity loss (semantic rose/red).
* **3 KPIs:** Tokens scanned, Trapped count, and Drained pools count.
* **Scan freshness, data source & Share Report:** Relative `Scanned ... ago` timestamp, explicit **`Live Mainnet`** vs **`Simulated Demo`** badge, `Cached` / `Live` / `Degraded cache` indicator, `Refresh` button (`forceRefresh: true`), **Share Report** controls (`Share Link`, `X`, `PNG` download via `/api/og?wallet=`), truncated wallet address with copy-to-clipboard & Solscan link, and accessible `?` jargon tooltips.

#### Tier 3: Filterable Token Table, Mobile Cards & Inline Drain Radar (`TokenExitTable`)
* **Filter chips:** `All`, `Trapped`, `Drained`, and `Healthy` with live match counts and an empty-filter reset control.
* **Desktop table (`md+`):** Sticky column header offset below the top bar, sortable by `Symbol`, `Paper Value`, `Real Exit Value`, `Haircut`, and `Price Impact` (`aria-sort`), defaulting to USD haircut descending:
  1. **Token & Balance:** Avatar, symbol, Token-2022 badge, truncated mint address (copy + Solscan), and balance.
  2. **Paper vs. Exit:** `Paper Value`, `Real Exit Value`, `Price Impact`, USD loss, and an inline AMM **Exit-Impact Sparkline** (`10%`–`100%`).
  3. **Pool & Drain Status:** DEX name (`PumpSwap`, `Meteora DAMM v2`, `Raydium`), truncated pool address, pool `Liquidity` + **`Bag: X% of pool`**, **`Liquidity Drained`** + **`Recently Drained`** alerts, and an inline **`Drain Radar`** toggle.
  4. **Liquidity Status:** **`Trapped / No Route`** and **`$0 Real Exit`** (never hidden), `High Impact`, or `Liquid`.
  5. **Actions:** **`Smart Split`** and **`Exit Now`**.
* **Mobile stacked cards (`< md`):** Responsive card layout from the same view model with zero horizontal overflow.
* **Inline Drain Radar expansion:** Clicking `Drain Radar` expands reserve, 24h volume, recent removals, detection method, **Pool Age**, **24h Price Change**, **24h Buys / Sells ratio**, **Bag vs. Pool %**, a **24h OHLCV Price Sparkline**, and a visual **Liquidity Event Timeline** directly beneath that row or card.

#### Tier 4: Slide-Over Smart Split & Exit Now Sheet (`SmartSplitDrawer`)
* **Modal slide-over sheet** (right-side drawer on desktop, bottom sheet on mobile) with focus trap, `Esc`/backdrop dismissal, and focus return.
* Displays a 5-point **Exit-Size Price Impact Curve** (`10%`, `25%`, `50%`, `75%`, `100%` of bag from real Jupiter quotes) highlighting the currently selected tranche size.
* Compares **1x (100%)**, **4x (25%)**, and **10x (10%)** strategies with expected USD proceeds, `Price Impact`, interval minutes, and green **`+$X saved vs 1x`** callouts.
* Provides step-by-step tranche progress, pre-sign confirmation summary, and non-custodial Phantom/Solflare signing.

### 2.3. English UX Terminology, Color Semantics & Feedback States
* **Consistent English terminology (one term per concept):** `Paper Value`, `Real Exit Value`, `Liquidity Haircut`, `Recently Drained`, `Trapped / No Route`, and `Price Impact`.
* **Color semantics:** Cyan brand accent for primary actions and focus rings; semantic green for recoverable exit proceeds and split savings; amber for warnings; red for losses, high price impact, and drain alerts.
* **Complete UI states:** Skeleton loaders, empty-wallet notice, `>25` token truncation banner, non-destructive signature rejection notice, and toast notifications for API errors (with `Retry`) and submitted transactions (with Solscan `tx` link).
