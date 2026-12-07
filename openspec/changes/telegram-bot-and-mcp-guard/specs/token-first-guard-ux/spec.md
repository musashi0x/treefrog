# Spec Delta

## ADDED Requirements

### Requirement: Telegram Bot and MCP Integration Discovery Modal
The Treefrog Guard web UI SHALL provide a compact "Telegram Bot & MCP" discovery trigger on the landing page that opens a modal displaying:
- A direct link to open the Treefrog Guard Telegram Bot (`https://t.me/<bot_username>` when `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` is configured, or clear setup guidance when unset) along with group-chat usage instructions (`/check <mint> [size]` and bare-mint auto-detection).
- The live Streamable HTTP MCP endpoint URL (`<origin>/api/mcp`) and a one-click copyable JSON client configuration snippet listing the four Guard tools (`check_token_guard`, `simulate_lp_drain`, `discover_solana_tokens`, `build_safe_buy_tx`).

#### Scenario: User opens the Telegram Bot & MCP modal on the landing page
- **WHEN** a user clicks the "Telegram Bot & MCP" trigger on `/`
- **THEN** a modal opens displaying the Telegram bot link/usage instructions, the resolved `/api/mcp` endpoint URL, and a working Copy button for the MCP JSON config snippet
