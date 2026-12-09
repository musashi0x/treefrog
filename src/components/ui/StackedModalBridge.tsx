'use client';

import { type RefObject, useEffect, useState } from 'react';
import { useFocusScopeBranch } from '@radix-ui/react-focus-scope';
import { findStackedModal } from './stacked-modal';

const FOCUSABLE = 'button:not([disabled]), [href], input, select, textarea, [tabindex="0"]';
/** Frames to keep trying while the dialog is still learning that the modal belongs to it. */
const FOCUS_ATTEMPTS = 12;

/**
 * Lets the keyboard reach a foreign modal (the wallet picker) opened on top of a dialog.
 * The dialog traps focus inside itself, so without this Tab never gets to the picker. Must
 * be rendered inside the dialog's content: it tells the dialog's focus trap that the picker
 * counts as part of it, moves focus into the picker, and puts it back when the picker closes.
 */
export function StackedModalBridge({ dialogRef }: { dialogRef: RefObject<Element | null> }) {
  const [modal, setModal] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const sync = () => setModal(findStackedModal(dialogRef.current));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { childList: true });
    return () => observer.disconnect();
  }, [dialogRef]);

  useFocusScopeBranch(modal);

  useEffect(() => {
    if (!modal) return;
    const cameFrom = document.activeElement;
    let frame = 0;
    let attempts = 0;

    const moveIn = () => {
      if (modal.contains(document.activeElement)) return;
      // Prefer the first choice in a list over the close button that precedes it.
      const first =
        modal.querySelector<HTMLElement>(`li :is(${FOCUSABLE})`) ??
        modal.querySelector<HTMLElement>(FOCUSABLE);
      first?.focus();
      attempts += 1;
      // Until the trap has taken the modal in, it pulls focus straight back: try again.
      if (!modal.contains(document.activeElement) && attempts < FOCUS_ATTEMPTS) {
        frame = requestAnimationFrame(moveIn);
      }
    };
    moveIn();

    return () => {
      cancelAnimationFrame(frame);
      const active = document.activeElement;
      const focusIsLost = !active || active === document.body || !active.isConnected;
      if ((focusIsLost || modal.contains(active)) && cameFrom instanceof HTMLElement) {
        if (cameFrom.isConnected) cameFrom.focus();
      }
    };
  }, [modal]);

  return null;
}
