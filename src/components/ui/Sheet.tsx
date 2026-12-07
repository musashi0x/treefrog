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

export type SheetVariant = 'drawer' | 'scroll';

export interface SheetContentProps
  extends Omit<ComponentPropsWithoutRef<typeof DialogPrimitive.Content>, 'asChild'> {
  open: boolean;
  flush?: boolean;
  /** 'drawer' slides from the right/bottom; 'scroll' unfolds centered like a secret shinobi scroll. */
  variant?: SheetVariant;
  /** Optional ref attached to the scrollable inner viewport (used by scroll variant). */
  scrollViewportRef?: RefObject<HTMLDivElement | null>;
  /** Optional kanji emblem rendered on the top scroll roller clasp. */
  sealKanji?: string;
  children: ReactNode;
}

function ScrollRoller({
  position,
  sealKanji,
}: {
  position: 'top' | 'bottom';
  sealKanji?: string;
}) {
  return (
    <div
      aria-hidden="true"
      data-testid={`secret-scroll-roller-${position}`}
      className="relative z-10 flex w-full shrink-0 items-center select-none"
    >
      {/* Left ornamental jiku-saki end-cap */}
      <div className="secret-scroll-cap h-4 w-3.5 shrink-0 rounded-l-full sm:h-5 sm:w-4" />
      <div className="h-5 w-1.5 shrink-0 border-y-2 border-ink-border bg-accent/80 sm:h-6" />

      {/* Main lacquered wooden roller rod */}
      <div className="secret-scroll-roller relative flex h-5 flex-1 items-center justify-center sm:h-6">
        {/* Decorative binding rings */}
        <span className="absolute left-6 h-full w-1 bg-accent/55 sm:left-10" />
        <span className="absolute right-6 h-full w-1 bg-accent/55 sm:right-10" />
        {position === 'top' && sealKanji ? (
          <span className="inline-flex h-5 items-center rounded-full border-2 border-ink-border bg-accent px-2.5 font-display text-[10px] font-black leading-none tracking-widest text-accent-fg shadow-[1px_2px_0_0_var(--manga-shadow)]">
            秘 · {sealKanji}
          </span>
        ) : (
          <span className="h-1 w-16 rounded-full bg-fg/20" />
        )}
      </div>

      {/* Right ornamental jiku-saki end-cap */}
      <div className="h-5 w-1.5 shrink-0 border-y-2 border-ink-border bg-accent/80 sm:h-6" />
      <div className="secret-scroll-cap h-4 w-3.5 shrink-0 rounded-r-full sm:h-5 sm:w-4" />
    </div>
  );
}

