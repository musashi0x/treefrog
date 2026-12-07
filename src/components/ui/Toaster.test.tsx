import { describe, expect, it, mock } from 'bun:test';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Toaster, useToast } from './Toaster';

function ToastTrigger({ onRetry }: { onRetry: () => void }) {
  const { toast } = useToast();

  return (
    <button
      type="button"
      onClick={() =>
        toast({
          variant: 'error',
          title: 'Portfolio scan failed',
          description: 'Upstream API rate limit exceeded.',
          action: {
            label: 'Retry',
            onClick: onRetry,
          },
        })
      }
    >
      Trigger Error
    </button>
  );
}

describe('Toaster', () => {
  it('renders an error toast with kanji seal stamp and Retry action that invokes callback on click', async () => {
    const onRetry = mock(() => {});

    render(
      <Toaster>
        <ToastTrigger onRetry={onRetry} />
      </Toaster>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Trigger Error' }));

    const toastRoot = await screen.findByTestId('toast-error');
    expect(toastRoot).toBeTruthy();
    expect(screen.getByTestId('toast-kanji-error').textContent).toBe('危');
    expect(screen.getByText('Portfolio scan failed')).toBeTruthy();
    expect(
      screen.getByText('Upstream API rate limit exceeded.'),
    ).toBeTruthy();

    const retryBtn = screen.getByRole('button', { name: 'Retry' });
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(onRetry).toHaveBeenCalledTimes(1);
    });
  });
});
