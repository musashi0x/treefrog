# Design

## Context

- The Guard engine already exposes:
  - `generateTokenGuardReport` (cached and single-flight, with a demo fallback when keys are absent)
  - `computeLpDrainStressScenario`
  - `loadDiscoveryPools`
  - the unsigned-swap builder inside `src/app/api/exit/swap-tx/route.ts`, which holds the private `isValidSolanaAddress`, USD → base-unit conversion, and the `TRAP_UNSELLABLE` 422 rejection
- The deferred `telegram-bot-and-mcp-guard` design planned hand-rolled JSON-RPC. This change replaces that with the SDK (the user's decision).
- Next.js 16 route handlers receive Web `Request` objects. The SDK ships a web-standard Streamable HTTP transport, used here with `sessionIdGenerator: undefined`.
- `holder-dump-pressure` provides `computeDumpPressure` and `applyDumpPressureEscalation`.

## Goals / Non-Goals

**Goals:**
- Protocol compliance via the SDK, with zero session state.
- Tools are thin adapters over existing library functions. No business logic is duplicated.
- The policy decisions in `build_safe_buy_tx` are pure and unit-testable.

**Non-Goals:**
- MCP resources, prompts, sampling, SSE notifications, or OAuth.
- Server-side signing or custody.

## Decisions

### 1. SDK web-standard transport, new server per request
`/api/mcp/route.ts` exports `POST`, `GET`, and `DELETE`. Each request:
1. runs auth and rate limiting first
2. `createGuardMcpServer()` builds a fresh `McpServer({ name: 'treefrog-guard', version })` and registers the tools (Zod v4 input schemas)
3. connects a `WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })`
4. returns `transport.handleRequest(req)`

JSON responses avoid long-lived streams on serverless.

- *Alternative:* hand-rolled JSON-RPC. Rejected because of compliance drift across clients.
- *Alternative:* the `mcp-handler` adapter. Kept as a fallback if the installed SDK version lacks the web-standard transport.

`export const runtime = 'nodejs'` and `dynamic = 'force-dynamic'` apply.

### 2. Tool layer = adapters
`src/lib/mcp/tools.ts` exports plain async functions `(input) => { text, structured }`:
- they are unit-tested without the SDK
- `server.ts` only wires them up as `content: [{type:'text'}]` + `structuredContent`
- all errors map to `isError: true`, so agents get readable reasons

### 3. Shared safe-buy module + agent policy
- **Extraction.** `src/lib/safe-buy.ts` exports the pieces lifted out of the swap-tx route without behavior changes:
  - `isValidSolanaAddress`
  - `usdToInputRaw`
  - `buildSafeBuyTransaction({ userPublicKey, targetMint, inputAsset, amountRaw, slippageBps })`

  The route's existing tests guard the refactor.
- **Policy.** A pure `decideAgentBuy({ verdict, maxSafeBuy5Usd, requestedBuyUsd, acknowledgeRisk })` returns `{ action: 'refuse' | 'build', executedBuyUsd, clipped, reason }`:
  - `refuse` on `TRAP_UNSELLABLE`
  - `refuse` on `HIGH_RISK` without acknowledgement
  - clip to `maxSafeBuy.at5Pct.maxBuyUsd` when `exceedsSampledMax` is false and the request exceeds it
- **Escalated verdict.** The policy uses the dump-pressure-escalated verdict. Dump pressure is fetched with a 2s budget; on timeout, the baseline verdict applies.

### 4. Rate limiting
`src/lib/rate-limit.ts` implements a fixed window:
- Redis `INCR` + `EXPIRE` on `mcp:rl:<ip>:<minute>`, default 60/min
- an in-memory `Map` fallback when Redis is unavailable or times out (800ms op timeout already exists)
- IP from `x-forwarded-for` (first hop) or `x-real-ip`

Auth uses a constant-time compare against `MCP_API_KEY`.

### 5. Discovery modal
`AgentIntegrationModal.tsx` uses the existing Radix Dialog + Toaster:
- shows `${window.location.origin}/api/mcp`
- tabs with configs for Claude Desktop (`mcpServers` with `url`), Cursor, and Antigravity
- an example prompt: "Before buying, call check_token_guard…"

It replaces the Telegram + MCP modal planned in the deferred change.

## Risks / Trade-offs

- [SDK version without `webStandardStreamableHttp`, or Zod v4 incompatibility] → pin a version that supports both and verify on install (task 1.1). Fall back to `mcp-handler`.
- [Tool calls trigger expensive Jupiter fan-out and agents hammer them] → per-IP limit, plus the existing 30s/60s report caches.
- [Clipping surprises agents] → `clipped`, `requestedBuyUsd`, and `executedBuyUsd` are always returned, and the text summary states the clip.
- [Open endpoint abused in the demo period] → setting `MCP_API_KEY` enables auth without code changes.

## Migration Plan

Additive. The swap-tx refactor is behavior-preserving and covered by the existing tests. Mark the MCP tasks in `telegram-bot-and-mcp-guard` as superseded by this change; leave its Telegram tasks deferred.
