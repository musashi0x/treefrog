# Design

## Context

See `proposal.md` for motivation and scope. Treefrog Guard is a Next.js App Router application (`src/app/api/**`) powered by shared domain modules:
- `src/lib/token-report.ts` (`generateTokenGuardReport`) orchestrates Jupiter Swap V2 round-trip quotes, CoinGecko Onchain metadata/Drain Radar, optional Helius combined-bag holdings, and 30s Redis caching with deterministic demo-scenario fallbacks.
- `src/lib/exit-math.ts` (`simulateLpDrainStress`) computes pure AMM reserve-drain projections.
- `src/app/api/og/route.tsx` renders `1200x630` PNG Guard cards via `/api/og?mint=<mint>&size=<usd>`.
- `src/app/api/actions/guard/route.ts` serves Solana Actions / Blinks (`Safe Entry Check`).
- `src/app/api/exit/swap-tx/route.ts` builds unsigned Jupiter Swap V2 transactions and rejects `TRAP_UNSELLABLE` mints.
- `src/lib/redis.ts` wraps `@upstash/redis` with an 800ms timeout and automatic in-memory fallback (`enableMemoryFallback`).

This design adds two thin distribution/agent adapters—Telegram Bot webhook (`/api/telegram/webhook`) and Streamable HTTP MCP (`/api/mcp`)—inside the same Next.js deployment so both reuse the exact same Guard math, caching, and trap-blocking invariants with zero duplicated logic.

## Goals / Non-Goals

**Goals:**
- Reuse `generateTokenGuardReport`, `simulateLpDrainStress`, discovery pool fetching, and unsigned Safe Buy transaction building directly in-process (no HTTP self-calls for data).
- Keep both `/api/telegram/webhook` and `/api/mcp` completely stateless across serverless/container instances using Upstash Redis (with in-memory fallback for local dev/tests) for rate limits and Telegram bare-mint cooldowns.
- Keep zero heavy new runtime dependencies: implement Streamable HTTP MCP JSON-RPC 2.0 and Telegram Bot API `fetch` calls directly with Zod validation.
- Enforce identical safety invariants across Web, Blinks, Telegram, and MCP: `TRAP_UNSELLABLE` tokens never produce executable Safe Buy links or swap transactions.

**Non-Goals:**
- Persistent database storage (Postgres/SQLite) for per-group bot settings, watchlists, or user accounts.
- Custodial wallet management or server-side transaction signing for either Telegram users or AI agents.
- Stateful SSE MCP sessions or WebSocket long-polling bot daemons.

## Decisions

### 1. Stateless Streamable HTTP MCP (JSON-RPC 2.0) without external SDK
- **Choice**: Implement `POST /api/mcp` (and `GET /api/mcp` metadata) directly in `src/lib/mcp.ts` + `src/app/api/mcp/route.ts` following MCP Streamable HTTP JSON-RPC 2.0 (`initialize`, `notifications/initialized`, `ping`, `tools/list`, `tools/call`) using existing `zod` for input validation.
- **Rationale**: Next.js App Router route handlers run in stateless request/response lifecycles. A focused ~250-line JSON-RPC dispatcher avoids stateful session-store overhead, Node/Edge compatibility friction from heavy transport adapters, and keeps bundle size and testability tight.
- **Alternative considered**: Installing `@modelcontextprotocol/sdk` with SSE transport. Rejected because SSE requires long-lived stateful connections incompatible with standard stateless Next.js deployments without external pub/sub.

### 2. Shared Safe Buy Transaction Service (`src/lib/safe-buy.ts`)
- **Choice**: Extract the core unsigned Safe Buy transaction logic (USD-to-base-unit conversion for `USDC`/`SOL`, `TRAP_UNSELLABLE` guard check via Jupiter exit quote, and `buildUnsignedSwapTx`) from `src/app/api/exit/swap-tx/route.ts` into `src/lib/safe-buy.ts`, then call it from both `POST /api/exit/swap-tx` and MCP `build_safe_buy_tx`.
- **Rationale**: Prevents divergence between the web Safe Buy flow and agent `build_safe_buy_tx`, guaranteeing both enforce the same `TRAP_UNSELLABLE` rejection and `USDC`/`SOL` base-unit validation.
- **Alternative considered**: Having MCP call `POST /api/exit/swap-tx` over HTTP. Rejected because loopback HTTP requests are brittle behind reverse proxies, Docker networks, and local dev ports.

