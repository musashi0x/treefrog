# Design

## Context

- **Stack:** Next.js 16 App Router (webpack), React 19, Tailwind v4 (CSS-first, no `tailwind.config`), lucide-react, Solana Wallet Adapter UI.
- **Tests:** `bun test` with happy-dom globals registered in `test/setup.ts`, plus `@testing-library/react`.
- **UI files:** All UI lives in three client components plus `page.tsx`.
  - `WowHeroCards.tsx` renders Tiers 1–2 (header card, input, demo buttons, two hero cards, haircut bar).
  - `TokenExitTable.tsx` renders Tier 3. It is a `min-w-[820px]` table with horizontal scroll.
  - `SmartSplitDrawer.tsx` renders Tier 4 as an inline `<aside>` placed *above* the table.
  - `page.tsx` owns scan, drain-radar, and drawer state. It renders error, truncation, degraded-cache, and drain-detail boxes inline between the hero and the table.
- **Styling:** Hard-coded `slate-*` / `emerald-*` / `rose-*` / `amber-*` utilities are spread across every component. There is no token layer. `globals.css` overrides `.wallet-adapter-button-trigger` with emerald `!important` rules.
- **Data already available:** `PortfolioExitValueResponse` already exposes `scannedAt`, `cacheHit`, `degradedCache`, `truncated`, and per-token `status` / `primaryPool.isDrained`. Every new UI element (KPIs, freshness, filters) can be derived on the client with no API changes.
- **Vietnamese strings:**
  - UI: 5 terms in about 15 locations, plus `exit-math.ts` `summaryLabel`
  - tests: `WowHeroCards.test.tsx`, `TokenExitTable.test.tsx`
  - docs: `exit-value-mvp/*`, the root architecture doc

## Goals / Non-Goals

**Goals:**
- Introduce a single source of design tokens so later visual tweaks are one-line changes.
- Keep component file names, exported component names/props (where possible), and all existing `data-testid`s. Existing tests should keep passing after string updates.
- Keep every animation optional (reduced motion) and every interactive element keyboard-accessible.

**Non-Goals:**
- No i18n framework / locale switching. English strings stay inline (YAGNI). A copy constants module is used only for the 5 domain terms + tooltip definitions.
- No light theme.
- No API, cache, or math changes beyond the `summaryLabel` string.
- No changes to the transaction-building or signing logic in `SmartSplitDrawer`. Only its container and presentation change.

## Decisions

### D1. Design tokens via Tailwind v4 `@theme`
Define semantic tokens in `globals.css`:
```css
@theme {
  --color-bg: #07080a;        /* app background (near-black neutral) */
  --color-surface: #0e1013;   /* panels */
  --color-surface-2: #15181d; /* raised / hover */
  --color-border: #22262d;
  --color-fg: #e7e9ec;  --color-fg-muted: #9aa1ab;  --color-fg-subtle: #646b75;
  --color-accent: #22d3ee;  --color-accent-fg: #04141a;  /* cyan brand */
  --color-gain: #22c55e;  --color-warn: #f59e0b;  --color-loss: #ef4444;
  --font-sans: var(--font-inter);  --font-mono: var(--font-jetbrains-mono);
  --radius-panel: 0.75rem;
}
```
Components use `bg-surface`, `text-fg-muted`, `text-loss`, `ring-accent`, and so on. The wallet-adapter override is rewritten against these vars.
- *Alternative considered:* keep the raw palette (`slate-*`). Rejected: the identity change would mean editing hundreds of class strings again later.

### D2. Fonts via `next/font/google`
Load `Inter` and `JetBrains_Mono` in `layout.tsx` with `variable` CSS vars and `display: 'swap'`, applied on `<html>`. Add a `.num` utility (`font-mono tabular-nums`) for all money, percentages, and balances.
- *Alternative considered:* Geist. Rejected because the user chose Inter + JetBrains Mono.

### D3. Primitives: Radix + Motion, wrapped in `src/components/ui/`
| Need | Library | Wrapper |
|---|---|---|
| Slide-over / bottom sheet | `@radix-ui/react-dialog` + `motion` | `ui/Sheet.tsx` |
| Jargon tooltips | `@radix-ui/react-tooltip` | `ui/InfoTip.tsx` (+ `TooltipProvider` in layout) |
| Toasts | `@radix-ui/react-toast` | `ui/Toaster.tsx` + `useToast()` context |
| Count-up | `motion` (`animate` / `useMotionValue`) | `ui/CountUp.tsx` |
| Address chip | none | `ui/Address.tsx` (truncate, copy, Solscan link) |

How the pieces fit together:
- Radix provides focus trap, `Esc`, portal, `aria-*`, and return-focus-to-trigger, which covers spec Tier 4.
- `motion` drives the sheet slide, row expansion (`AnimatePresence` + height auto), and the count-up.
- `useReducedMotion()` from `motion` gates all of them. A global `@media (prefers-reduced-motion: reduce)` rule zeroes CSS transitions.
- Individual `@radix-ui/react-*` packages are used rather than the `radix-ui` meta-package, to keep the bundle explicit.
- *Alternatives considered:*
  - shadcn/ui CLI: adds generator churn and a `cn`/cva stack we don't need.
  - Hand-rolled focus trap: the user explicitly chose Radix + Motion.

