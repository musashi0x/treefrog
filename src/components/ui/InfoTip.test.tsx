import { describe, expect, it } from 'bun:test';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TERM_DEFINITIONS, TERMS } from '@/lib/copy';
import { InfoTip } from './InfoTip';

describe('InfoTip', () => {
  it('shows the term definition and sets aria-describedby when trigger is focused', async () => {
    render(<InfoTip term="ROUND_TRIP_COST" />);

    const trigger = screen.getByRole('button', {
      name: `About ${TERMS.ROUND_TRIP_COST}`,
    });
    fireEvent.focus(trigger);

    await waitFor(() => {
      const matches = screen.getAllByText(TERM_DEFINITIONS.ROUND_TRIP_COST);
      expect(matches.length).toBeGreaterThan(0);
    });

    expect(trigger.getAttribute('aria-describedby')).toBeTruthy();
  });
});
