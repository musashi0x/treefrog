import { describe, expect, it, mock } from 'bun:test';
import { fireEvent, render, screen } from '@testing-library/react';
import { RiskGauge } from '@/components/ui/RiskGauge';

describe('RiskGauge', () => {
  it('renders score, mission rank, kanji stamp, round-trip cost pill, and fires onInspectRisk', () => {
    const onInspect = mock(() => {});
    render(
      <RiskGauge
        roundTripLossPct={3.4}
        riskScore={28}
        verdict="SAFE"
        isTrapped={false}
        instant
        onInspectRisk={onInspect}
      />,
    );

    expect(screen.getByTestId('hud-risk-gauge-score').textContent).toBe('28');
    expect(screen.getByText('RT 3.4%')).toBeTruthy();
    expect(screen.getByTestId('hud-risk-gauge-verdict').textContent).toBe(
      'Clear Path',
    );
    expect(screen.getByTestId('hud-risk-gauge-rank').textContent).toBe('C-RANK');
    expect(screen.getByTestId('hud-risk-gauge-kanji').textContent).toBe('忍');
    expect(screen.queryByTestId('hud-risk-gauge-explosive-tag')).toBeNull();

    fireEvent.click(screen.getByTestId('hud-risk-gauge-trigger'));
    expect(onInspect).toHaveBeenCalledTimes(1);
  });

  it('caps score and round-trip cost at 100 and shows S-Rank when trapped', () => {
    render(
      <RiskGauge
        roundTripLossPct={42}
        riskScore={65}
        verdict="TRAP_UNSELLABLE"
        isTrapped={true}
        instant
      />,
    );

    expect(screen.getByTestId('hud-risk-gauge-score').textContent).toBe('100');
    expect(screen.getByText('RT 100.0%')).toBeTruthy();
    expect(screen.getByTestId('hud-risk-gauge-verdict').textContent).toBe(
      'Genjutsu Trap',
    );
    expect(screen.getByTestId('hud-risk-gauge-rank').textContent).toBe('S-RANK');
    expect(screen.getByTestId('hud-risk-gauge-kanji').textContent).toBe('封');
    expect(screen.queryByTestId('hud-risk-gauge-trigger')).toBeNull();
  });

  it('shows A-Rank on HIGH_RISK', () => {
    render(
      <RiskGauge
        roundTripLossPct={18.5}
        riskScore={78}
        verdict="HIGH_RISK"
        isTrapped={false}
        instant
      />,
    );

    expect(screen.getByTestId('hud-risk-gauge-rank').textContent).toBe('A-RANK');
    expect(screen.getByTestId('hud-risk-gauge-kanji').textContent).toBe('危');
  });

  it('keeps the same rows for every verdict, so the report does not move when the verdict changes', () => {
    const { rerender, container } = render(
      <RiskGauge roundTripLossPct={3.4} riskScore={12} verdict="SAFE" isTrapped={false} instant />,
    );
    const rowsWhenSafe = container.firstElementChild!.children.length;

    rerender(
      <RiskGauge roundTripLossPct={18.5} riskScore={78} verdict="HIGH_RISK" isTrapped={false} instant />,
    );

    // A danger tag used to appear between the header and the dial: 28px taller, pushing the
    // whole report down, and repeating the verdict printed under the score.
    expect(container.firstElementChild!.children.length).toBe(rowsWhenSafe);
    expect(screen.queryByTestId('hud-risk-gauge-explosive-tag')).toBeNull();
    expect(screen.getAllByText('High Danger')).toHaveLength(1);
  });
});
