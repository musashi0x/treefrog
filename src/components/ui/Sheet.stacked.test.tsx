import { afterEach, describe, expect, it, mock } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from './Sheet';

/*
 * The wallet picker comes from a library that mounts its own modal straight on <body>.
 * Opened from inside one of our dialogs it sits on top of it, so it has to stay usable,
 * and using it must not dismiss the dialog underneath.
 */

/** Stands in for the library's picker: a modal dialog mounted on <body>, outside the sheet. */
function mountStackedModal(): HTMLButtonElement {
  const modal = document.createElement('div');
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.dataset.testid = 'stacked-modal';
  const button = document.createElement('button');
  button.textContent = 'Phantom';
  modal.appendChild(button);
  document.body.appendChild(modal);
  return button;
}

async function openSheet() {
  const onOpenChange = mock((open: boolean) => void open);
  render(
    <Sheet open onOpenChange={onOpenChange}>
      <SheetContent open data-testid="test-sheet">
        <SheetTitle>Exit Panel</SheetTitle>
        <SheetDescription>Inspect split options.</SheetDescription>
        <button type="button">Connect Wallet</button>
      </SheetContent>
    </Sheet>,
  );
  const sheet = await screen.findByTestId('test-sheet');
  // The dialog starts listening for presses outside itself one tick after it mounts.
  await new Promise((resolve) => setTimeout(resolve, 10));
  return { sheet, onOpenChange };
}

/** A full press: the dialog waits for the click before it treats a press as "outside". */
function press(target: Element) {
  fireEvent.pointerDown(target, { button: 0 });
  fireEvent.mouseDown(target, { button: 0 });
  fireEvent.pointerUp(target, { button: 0 });
  fireEvent.mouseUp(target, { button: 0 });
  fireEvent.click(target, { button: 0 });
}

afterEach(() => {
  document.querySelectorAll('[data-testid="stacked-modal"]').forEach((node) => node.remove());
});

describe('Sheet under another modal', () => {
  it('closes on a press outside when nothing is stacked on top', async () => {
    const { onOpenChange } = await openSheet();

    press(document.body);

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('stays open when the press lands in a modal stacked on top of it', async () => {
    const { onOpenChange } = await openSheet();
    const walletButton = mountStackedModal();

    press(walletButton);

    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('leaves Escape to the modal stacked on top of it', async () => {
    const { sheet, onOpenChange } = await openSheet();
    mountStackedModal();

    fireEvent.keyDown(sheet, { key: 'Escape', code: 'Escape' });

    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('still closes on Escape once the stacked modal is gone', async () => {
    const { sheet, onOpenChange } = await openSheet();
    mountStackedModal();
    document.querySelector('[data-testid="stacked-modal"]')?.remove();

    fireEvent.keyDown(sheet, { key: 'Escape', code: 'Escape' });

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe('keyboard focus with a modal stacked on a Sheet', () => {
  it('moves into the stacked modal instead of staying trapped in the sheet', async () => {
    await openSheet();
    const connect = screen.getByRole('button', { name: 'Connect Wallet' });
    connect.focus();

    const walletButton = mountStackedModal();

    await waitFor(() => expect(document.activeElement === walletButton).toBe(true));
    // The sheet's focus trap must not pull it back a moment later.
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(document.activeElement === walletButton).toBe(true);
  });

  it('returns to where it was in the sheet when the stacked modal goes away', async () => {
    await openSheet();
    const connect = screen.getByRole('button', { name: 'Connect Wallet' });
    connect.focus();
    const walletButton = mountStackedModal();
    await waitFor(() => expect(document.activeElement === walletButton).toBe(true));

    document.querySelector('[data-testid="stacked-modal"]')?.remove();

    await waitFor(() => expect(document.activeElement === connect).toBe(true));
  });
});

describe('wallet picker over a dialog', () => {
  it('takes presses even while an open dialog has switched them off for the page', () => {
    const css = readFileSync(
      join(import.meta.dir, '../../app/styles/wallet-adapter.css'),
      'utf8',
    );

    expect(css).toMatch(/\.wallet-adapter-modal\s*\{[^}]*pointer-events:\s*auto/);
  });
});
