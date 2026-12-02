# Design

## Context

This design defines the technical architecture for the `exit-value-mvp` greenfield Next.js App Router application (2-week Solana x CoinGecko hackathon MVP, deadline `2026-12-15`). See [proposal.md](./proposal.md) for motivation, scope, non-goals, and key assumptions.

Key system constraints:
- **Sub-3-second interactive latency:** Full portfolio scan (`POST /api/portfolio/exit-value`) MUST complete in under 3 seconds on warm/normal paths so live hackathon demos feel instantaneous.
- **Rate-limit resilience:** Helius DAS, CoinGecko Onchain, and Jupiter Swap V2 impose per-second and per-minute quotas; burst traffic MUST be absorbed via Upstash Redis TTL caches and single-flight request coalescing.
- **Strict non-custodial boundary:** The server only reads on-chain/API state and builds unsigned transactions; signing and broadcasting are exclusively client-side via Solana Wallet Adapter (Phantom, Solflare).
- **Tooling:** All package management, scripts, type-checking, and tests use `bun` / `bunx` and strict TypeScript (never `npm` or `npx`).

## Goals / Non-Goals

**Goals:**
- Reconcile Section 1.2 and Section 1.5 of the architecture specification into 4 canonical Next.js Route Handlers with typed request/response contracts.
- Deliver deterministic valuation math (`Paper Value`, `Real Exit Value`, `Liquidity Haircut (%)`, `ILLIQUID / TRAPPED`, and `Smart Split` interval/savings) with zero-division and missing-route guards.
- Support PumpSwap and Meteora DAMM v2 `liquidity_events` drain detection plus a `reserve_in_usd` fallback heuristic for other Solana DEX pools.
- Provide pre-warmed Redis cache resilience for the 3 Demo Wallets (`"Heavy Meme Bag"`, `"Drained Liquidity Pool"`, `"Long-Tail Portfolio"`) and graceful fallback if Redis is unavailable.

**Non-Goals:**
- Custodial key management, server-side transaction signing, or automated background DCA/TWAP bots.
- Persistent SQL/time-series storage for historical portfolio snapshots or pool analytics.
- NFT or cNFT pricing (`decimals === 0` assets are excluded).

## Decisions

### 1. System Architecture & Data Flow

The application follows a stateless Next.js App Router BFF pattern backed by Upstash Redis and three external APIs:

```text
+-----------------------------------------------------------------------------+
|                    CLIENT (Next.js App Router + React)                      |
|  - Wallet Address Input / Demo Wallets / Solana Wallet Adapter (Phantom,    |
|    Solflare)                                                                |
|  - WowHeroCards ("Trên giấy" vs "Bán được thật" + "Hao hụt thanh khoản")    |
|  - TokenExitTable (Drain Radar + "Rút thanh khoản gần đây" / "Kẹt thanh     |
|    khoản") + SmartSplitDrawer (1x / 4x / 10x + client-side signing)         |
+--------------------------------------+--------------------------------------+
                                       | HTTPS (JSON)
                                       v
+-----------------------------------------------------------------------------+
|                  NEXT.JS ROUTE HANDLERS (TypeScript / Bun)                  |
|  1. POST /api/portfolio/exit-value   (src/app/api/portfolio/exit-value/)    |
|  2. GET  /api/pools/[poolAddress]/drain-radar                               |
|                                      (src/app/api/pools/[poolAddress]/      |
|                                       drain-radar/)                         |
|  3. POST /api/exit/smart-split       (src/app/api/exit/smart-split/)        |
|  4. POST /api/exit/swap-tx           (src/app/api/exit/swap-tx/)            |
+-------+------------------------------+------------------------------+-------+
        |                              |                              |
        v                              v                              v
+------------------+        +---------------------+        +------------------+
| Upstash Redis    |        | Helius DAS API      |        | CoinGecko Onchain|
| - TTL Cache      |        | - getAssetsByOwner  |        | - token_price    |
| - Coalesce Lock  |        | - SPL + Token-2022  |        | - token pools    |
| - Demo Warmup    |        | - Filter NFT & <=25 |        | - liquidity_evts |
+------------------+        +---------------------+        +--------+---------+
                                                                    |
                                                                    v
                                                           +------------------+
                                                           | Jupiter Swap V2  |
                                                           | - /order (quote  |
                                                           |   & unsigned tx) |
                                                           +------------------+
```

