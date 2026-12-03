# Proposal

## Why

The Exit Value dashboard mixes English and Vietnamese copy (`Trên giấy`, `Bán được thật`, `Hao hụt thanh khoản`, `Rút thanh khoản gần đây`, `Kẹt thanh khoản`) and shows several concepts under two names. This confuses the international hackathon judges (Solana x CoinGecko, submission `2026-12-15`). The UI also still looks like an MVP: emerald gradients, inline panels that push the table down when opened, a horizontal-scroll table on mobile, and inline error boxes. It does not yet read as a credible trading tool.

## What Changes

- **BREAKING (copy contract):** All user-facing copy becomes English, with one term per concept: `Paper Value`, `Real Exit Value`, `Liquidity Haircut`, `Recently Drained`, `Trapped / No Route`. The Vietnamese sub-labels are removed, including `PoolDrainSummary.summaryLabel` produced by `exit-math.ts` (now `"Recently Drained"`).
- New "pro trading terminal" visual identity:
  - near-black neutral surfaces and a single cyan brand accent
  - green / amber / red reserved for meaning (recoverable / warning / loss)
  - Inter + JetBrains Mono via `next/font`, tabular numbers
  - design tokens in Tailwind v4 `@theme`
- Reorganized layout:
  - slim sticky top bar (logo, address search, wallet) with demo-wallet chips under the search
  - one wide `Paper → Real Exit` summary panel with a haircut bar and 3 KPIs (tokens scanned, trapped count, drained pools)
  - full-width token table
- Token table:
  - sticky header, sortable columns, filter chips (All / Trapped / Drained / Healthy)
  - stacked token cards below the `md` breakpoint
- `Smart Split` / `Exit Now` opens in an accessible right-side slide-over sheet (bottom sheet on mobile) instead of an inline panel. Drain Radar detail expands inline under its own row.
- UX enhancements:
  - jargon tooltips
  - count-up animation on headline values
  - truncated addresses with copy + Solscan links
  - toast notifications for errors and transaction results
  - last-scanned timestamp + cache indicator
  - shareable `?wallet=` URL
  - `prefers-reduced-motion` support
- All documentation goes English: code comments, tests, the `exit-value-mvp` OpenSpec artifacts (translated in place), and `exit_value_architecture_dashboard_ux_document.md`.

## Capabilities

### New Capabilities
<!-- None: all behavior belongs to the existing dashboard capability. -->

### Modified Capabilities
- `dashboard-wow-ux`: Layout requirements (Tier 1–4) change to the top bar / summary panel / filterable table / slide-over sheet structure. The "Required Vietnamese UX copy" requirement becomes "Required English UX terminology". Error-state requirements move from banners to toasts. New requirements cover tooltips, address utilities, shareable URL, scan freshness, mobile cards, and reduced motion.

> Note: `dashboard-wow-ux` currently lives only in the completed-but-unarchived `exit-value-mvp` change (`openspec/specs/` is empty). `exit-value-mvp` must be archived before this change is archived, so the MODIFIED deltas have a base spec to apply to.

## Impact

- **Code:**
  - `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/globals.css`
  - `src/components/WowHeroCards.tsx`, `TokenExitTable.tsx`, `SmartSplitDrawer.tsx` (file names and existing `data-testid`s kept)
  - new small UI primitives under `src/components/ui/`
  - `src/lib/exit-math.ts` (`summaryLabel` string)
- **Tests:** `*.test.tsx` and `exit-math.test.ts` assertions updated from Vietnamese to English strings. New tests for filters, sorting, URL sync, and the sheet.
- **Dependencies (new):** `motion` (Framer Motion), Radix primitives (`@radix-ui/react-dialog`, `@radix-ui/react-tooltip`, `@radix-ui/react-toast`). Fonts load via `next/font/google`, which is built into Next.
- **APIs:** No route or response-shape changes. Only the `summaryLabel` string value changes.
- **Docs:** `exit_value_architecture_dashboard_ux_document.md` and `openspec/changes/exit-value-mvp/*` translated to English.
