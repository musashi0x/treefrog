# token-first-guard-ux Specification

## Purpose

Defines the 100% token-first Treefrog Guard user experience, rebranding away from "Exit Value" and removing the wallet portfolio valuation dashboard to avoid overlap with competing wallet exit-value tools.

## Requirements

### Requirement: Treefrog Guard Branding and Canonical Pre-Trade Terminology
The system SHALL brand all UI surfaces, metadata, OG images, and Blinks as **Treefrog Guard** ("Pre-Trade Liquidity & Max Safe Buy Guard for Solana") and use consistent pre-trade terminology (`Round-Trip Cost`, `Entry Impact`, `Exit Impact`, `Max Safe Buy`, `Trap Verdict`, `LP Drain Stress Test`) without referencing `Paper Value`, `Real Exit Value`, or `Liquidity Haircut`.

#### Scenario: Page metadata and headers reflect Treefrog Guard
- **WHEN** a user visits `/` or `/token/[mint]`
- **THEN** the title, headings, tooltips, and badges display Treefrog Guard branding and canonical pre-trade terms

### Requirement: Token-First Landing Page with Demo Scenarios and Live Discovery
The landing page (`/`) SHALL lead with a "Check Before You Ape" search form (Solana token mint input + target buy size presets `$500`, `$1,000`, `$5,000`, `$10,000`, or custom USD), 4 one-click curated demo scenarios (`Safe Liquid Entry`, `High Round-Trip Trap`, `Active LP Drain`, `Unsellable / Honeypot`), and the live CoinGecko `Trending` and `New Pools` Solana discovery feed linking directly to `/token/[mint]`.

#### Scenario: Launching a curated demo scenario
- **WHEN** a user clicks one of the 4 curated demo scenario cards on `/`
- **THEN** the app navigates to `/token/[mint]?size=<preset>` and loads the Pre-Trade Guard report (with deterministic demo fallback if upstream API keys are absent)

#### Scenario: Inspecting a live discovery pool
- **WHEN** a user clicks a token from the live CoinGecko `Trending` or `New Pools` feed on `/`
- **THEN** the app navigates to `/token/[mint]` with the selected buy size and runs a live Pre-Trade Guard check

### Requirement: Removal of Wallet Portfolio Valuation Mode
The system SHALL NOT expose the legacy wallet portfolio "Paper vs. Real Exit Value" valuation dashboard (`/wallet/[address]`, `/?wallet=` redirect, or `POST /api/portfolio/exit-value`), restricting wallet connection strictly to combined-bag pre-trade checks and signing Safe Buy / Split Entry transactions.

#### Scenario: Legacy wallet route removed
- **WHEN** a user visits `/` with a `?wallet=` parameter or navigates to the legacy `/wallet/[address]` route
- **THEN** no wallet portfolio valuation dashboard is rendered; `/` displays the token-first Treefrog Guard landing page
