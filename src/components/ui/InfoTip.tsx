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
          className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-fg-subtle transition hover:bg-surface-2 hover:text-accent focus-visible:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${className}`}
        >
          <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          sideOffset={6}
          collisionPadding={12}
          className="z-[70] max-w-[min(20rem,calc(100vw-1.5rem))] rounded-lg border border-border bg-surface-2 px-3 py-2 text-xs leading-relaxed text-fg shadow-xl shadow-black/70"
        >
          <p className="font-semibold text-accent">{termName}</p>
          <p className="mt-0.5 text-fg-muted">{definition}</p>
          <TooltipPrimitive.Arrow className="fill-border" />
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
