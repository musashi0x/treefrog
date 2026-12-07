# Tasks

## 1. Environment Config & Shared Infrastructure

- [ ] 1.1 Extend `src/lib/env.ts` and `.env.example` with optional `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME`, and `MCP_API_KEY`, and verify `bun test src/lib/env.test.ts` passes with new cases for optional/present values.
- [ ] 1.2 Create `src/lib/rate-limit.ts` implementing Redis-backed fixed-window rate limiting (`checkRateLimit`) and atomic 60-second cooldown deduplication (`acquireCooldown`) with automatic in-memory fallback when Redis is unavailable, and verify unit tests in `src/lib/rate-limit.test.ts` pass.
- [ ] 1.3 Extract shared unsigned Safe Buy transaction building (including `USDC`/`SOL` USD-to-base-unit conversion and `TRAP_UNSELLABLE` rejection) into `src/lib/safe-buy.ts`, refactor `src/app/api/exit/swap-tx/route.ts` to delegate to it, and verify `bun test src/app/api/exit/swap-tx/route.test.ts` passes with zero regressions.

## 2. Stateless Streamable HTTP MCP Server

- [ ] 2.1 Create `src/lib/mcp.ts` implementing MCP Streamable HTTP JSON-RPC 2.0 dispatch (`initialize`, `notifications/initialized`, `ping`, `tools/list`, `tools/call`) and the four Guard tools (`check_token_guard`, `simulate_lp_drain`, `discover_solana_tokens`, `build_safe_buy_tx`) backed by `generateTokenGuardReport`, `simulateLpDrainStress`, discovery pool fetching, and `src/lib/safe-buy.ts`, and verify unit tests in `src/lib/mcp.test.ts` cover happy paths, invalid params, and `TRAP_UNSELLABLE` rejection.
- [ ] 2.2 Create `src/app/api/mcp/route.ts` exposing `POST /api/mcp` and `GET /api/mcp` with optional `MCP_API_KEY` Bearer auth and per-IP Redis rate limiting (`401` on invalid Bearer token when configured, `429` with `Retry-After` when throttled), and verify route tests in `src/app/api/mcp/route.test.ts` pass.

## 3. Telegram Guard Bot Webhook & Setup Script

- [ ] 3.1 Create `src/lib/telegram.ts` implementing bare Solana mint extraction (ignoring tx signatures and non-token text), `/start` and `/check <mint> [size]` command parsing, compact `<64`-byte callback payload encoding/decoding (`g:s:<size>:<mint>`, `g:d:<drainPct>:<size>:<mint>`), canonical Guard caption & inline keyboard formatting (omitting `Safe Buy Blink` on `TRAP_UNSELLABLE`), and Telegram Bot API fetch helpers (`sendChatAction`, `sendPhoto` with `sendMessage` fallback, `editMessageMedia`, `editMessageCaption`, `answerCallbackQuery`), and verify unit tests in `src/lib/telegram.test.ts` pass.
- [ ] 3.2 Create `src/app/api/telegram/webhook/route.ts` handling `POST /api/telegram/webhook` with `X-Telegram-Bot-Api-Secret-Token` verification, per-chat rate limiting, 60-second `(chatId, mint)` cooldown for bare-mint auto-detection (bypassed by `/check`), OG card photo replies, and interactive size / `-50% LP` callback handling, and verify route tests in `src/app/api/telegram/webhook/route.test.ts` pass.
- [ ] 3.3 Add `scripts/set-telegram-webhook.ts` and `"telegram:set-webhook"` script in `package.json` to register the webhook URL, secret token, and `/start` + `/check` bot commands, and document Telegram Bot + MCP setup in `README.md`; verify `bun run scripts/set-telegram-webhook.ts --help` prints usage cleanly.

## 4. Web UI Integration Discovery Modal

- [ ] 4.1 Create `src/components/IntegrationsModal.tsx` using Radix Dialog + Toast to display the Telegram Bot link (`t.me/<username>` or setup note), group usage hints, live `<origin>/api/mcp` URL, and a one-click copyable MCP JSON client config snippet, and wire a compact "Telegram Bot & MCP" trigger into `src/components/LandingClient.tsx`; verify component tests in `src/components/IntegrationsModal.test.tsx` pass.

## 5. End-to-End Verification

- [ ] 5.1 Run `bun run typecheck`, `bun run lint`, `bun test`, and `bun run build` across the full workspace and confirm all checks pass with zero errors.
