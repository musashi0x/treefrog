export class TokenReportError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.name = 'TokenReportError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

/**
 * A quote lost to a rate limit, timeout or 5xx says nothing about the token.
 * Fail the report (retryable, never cached) instead of reporting it as a trap.
 */
export function quoteUnavailableError(): TokenReportError {
  return new TokenReportError(
    'Jupiter quotes are temporarily unavailable. Try again in a few seconds.',
    503,
    'QUOTE_UNAVAILABLE',
  );
}
