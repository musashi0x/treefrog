'use client';

import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { HelpCircle } from 'lucide-react';
import { useHasTooltipProvider } from '@/components/AppProviders';
import { TERM_DEFINITIONS, TERMS, type TermKey } from '@/lib/copy';

export interface InfoTipProps {
  term: TermKey;
  label?: string;
  className?: string;
}

export function InfoTip({ term, label, className = '' }: InfoTipProps) {
  const hasProvider = useHasTooltipProvider();
  const termName = label ?? TERMS[term];
  const definition = TERM_DEFINITIONS[term];

  const root = (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>
        <button
          type="button"
          aria-label={`About ${termName}`}
          title={`About ${termName}`}
          className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-border/80 bg-surface-2/60 text-fg-subtle transition hover:border-accent hover:bg-accent/12 hover:text-accent-text focus-visible:border-accent focus-visible:text-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${className}`}
        >
          <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          sideOffset={6}
          collisionPadding={12}
          className="shinobi-scroll-card z-[70] max-w-[min(20rem,calc(100vw-1.5rem))] rounded-lg border-2 border-accent/65 bg-surface px-3 py-2.5 text-xs leading-relaxed text-fg shadow-[4px_4px_0_0_var(--hud-shadow)]"
        >
          <div className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="hanko-stamp font-display inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border border-accent/60 bg-accent/15 text-[9px] font-black leading-none text-accent-text"
            >
              術
            </span>
            <p className="font-display font-black text-accent-text">{termName}</p>
          </div>
          <p className="mt-1 text-fg-muted">{definition}</p>
          <TooltipPrimitive.Arrow className="fill-accent" />
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );

  if (hasProvider) {
    return root;
  }

  return (
    <TooltipPrimitive.Provider delayDuration={0}>
      {root}
    </TooltipPrimitive.Provider>
  );
}
