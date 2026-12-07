'use client';

import {
  type ComponentPropsWithoutRef,
  type ReactNode,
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
  flush?: boolean;
  children: ReactNode;
}

export function SheetContent({
  open,
  flush = false,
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
            onCloseAutoFocus={(event) => {
              onCloseAutoFocus?.(event);
              if (!event.defaultPrevented && previousFocusRef.current) {
                event.preventDefault();
                previousFocusRef.current.focus();
                previousFocusRef.current = null;
              }
            }}
            {...rest}
          >
            <motion.div
              initial={initialMotion}
              animate={animateMotion}
              exit={exitMotion}
              transition={transition}
              className={`fixed inset-x-0 bottom-0 z-50 flex w-full flex-col rounded-t-2xl border-t border-border/90 bg-gradient-to-b from-surface-2/40 via-surface to-surface text-fg shadow-[inset_0_1px_0_0_var(--hud-specular),0_25px_60px_-15px_var(--hud-shadow)] backdrop-blur-md outline-none md:inset-y-0 md:right-0 md:left-auto md:max-h-none md:max-w-2xl md:rounded-none md:border-t-0 md:border-l md:shadow-[inset_1px_0_0_0_var(--hud-specular),-20px_0_50px_-15px_var(--hud-shadow)] ${layoutClasses} ${className}`}
            >
              <div
                aria-hidden="true"
                className={`mx-auto ${handleSpacingClass} h-1 w-10 shrink-0 rounded-full bg-border md:hidden`}
              />
              {children}
            </motion.div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      ) : null}
    </AnimatePresence>
  );
}