### 3. Telegram Webhook + Compact Callback Data Codec (`src/lib/telegram.ts`)
- **Choice**: Handle Telegram `message` and `callback_query` updates in `POST /api/telegram/webhook`. Encode inline button callbacks within Telegram's 64-byte `callback_data` limit using a compact format:
  - Size switch: `g:s:<sizeUsd>:<mint>` (max ~54 bytes, well under 64 bytes)
  - LP drain stress toggle: `g:d:<drainPct>:<sizeUsd>:<mint>` (e.g., `g:d:50:1000:<44-char-mint>` = 56 bytes, under 64 bytes)
- **Rationale**: Avoids server-side callback session storage in Redis so inline buttons on older Telegram messages continue working indefinitely.
- **Photo vs caption update on callback**: When a user taps a size preset (`$250`, `$1k`, `$5k`, `$10k`), call `editMessageMedia` with the updated `/api/og?mint=<mint>&size=<sizeUsd>` URL and refreshed caption/keyboard (falling back to `editMessageCaption` if `editMessageMedia` fails). When a user taps `-50% LP`, call `editMessageCaption` to append/toggle the 50% LP drain stress breakdown instantly without re-rendering the PNG.
- **Alternative considered**: Storing short callback IDs in Redis. Rejected because expired Redis keys would break buttons on older messages in group chats.

### 4. Unified Redis Rate-Limit & Cooldown Helper (`src/lib/rate-limit.ts`)
- **Choice**: Add a small `src/lib/rate-limit.ts` module reusing `RedisCache` / Upstash Redis (with in-memory Map fallback when Redis is unconfigured or times out):
  - Fixed-window counter (`rl:mcp:ip:<ip>:<window>` at 30 req/min; `rl:tg:chat:<chatId>:<window>` at 15 req/min).
  - Atomic `SET NX EX 60` cooldown key (`cd:tg:mint:<chatId>:<mint>`) for bare-mint auto-detection.
- **Rationale**: Reuses the repo's existing Redis resilience pattern (800ms timeout, graceful degradation to in-memory store in dev/tests) without introducing new infrastructure.

### 5. Optional Auth Defaults (`src/lib/env.ts`)
- **Choice**: Add optional env vars `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME`, and `MCP_API_KEY` to `envSchema`.
  - `/api/mcp`: open when `MCP_API_KEY` is unset; enforces constant-time Bearer token check when set.
  - `/api/telegram/webhook`: verifies `X-Telegram-Bot-Api-Secret-Token` via constant-time comparison when `TELEGRAM_WEBHOOK_SECRET` is set; returns `503` if `TELEGRAM_BOT_TOKEN` is missing when attempting to send replies.
- **Rationale**: Keeps local dev, CI tests, and public demos frictionless while supporting locked-down production deployments via env config.

### 6. Compact Web Discovery Modal (`src/components/IntegrationsModal.tsx`)
- **Choice**: Add a compact trigger button (`Telegram Bot & MCP`) in `LandingClient` that opens a Radix Dialog (`@radix-ui/react-dialog`, already installed) showing the Telegram bot link (`https://t.me/<username>`), group usage instructions, resolved `<origin>/api/mcp` URL, and a copyable JSON MCP client config snippet.
- **Rationale**: Reuses existing Radix Dialog and Toast primitives, keeps the landing page uncluttered, and makes both surfaces immediately discoverable for users and evaluators.

## Risks / Trade-offs

- **Telegram `sendPhoto` fetching `/api/og` on `localhost`** → Telegram servers cannot fetch `http://localhost:3000/api/og` during local tunneling unless `NEXT_PUBLIC_APP_URL` is a public HTTPS URL. Mitigation: resolve public origin from `NEXT_PUBLIC_APP_URL` (falling back to forwarded request headers), and if `sendPhoto` fails due to unreachable image URL, automatically fall back to `sendMessage` with the full Guard caption and inline keyboard so the bot still responds reliably.
- **Jupiter + CoinGecko latency inside Telegram webhook** → Telegram expects webhook responses promptly (~10s). Mitigation: `generateTokenGuardReport` already runs bounded-concurrency quotes with a 30s Redis cache; send `sendChatAction(chatId, 'typing')` immediately before computing the report, and return HTTP `200` even on upstream errors while sending a clean user-facing error reply.
- **False-positive Solana mint extraction in group chat text** → Wallet addresses or transaction signatures look like base58 strings. Mitigation: match 32–44 char base58 tokens surrounded by whitespace/punctuation (excluding 87–88 char tx signatures and URL paths except known DEX/explorer token URLs), validate with `PublicKey`, and skip known quote-only mints (`USDC`, `SOL`) unless explicitly passed to `/check`.
- **In-memory rate-limit fallback in multi-instance serverless** → If Upstash Redis is unconfigured, per-instance memory maps do not share counts across instances. Mitigation: document Upstash Redis as recommended for production and use Redis whenever `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` are set.
