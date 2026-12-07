# Spec Delta

## ADDED Requirements

### Requirement: Stateless Streamable HTTP MCP Endpoint
The system SHALL expose an MCP server at `/api/mcp` that implements the MCP Streamable HTTP transport in stateless mode. Every request is self-contained, no `Mcp-Session-Id` is issued, and the endpoint works behind serverless deployments without sticky sessions.

#### Scenario: Agent initializes and lists tools
- **WHEN** an MCP client sends `initialize` and then `tools/list` to `POST /api/mcp`
- **THEN** the server returns valid JSON-RPC 2.0 responses with the protocol version, `tools` capability, and input schemas for `check_token_guard`, `simulate_lp_drain`, `check_dump_pressure`, `discover_solana_tokens`, and `build_safe_buy_tx`

#### Scenario: Malformed request
- **WHEN** a client sends invalid JSON or an unknown JSON-RPC method
- **THEN** the server returns a JSON-RPC 2.0 error (`-32700` parse error or `-32601` method not found) without executing any tool

#### Scenario: Standard client compatibility
- **WHEN** the endpoint URL is configured as a remote Streamable HTTP server in an off-the-shelf MCP client
- **THEN** the client connects, lists the five tools, and successfully calls `check_token_guard` on a demo scenario mint

### Requirement: Pre-Trade Guard Tools
Every tool SHALL validate its input against its schema. Each SHALL return both a concise human-readable text summary and structured JSON content. Invalid input or upstream failure SHALL return `isError: true` with an explanatory message instead of a protocol error.

#### Scenario: check_token_guard
- **WHEN** an agent calls `check_token_guard` with a valid `mint` and `buyUsd: 2500`
- **THEN** the result includes `verdict`, `verdictReasons`, `roundTripCostPct`, `entryImpactPct`, `exitImpactPct`, `maxSafeBuy` (2/5/10%), Drain Radar status, and token security flags; when dump-pressure data is available, it includes the dump-pressure-escalated verdict and reason

#### Scenario: simulate_lp_drain
- **WHEN** an agent calls `simulate_lp_drain` with a valid mint and `drainPercent: 50`
- **THEN** the result includes baseline and post-drain exit proceeds, projected round-trip loss %, and post-drain verdict; `drainPercent` outside `0–90` returns `isError: true`

#### Scenario: check_dump_pressure
- **WHEN** an agent calls `check_dump_pressure` with a valid mint and `buyUsd`
- **THEN** the result includes each cohort's dump size and projected `exitValueDropPct`, the worst cohort, and the escalation outcome, or `available: false` with a reason

#### Scenario: discover_solana_tokens
- **WHEN** an agent calls `discover_solana_tokens` with `kind: "new"` and `limit: 5`
- **THEN** the result contains at most 5 Solana pools with mint, symbol, liquidity, and 24h volume; `limit` above 20 is clamped to 20

#### Scenario: Invalid mint
- **WHEN** any tool receives a malformed Solana mint
- **THEN** it returns `isError: true` with "invalid Solana mint" and makes no upstream calls

### Requirement: Policy-Enforcing Safe Buy for Agents
`build_safe_buy_tx` SHALL return an unsigned Jupiter buy transaction only after a guard check at the requested size. It SHALL refuse `TRAP_UNSELLABLE`, refuse `HIGH_RISK` unless `acknowledgeRisk` is `true`, and SHALL clip any `buyUsd` above the 5% Max Safe Buy down to that size, reporting `requestedBuyUsd`, `executedBuyUsd`, and `clipped`.

#### Scenario: Agent tries to buy an unsellable token
- **WHEN** an agent calls `build_safe_buy_tx` for a mint whose verdict is `TRAP_UNSELLABLE`
- **THEN** the tool returns `isError: true` explaining that the token is unsellable, and no transaction

#### Scenario: HIGH_RISK without acknowledgement
- **WHEN** the verdict is `HIGH_RISK` and `acknowledgeRisk` is absent or `false`
- **THEN** the tool returns `isError: true` listing the verdict reasons and stating that `acknowledgeRisk: true` is required

#### Scenario: Oversized order is clipped
- **WHEN** an agent requests `buyUsd: 10000` and the 5% Max Safe Buy is `$2,100`
- **THEN** the tool returns an unsigned transaction for `$2,100`, with `clipped: true`, `requestedBuyUsd: 10000`, `executedBuyUsd: 2100`, and a text summary explaining the clip

#### Scenario: Safe order passes through
- **WHEN** the verdict is `SAFE` or `CAUTION` and `buyUsd` is at or below the 5% Max Safe Buy
- **THEN** the tool returns a base64 unsigned transaction, route metadata, and `clipped: false`

### Requirement: Optional Authentication and Rate Limiting
`/api/mcp` SHALL be open when `MCP_API_KEY` is unset. When `MCP_API_KEY` is set, it SHALL require `Authorization: Bearer <MCP_API_KEY>`. It SHALL apply a per-IP request limit per minute, which keeps working when Redis is unavailable.

#### Scenario: Missing bearer token when a key is configured
- **WHEN** `MCP_API_KEY` is set and a request lacks a matching Bearer token
- **THEN** the endpoint returns HTTP `401` before executing any tool

#### Scenario: Rate limit exceeded
- **WHEN** one IP exceeds the per-minute limit
- **THEN** the endpoint returns HTTP `429` with a `Retry-After` header

### Requirement: Agent Integration Discovery
The landing page SHALL offer a "Use with AI agents" entry point. It SHALL show the live MCP endpoint URL derived from the current origin, a copyable client configuration snippet, and an example prompt.

#### Scenario: Copying MCP config
- **WHEN** a user opens the modal and clicks copy
- **THEN** a JSON config containing `<origin>/api/mcp` is copied to the clipboard and a confirmation toast appears