**Rationale:** Keeping all external API keys (`HELIUS_API_KEY`, `COINGECKO_API_KEY`, `JUPITER_API_KEY`, `UPSTASH_REDIS_*`) inside Next.js Route Handlers prevents browser exposure, enforces shared caching across users, and isolates rate-limit backoff in one place.  
**Alternative Considered:** Direct client-side calls to CoinGecko/Jupiter. Rejected because it exposes paid API keys, bypasses shared Redis caching, and triggers browser CORS and `429` failures during live demos.

---

### 2. Directory Layout (`src/`) & Reconciled Route Handlers

Section 1.5 of the UX document referenced `pools/[poolAddress]/drain/route.ts` while Section 1.2 specified `GET /api/pools/[poolAddress]/drain-radar`, and Section 1.5 omitted `exit/swap-tx/route.ts`. This design standardizes all 4 routes under `src/app/api/`:

```text
src/
├── app/
│   ├── layout.tsx                                     # Root layout + Solana WalletProvider
│   ├── page.tsx                                       # 4-tier "Khoảnh khắc Wow" dashboard
│   └── api/
│       ├── portfolio/
│       │   └── exit-value/
│       │       └── route.ts                           # POST /api/portfolio/exit-value
│       ├── pools/
│       │   └── [poolAddress]/
│       │       └── drain-radar/
│       │           └── route.ts                       # GET /api/pools/[poolAddress]/drain-radar
│       └── exit/
│           ├── smart-split/
│           │   └── route.ts                           # POST /api/exit/smart-split
│           └── swap-tx/
│               └── route.ts                           # POST /api/exit/swap-tx
├── lib/
│   ├── helius.ts                                      # Helius DAS getAssetsByOwner client
│   ├── coingecko.ts                                   # CoinGecko Onchain batch price, pools, liquidity_events
│   ├── jupiter.ts                                     # Jupiter Swap V2 bounded-concurrency quote & swap tx
│   ├── redis.ts                                       # Upstash Redis TTL cache, coalescing lock & fallback
│   ├── exit-math.ts                                   # Pure domain math: Paper/Real/Haircut/Illiquid/SmartSplit
│   └── demo-wallets.ts                                # 3 Demo Wallet presets & warm-cache helpers
└── components/
    ├── WowHeroCards.tsx                               # Tier 1+2: Address bar, Demo Wallets, Hero Cards, Haircut bar
    ├── TokenExitTable.tsx                             # Tier 3: Token Breakdown & Drain Radar table
    └── SmartSplitDrawer.tsx                           # Tier 4: 1x/4x/10x comparison & step-by-step signing
```

---

### 3. API Route Contracts (TypeScript Schemas)

#### 3.1. `POST /api/portfolio/exit-value`
Scans a Solana wallet via Helius DAS, prices fungible tokens via CoinGecko, fetches Jupiter exit quotes + top pool metadata, and returns portfolio totals + per-token breakdown sorted by USD loss descending.

```typescript
// Request
export interface PortfolioExitValueRequest {
  walletAddress: string; // Base58 Solana public key
  forceRefresh?: boolean; // Optional bypass for manual re-scan (ignores demo bypass if rate-limited)
}

export type TokenLiquidityStatus = 'LIQUID' | 'HIGH_IMPACT' | 'ILLIQUID_TRAPPED';

export interface PoolDrainSummary {
  poolAddress: string;
  dex: string; // e.g. 'PumpSwap' | 'Meteora DAMM v2' | 'Raydium' | string
  reserveInUsd: number;
  volume24hUsd: number;
  isDrained: boolean;
  drainSeverity: 'NONE' | 'WARNING' | 'CRITICAL';
  recentRemoveUsd: number;
  detectionMethod: 'liquidity_events' | 'reserve_heuristic' | 'none';
  summaryLabel?: string; // e.g. "Rút thanh khoản gần đây"
}

export interface TokenExitBreakdown {
  mint: string;
  symbol: string;
  name: string;
  logoUri?: string;
  tokenProgram: 'spl-token' | 'token-2022';
  decimals: number;
  rawBalance: string; // Integer base units string
  uiBalance: number;
  spotPriceUsd: number;
  paperValueUsd: number;
  realExitValueUsd: number;
  lossUsd: number; // paperValueUsd - realExitValueUsd
  haircutPct: number; // 0..100
  priceImpactPct: number; // 0..1 (e.g., 0.584 = 58.4%)
  routeFound: boolean;
  status: TokenLiquidityStatus; // 'ILLIQUID_TRAPPED' if NO_ROUTE or priceImpactPct > 0.95
  statusLabel: string; // e.g. "Trapped / No Route", "$0 Real Exit", "Kẹt thanh khoản"
  primaryPool?: PoolDrainSummary;
}

// Response (HTTP 200)
export interface PortfolioExitValueResponse {
  walletAddress: string;
  scannedAt: string; // ISO-8601
  cacheHit: boolean;
  degradedCache: boolean; // true if Redis was unreachable and live fallback ran
  totalPaperValueUsd: number;
  totalRealExitValueUsd: number;
  totalLossUsd: number;
  liquidityHaircutPct: number; // 0 if totalPaperValueUsd === 0
  totalFungibleTokensFound: number;
  analyzedTokenCount: number; // <= 25
  truncated: boolean; // true when totalFungibleTokensFound > 25
  tokens: TokenExitBreakdown[]; // Sorted by lossUsd DESC
}
```

