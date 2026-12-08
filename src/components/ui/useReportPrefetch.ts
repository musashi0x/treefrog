'use client';

import { useCallback, useEffect, useMemo, useRef } from 'react';
import { prefetchGuardReport } from '@/lib/guard-report-cache';

/** How long the pointer must rest on a link before its report is started. */
export const PREFETCH_DWELL_MS = 150;

export interface ReportIntentHandlers {
  onPointerEnter: () => void;
  onPointerLeave: () => void;
  onFocus: () => void;
  onBlur: () => void;
  onPointerDown: () => void;
}

/**
 * Starts a Pre-Trade Guard report as soon as the visitor shows they are about to open it
 * (resting the pointer on a link, focusing it, or pressing it), so the report is ready, or
 * nearly, by the time the page opens. A report costs a dozen upstream quotes, so a pointer
 * that merely crosses a link starts nothing.
 */
export function useReportPrefetch(walletAddress?: string) {
  const dwellTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const cancel = useCallback(() => {
    if (dwellTimer.current !== undefined) {
      clearTimeout(dwellTimer.current);
      dwellTimer.current = undefined;
    }
  }, []);

  useEffect(() => cancel, [cancel]);

  const prefetchNow = useCallback(
    (mint: string, buyUsd: number) => {
      cancel();
      prefetchGuardReport({ mint, buyUsd, ...(walletAddress ? { walletAddress } : {}) });
    },
    [cancel, walletAddress],
  );

  const intentHandlers = useCallback(
    (mint: string, buyUsd: number): ReportIntentHandlers => {
      const afterDwell = () => {
        cancel();
        dwellTimer.current = setTimeout(() => prefetchNow(mint, buyUsd), PREFETCH_DWELL_MS);
      };
      return {
        onPointerEnter: afterDwell,
        onPointerLeave: cancel,
        onFocus: afterDwell,
        onBlur: cancel,
        onPointerDown: () => prefetchNow(mint, buyUsd),
      };
    },
    [cancel, prefetchNow],
  );

  return useMemo(() => ({ prefetchNow, intentHandlers }), [prefetchNow, intentHandlers]);
}
