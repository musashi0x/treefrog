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
  children: ReactNode;
}

export function SheetContent({
  open,
  children,
  className = '',
  onCloseAutoFocus,
  ...rest
}: SheetContentProps) {
  const prefersReducedMotion = useReducedMotion();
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

  const initialMotion = prefersReducedMotion
    ? { opacity: 0 }
    : isDesktop
      ? { opacity: 0, x: '100%' }
      : { opacity: 0, y: '100%' };

  const animateMotion = prefersReducedMotion
    ? { opacity: 1 }
    : { opacity: 1, x: 0, y: 0 };

  const exitMotion = prefersReducedMotion
    ? { opacity: 0 }
    : isDesktop
      ? { opacity: 0, x: '100%' }
      : { opacity: 0, y: '100%' };

  const transition = prefersReducedMotion
    ? { duration: 0.01 }
    : { type: 'spring' as const, stiffness: 380, damping: 36, mass: 0.9 };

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
              transition={
                prefersReducedMotion ? { duration: 0.01 } : { duration: 0.18 }
              }
              className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs"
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
              className={`fixed inset-x-0 bottom-0 z-50 flex max-h-[92vh] w-full flex-col overflow-y-auto rounded-t-2xl border-t border-border bg-surface p-5 text-fg shadow-2xl shadow-black/80 outline-none md:inset-y-0 md:right-0 md:left-auto md:max-h-none md:max-w-2xl md:rounded-none md:border-t-0 md:border-l sm:p-6 ${className}`}
            >
              {children}
            </motion.div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      ) : null}
    </AnimatePresence>
  );
}