#### 3.2. `GET /api/pools/[poolAddress]/drain-radar`
Inspects a specific pool for recent liquidity drain events (PumpSwap & Meteora DAMM v2 via `liquidity_events`, or `reserve_in_usd` delta fallback for other DEXes).

```typescript
// Query params: ?dex=<string>&tokenAddress=<mint>
export interface LiquidityRemoveEvent {
  txHash?: string;
  timestamp: string;
  type: 'remove' | 'add';
  amountUsd: number;
}

export interface DrainRadarResponse {
  poolAddress: string;
  dex: string;
  reserveInUsd: number;
  baselineReserveInUsd?: number;
  reserveDropPct?: number;
  volume24hUsd: number;
  isDrained: boolean;
  drainSeverity: 'NONE' | 'WARNING' | 'CRITICAL';
  detectionMethod: 'liquidity_events' | 'reserve_heuristic';
  recentRemoveCount: number;
  recentRemoveTotalUsd: number;
  events: LiquidityRemoveEvent[];
  cacheHit: boolean;
  checkedAt: string;
}
```

#### 3.3. `POST /api/exit/smart-split`
Simulates 1x (100%), 4x (25%), and 10x (10%) exit tranches via Jupiter quotes and computes recommended execution intervals and USD savings.

```typescript
// Request
export interface SmartSplitRequest {
  inputMint: string;
  decimals: number;
  rawBalance: string; // Full token amount in base units to exit
  spotPriceUsd: number;
  poolAddress?: string;
  volume24hUsd: number;
  reserveInUsd?: number;
}

export interface SmartSplitOption {
  splits: 1 | 4 | 10;
  splitPct: 100 | 25 | 10;
  chunkRawAmount: string;
  chunkUsdPaper: number;
  perChunkExpectedOutUsd: number;
  totalExpectedOutUsd: number;
  estimatedPriceImpactPct: number; // 0..1
  intervalMinutes: number; // 0 for 1x; clamped [5, 60] for 4x and 10x
  savingsUsdVsSingle: number; // totalExpectedOutUsd - singleExitUsd
  routeAvailable: boolean;
}

// Response (HTTP 200)
export interface SmartSplitResponse {
  inputMint: string;
  paperValueUsd: number;
  volume24hUsd: number;
  recommendedSplits: 1 | 4 | 10;
  options: [SmartSplitOption, SmartSplitOption, SmartSplitOption]; // Always [1x, 4x, 10x]
}
```

#### 3.4. `POST /api/exit/swap-tx`
Constructs a single unsigned Solana swap transaction via Jupiter Swap V2 for client-side non-custodial signing.

```typescript
// Request
export interface SwapTxRequest {
  userPublicKey: string; // Connected wallet pubkey (Phantom/Solflare)
  inputMint: string;
  outputMint?: string; // Defaults to USDC; SOL fallback if no USDC route
  amount: string; // Base units integer string for this tranche (100%, 25%, or 10%)
  slippageBps?: number; // Default 100 (1%) or user-configured bounded bps
}

// Response (HTTP 200)
export interface SwapTxResponse {
  unsignedTransactionBase64: string; // Serialized VersionedTransaction; NEVER signed server-side
  requestId?: string; // Jupiter /order request identifier if applicable
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  expectedOutUsd: number;
  priceImpactPct: number;
  lastValidBlockHeight?: number;
}
```

