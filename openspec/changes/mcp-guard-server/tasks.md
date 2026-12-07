# Tasks

## 1. Dependency & Shared Infrastructure

- [ ] 1.1 Add `@modelcontextprotocol/sdk` with `bun add`, then confirm `@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js` resolves and the SDK accepts Zod v4 schemas (a tiny typecheck file). If either fails, switch to the `mcp-handler` fallback and note it in design.md. Verify that `bun run typecheck` passes.
- [ ] 1.2 Extend `src/lib/env.ts` and `.env.example` with optional `MCP_API_KEY` (and optional `MCP_RATE_LIMIT_PER_MIN`, default 60). Verify `bun test src/lib/env.test.ts` passes with new cases.
- [ ] 1.3 Create `src/lib/rate-limit.ts` (Redis fixed window + in-memory fallback + client IP extraction). Verify `src/lib/rate-limit.test.ts` covers under/over limit, `Retry-After`, and the Redis-down fallback.
- [ ] 1.4 Extract `isValidSolanaAddress`, `usdToInputRaw`, and `buildSafeBuyTransaction` into `src/lib/safe-buy.ts` and make `src/app/api/exit/swap-tx/route.ts` delegate to them. Verify `bun test src/app/api/exit/swap-tx/route.test.ts` passes unchanged.

## 2. Agent Policy & Tool Adapters

- [ ] 2.1 Implement the pure `decideAgentBuy` in `src/lib/safe-buy.ts`. Verify unit tests cover: TRAP refuse, HIGH_RISK refuse without ack, HIGH_RISK build with ack, clip above the 5% Max Safe Buy, no clip when `exceedsSampledMax`, and pass-through.
- [ ] 2.2 Create `src/lib/mcp/tools.ts` with adapters `checkTokenGuard`, `simulateLpDrain`, `checkDumpPressure`, `discoverSolanaTokens`, and `buildSafeBuyTx`. Each returns `{ text, structured }`, applies `applyDumpPressureEscalation` (2s budget), and maps errors to `isError`. Verify `src/lib/mcp/tools.test.ts` covers the happy path on demo mints (no keys), invalid mint, drain-range error, limit clamp, and the clipped buy.

## 3. MCP Server & Route

- [ ] 3.1 Create `src/lib/mcp/server.ts` (`createGuardMcpServer` registering the 5 tools with Zod input schemas, `structuredContent`, and descriptions written for agents).
- [ ] 3.2 Create `src/app/api/mcp/route.ts` (`POST`/`GET`/`DELETE`, auth → rate limit → stateless transport with `enableJsonResponse`). Verify `route.test.ts` covers `initialize` + `tools/list` returning 5 tools, `tools/call check_token_guard` on a demo mint, `-32700` on bad JSON, `401` with the key set, and `429` over the limit.
- [ ] 3.3 Verify with a real client: run `bunx @modelcontextprotocol/inspector` against `http://localhost:3000/api/mcp` with `bun run dev`. Confirm that all 5 tools list and that `build_safe_buy_tx` with `buyUsd: 10000` on the `Safe Liquid Entry` demo returns `clipped: true` (or the documented outcome for that fixture).

## 4. Landing Integration & Docs

- [ ] 4.1 Build `src/components/AgentIntegrationModal.tsx` (origin-derived URL, Claude Desktop / Cursor / Antigravity config tabs, copy-to-clipboard toast, example prompt) and add a "Use with AI agents" trigger in `src/components/LandingClient.tsx`. Verify `AgentIntegrationModal.test.tsx` passes (renders the URL, copy fires the toast).
- [ ] 4.2 Document the MCP server (endpoint, 5 tools, policy rules, `MCP_API_KEY`, client config) in `README.md` and `treefrog_guard_architecture.md`, and add a note to `openspec/changes/telegram-bot-and-mcp-guard/proposal.md` that its MCP scope is superseded by `mcp-guard-server`. Verify the README config snippet connects with the inspector.

## 5. Integration Check

- [ ] 5.1 Run `bun run typecheck`, `bun run lint`, `bun test`, and `bun run build`, and confirm all pass with zero errors.
