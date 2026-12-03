# Tasks

## 1. Dependencies, Tokens & Fonts

- [x] 1.1 Add `motion`, `@radix-ui/react-dialog`, `@radix-ui/react-tooltip`, and `@radix-ui/react-toast` with `bun add`. Verify they appear in `package.json` / `bun.lock` and that `bun run typecheck` passes.
- [x] 1.2 Replace `src/app/globals.css` with Tailwind v4 `@theme` tokens (D1): neutral surfaces, cyan accent, gain/warn/loss, `.num` utility, `prefers-reduced-motion` transition reset, and the wallet-adapter trigger/modal restyled via token vars. Verify `bun run build` compiles and the token classes (e.g. `bg-surface`, `text-loss`) appear in the built CSS.
- [x] 1.3 Load Inter + JetBrains Mono via `next/font/google` in `src/app/layout.tsx` as CSS variables mapped to `--font-sans` / `--font-mono`. Mount `TooltipProvider` and the toast provider. Verify `bun run build` passes and `<html>` carries both font variable classes.

## 2. English Copy Foundation

- [x] 2.1 Create `src/lib/copy.ts` with `TERMS` and `TERM_DEFINITIONS` (D8). Switch `exit-math.ts` `summaryLabel` to `TERMS.RECENTLY_DRAINED`. Update `exit-math.test.ts` / fixtures to expect `"Recently Drained"`. Verify with `bun test src/lib`.
- [x] 2.2 Replace every remaining Vietnamese UI string and code comment in `src/` and `scripts/` with English, per the terminology table in the proposal. Update the `WowHeroCards.test.tsx` and `TokenExitTable.test.tsx` assertions and the test fixtures to English. Verify that `grep -rE "[ăâđêôơưạảãằắặẳẵầấậẩẫẹẻẽềếệểễịỉĩọỏõồốộổỗờớợởỡụủũừứựửữỳỵỷỹĐ]" src scripts` returns nothing and `bun test` passes.

## 3. UI Primitives (`src/components/ui/`)

- [x] 3.1 Build `Sheet.tsx` (Radix Dialog + motion: right slide-over at `md+`, bottom sheet below, focus trap, `Esc`/backdrop close, return focus, reduced-motion fade only). Add `Sheet.test.tsx` covering open, `Esc` close, and focus return. If needed, add `matchMedia` / `ResizeObserver` shims to `test/setup.ts`. Verify with `bun test src/components/ui`.
- [x] 3.2 Build `InfoTip.tsx` (Radix Tooltip on hover/focus with `aria-describedby`, content from `TERM_DEFINITIONS`) and test that focusing the trigger shows the definition. Verify with `bun test`.
- [x] 3.3 Build `Toaster.tsx` + `useToast()` (Radix Toast; variants `error` / `warn` / `success`; optional action button and link). Test that an error toast with a `Retry` action renders and invokes its callback. Verify with `bun test`.
- [x] 3.4 Build `CountUp.tsx` (motion `animate`; renders the final value immediately under reduced motion or `NODE_ENV === 'test'`) and `Address.tsx` (4…4 truncation, clipboard copy with a "Copied" state, Solscan `account`/`token`/`tx` links with `target="_blank" rel="noopener noreferrer"`). Add unit tests for truncation, copy, and link href. Verify with `bun test`.

## 4. Top Bar & Exit Summary Panel

- [x] 4.1 Refactor `WowHeroCards.tsx` into exported `TopBar` (sticky, logo, search, `Scan Connected`, `WalletMultiButton`, demo chips with active state, `--topbar-h` CSS var) and `ExitSummaryPanel`. Keep `WowHeroCards` as their composition and keep existing `data-testid`s. Verify that `WowHeroCards.test.tsx` passes.
- [x] 4.2 Implement `ExitSummaryPanel`:
  - Paper → Real Exit comparison with `CountUp`
  - `-$X (-Y% Liquidity Haircut)` badge and haircut bar
  - KPIs: tokens scanned, trapped, drained pools
  - `InfoTip`s on the terms
  - freshness indicator (`useRelativeTime`, Cached/Live, Degraded) + refresh (`forceRefresh: true`)
  - truncation notice row and skeleton state

  Add tests for KPI counts, the zero-haircut badge, and the freshness text. Verify with `bun test src/components/WowHeroCards.test.tsx`.

