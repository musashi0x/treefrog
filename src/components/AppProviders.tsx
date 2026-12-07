'use client';

import { createContext, type ReactNode, useContext } from 'react';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { ThemeProvider } from '@/components/ThemeProvider';
import { Toaster } from '@/components/ui/Toaster';

const TooltipProviderPresentContext = createContext(false);

export function useHasTooltipProvider(): boolean {
  return useContext(TooltipProviderPresentContext);
}

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <TooltipProviderPresentContext.Provider value={true}>
        <TooltipPrimitive.Provider delayDuration={250}>
          <Toaster>{children}</Toaster>
        </TooltipPrimitive.Provider>
      </TooltipProviderPresentContext.Provider>
    </ThemeProvider>
  );
}
