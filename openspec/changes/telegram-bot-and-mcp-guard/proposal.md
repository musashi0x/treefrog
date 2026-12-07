# Proposal

## Why

Solana traders rarely leave Telegram alpha groups to paste a contract address into a web app before aping, and autonomous AI trading agents need a standardized, machine-readable pre-trade safety gate before signing swaps. Exposing Treefrog Guard's existing round-trip simulation, `Max Safe Buy`, LP drain stress test, dynamic OG cards, and Solana Blinks through both a native Telegram Bot and a Streamable HTTP MCP server puts pre-trade protection directly where human traders and AI agents already act.

## What Changes

- Add a Telegram Bot webhook endpoint (`POST /api/telegram/webhook`) backed by the shared Treefrog Guard engine (`generateTokenGuardReport`, `/api/og`, and `/api/actions/guard`) with:
  - Auto-detection of bare Solana token mints in both DMs and group chats, guarded by a 60-second Redis cooldown per `(chatId, mint)` pair to prevent chat spam.
  - Explicit `/start` and `/check <mint> [size]` commands.
  - Photo replies using the dynamic `/api/og` card, a concise Treefrog Guard verdict caption (`Trap Verdict`, `Round-Trip Cost`, `Entry/Exit Impact`, `Max Safe Buy` thresholds, Drain Radar alert), and interactive inline buttons (`$250`, `$1k`, `$5k`, `$10k` size presets, `-50% LP` drain stress check, `Open Full Guard`, and `Safe Buy Blink` disabled/omitted for `TRAP_UNSELLABLE` mints).
  - Telegram `X-Telegram-Bot-Api-Secret-Token` header verification when `TELEGRAM_WEBHOOK_SECRET` is configured, plus per-chat Redis rate limiting.
  - A `bun run telegram:set-webhook` CLI script to register the webhook and bot commands cleanly.
- Add a stateless Streamable HTTP MCP endpoint (`POST /api/mcp`, `GET /api/mcp` capability metadata) exposing four tools for AI agents:
  - `check_token_guard` — full pre-trade Guard report (round-trip curve, `Max Safe Buy`, Drain Radar, security flags, optional connected-wallet combined-bag impact).
  - `simulate_lp_drain` — AMM LP drain stress test at any `0%`–`90%` reserve removal percentage.
  - `discover_solana_tokens` — live CoinGecko Solana `trending` and `new` pools feed (with deterministic demo fallback).
  - `build_safe_buy_tx` — non-custodial unsigned Jupiter Swap V2 transaction builder (`USDC`/`SOL -> Token`) that strictly rejects `TRAP_UNSELLABLE` mints.
  - Open by default with Redis per-IP rate limiting, plus optional `Authorization: Bearer <MCP_API_KEY>` enforcement when `MCP_API_KEY` is configured.
- Add a compact "Telegram Bot & MCP" discovery strip/modal in the web UI (`LandingClient`) so users and developers can open the Telegram bot and copy a ready-to-paste MCP client configuration snippet.

## Capabilities

### New Capabilities
- `telegram-guard-bot`: Webhook-driven Telegram bot for instant Solana pre-trade Guard checks in DMs and groups with OG card replies, interactive inline size/LP-drain controls, Blink links, cooldowns, and secret-token verification.
- `mcp-guard-server`: Stateless Streamable HTTP MCP server exposing Treefrog Guard pre-trade intelligence, LP drain simulation, token discovery, and trap-blocked unsigned Safe Buy transaction building for AI agents.

### Modified Capabilities
- `token-first-guard-ux`: Add a compact "Telegram Bot & MCP" discovery trigger and modal in the web UI presenting the bot link and copyable MCP client configuration.

## Impact

- **New API routes**: `src/app/api/telegram/webhook/route.ts`, `src/app/api/mcp/route.ts`.
- **New shared libraries**: `src/lib/rate-limit.ts` (Redis-backed rate limiting + cooldown helper with memory fallback), `src/lib/telegram.ts` (Telegram Bot API client, mint parser, caption/keyboard formatter, callback payload codec), `src/lib/mcp.ts` (Streamable HTTP JSON-RPC 2.0 MCP dispatcher and tool handlers), `src/lib/safe-buy.ts` (shared unsigned Safe Buy transaction helper reused by `/api/exit/swap-tx` and MCP `build_safe_buy_tx`).
- **Modified modules**: `src/lib/env.ts` (add optional `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME`, `MCP_API_KEY`), `.env.example`, `package.json` (`telegram:set-webhook` script), `src/components/LandingClient.tsx` (compact Telegram Bot & MCP modal/strip), `README.md`.
- **New scripts & tests**: `scripts/set-telegram-webhook.ts`, unit & route tests for rate limiting, Telegram webhook, MCP server, and UI modal.
- **No breaking changes** to existing Guard endpoints, Blinks, or web routes.
