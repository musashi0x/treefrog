import type { ApiErrorResponse, TokenGuardReportResponse } from './types';

/**
 * Browser-side store of Pre-Trade Guard reports. It lets the landing page start a report
 * while the visitor is still reaching for a token (prefetch), and lets a report they just
 * saw reappear at once when they come back to it.
 */

/** A kept report is shown as-is for this long. Short, because it is a live quote. */
export const REPORT_FRESH_MS = 20_000;
/** After that it is still shown immediately, but marked stale while a new one loads. */
export const REPORT_STALE_MS = 120_000;
const MAX_REPORTS = 24;

export interface GuardReportRequest {
  mint: string;
  buyUsd: number;
  walletAddress?: string;
}

interface KeptReport {
  report: TokenGuardReportResponse;
  receivedAt: number;
}

const kept = new Map<string, KeptReport>();
interface PendingReport {
  promise: Promise<TokenGuardReportResponse>;
  /** Started before anyone asked to see it; the server turns it away when quotes are scarce. */
  prefetch: boolean;
}

const inFlight = new Map<string, PendingReport>();

function keyOf({ mint, buyUsd, walletAddress }: GuardReportRequest): string {
  return `${mint}|${buyUsd}|${walletAddress ?? ''}`;
}

/** The kept report for this request, or null when there is none young enough to show. */
export function peekGuardReport(
  request: GuardReportRequest,
  now: number = Date.now(),
): { report: TokenGuardReportResponse; fresh: boolean } | null {
  const entry = kept.get(keyOf(request));
  if (!entry) return null;

  const age = now - entry.receivedAt;
  if (age > REPORT_STALE_MS) {
    kept.delete(keyOf(request));
    return null;
  }
  return { report: entry.report, fresh: age <= REPORT_FRESH_MS };
}

async function requestReport(
  request: GuardReportRequest,
  { forceRefresh, prefetch }: { forceRefresh: boolean; prefetch: boolean },
): Promise<TokenGuardReportResponse> {
  const response = await fetch('/api/guard/report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mint: request.mint,
      buyUsd: request.buyUsd,
      ...(request.walletAddress ? { walletAddress: request.walletAddress } : {}),
      ...(forceRefresh ? { forceRefresh: true } : {}),
      ...(prefetch ? { intent: 'prefetch' } : {}),
    }),
  });

  const payload = (await response.json()) as TokenGuardReportResponse | ApiErrorResponse;
  if (!response.ok || 'error' in payload) {
    throw new Error(
      'error' in payload ? payload.error : `Guard check failed (HTTP ${response.status}).`,
    );
  }
  return payload;
}

function startReport(
  request: GuardReportRequest,
  mode: { forceRefresh: boolean; prefetch: boolean },
): Promise<TokenGuardReportResponse> {
  const key = keyOf(request);
  const promise = requestReport(request, mode)
    .then((report) => {
      kept.delete(key);
      kept.set(key, { report, receivedAt: Date.now() });
      while (kept.size > MAX_REPORTS) {
        kept.delete(kept.keys().next().value as string);
      }
      return report;
    })
    .finally(() => {
      if (inFlight.get(key)?.promise === promise) inFlight.delete(key);
    });

  inFlight.set(key, { promise, prefetch: mode.prefetch });
  return promise;
}

/**
 * Asks the server for a report and keeps the answer. Callers that ask for the same report
 * while one is on its way share that request. Failures are thrown and never kept.
 */
export function loadGuardReport(
  request: GuardReportRequest,
  options: { forceRefresh?: boolean } = {},
): Promise<TokenGuardReportResponse> {
  const forceRefresh = options.forceRefresh ?? false;

  const pending = inFlight.get(keyOf(request));
  if (pending && !forceRefresh) {
    // A prefetch is turned away when quotes are scarce; the visitor's own request is not.
    return pending.prefetch
      ? pending.promise.catch(() => loadGuardReport(request))
      : pending.promise;
  }

  return startReport(request, { forceRefresh, prefetch: false });
}

/** Starts a report in the background unless a fresh one is already kept or on its way. */
export function prefetchGuardReport(request: GuardReportRequest): void {
  if (inFlight.has(keyOf(request)) || peekGuardReport(request)?.fresh) return;
  startReport(request, { forceRefresh: false, prefetch: true }).catch(() => {
    // The page asks again when it opens and reports the failure there.
  });
}

export function clearGuardReportCache(): void {
  kept.clear();
  inFlight.clear();
}
