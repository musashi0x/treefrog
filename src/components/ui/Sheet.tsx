'use client';

import {
  type ComponentPropsWithoutRef,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
} from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

export interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}

export function Sheet({ open, onOpenChange, children }: SheetProps) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      {children}
    </DialogPrimitive.Root>
  );
}

export const SheetTitle = DialogPrimitive.Title;
export const SheetDescription = DialogPrimitive.Description;
export const SheetClose = DialogPrimitive.Close;

export interface SheetContentProps
  extends Omit<ComponentPropsWithoutRef<typeof DialogPrimitive.Content>, 'asChild'> {
  open: boolean;
  /** Ref attached to the scrollable viewport inside the sheet. */
  scrollViewportRef?: RefObject<HTMLDivElement | null>;
  /** Width of the unrolled scroll: 'wide' for walkthroughs, 'narrow' for forms and confirmations. */
  size?: 'wide' | 'narrow';
  children: ReactNode;
}

function ScrollRoll({ position }: { position: 'top' | 'bottom' }) {
  return (
    <div
      aria-hidden="true"
      data-testid={`secret-scroll-roller-${position}`}
      className="scroll-roll z-10 select-none"
    />
  );
}

/** Every dialog in the app is one frame: a paper scroll that unrolls in the centre of the screen. */
export function SheetContent({
  open,
  scrollViewportRef,
  size = 'wide',
  children,
  className = '',
  onCloseAutoFocus,
  ...rest
}: SheetContentProps) {
  const prefersReducedMotion = useReducedMotion();
  // Reduced motion (and tests): no unroll on open, and the dialog closes at once instead of
  // waiting on exit animations.
  const isInstant = Boolean(prefersReducedMotion) || process.env.NODE_ENV === 'test';
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open && typeof document !== 'undefined') {
      const active = document.activeElement;
      if (active instanceof HTMLElement && active !== document.body) {
        previousFocusRef.current = active;
      }
    }
  }, [open]);

  const handleCloseAutoFocus: ComponentPropsWithoutRef<
    typeof DialogPrimitive.Content
  >['onCloseAutoFocus'] = (event) => {
    onCloseAutoFocus?.(event);
    if (!event.defaultPrevented && previousFocusRef.current) {
      event.preventDefault();
      previousFocusRef.current.focus();
      previousFocusRef.current = null;
    }
  };

  return (
    <AnimatePresence>
      {open ? (
        <DialogPrimitive.Portal forceMount>
          <DialogPrimitive.Overlay asChild forceMount>
            <motion.div
              data-testid="sheet-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={isInstant ? undefined : { opacity: 0 }}
              transition={isInstant ? { duration: 0.01 } : { duration: 0.28 }}
              className="fixed inset-0 z-50 bg-[var(--hud-backdrop)] backdrop-blur-sm"
            />
          </DialogPrimitive.Overlay>

          <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-1.5 sm:p-5">
            <DialogPrimitive.Content
              asChild
              forceMount
              onCloseAutoFocus={handleCloseAutoFocus}
              {...rest}
            >
              <motion.div
                initial={isInstant ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -10 }}
                animate={isInstant ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
                exit={isInstant ? undefined : { opacity: 0, scale: 0.97, y: -6 }}
                transition={
                  isInstant
                    ? { duration: 0.01 }
                    : { duration: 0.3, ease: [0.22, 1, 0.36, 1] }
                }
                className={`pointer-events-auto relative flex w-full flex-col items-center outline-none ${size === 'narrow' ? 'max-w-2xl' : 'max-w-4xl'} ${className}`}
              >
                <ScrollRoll position="top" />

                {/* The sheet unrolls between the two rolls */}
                <motion.div
                  data-testid="secret-scroll-body"
                  initial={
                    isInstant
                      ? { maxHeight: '85vh', opacity: 1 }
                      : { maxHeight: '0vh', opacity: 0.65 }
                  }
                  animate={{ maxHeight: '85vh', opacity: 1 }}
                  exit={
                    isInstant
                      ? undefined
                      : {
                          maxHeight: '0vh',
                          opacity: 0.4,
                          transition: { duration: 0.42, ease: [0.4, 0, 0.2, 1] },
                        }
                  }
                  transition={
                    isInstant
                      ? { duration: 0.01 }
                      : { duration: 0.88, ease: [0.22, 1, 0.36, 1] }
                  }
                  className="scroll-sheet z-0 -my-1 overflow-hidden text-fg"
                >
                  <div aria-hidden="true" className="scroll-sheet-curl-top" />
                  <div aria-hidden="true" className="scroll-sheet-curl-bottom" />

                  {/* Scrollable content */}
                  <div
                    ref={scrollViewportRef}
                    data-testid="secret-scroll-viewport"
                    className="max-h-[85vh] overflow-y-auto overscroll-contain px-[var(--scroll-pad-x)] pt-4 pb-7"
                  >
                    {children}
                  </div>
                </motion.div>

                <ScrollRoll position="bottom" />
              </motion.div>
            </DialogPrimitive.Content>
          </div>
        </DialogPrimitive.Portal>
      ) : null}
    </AnimatePresence>
  );
}
