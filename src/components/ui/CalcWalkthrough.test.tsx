import { describe, expect, it } from 'bun:test';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { useStepPlayback } from './useStepPlayback';
import { StepRail } from './StepRail';
import { CalcWalkthroughSheet } from './CalcWalkthroughSheet';
import { buildRoundTripSteps, findFocusStepIndex } from '@/lib/calc-walkthrough';
import { RISK_WALKTHROUGH_COPY, WALKTHROUGH_COPY } from '@/lib/copy';
import { DEMO_MINT_ADDRESSES, getDemoTokenGuardReport } from '@/lib/demo-wallets';
import type { TokenGuardReportResponse } from '@/lib/types';

function demo(mint: string): TokenGuardReportResponse {
  const r = getDemoTokenGuardReport(mint, 1000);
  if (!r) throw new Error('missing demo');
  return r;
}

describe('useStepPlayback', () => {
  it('reveals steps one at a time and supports showAll', async () => {
    const { result } = renderHook(() =>
      useStepPlayback(4, { intervalMs: 15, instant: false }),
    );
    expect(result.current.visibleCount).toBe(1);
    expect(result.current.isPlaying).toBe(true);

    await waitFor(() => expect(result.current.visibleCount).toBeGreaterThanOrEqual(2));
    act(() => result.current.showAll());
    expect(result.current.visibleCount).toBe(4);
    expect(result.current.isComplete).toBe(true);
  });

  it('auto-completes after count × interval', async () => {
    const { result } = renderHook(() =>
      useStepPlayback(3, { intervalMs: 10, instant: false }),
    );
    await waitFor(() => expect(result.current.isComplete).toBe(true));
    expect(result.current.visibleCount).toBe(3);
  });

  it('shows everything immediately when instant', () => {
    const { result } = renderHook(() => useStepPlayback(5, { instant: true }));
    expect(result.current.visibleCount).toBe(5);
    expect(result.current.isComplete).toBe(true);
  });

  it('waits for initialDelayMs before revealing subsequent steps', async () => {
    const { result } = renderHook(() =>
      useStepPlayback(3, { intervalMs: 15, initialDelayMs: 40, instant: false }),
    );
    expect(result.current.visibleCount).toBe(1);
    await waitFor(() => expect(result.current.isComplete).toBe(true));
    expect(result.current.visibleCount).toBe(3);
  });
});

