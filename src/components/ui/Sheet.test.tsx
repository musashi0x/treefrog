import { useState } from 'react';
import { describe, expect, it } from 'bun:test';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from './Sheet';

function SheetHarness() {
  const [open, setOpen] = useState(false);

  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Open Sheet
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent open={open} data-testid="test-sheet">
          <SheetTitle>Exit Panel</SheetTitle>
          <SheetDescription>Inspect split options.</SheetDescription>
          <button type="button" onClick={() => setOpen(false)}>
            Close Inside
          </button>
        </SheetContent>
      </Sheet>
    </div>
  );
}

describe('Sheet', () => {
  it(
    'opens on trigger click, closes on Escape, and returns focus to trigger',
    async () => {
      render(<SheetHarness />);

      const trigger = screen.getByRole('button', { name: 'Open Sheet' });
      trigger.focus();
      expect(document.activeElement === trigger).toBe(true);
      fireEvent.click(trigger);

      const dialog = await screen.findByTestId('test-sheet');
      expect(dialog).toBeTruthy();
      expect(screen.getByText('Exit Panel')).toBeTruthy();

      fireEvent.keyDown(dialog, { key: 'Escape', code: 'Escape' });

      await waitFor(() => {
        expect(screen.queryByTestId('test-sheet')).toBeNull();
      });

      await waitFor(() => {
        expect(document.activeElement?.tagName).toBe('BUTTON');
        expect(document.activeElement?.textContent).toBe('Open Sheet');
      });
    },
    15_000,
  );

  it('frames every sheet as an unrolled scroll, with a roll above and below the content', async () => {
    render(<SheetHarness />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Sheet' }));

    const dialog = await screen.findByTestId('test-sheet');
    const top = screen.getByTestId('secret-scroll-roller-top');
    const body = screen.getByTestId('secret-scroll-body');
    const bottom = screen.getByTestId('secret-scroll-roller-bottom');

    expect(dialog.contains(top)).toBe(true);
    expect(body.contains(screen.getByText('Exit Panel'))).toBe(true);
    expect(top.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(body.compareDocumentPosition(bottom) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('keeps the rolls decorative: no text and hidden from assistive tech', async () => {
    render(<SheetHarness />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Sheet' }));
    await screen.findByTestId('test-sheet');

    for (const id of ['secret-scroll-roller-top', 'secret-scroll-roller-bottom']) {
      const roll = screen.getByTestId(id);
      expect(roll.getAttribute('aria-hidden')).toBe('true');
      expect(roll.textContent).toBe('');
    }
  });
});