export function SheetContent({
  open,
  flush = false,
  variant = 'drawer',
  scrollViewportRef,
  sealKanji,
  children,
  className = '',
  onCloseAutoFocus,
  ...rest
}: SheetContentProps) {
  const prefersReducedMotion = useReducedMotion();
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

  if (variant === 'scroll') {
    return (
      <AnimatePresence>
        {open ? (
          <DialogPrimitive.Portal forceMount>
            <DialogPrimitive.Overlay asChild forceMount>
              <motion.div
                data-testid="sheet-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={isInstant ? { duration: 0.01 } : { duration: 0.28 }}
                className="fixed inset-0 z-50 bg-[var(--hud-backdrop)] backdrop-blur-sm"
              />
            </DialogPrimitive.Overlay>

            <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-6">
              <DialogPrimitive.Content
                asChild
                forceMount
                onCloseAutoFocus={handleCloseAutoFocus}
                {...rest}
              >
                <motion.div
                  initial={isInstant ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -10 }}
                  animate={isInstant ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
                  exit={isInstant ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: -6 }}
                  transition={
                    isInstant
                      ? { duration: 0.01 }
                      : { duration: 0.3, ease: [0.22, 1, 0.36, 1] }
                  }
                  className={`pointer-events-auto relative flex w-full max-w-2xl flex-col items-center outline-none ${className}`}
                >
                  <ScrollRoller position="top" sealKanji={sealKanji} />

                  {/* Unfolding secret scroll parchment body */}
                  <motion.div
                    data-testid="secret-scroll-body"
                    initial={
                      isInstant
                        ? { maxHeight: '78vh', opacity: 1 }
                        : { maxHeight: '0vh', opacity: 0.65 }
                    }
                    animate={{ maxHeight: '78vh', opacity: 1 }}
                    exit={
                      isInstant
                        ? { opacity: 0 }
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
                    className="secret-scroll-paper relative z-0 -my-1.5 w-[calc(100%-1.5rem)] overflow-hidden text-fg sm:w-[calc(100%-2.25rem)]"
                  >
                    {/* Cylindrical roller shadow curls */}
                    <div
                      aria-hidden="true"
                      className="secret-scroll-curl-top pointer-events-none absolute inset-x-0 top-0 z-30 h-5"
                    />
                    <div
                      aria-hidden="true"
                      className="secret-scroll-curl-bottom pointer-events-none absolute inset-x-0 bottom-0 z-30 h-6"
                    />

                    {/* Scrollable technique content */}
                    <div
                      ref={scrollViewportRef}
                      data-testid="secret-scroll-viewport"
                      className="max-h-[78vh] overflow-y-auto overscroll-contain px-5 pt-4 pb-6 sm:px-7"
                    >
                      {children}
                    </div>
                  </motion.div>

                  <ScrollRoller position="bottom" />
                </motion.div>
              </DialogPrimitive.Content>
            </div>
          </DialogPrimitive.Portal>
        ) : null}
      </AnimatePresence>
    );
  }

  const isDesktop =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(min-width: 768px)').matches;

  const initialMotion = isInstant
    ? { opacity: 0 }
    : isDesktop
      ? { opacity: 0, x: '100%' }
      : { opacity: 0, y: '100%' };

  const animateMotion = isInstant
    ? { opacity: 1 }
    : { opacity: 1, x: 0, y: 0 };

  const exitMotion = isInstant
    ? { opacity: 0 }
    : isDesktop
      ? { opacity: 0, x: '100%' }
      : { opacity: 0, y: '100%' };

  const transition = isInstant
    ? { duration: 0.01 }
    : { type: 'spring' as const, stiffness: 380, damping: 36, mass: 0.9 };

  const layoutClasses = flush
    ? 'max-h-[92dvh] overflow-hidden'
    : 'max-h-[92vh] overflow-y-auto p-5 sm:p-6';
  const handleSpacingClass = flush ? 'mt-2.5 mb-1' : 'mb-3';

  return (
    <AnimatePresence>
      {open ? (
        <DialogPrimitive.Portal forceMount>
          <DialogPrimitive.Overlay asChild forceMount>
            <motion.div
              data-testid="sheet-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={isInstant ? { duration: 0.01 } : { duration: 0.18 }}
              className="fixed inset-0 z-50 bg-[var(--hud-backdrop)] backdrop-blur-sm"
            />
          </DialogPrimitive.Overlay>

          <DialogPrimitive.Content
            asChild
            forceMount
            onCloseAutoFocus={handleCloseAutoFocus}
            {...rest}
          >
            <motion.div
              initial={initialMotion}
              animate={animateMotion}
              exit={exitMotion}
              transition={transition}
              className={`shinobi-scroll-card fixed inset-x-0 bottom-0 z-50 flex w-full flex-col rounded-t-2xl border-t-2 border-accent/65 bg-surface text-fg shadow-[0_-6px_0_0_var(--hud-shadow),0_25px_60px_-15px_var(--hud-shadow)] outline-none md:inset-y-0 md:right-0 md:left-auto md:max-h-none md:max-w-2xl md:rounded-none md:border-t-0 md:border-l-2 md:shadow-[-6px_0_0_0_var(--hud-shadow),-20px_0_50px_-15px_var(--hud-shadow)] ${layoutClasses} ${className}`}
            >
              {/* Metallic headband scroll roller handle on mobile */}
              <div
                aria-hidden="true"
                className={`headband-plate mx-auto ${handleSpacingClass} h-1.5 w-12 shrink-0 rounded-full border border-border md:hidden`}
              />
              {children}
            </motion.div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      ) : null}
    </AnimatePresence>
  );
}
