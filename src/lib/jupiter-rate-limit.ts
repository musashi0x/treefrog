/**
 * Jupiter limits requests per short window and says when the window reopens
 * (`x-ratelimit-reset`, in epoch seconds). Retrying before then cannot succeed, so a
 * refused request either waits for that moment or gives up, never in between.
 */

/** Margin past the advertised reset, so the retry does not land on the boundary. */
const RESET_PADDING_MS = 250;

/** The longest wait worth making for a visitor: a whole keyless window, plus margin. */
export const VISITOR_RATE_LIMIT_WAIT_MS = 10_500;

/**
 * How long to pause before retrying a rate-limited request, or `null` when the window
 * reopens later than the caller is willing to wait and a retry would only be refused again.
 */
export function rateLimitRetryDelayMs(
  headers: Pick<Headers, 'get'> | null | undefined,
  options: { maxWaitMs: number; fallbackMs: number; now?: number },
): number | null {
  const { maxWaitMs, fallbackMs, now = Date.now() } = options;

  const resetSeconds = Number(headers?.get('x-ratelimit-reset'));
  if (!Number.isFinite(resetSeconds) || resetSeconds <= 0) {
    return fallbackMs;
  }

  const untilReopen = resetSeconds * 1000 - now + RESET_PADDING_MS;
  if (untilReopen <= fallbackMs) return fallbackMs;
  return untilReopen <= maxWaitMs ? untilReopen : null;
}