describe('StepRail', () => {
  it('marks failed steps and highlights the focused step', () => {
    const report = demo(DEMO_MINT_ADDRESSES.GHOST);
    const steps = buildRoundTripSteps(report);
    const focusIndex = findFocusStepIndex(steps, 'sell-back');
    render(
      <StepRail
        steps={steps}
        visibleCount={steps.length}
        focusIndex={focusIndex}
        isComplete
      />,
    );
    const sell = screen.getByTestId('walkthrough-step-sell-quote');
    expect(sell.getAttribute('data-status')).toBe('failed');
    expect(sell.getAttribute('data-focus')).toBe('true');
    expect(screen.getByTestId('step-clicked-tag')).toBeTruthy();
    expect(screen.getAllByTestId('step-source')[1].textContent).toBe('Jupiter quote');
  });

  it('renders only the visible steps', () => {
    const steps = buildRoundTripSteps(demo(DEMO_MINT_ADDRESSES.LIQFROG));
    render(<StepRail steps={steps} visibleCount={2} isComplete={false} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('scrolls newly revealed steps into view as playback progresses and resets on replay', () => {
    const steps = buildRoundTripSteps(demo(DEMO_MINT_ADDRESSES.LIQFROG));
    const scrolledIds: string[] = [];
    const origScrollIntoView = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      const id = this.getAttribute('data-testid');
      if (id) scrolledIds.push(id);
    };
    try {
      const { rerender } = render(
        <StepRail steps={steps} visibleCount={1} focusIndex={1} isComplete={false} />,
      );
      expect(scrolledIds).toEqual([]);

      for (let v = 2; v <= steps.length; v += 1) {
        rerender(
          <StepRail
            steps={steps}
            visibleCount={v}
            focusIndex={1}
            isComplete={v === steps.length}
          />,
        );
      }
      // Followed each step as it appeared, rather than jumping back to focusIndex.
      expect(scrolledIds).toEqual(
        steps.slice(1).map((s) => `walkthrough-step-${s.id}`),
      );

      // Replay resets visibleCount back to 1 and scrolls back to step 1.
      rerender(
        <StepRail steps={steps} visibleCount={1} focusIndex={1} isComplete={false} />,
      );
      expect(scrolledIds[scrolledIds.length - 1]).toBe(
        `walkthrough-step-${steps[0].id}`,
      );

      // Jumping to all steps (e.g. "Show all") scrolls to the focused step.
      rerender(
        <StepRail
          steps={steps}
          visibleCount={steps.length}
          focusIndex={1}
          isComplete
        />,
      );
      expect(scrolledIds[scrolledIds.length - 1]).toBe(
        `walkthrough-step-${steps[1].id}`,
      );
    } finally {
      HTMLElement.prototype.scrollIntoView = origScrollIntoView;
    }
  });
});

describe('CalcWalkthroughSheet', () => {
  it('shows the demo banner for demo scenario reports', async () => {
    const report = demo(DEMO_MINT_ADDRESSES.FROGWIF);
    render(
      <CalcWalkthroughSheet
        open
        onOpenChange={() => {}}
        report={report}
        variant="round-trip"
        focus="round-trip-cost"
      />,
    );
    expect(await screen.findByTestId('walkthrough-demo-banner')).toBeTruthy();
    expect(screen.getByText(WALKTHROUGH_COPY.SHEET_TITLE)).toBeTruthy();
    expect(screen.getByTestId('secret-scroll-roller-top')).toBeTruthy();
    expect(screen.getByTestId('secret-scroll-roller-bottom')).toBeTruthy();
    expect(screen.getByTestId('secret-scroll-body')).toBeTruthy();
    expect(screen.getByTestId('secret-scroll-viewport')).toBeTruthy();
  });

  it('"Show all" reveals every step during playback', async () => {
    const report = demo(DEMO_MINT_ADDRESSES.LIQFROG);
    const total = buildRoundTripSteps(report).length;
    render(
      <CalcWalkthroughSheet
        open
        onOpenChange={() => {}}
        report={report}
        variant="round-trip"
        instant={false}
        intervalMs={10_000}
      />,
    );
    await screen.findByTestId('calc-walkthrough-sheet');
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    fireEvent.click(screen.getByTestId('walkthrough-show-all'));
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(total));
    expect(
      screen.getByTestId('walkthrough-progress').getAttribute('aria-valuenow'),
    ).toBe(String(total));
  });

  it('max-safe-buy variant shows the sampled curve table and tolerance steps', async () => {
    const report = demo(DEMO_MINT_ADDRESSES.FROGWIF);
    render(
      <CalcWalkthroughSheet
        open
        onOpenChange={() => {}}
        report={report}
        variant="max-safe-buy"
        focus="msb-5"
      />,
    );
    expect(await screen.findByTestId('msb-sample-table')).toBeTruthy();
    expect(screen.getByTestId('walkthrough-step-msb-5').getAttribute('data-focus')).toBe(
      'true',
    );
    expect(screen.getByTestId('walkthrough-step-msb-2')).toBeTruthy();
    expect(screen.getByTestId('walkthrough-step-msb-10')).toBeTruthy();
  });
});

describe('Risk score walkthrough UI', () => {
  it('renders rule tables, unavailable and not-scored steps', () => {
    const steps = [
      {
        id: 'risk-gt_score',
        title: 'CoinGecko GT Score',
        sentence: 'CoinGecko rates this token 29.0 / 100.',
        why: 'Trust rating.',
        rules: [
          { label: '≥ 70', value: '0 pts', matched: false },
          { label: '45–70', value: '12 pts', matched: false },
          { label: '< 45', value: '25 pts', matched: true },
        ],
        result: '25 / 25 pts',
        source: 'coingecko' as const,
        status: 'failed' as const,
        targetKeys: ['risk-gt_score' as const],
      },
      {
        id: 'risk-top_holders',
        title: 'Top 10 Holders',
        sentence: 'No data.',
        result: 'Not scored',
        source: 'coingecko' as const,
        status: 'unavailable' as const,
        targetKeys: [],
      },
      {
        id: 'risk-pool-activity',
        title: '24h pool activity',
        sentence: 'Context only.',
        formula: '189 sells ÷ (4 buys + 189 sells) = 97.9% sells',
        source: 'coingecko' as const,
        status: 'context' as const,
        targetKeys: [],
      },
    ];
    render(<StepRail steps={steps} visibleCount={3} focusIndex={0} isComplete />);
    const matched = screen
      .getByTestId('walkthrough-step-risk-gt_score')
      .querySelector('[data-matched="true"]');
    expect(matched?.textContent).toContain('< 45');
    expect(screen.getByTestId('step-why').textContent).toContain('Trust rating.');
    expect(
      screen.getByTestId('walkthrough-step-risk-top_holders').getAttribute('data-status'),
    ).toBe('unavailable');
    expect(screen.getByTestId('step-not-scored').textContent).toBe('Not scored');
  });

  it('risk-score variant renders all signals for RUGPEPE and focuses the score step', async () => {
    const report = demo(DEMO_MINT_ADDRESSES.RUGPEPE);
    render(
      <CalcWalkthroughSheet
        open
        onOpenChange={() => {}}
        report={report}
        variant="risk-score"
        focus="risk-score"
      />,
    );
    expect(await screen.findByText(RISK_WALKTHROUGH_COPY.SHEET_TITLE)).toBeTruthy();
    for (const id of [
      'gt_score',
      'top_holders',
      'mint_authority',
      'freeze_authority',
      'pool_drain',
      'price_collapse',
      'liquidity_depth',
    ]) {
      expect(screen.getByTestId(`walkthrough-step-risk-${id}`)).toBeTruthy();
    }
    expect(
      screen.getByTestId('walkthrough-step-risk-score-cap').getAttribute('data-focus'),
    ).toBe('true');
  });
});
