# Proposal

## Why

Autonomous AI trading agents are starting to sign Solana swaps without any pre-trade liquidity check. A standard, machine-readable safety gate that agents call *before* buying puts Treefrog Guard in the path of every agent trade. It also gives the hackathon demo a strong moment: an agent asks to buy `$10k`, Guard clips the order to the `$2.1k` Max Safe Buy, or refuses a honeypot outright. This change takes the MCP half of the deferred `telegram-bot-and-mcp-guard` change and builds it on the official MCP SDK, so it works with Claude, Cursor, and Antigravity clients unmodified. Telegram stays deferred.

## What Changes

- Add a stateless Streamable HTTP MCP server at `/api/mcp` (`POST`, `GET`, `DELETE`), built on the official MCP TypeScript SDK's web-standard transport, with no session state.
- Expose five tools, all backed by the shared Guard engine:
  1. `check_token_guard`: full pre-trade report summary (verdict, round-trip cost, entry/exit impact, Max Safe Buy, Drain Radar, token security). Includes dump-pressure escalation when that data is available.
  2. `simulate_lp_drain`: post-drain exit proceeds, loss, and verdict for `0–90%` drain.
  3. `check_dump_pressure`: Holder Dump Pressure cohorts and the escalation outcome (depends on the `holder-dump-pressure` change).
  4. `discover_solana_tokens`: live CoinGecko trending/new Solana pools, with demo fallback.
  5. `build_safe_buy_tx`: unsigned Jupiter Swap V2 buy transaction with **policy enforcement**:
     - blocks `TRAP_UNSELLABLE`
     - requires `acknowledgeRisk: true` for `HIGH_RISK`
     - auto-clips `buyUsd` above the 5% Max Safe Buy down to that size, and reports the clip
- Optional `MCP_API_KEY` Bearer auth, plus Redis-backed per-IP rate limiting with an in-memory fallback.
- Extract the shared Safe Buy transaction builder from `/api/exit/swap-tx` into a library module. The swap-tx route's behavior stays unchanged.
- Add an "Use with AI agents" modal on the landing page: the live MCP URL and copyable client config JSON for Claude Desktop / Cursor / Antigravity.
- The `telegram-bot-and-mcp-guard` change is superseded for its MCP scope. Its Telegram scope stays deferred.

## Capabilities

### New Capabilities
- `mcp-guard-server`: Stateless Streamable HTTP MCP endpoint, its five Guard tools, the policy-enforcing safe-buy builder for agents, auth and rate limiting, and the agent-integration discovery modal.

### Modified Capabilities
<!-- None: the swap-tx refactor keeps the existing safe-entry-execution behavior identical. -->

## Impact

- **New dependency**: `@modelcontextprotocol/sdk` (uses its existing peer `zod`, already on v4).
- **New code**:
  - `src/lib/mcp/server.ts` (tool registration), `src/lib/safe-buy.ts`, `src/lib/rate-limit.ts`
  - `src/app/api/mcp/route.ts`
  - `src/components/AgentIntegrationModal.tsx`
- **Edited**:
  - `src/app/api/exit/swap-tx/route.ts` (delegates to `safe-buy.ts`)
  - `src/lib/env.ts` + `.env.example` (`MCP_API_KEY`)
  - `src/components/LandingClient.tsx`
  - `README.md`
- **Ordering**: `check_dump_pressure` and the dump-pressure escalation inside `check_token_guard` require `holder-dump-pressure` to land first. The other tools do not.
- **Out of scope**: Telegram bot, MCP resources/prompts, OAuth, and server-side signing (transactions are always returned unsigned).
