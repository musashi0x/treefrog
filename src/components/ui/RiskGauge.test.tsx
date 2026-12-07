import { describe, expect, it, mock } from 'bun:test';
import { fireEvent, render, screen } from '@testing-library/react';
import { RiskGauge } from '@/components/ui/RiskGauge';
import { TRAP_VERDICT_LABELS } from '@/lib/copy';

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
      TRAP_VERDICT_LABELS.SAFE,
    );
    expect(screen.getByTestId('hud-risk-gauge-rank').textContent).toBe('C-RANK');
    expect(screen.getByTestId('hud-risk-gauge-kanji').textContent).toBe('忍');
    expect(screen.queryByTestId('hud-risk-gauge-explosive-tag')).toBeNull();

    fireEvent.click(screen.getByTestId('hud-risk-gauge-trigger'));
    expect(onInspect).toHaveBeenCalledTimes(1);
  });

  it('caps score and round-trip cost at 100 and displays S-Rank explosive tag when trapped', () => {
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
      TRAP_VERDICT_LABELS.TRAP_UNSELLABLE,
    );
    expect(screen.getByTestId('hud-risk-gauge-rank').textContent).toBe('S-RANK');
    expect(screen.getByTestId('hud-risk-gauge-kanji').textContent).toBe('封');
    expect(screen.getByTestId('hud-risk-gauge-explosive-tag')).toBeTruthy();
    expect(screen.queryByTestId('hud-risk-gauge-trigger')).toBeNull();
  });

  it('renders A-Rank explosive tag warning flare on HIGH_RISK', () => {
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
    expect(screen.getByTestId('hud-risk-gauge-explosive-tag')).toBeTruthy();
  });
});