All 4 route handlers return structured JSON errors (`400 Bad Request` for invalid Solana address / negative or zero amount, `429 Too Many Requests` / `502 Bad Gateway` with user-safe error messages on upstream exhaustion).

---

### 4. Exact Formulas, Valuation Rules & Edge-Case Handling (`src/lib/exit-math.ts`)

1. **Asset Filtering & 25-Token Cap (`src/lib/helius.ts`):**
   - Call Helius DAS `getAssetsByOwner` with `displayOptions: { showFungible: true, showNativeBalance: true }` to fetch native `SOL`, SPL Token, and Token-2022 balances in one request.
   - Exclude NFTs and non-fungible collectibles (`decimals === 0` or non-fungible asset interfaces) and exclude zero-balance accounts (`rawBalance === "0"`).
   - Record `totalFungibleTokensFound`. If `> 25`, sort deterministically (keeping `USDC`/`SOL` and highest-balance/priced items prioritized after batch spot pricing if possible, or capping top 25 fungible tokens) and set `truncated = true` so the UI displays a truncation notice.

2. **Spot Price & Paper Value:**
   - Batch mint addresses in chunks of up to **30 tokens** per CoinGecko Onchain `/onchain/simple/networks/solana/token_price/{addresses}` call.
   - $$\text{Paper Value}_i = \text{Balance}_i \times \text{Spot Price USD}_i$$
   - If a token has no CoinGecko spot price, `spotPriceUsd = 0` and `paperValueUsd = 0`.

3. **Real Exit Value & Special Assets (`USDC`, `SOL`/`WSOL`, `NO_ROUTE`):**
   - **`USDC` (`EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`):** Does NOT perform a self-swap quote. Set `realExitValueUsd = paperValueUsd`, `priceImpactPct = 0`, `routeFound = true`, `status = 'LIQUID'`.
   - **Native `SOL` / `WSOL` (`So11111111111111111111111111111111111111112`):** Priced in USD via CoinGecko spot price / Jupiter `SOL -> USDC` quote (`priceImpactPct` typically near `0` unless whale-sized).
   - **Other SPL & Token-2022 tokens:** Request a Jupiter Swap V2 quote selling 100% of `rawBalance` to `USDC` (falling back to `SOL` and converting via CoinGecko `SOL` USD price if no `USDC` route exists).
   - **Trapped / Illiquid Rule:** If Jupiter returns `NO_ROUTE` (`routeFound === false`) OR `priceImpactPct > 0.95` (95%):
     - Force `realExitValueUsd = 0`.
     - Set `status = 'ILLIQUID_TRAPPED'`, `statusLabel = 'Trapped / No Route'` (UI also surfaces Vietnamese label `Kẹt thanh khoản` and `$0 Real Exit`).
     - MUST remain visible in `TokenExitTable` (never filtered out).

4. **Liquidity Haircut (%):**
   - Total `Paper Value` = $\sum \text{Paper Value}_i$; Total `Real Exit Value` = $\sum \text{Real Exit Value}_i$.
   - **Edge case (`Paper Value === 0`):** Return `liquidityHaircutPct = 0` to prevent `0 / 0` (`NaN`).
   - Otherwise:
     $$\text{Liquidity Haircut (\%)} = \frac{\text{Paper Value} - \text{Real Exit Value}}{\text{Paper Value}} \times 100$$

5. **Smart Split Exit (`1x`, `4x`, `10x`) & Interval Formula:**
   - Simulate 3 options for the selected token:
     - **1x (100%):** Single quote for full `rawBalance`. `intervalMinutes = 0`.
     - **4x (25% / tranche):** Quote 25% of `rawBalance` (`chunkRawAmount = floor(rawBalance / 4)`), multiply expected output by 4 to estimate cumulative exit USD under staggered pool recovery.
     - **10x (10% / tranche):** Quote 10% of `rawBalance` (`chunkRawAmount = floor(rawBalance / 10)`), multiply expected output by 10.
   - **Interval formula:**
     $$\text{Interval (minutes)} = \text{clamp}\left(\frac{\text{Chunk USD}}{\text{Volume}_{24\text{h}} / 1440} \times 0.5,\ 5,\ 60\right)$$
   - **Edge case (`Volume_24h <= 0`):** Skip division and clamp directly to the upper bound **`60`** minutes (prevents divide-by-zero / `Infinity` / `NaN`).
   - **USD Savings:** $\text{Savings}_k = \max(0, \text{TotalExitUSD}_k - \text{TotalExitUSD}_{1\times})$.

