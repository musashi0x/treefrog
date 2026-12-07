# Spec Delta

## Purpose

Provides a webhook-driven Telegram Bot interface to Treefrog Guard so Solana traders in DMs and group chats can instantly check token round-trip safety, Max Safe Buy thresholds, and LP drain stress without leaving Telegram.

## ADDED Requirements

### Requirement: Telegram Webhook Authentication and Rate Limiting
The system SHALL expose `POST /api/telegram/webhook` to process Telegram Bot API updates, verify the `X-Telegram-Bot-Api-Secret-Token` header against `TELEGRAM_WEBHOOK_SECRET` whenever that secret is configured (returning HTTP `401` on mismatch), and enforce per-chat rate limiting backed by Redis (with graceful in-memory fallback when Redis is unavailable).

#### Scenario: Reject forged webhook request when secret is configured
- **WHEN** `TELEGRAM_WEBHOOK_SECRET` is configured and a `POST /api/telegram/webhook` request arrives without a matching `X-Telegram-Bot-Api-Secret-Token` header
- **THEN** the endpoint returns HTTP `401` and does not process the update or call the Telegram Bot API

#### Scenario: Rate-limited chat receives polite throttle notice
- **WHEN** a chat exceeds the configured per-minute request quota
- **THEN** the webhook acknowledges the update with HTTP `200`, skips upstream Guard quoting, and avoids spamming repeated error replies

### Requirement: Mint Auto-Detection, Commands, and Group Cooldown
The Telegram Bot SHALL support `/start`, `/check <mint> [sizeUsd]`, and automatic detection of bare valid Solana token mint addresses in both DMs and group chats. Auto-detected bare mints SHALL be deduplicated per `(chatId, mint)` for 60 seconds so repeated pastes in active group chats do not spam duplicate cards; explicit `/check` commands SHALL bypass the auto-detect cooldown.

#### Scenario: User pastes a bare Solana mint in a DM or group chat
- **WHEN** a chat message contains a valid base58 Solana mint address and no check for that `(chatId, mint)` ran in the last 60 seconds
- **THEN** the bot runs a Pre-Trade Guard check at the default size (`$1,000`) and sends a Guard report reply

#### Scenario: Duplicate bare mint paste within cooldown window
- **WHEN** another message in the same chat repeats the same bare Solana mint within 60 seconds
- **THEN** the bot silently ignores the duplicate auto-detect trigger while still returning HTTP `200` to Telegram

#### Scenario: Explicit /check command with custom size
- **WHEN** a user sends `/check <mint> 5000`
- **THEN** the bot runs a Pre-Trade Guard check at `$5,000` regardless of the bare-mint cooldown

#### Scenario: /start onboarding message
- **WHEN** a user sends `/start`
- **THEN** the bot replies with a concise Treefrog Guard guide showing how to paste a mint, run `/check <mint> [size]`, and add the bot to a group

### Requirement: OG Card Reply, Verdict Caption, and Interactive Inline Controls
For every checked token, the Telegram Bot SHALL send a photo reply using the dynamic Treefrog Guard OG card (`/api/og?mint=<mint>&size=<usd>`), accompanied by a concise caption displaying canonical Treefrog Guard metrics (`Trap Verdict`, `Round-Trip Cost`, `Entry Impact`, `Exit Impact`, `Max Safe Buy` at `2%` / `5%` / `10%`, and Drain Radar alert when active) and an interactive inline keyboard containing:
- Size preset buttons (`$250`, `$1k`, `$5k`, `$10k`) that update the report in place for the selected size
- A `-50% LP` stress check callback button that displays the post-drain exit proceeds and trap verdict at `50%` reserve removal
- An `Open Full Guard` URL button linking to `/token/[mint]?size=<usd>`
- A `Safe Buy Blink` URL button linking to the Treefrog Guard Solana Action when the token is sellable; when `verdict` is `TRAP_UNSELLABLE`, the `Safe Buy Blink` button SHALL be omitted or replaced with a non-executable warning notice

#### Scenario: Sellable token check reply
- **WHEN** the bot checks a sellable Solana token at `$1,000`
- **THEN** it sends the `/api/og` card photo with the canonical Guard caption, interactive `$250` / `$1k` / `$5k` / `$10k` and `-50% LP` callback buttons, an `Open Full Guard` link, and a `Safe Buy Blink` link

#### Scenario: Unsellable or honeypot token check reply
- **WHEN** the bot checks a token classified as `TRAP_UNSELLABLE`
- **THEN** the caption flags `TRAP_UNSELLABLE` ($0 executable exit) and no `Safe Buy Blink` execution link is offered

#### Scenario: User taps an inline size preset or -50% LP button
- **WHEN** a user taps `$5k` or `-50% LP` on an existing Guard card message
- **THEN** the bot answers the Telegram callback query and updates the message in place with the recalculated metrics (and updated OG card for size changes)