## 5. Token Table, Filters, Mobile Cards & Inline Drain Radar

- [x] 5.1 Add a filter/sort view model to `TokenExitTable.tsx`:
  - chips All/Trapped/Drained/Healthy with counts
  - sortable header buttons with `aria-sort`; default `lossUsd desc`
  - no-match state with a reset control
  - sticky header offset by `--topbar-h`

  Add tests for filtering, toggling sort direction, and the no-match reset. Verify with `bun test src/components/TokenExitTable.test.tsx`.
- [x] 5.2 Restyle the rows with tokens. Use `Address` for the mint and pool and `InfoTip` on the column terms. Add the `md:hidden` stacked card list rendered from the same view model (symbol, balance, Paper → Real, haircut, status badge, drain indicator, actions). Test that the cards contain the trapped/drained badges and the action buttons. Verify with `bun test`.
- [x] 5.3 Move the drain radar detail into the table as an animated expandable row/card section under the matching pool. Add `drainInspection` / `onCloseDrain` props and keep `data-testid="drain-radar-detail"`. Test that expand renders the reserve/volume/removals/method and that collapse hides it. Verify with `bun test`.

## 6. Smart Split Sheet & Page Wiring

- [x] 6.1 Wrap the `SmartSplitDrawer.tsx` root in `Sheet`, controlled by `open`/`onOpenChange`. Restyle it with tokens. Use `Address` for the mint and `InfoTip` on `Price Impact`. Fire toasts on smart-split API errors and on tranche/Exit Now success (Solscan `tx` link) and rejection, while keeping the inline `rejection-notice` / `all-tranches-complete` / `pre-sign-confirmation` states. Update `SmartSplitDrawer.test.tsx` to query via `screen` (portal). Verify with `bun test src/components/SmartSplitDrawer.test.tsx`.
- [x] 6.2 Rework the `page.tsx` layout: full-width `TopBar` outside the `max-w-6xl` container, then `ExitSummaryPanel` and `TokenExitTable` inside it. Remove the inline drain error/detail boxes. Show scan and drain-radar errors as toasts (scan toast with a `Retry` action) and keep the slim inline `data-testid="scan-error-banner"` row. Verify `bun run typecheck` and that the component tests pass.
- [x] 6.3 Add `?wallet=` URL sync (D7):
  - read and validate with `PublicKey` on mount
  - invalid value → default demo + warning toast
  - `history.replaceState` after each successful scan

  Extract the parse/validate logic into a pure helper with unit tests (valid, invalid, missing). Verify with `bun test`.

## 7. Documentation in English

- [x] 7.1 Translate `exit_value_architecture_dashboard_ux_document.md` fully to English, keeping structure, diagrams, tables, and formulas. Update its UI/UX section to the new layout (top bar, summary panel, filterable table/mobile cards, slide-over sheet, toasts). Verify with the Vietnamese-diacritics `grep` (no matches) and a manual read.
- [x] 7.2 Translate the prose of `openspec/changes/exit-value-mvp/` (`proposal.md`, `design.md`, `tasks.md`, all `specs/*/spec.md`) to English. Keep the quoted Vietnamese label literals only inside the historical "Required Vietnamese UX copy" requirement and its scenario. Verify that `openspec validate exit-value-mvp` and `openspec validate ux-redesign-english` both pass.

## 8. Integration Verification

- [x] 8.1 Run `bun test`, `bun run typecheck`, `bun run lint`, and `bun run build`, and confirm zero failures.
- [x] 8.2 Browser check with `bun run dev` at 1440px and 390px:
  - sticky top bar
  - demo chips switch the scan and update `?wallet=`
  - count-up
  - tooltips via keyboard
  - filter chips and sort
  - mobile cards with no horizontal overflow
  - inline drain radar expand
  - Smart Split sheet: `Esc` closes and focus returns
  - error toast with Retry (e.g. by scanning an invalid-but-well-formed wallet)
  - no Vietnamese text anywhere
  - reduced-motion emulation

  Capture desktop and mobile screenshots.

## Workflow follow-up

- Archive `exit-value-mvp` first so `openspec/specs/dashboard-wow-ux` exists, then archive `ux-redesign-english` so its RENAMED/MODIFIED deltas apply.
