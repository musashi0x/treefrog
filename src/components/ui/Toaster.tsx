'use client';

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import * as ToastPrimitive from '@radix-ui/react-toast';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Info,
  X,
} from 'lucide-react';

export type ToastVariant = 'error' | 'warn' | 'success' | 'info';

export interface ToastActionOption {
  label: string;
  onClick: () => void;
}

export interface ToastLinkOption {
  label: string;
  href: string;
}

export interface ToastInput {
  id?: string;
  variant?: ToastVariant;
  title: string;
  description?: string;
  action?: ToastActionOption;
  link?: ToastLinkOption;
  duration?: number;
}

interface ToastItem extends ToastInput {
  id: string;
  variant: ToastVariant;
  open: boolean;
}

interface ToastContextValue {
  toast: (input: ToastInput) => string;
  dismiss: (id: string) => void;
}

const noopToastContext: ToastContextValue = {
  toast: () => '',
  dismiss: () => {},
};

const ToastContext = createContext<ToastContextValue>(noopToastContext);

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}

const VARIANT_STYLES: Record<
  ToastVariant,
  {
    border: string;
    stampClass: string;
    iconBg: string;
    iconColor: string;
    kanji: string;
    isExplosive?: boolean;
    Icon: typeof AlertCircle;
  }
> = {
  error: {
    border: 'border-loss',
    stampClass: 'border-loss bg-loss/18 text-loss',
    iconBg: 'bg-loss/15 border-loss/60',
    iconColor: 'text-loss',
    kanji: '危',
    isExplosive: true,
    Icon: AlertCircle,
  },
  warn: {
    border: 'border-warn',
    stampClass: 'border-warn bg-warn/18 text-warn',
    iconBg: 'bg-warn/15 border-warn/60',
    iconColor: 'text-warn',
    kanji: '戒',
    Icon: AlertTriangle,
  },
  success: {
    border: 'border-gain',
    stampClass: 'border-gain bg-gain/18 text-gain',
    iconBg: 'bg-gain/15 border-gain/60',
    iconColor: 'text-gain',
    kanji: '忍',
    Icon: CheckCircle2,
  },
  info: {
    border: 'border-accent',
    stampClass: 'border-accent bg-accent/18 text-accent-text',
    iconBg: 'bg-accent/15 border-accent/60',
    iconColor: 'text-accent-text',
    kanji: '報',
    Icon: Info,
  },
};

let toastSeq = 0;

export function Toaster({ children }: { children?: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) =>
      prev.map((item) => (item.id === id ? { ...item, open: false } : item)),
    );
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 200);
  }, []);

  const toast = useCallback((input: ToastInput): string => {
    const id = input.id ?? `toast-${++toastSeq}`;
    const nextItem: ToastItem = {
      ...input,
      id,
      variant: input.variant ?? 'info',
      open: true,
    };
    setToasts((prev) => {
      const withoutDup = prev.filter((item) => item.id !== id);
      return [...withoutDup.slice(-3), nextItem];
    });
    return id;
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({ toast, dismiss }),
    [toast, dismiss],
  );

  return (
    <ToastContext.Provider value={value}>
      <ToastPrimitive.Provider swipeDirection="right" duration={6000}>
        {children}

        {toasts.map((item) => {
          const style = VARIANT_STYLES[item.variant];
          const Icon = style.Icon;
          return (
            <ToastPrimitive.Root
              key={item.id}
              open={item.open}
              duration={item.duration}
              onOpenChange={(open) => {
                if (!open) {
                  dismiss(item.id);
                }
              }}
              data-testid={`toast-${item.variant}`}
              className={`manga-panel group pointer-events-auto relative flex w-full items-start gap-3 overflow-hidden rounded-xl border-2 bg-surface p-3.5 text-sm text-fg shadow-[4px_4px_0_0_var(--hud-shadow)] transition ${style.border} ${
                style.isExplosive ? 'explosive-tag' : ''
              }`}
            >
              <span
                className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 ${style.iconBg}`}
              >
                <Icon
                  className={`h-3.5 w-3.5 ${style.iconColor}`}
                  aria-hidden="true"
                />
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    data-testid={`toast-kanji-${item.variant}`}
                    className={`hanko-stamp font-display inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[9px] font-black leading-none ${style.stampClass}`}
                  >
                    {style.kanji}
                  </span>
                  <ToastPrimitive.Title className="font-display text-xs font-black tracking-tight text-fg">
                    {item.title}
                  </ToastPrimitive.Title>
                </div>
                {item.description ? (
                  <ToastPrimitive.Description className="text-xs leading-relaxed text-fg-muted break-words">
                    {item.description}
                  </ToastPrimitive.Description>
                ) : null}
                {item.action || item.link ? (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {item.action ? (
                      <ToastPrimitive.Action
                        altText={item.action.label}
                        asChild
                      >
                        <button
                          type="button"
                          onClick={item.action.onClick}
                          className="inline-flex items-center rounded-md border-2 border-accent/60 bg-surface-2 px-2.5 py-1 text-xs font-bold text-accent-text shadow-[2px_2px_0_0_var(--hud-shadow)] transition hover:bg-accent/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                        >
                          {item.action.label}
                        </button>
                      </ToastPrimitive.Action>
                    ) : null}
                    {item.link ? (
                      <a
                        href={item.link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-bold text-accent-text hover:underline"
                      >
                        {item.link.label}
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    ) : null}
                  </div>
                ) : null}
              </div>
              <ToastPrimitive.Close
                aria-label="Dismiss scroll dispatch"
                title="Dismiss scroll dispatch"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border-2 border-border bg-surface-2 text-fg-subtle transition hover:border-accent hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </ToastPrimitive.Close>
            </ToastPrimitive.Root>
          );
        })}

        <ToastPrimitive.Viewport
          aria-label="Shinobi Scroll Dispatches"
          className="pointer-events-auto fixed right-4 bottom-4 z-[80] flex max-h-screen w-[calc(100vw-2rem)] max-w-sm flex-col gap-2.5 outline-none"
        />
      </ToastPrimitive.Provider>
    </ToastContext.Provider>
  );
}
