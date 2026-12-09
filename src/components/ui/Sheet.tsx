'use client';

import {
  type ComponentPropsWithoutRef,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
} from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from 'motion/react';
import { findStackedModal, stackedModalAround } from './stacked-modal';
import { StackedModalBridge } from './StackedModalBridge';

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
      className={`scroll-roll scroll-roll-${position} z-10 select-none`}
    />
  );
}

/** How long the stylesheet takes to roll the scroll shut (--scroll-rollup-ms), in seconds. */
const ROLL_UP_SECONDS = 0.3;

/**
 * The two rolls with the sheet between them. The stylesheet unrolls it from the centre when
 * it mounts, and rolls it back up once it is dismissed: it stays mounted for the exit, and
 * `data-closing` tells the stylesheet which way to play.
 */
export function ScrollFrame({
  instant,
  children,
}: {
  instant: boolean;
  children: ReactNode;
}) {
  const isPresent = useIsPresent();

  return (
    <div
      data-testid="secret-scroll-frame"
      data-motion={instant ? 'off' : 'on'}
      data-closing={isPresent ? undefined : 'true'}
      className="scroll-frame"
    >
      <ScrollRoll position="top" />
      {children}
      <ScrollRoll position="bottom" />
    </div>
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
  onPointerDownOutside,
  onEscapeKeyDown,
  ...rest
}: SheetContentProps) {
  const prefersReducedMotion = useReducedMotion();
  // Reduced motion (and tests): the scroll opens already unrolled, and the dialog closes at
  // once instead of waiting to be rolled shut.
  const isInstant = Boolean(prefersReducedMotion) || process.env.NODE_ENV === 'test';
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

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

  type ContentProps = ComponentPropsWithoutRef<typeof DialogPrimitive.Content>;

  // The wallet picker opens on top of this dialog. Choosing a wallet there, or closing
  // the picker, is not a press on this dialog's backdrop, and its Escape is not ours.
  const handlePointerDownOutside: ContentProps['onPointerDownOutside'] = (event) => {
    if (stackedModalAround(event.target, contentRef.current)) {
      event.preventDefault();
      return;
    }
    onPointerDownOutside?.(event);
  };

  const handleEscapeKeyDown: ContentProps['onEscapeKeyDown'] = (event) => {
    if (findStackedModal(contentRef.current)) {
      event.preventDefault();
      return;
    }
    onEscapeKeyDown?.(event);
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
              exit={
                isInstant
                  ? undefined
                  : { opacity: 0, transition: { duration: 0.2, delay: ROLL_UP_SECONDS - 0.12 } }
              }
              transition={isInstant ? { duration: 0.01 } : { duration: 0.22 }}
              className="fixed inset-0 z-50 bg-[var(--hud-backdrop)] backdrop-blur-sm"
            />
          </DialogPrimitive.Overlay>

          <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-1.5 sm:p-5">
            <DialogPrimitive.Content
              asChild
              forceMount
              onCloseAutoFocus={handleCloseAutoFocus}
              onPointerDownOutside={handlePointerDownOutside}
              onEscapeKeyDown={handleEscapeKeyDown}
              {...rest}
            >
              {/* The rolled-up scroll pops in, unrolls, and on dismissal is rolled shut
                  before it is taken away. The unroll itself lives in scroll-modal.css. */}
              <motion.div
                ref={contentRef}
                initial={isInstant ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
                animate={isInstant ? { opacity: 1 } : { opacity: 1, scale: 1 }}
                exit={
                  isInstant
                    ? undefined
                    : {
                        opacity: 0,
                        scale: 0.94,
                        transition: { duration: 0.13, delay: ROLL_UP_SECONDS - 0.03 },
                      }
                }
                transition={
                  isInstant
                    ? { duration: 0.01 }
                    : { duration: 0.16, ease: [0.22, 1, 0.36, 1] }
                }
                className={`pointer-events-auto relative flex w-full justify-center py-[calc(var(--scroll-roll-h)-var(--scroll-roll-overlap))] outline-none ${size === 'narrow' ? 'max-w-2xl' : 'max-w-4xl'} ${className}`}
              >
                <StackedModalBridge dialogRef={contentRef} />
                <ScrollFrame instant={isInstant}>
                  <div
                    data-testid="secret-scroll-body"
                    className="scroll-sheet z-0 overflow-hidden text-fg"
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
                  </div>
                </ScrollFrame>
              </motion.div>
            </DialogPrimitive.Content>
          </div>
        </DialogPrimitive.Portal>
      ) : null}
    </AnimatePresence>
  );
}