**Rationale:** Centralizing all formulas in pure functions inside `src/lib/exit-math.ts` makes every edge case deterministically unit-testable with `bun test` without mocking HTTP clients.

---

### 5. Drain Radar: PumpSwap, Meteora DAMM v2 & Fallback Heuristic (`src/lib/coingecko.ts`)

- **Primary Detection (`liquidity_events`):** When a token's top pool is on **PumpSwap** or **Meteora DAMM v2**, call CoinGecko `/onchain/networks/solana/pools/{pool_address}/liquidity_events`. Filter recent `remove` events within a sliding lookback window (e.g., last 24h) and flag `isDrained = true` (`Rút thanh khoản gần đây` / `Liquidity Drained`) when cumulative removals are large relative to current pool `reserve_in_usd` (e.g., `recentRemoveTotalUsd >= 0.20 * reserveInUsd` or single major removal `>= $5,000` when `reserveInUsd < $50,000`).
- **Fallback Heuristic (`reserve_in_usd`):** For other Solana DEXes (Raydium, Orca, etc.) or if `liquidity_events` returns empty/unsupported:
  - Maintain a longer-lived baseline snapshot key in Redis (`exit:pool-baseline:v1:<poolAddress>`, e.g., 24h TTL) on first observation.
  - On subsequent scans, compute reserve drop $\Delta = (\text{baseline} - \text{current}) / \text{baseline}$. Flag `WARNING` if $\Delta \ge 0.25$ and `CRITICAL` (`isDrained = true`) if $\Delta \ge 0.45$, or flag thin-pool warning when `reserve_in_usd` is critically low relative to the holder's position (`paperValueUsd > reserveInUsd * 0.25`).
- **Rationale:** CoinGecko's `liquidity_events` endpoint specifically supports PumpSwap and Meteora DAMM v2 on Solana, whereas other DEXes need a graceful `reserve_in_usd` signal so users are never left blind.

---

### 6. Upstash Redis Caching, Single-Flight Coalescing & Demo Resilience (`src/lib/redis.ts`)

| Data Domain | Redis Key Pattern | TTL | Purpose |
| :--- | :--- | :--- | :--- |
| Token Spot Prices | `exit:spot:v1:<mint>` | **60s** | Avoid CoinGecko `429` across scans |
| Token Pools Metadata | `exit:pools:v1:<mint>` | **60s** | Pool `dex`, `reserve_in_usd`, `volume_24h` |
| Pool Liquidity Events | `exit:drain:v1:<poolAddress>` | **120s** | Cache PumpSwap/Meteora `liquidity_events` & heuristic result |
| Full Portfolio Scan | `exit:portfolio:v1:<walletAddress>` | **30s** | Sub-second repeat reads & Demo Wallets |
| Coalescing Lock | `exit:lock:v1:<cacheKey>` | **10s** | Single-flight deduplication (`SET NX EX 10`) |
| Reserve Baseline | `exit:pool-baseline:v1:<poolAddress>` | **24h** | Reference `reserve_in_usd` for non-event DEX fallback |

- **Single-Flight Request Coalescing:** Before invoking upstream Helius/CoinGecko/Jupiter pipelines on a cache miss, `redis.ts` combines an in-process `Map<string, Promise<T>>` (for concurrent requests in the same serverless isolate) with a short Redis `SET NX EX 10` lock (`exit:lock:v1:<cacheKey>`). Secondary callers wait briefly (`150ms` backoff up to `~2s`) to read the populated cache entry before falling back to live execution.
- **Graceful Fallback:** Every Redis read/write is wrapped in a `try/catch` with a short operation timeout (`~800ms`). If Upstash Redis is down or unconfigured, `redis.ts` returns `null` / `degradedCache = true` and the route handler completes cleanly using live upstream calls.
- **Demo Wallets Warm-Cache Design:** `src/lib/demo-wallets.ts` defines the 3 curated presets:
  1. `"Heavy Meme Bag"` — high paper value with heavy slippage haircut.
  2. `"Drained Liquidity Pool"` — wallet holding tokens in a recently drained PumpSwap/Meteora pool (`Liquidity Drained` / `Rút thanh khoản gần đây`).
  3. `"Long-Tail Portfolio"` — mixed bag including `USDC`/`SOL` plus trapped `NO_ROUTE` tokens (`Kẹt thanh khoản` / `$0 Real Exit`).
  A `bun` warm-cache script / internal warmup helper pre-populates `exit:portfolio:v1:<walletAddress>` and pool keys prior to live demo runs so clicking any preset renders in `< 500ms`.