### D4. Layout restructure, keeping component files
- `WowHeroCards.tsx` keeps exporting `WowHeroCards` (same props + optional new ones) but internally renders two pieces:
  - `TopBar`: sticky `top-0 z-40`, `backdrop-blur`, border-bottom. It contains the logo, the search form, `Scan Connected`, and `WalletMultiButton`. Demo chips sit on a second row under the search.
  - `ExitSummaryPanel`: one panel with a two-column Paper → Real Exit comparison, an arrow, the haircut badge + bar, a 3-KPI strip, and the freshness indicator + refresh button.

  Because the top bar must span the full width while the content stays `max-w-6xl`, `page.tsx` renders `WowHeroCards` before the container, and the summary panel goes inside the container. To make that split clean, `WowHeroCards.tsx` additionally exports `TopBar` and `ExitSummaryPanel`. `WowHeroCards` stays as a composition for existing tests.
- `page.tsx` now renders only the truncation notice and degraded notice, as compact inline status rows in the summary panel. Error boxes move to toasts (D6), and drain detail moves into the table (D5).
- `SmartSplitDrawer.tsx` keeps its internal logic. Its root `<aside>` becomes `Sheet.Content`, and `page.tsx` controls `open` via `drawerToken !== null`. The `data-testid="smart-split-drawer"` stays on the content element.

### D5. Table: client-side derived view model
`TokenExitTable` gains internal state `{ filter: 'all'|'trapped'|'drained'|'healthy', sort: { key, dir } }`, derived through `useMemo`:
- `trapped` = `status === 'ILLIQUID_TRAPPED'`
- `drained` = `primaryPool?.isDrained`
- `healthy` = neither of the above

Default sort is `lossUsd desc`, which preserves the current behavior and tests. Headers become `<button>`s inside `<th aria-sort>`. The header is `sticky top-[var(--topbar-h)]`.

Responsive rendering is pure CSS: `hidden md:table` for the table and `md:hidden` for a card list rendered from the same view model. There is no JS media query, which avoids hydration mismatch. Each row/card component is shared.

Drain inspection: `page.tsx` keeps fetching. It passes `drainInspection` (keyed by `poolAddress`) and an `onCloseDrain` handler into the table. The table renders an expandable `<tr>` (or a card section on mobile) directly under the matching row. `data-testid="drain-radar-detail"` is preserved.

### D6. Toasts replace inline alert boxes
`ToastProvider` wraps the app in `layout.tsx`. `page.tsx` calls `toast({ variant: 'error', title, description, action: { label: 'Retry', onClick } })` on scan failure and drain-radar failure. `SmartSplitDrawer` calls toasts for API errors and transaction success (Solscan `tx/<sig>` link). Its inline `rejection-notice` and `all-tranches-complete` states stay inside the sheet, since tests depend on them, and a toast mirrors them.

To keep existing tests stable, the scan error is also rendered as a slim inline `role="alert"` row with `data-testid="scan-error-banner"` inside the summary area.
- *Alternative considered:* toast only. Rejected: a failed scan with no inline trace leaves an empty page after the toast auto-dismisses.

### D7. URL sync without the router
On mount, `page.tsx` reads `new URLSearchParams(window.location.search).get('wallet')` and validates it with `@solana/web3.js` `PublicKey` (try/catch). Valid → scan that address. Invalid → default demo + warning toast. After each successful `scanWallet`, it calls `window.history.replaceState(null, '', '?wallet=' + addr)`.
- *Alternative considered:* `useSearchParams`. Rejected: it forces a Suspense boundary and router re-renders for no benefit on a single-page app.

### D8. Copy constants
`src/lib/copy.ts` exports `TERMS` (`PAPER_VALUE`, `REAL_EXIT_VALUE`, `LIQUIDITY_HAIRCUT`, `RECENTLY_DRAINED`, `TRAPPED`) and `TERM_DEFINITIONS` for tooltips. `exit-math.ts` uses `TERMS.RECENTLY_DRAINED` for `summaryLabel`. This enforces the one-term-per-concept rule by construction.

### D9. Freshness indicator
`useRelativeTime(scannedAt)` re-renders every 10s (`setInterval`, cleared on unmount). It renders `Scanned 20s ago · Cached` or `· Live`, plus a `Degraded cache` warn pill. Refresh calls `scanWallet(activeAddress, true)`.

## Risks / Trade-offs

- [Radix/Motion in happy-dom: portals, `pointer-events`, and the `ResizeObserver` / `matchMedia` absence can break tests] → Add `matchMedia` and `ResizeObserver` shims and a `DOMRect`-safe `getBoundingClientRect` to `test/setup.ts` if needed. Query sheet content via `screen` (portal-safe) rather than `container`.
- [The sticky header offset depends on the top bar height] → Expose `--topbar-h` as a CSS var on the top bar and use it in the table's `sticky top-[var(--topbar-h)]`.
- [Count-up could make tests read intermediate values] → `CountUp` renders the final formatted value immediately when `useReducedMotion()` is true or when `process.env.NODE_ENV === 'test'`. The spec requires the final text to equal the exact value.
- [Bundle size: Motion adds about 30–40 KB gz] → Import from `motion/react` with tree-shaken APIs only (`motion`, `AnimatePresence`, `animate`, `useReducedMotion`). Acceptable for a demo dashboard.
- [Translating `exit-value-mvp` in place rewrites a completed change's history] → Translate prose only. Quoted Vietnamese label literals inside the old "Required Vietnamese UX copy" requirement stay as historical values. This change's RENAMED + MODIFIED deltas supersede them. Archive `exit-value-mvp` first, then this change.
- [The wallet-adapter modal has its own styles] → Restyle only the trigger and the modal surface via CSS vars. Don't fork the component.

## Migration Plan

1. Land the tokens, fonts, and primitives first (no visual regressions in logic).
2. Restructure the components one at a time, keeping tests green after each.
3. Translate the docs.
4. Rollback: a single revert of the change commit(s). There are no data or API migrations.
