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
  { border: string; iconColor: string; Icon: typeof AlertCircle }
> = {
  error: {
    border: 'border-loss/50',
    iconColor: 'text-loss',
    Icon: AlertCircle,
  },
  warn: {
    border: 'border-warn/50',
    iconColor: 'text-warn',
    Icon: AlertTriangle,
  },
  success: {
    border: 'border-gain/50',
    iconColor: 'text-gain',
    Icon: CheckCircle2,
  },
  info: {
    border: 'border-accent/45',
    iconColor: 'text-accent',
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
              className={`group pointer-events-auto relative flex w-full items-start gap-3 rounded-xl border bg-surface p-3.5 text-sm text-fg shadow-xl shadow-black/60 ${style.border}`}
            >
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${style.iconColor}`} />
              <div className="min-w-0 flex-1 space-y-1">
                <ToastPrimitive.Title className="text-xs font-semibold text-fg">
                  {item.title}
                </ToastPrimitive.Title>
                {item.description ? (
                  <ToastPrimitive.Description className="text-xs text-fg-muted break-words">
                    {item.description}
                  </ToastPrimitive.Description>
                ) : null}
                {(item.action || item.link) ? (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {item.action ? (
                      <ToastPrimitive.Action
                        altText={item.action.label}
                        asChild
                      >
                        <button
                          type="button"
                          onClick={item.action.onClick}
                          className="inline-flex items-center rounded-md border border-border bg-surface-2 px-2.5 py-1 text-xs font-semibold text-accent transition hover:border-accent/50 hover:bg-accent/10"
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
                        className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                      >
                        {item.link.label}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : null}
                  </div>
                ) : null}
              </div>
              <ToastPrimitive.Close
                aria-label="Dismiss notification"
                className="rounded p-1 text-fg-subtle transition hover:bg-surface-2 hover:text-fg"
              >
                <X className="h-3.5 w-3.5" />
              </ToastPrimitive.Close>
            </ToastPrimitive.Root>
          );
        })}

        <ToastPrimitive.Viewport
          aria-label="Notifications"
          className="pointer-events-auto fixed right-4 bottom-4 z-[60] flex max-h-screen w-[calc(100vw-2rem)] max-w-sm flex-col gap-2 outline-none"
        />
      </ToastPrimitive.Provider>
    </ToastContext.Provider>
  );
}