---

### 7. Non-Custodial Client Signing & 4-Tier UX Architecture

- **Wallet Integration:** Root layout wraps the app in `@solana/wallet-adapter-react` (`ConnectionProvider`, `WalletProvider` with `PhantomWalletAdapter` and `SolflareWalletAdapter`, `WalletModalProvider`).
- **4-Tier Dashboard Layout (`src/app/page.tsx` & `src/components/`):**
  - **Tier 1 (`WowHeroCards.tsx` top bar):** Instant read-only wallet input, top-right Connect Wallet button, and the 3 Demo Wallet buttons (`"Heavy Meme Bag"`, `"Drained Liquidity Pool"`, `"Long-Tail Portfolio"`).
  - **Tier 2 (`WowHeroCards.tsx` hero):** Side-by-side cards — Left: **Paper Value (`Trên giấy`)**; Right: **Real Exit Value (`Bán được thật`)** in warning red/orange with **`-$X (-Y% Liquidity Haircut)`** (`Hao hụt thanh khoản`) and visual Haircut progress bar.
  - **Tier 3 (`TokenExitTable.tsx`):** 5-column table sorted by USD loss descending (`Token & Balance`, `Paper vs. Exit`, `Pool & Drain Status`, `Trạng thái thanh khoản`, `Hành động`), explicitly rendering **`Trapped / No Route`**, **`$0 Real Exit`**, **`Kẹt thanh khoản`**, and **`Liquidity Drained`** / **`Rút thanh khoản gần đây`** badges plus **`Smart Split`** and **`Exit Now`** actions.
  - **Tier 4 (`SmartSplitDrawer.tsx`):** Compares `1x (100%)`, `4x (25%)`, and `10x (10%)` with interval minutes and green USD savings callout. Selecting a strategy guides the user through explicit pre-sign confirmation modal details and triggers `POST /api/exit/swap-tx` per tranche, deserializing `VersionedTransaction` in the browser for Phantom/Solflare signature.
- **Required UI States:** Skeleton loader while scanning, empty-wallet notice, `>25` token truncation banner, `ILLIQUID / TRAPPED` row states, and explicit transaction preview before wallet signature prompt.

## Risks / Trade-offs

- **[Upstream API latency spikes or Jupiter `429` during uncached 25-token scans]** → Bound Jupiter quote concurrency (max 4–5 parallel requests), enforce per-request `AbortSignal.timeout`, cache spot/pools (`60s`) and portfolio scans (`30s`) in Upstash Redis, and pre-warm the 3 Demo Wallets before stage demos.
- **[Upstash Redis network blip or misconfigured credentials]** → Wrap all Redis calls in defensive `try/catch` with fast timeouts; degrade gracefully (`degradedCache: true`) to live upstream fetches rather than failing the scan with `500`.
- **[Inaccurate `Smart Split` multi-tranche projection in rapidly moving pools]** → Clearly label `4x` and `10x` outputs as simulated estimates assuming partial pool arbitrage recovery between intervals (`clamp(..., 5, 60)` minutes), and refresh the live Jupiter quote via `POST /api/exit/swap-tx` right before each client signature.
- **[Non-PumpSwap / non-Meteora DEXes lack `liquidity_events` in CoinGecko]** → Use `reserve_in_usd` baseline delta and position-to-reserve heuristics (`detectionMethod: 'reserve_heuristic'`) and label the detection source transparently in Drain Radar.
- **[Section 1.2 vs. 1.5 route mismatch during implementation]** → Standardize exclusively on `GET /api/pools/[poolAddress]/drain-radar` and include `POST /api/exit/swap-tx` across `design.md`, `specs/`, and `tasks.md`.
