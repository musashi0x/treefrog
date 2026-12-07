# Spec Delta

## MODIFIED Requirements

### Requirement: Dynamic Pre-Trade Safety OG Card
The system SHALL generate a `1200x630` PNG Open Graph image at `GET /api/og?mint=<mint>&size=<usd>` displaying the token symbol, target buy size, `Round-Trip Cost`, `Max Safe Buy`, `Trap Verdict`, Drain Radar status, and, when dump-pressure data is available, a one-line Holder Dump Pressure summary for the worst `Top 1`/`Top 5` cohort. The displayed `Trap Verdict` SHALL include any capped dump-pressure escalation.

#### Scenario: Sharing a token guard report link
- **WHEN** a user shares `/token/<mint>?size=<usd>` on X or Discord
- **THEN** the page metadata resolves `og:image` and `twitter:image` to `/api/og?mint=<mint>&size=<usd>` and renders a valid PNG card with Treefrog Guard branding

#### Scenario: Card with dump pressure
- **WHEN** dump-pressure data is available for the mint and the worst Top-1/Top-5 scenario shows a 62% exit value drop for the Top-5 cohort
- **THEN** the card shows a line such as `Top-5 dump → your exit −62%` and the escalated verdict

#### Scenario: Card without dump pressure
- **WHEN** dump-pressure data is unavailable or takes longer than the card's time budget
- **THEN** the card renders without the dump line, using the baseline verdict, and does not fail
