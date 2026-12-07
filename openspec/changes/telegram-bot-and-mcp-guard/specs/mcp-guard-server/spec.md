# Spec Delta

## Purpose

Exposes Treefrog Guard's pre-trade liquidity simulation, LP drain stress testing, live token discovery, and trap-blocked unsigned Safe Buy transaction building through a stateless Streamable HTTP Model Context Protocol (MCP) server for AI trading and research agents.

## ADDED Requirements

### Requirement: Stateless Streamable HTTP MCP Endpoint
The system SHALL expose `POST /api/mcp` implementing JSON-RPC 2.0 MCP methods (`initialize`, `notifications/initialized`, `ping`, `tools/list`, `tools/call`) over stateless HTTP without requiring sticky sessions, and `GET /api/mcp` returning human- and machine-readable server metadata and available tool names.

#### Scenario: Agent initializes and lists tools
- **WHEN** an MCP client sends `initialize` followed by `tools/list` to `POST /api/mcp`
- **THEN** the server returns a valid JSON-RPC 2.0 response with protocol version, server capabilities (`tools`), and JSON Schemas for `check_token_guard`, `simulate_lp_drain`, `discover_solana_tokens`, and `build_safe_buy_tx`

#### Scenario: Unknown method or malformed JSON-RPC request
- **WHEN** a client sends invalid JSON or an unsupported JSON-RPC method to `POST /api/mcp`
- **THEN** the server returns a standards-compliant JSON-RPC 2.0 error object (`-32700` Parse error or `-32601` Method not found)

### Requirement: MCP Pre-Trade Guard Tool Suite
The MCP server SHALL expose four tools backed by the shared Treefrog Guard engine:
1. `check_token_guard`: accepts `mint` (required), `buyUsd` (optional, default `1000`), `walletAddress` (optional), and `forceRefresh` (optional), returning structured `TokenGuardReportResponse` data plus a concise text summary.
2. `simulate_lp_drain`: accepts `mint` (required), `buyUsd` (optional, default `1000`), and `drainPercent` (`0`–`90`, default `50`), returning post-drain exit proceeds, effective round-trip loss, and trap verdict.
3. `discover_solana_tokens`: accepts `kind` (`trending` or `new`, default `trending`) and `limit` (optional, default `10`, max `20`), returning live CoinGecko Solana pools with deterministic demo fallback when upstream keys are absent.
4. `build_safe_buy_tx`: accepts `userPublicKey`, `targetMint`, `buyUsd` (or base-unit `amountRaw`), `inputAsset` (`USDC` or `SOL`, default `USDC`), and `slippageBps` (optional, default `100`), returning an unsigned base64 Jupiter Swap V2 transaction and route metadata while strictly blocking `TRAP_UNSELLABLE` mints.

#### Scenario: Agent checks token safety before trading
- **WHEN** an agent calls `check_token_guard` with a valid Solana mint and `buyUsd: 2500`
- **THEN** the tool returns `isError: false` with both a concise verdict text block and structured JSON containing `verdict`, `roundTripCostPct`, `maxSafeBuy`, `drainRadar`, and `tokenSecurity`

#### Scenario: Agent simulates 50% LP drain
- **WHEN** an agent calls `simulate_lp_drain` with a valid mint and `drainPercent: 50`
- **THEN** the tool returns the baseline and post-50%-drain exit proceeds, total loss percentage, and post-drain verdict

#### Scenario: Agent attempts to build a Safe Buy transaction on an unsellable trap
- **WHEN** an agent calls `build_safe_buy_tx` for a token classified as `TRAP_UNSELLABLE`
- **THEN** the tool returns `isError: true` explaining that the token is unsellable / trapped and does not return an executable swap transaction

### Requirement: Optional Bearer Authentication and Per-IP Rate Limiting
The `/api/mcp` endpoint SHALL be open by default when `MCP_API_KEY` is unset, enforce `Authorization: Bearer <MCP_API_KEY>` (returning HTTP `401` on missing or invalid credentials) whenever `MCP_API_KEY` is configured, and apply Redis-backed per-IP rate limiting (returning HTTP `429` with `Retry-After` when exceeded, with graceful in-memory fallback when Redis is unavailable).

#### Scenario: Open access when MCP_API_KEY is unset
- **WHEN** `MCP_API_KEY` is not configured and a client within the IP rate limit calls `POST /api/mcp`
- **THEN** the request succeeds without an `Authorization` header

#### Scenario: Unauthorized request when MCP_API_KEY is configured
- **WHEN** `MCP_API_KEY` is configured and a client calls `POST /api/mcp` without a matching Bearer token
- **THEN** the endpoint returns HTTP `401` before executing any tool

#### Scenario: Per-IP rate limit exceeded
- **WHEN** a client IP exceeds the configured per-minute request limit on `/api/mcp`
- **THEN** the endpoint returns HTTP `429` with a `Retry-After` header
