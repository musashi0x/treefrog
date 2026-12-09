/**
 * Some modals are not ours: the wallet picker comes from a library and mounts itself on
 * <body>, outside whichever of our dialogs it was opened from. While one is up it is the
 * top layer, so a press or an Escape meant for it must not also dismiss the dialog beneath.
 */
const MODAL_SELECTOR = '[role="dialog"][aria-modal="true"]';

/** The foreign modal `target` sits in, if it is one stacked outside `dialog`. */
export function stackedModalAround(
  target: EventTarget | null,
  dialog: Element | null,
): Element | null {
  if (!(target instanceof Element)) return null;
  const modal = target.closest(MODAL_SELECTOR);
  if (!modal || modal === dialog || dialog?.contains(modal) || modal.contains(dialog)) {
    return null;
  }
  return modal;
}

/** The foreign modal mounted on top of `dialog` right now, if there is one. */
export function findStackedModal(dialog: Element | null): HTMLElement | null {
  if (!dialog) return null;
  const modals = dialog.ownerDocument.querySelectorAll<HTMLElement>(MODAL_SELECTOR);
  return (
    Array.from(modals).find(
      (modal) => modal !== dialog && !dialog.contains(modal) && !modal.contains(dialog),
    ) ?? null
  );
}
