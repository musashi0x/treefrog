# Spec Delta

## Purpose

Defines Landing CoinGecko pool discovery cards and standalone Token Mode simulation UX, including compact reserve formatting, clear loading feedback during tab or position-size switches, and balanced CoinGecko Exit Risk grids.

## ADDED Requirements

### Requirement: Compact reserve formatting and single-line CTAs on Discovery pool cards
Landing CoinGecko pool discovery cards (`Trending Pools` and `New Pools`) SHALL format reserves `>= $1,000` compactly (`$149.8k`, `$1.2M`) and apply `whitespace-nowrap` to the `Simulate $<size> →` footer action so 4-column card footers remain cleanly single-line across desktop viewports.

#### Scenario: Six-figure CoinGecko reserve stays on one footer line
- **WHEN** a CoinGecko pool has a reserve such as `$593,442.02`
- **THEN** the card displays `Liq: $593.4k` and `Simulate $5,000 →` on a single horizontal footer row without two-line wrapping

### Requirement: Visible loading state on Discovery pool tab switches
When the user switches between `Trending Pools` and `New Pools` while previously loaded pools are visible, `LandingClient` SHALL show clear loading feedback (such as subtle opacity dimming and/or an inline updating indicator or skeleton cards) until the selected tab's response arrives.

#### Scenario: Switching from Trending Pools to New Pools shows pending state
- **WHEN** the user clicks `New Pools` while `Trending Pools` data is displayed and the fetch is in flight
- **THEN** the discovery grid indicates an in-progress update and replaces stale cards once `New Pools` resolves

### Requirement: Visible loading state on Token Mode position size changes
On `/token/[mint]`, changing position size via the `$1,000`, `$5,000`, `$25,000` presets or custom dollar input SHALL visibly indicate an active recalculation over the report body (including opacity dimming and/or a recalculating status pill) until the updated simulation resolves.

#### Scenario: Switching position size shows recalculating feedback
- **WHEN** a user on `/token/[mint]` clicks `$25,000` while `$5,000` results are shown
- **THEN** the Token Mode report displays visible loading feedback while `POST /api/token/exit-report` runs and clears it once the `$25,000` quote and Smart Split figures update

### Requirement: Balanced multi-column Exit Risk factor grid
Both the Token Mode Exit Risk section (`TokenReportClient`) and Wallet Trace Exit Risk breakdown (`TokenTracePanel`) SHALL adapt their desktop grid column count to the number of `exitRisk.factors` (`3` columns when 5–6 factors are present; `4` columns when 4 or 7–8 factors are present) so 5-factor live CoinGecko scores do not leave a single orphan card on the bottom row.

#### Scenario: Five live CoinGecko risk factors render in a balanced 3-column grid
- **WHEN** a live token returns 5 CoinGecko Exit Risk factors
- **THEN** the desktop grid uses 3 columns (`3 + 2`) instead of leaving 1 orphan card below a 4-card top row
