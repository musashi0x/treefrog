import { describe, expect, it } from 'bun:test';
import { fireEvent, render, screen } from '@testing-library/react';
import { HolderDumpPressurePanel } from './HolderDumpPressurePanel';
import { GUARD_DEMO_SCENARIOS, getDemoDumpPressure } from '@/lib/demo-wallets';

const scenario = (id: string) => GUARD_DEMO_SCENARIOS.find((s) => s.id === id)!;

describe('HolderDumpPressurePanel', () => {
  it('renders a loading state', () => {
    render(<HolderDumpPressurePanel symbol="FROG" state={{ status: 'loading' }} />);
    expect(screen.getByTestId('dump-pressure-loading')).toBeTruthy();
  });

  it('renders the unavailable reason and does not show numbers', () => {
    const hp = scenario('unsellable-honeypot');
    const data = getDemoDumpPressure(hp.mint, hp.defaultBuyUsd)!;
    render(<HolderDumpPressurePanel symbol="TRAP" state={{ status: 'ready', data }} />);
    expect(screen.getByTestId('dump-pressure-unavailable-message').textContent).toContain(
      'already unsellable',
    );
    expect(screen.queryByTestId('dump-pressure-comparison')).toBeNull();
  });

  it('shows retry on error', () => {
    let retried = 0;
    render(
      <HolderDumpPressurePanel
        symbol="X"
        state={{ status: 'error' }}
        onRetry={() => {
          retried += 1;
        }}
      />,
    );
    fireEvent.click(screen.getByTestId('dump-pressure-retry'));
    expect(retried).toBe(1);
  });

  it('defaults to Top 5, switches cohorts locally, opens the walkthrough, and lists holders', () => {
    const lp = scenario('active-lp-drain');
    const data = getDemoDumpPressure(lp.mint, lp.defaultBuyUsd)!;
    const top5 = data.scenarios.find((s) => s.cohortId === 'top5')!;
    const top1 = data.scenarios.find((s) => s.cohortId === 'top1')!;
    const opened: string[] = [];

    render(
      <HolderDumpPressurePanel
        symbol="DRAIN"
        state={{ status: 'ready', data }}
        onOpenWalkthrough={(id) => opened.push(id)}
      />,
    );

    expect(screen.getByTestId('dump-cohort-top5').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('dump-pressure-drop').textContent).toContain(
      `−${top5.exitValueDropPct.toFixed(1)}%`,
    );

    fireEvent.click(screen.getByTestId('dump-cohort-top1'));
    expect(screen.getByTestId('dump-cohort-top1').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('dump-pressure-drop').textContent).toContain(
      `−${top1.exitValueDropPct.toFixed(1)}%`,
    );

    fireEvent.click(screen.getByTestId('dump-pressure-walkthrough'));
    expect(opened).toEqual(['top1']);

    fireEvent.click(screen.getByTestId('dump-pressure-holders-toggle'));
    const table = screen.getByTestId('dump-pressure-holders');
    expect(table.querySelectorAll('tr[data-excluded="true"]').length).toBe(2);
    expect(table.textContent).toContain('Excluded');
  });
});
