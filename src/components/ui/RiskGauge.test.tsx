import { describe, expect, it, mock } from 'bun:test';
import { fireEvent, render, screen } from '@testing-library/react';
import { RiskGauge } from '@/components/ui/RiskGauge';

describe('RiskGauge', () => {
  it('renders score, round-trip cost pill, and fires onInspectRisk', () => {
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
    expect(screen.getByTestId('hud-risk-gauge-verdict').textContent).toBe('Clear Path');

    fireEvent.click(screen.getByTestId('hud-risk-gauge-trigger'));
    expect(onInspect).toHaveBeenCalledTimes(1);
  });

  it('caps score and round-trip cost at 100 when trapped', () => {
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
    expect(screen.getByTestId('hud-risk-gauge-verdict').textContent).toBe('Ambush Trap');
    expect(screen.queryByTestId('hud-risk-gauge-trigger')).toBeNull();
  });
});
