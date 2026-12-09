import { describe, expect, it } from 'bun:test';
import { rateLimitRetryDelayMs } from './jupiter-rate-limit';

const NOW = 1_800_000_000_000;

function headersWithReset(secondsFromNow: number): Headers {
  return new Headers({ 'x-ratelimit-reset': String(NOW / 1000 + secondsFromNow) });
}

describe('rateLimitRetryDelayMs', () => {
  it('waits until just after the window reopens when that is within reach', () => {
    const delay = rateLimitRetryDelayMs(headersWithReset(6), {
      maxWaitMs: 10_000,
      fallbackMs: 200,
      now: NOW,
    });

    expect(delay).toBeGreaterThan(6_000);
    expect(delay).toBeLessThanOrEqual(6_500);
  });

  it('gives up at once when the window reopens later than the caller may wait', () => {
    expect(
      rateLimitRetryDelayMs(headersWithReset(6), { maxWaitMs: 0, fallbackMs: 200, now: NOW }),
    ).toBeNull();
    expect(
      rateLimitRetryDelayMs(headersWithReset(45), { maxWaitMs: 10_000, fallbackMs: 200, now: NOW }),
    ).toBeNull();
  });

  it('uses the short fallback pause when the limiter says nothing about its window', () => {
    expect(
      rateLimitRetryDelayMs(new Headers(), { maxWaitMs: 0, fallbackMs: 200, now: NOW }),
    ).toBe(200);
    expect(
      rateLimitRetryDelayMs(new Headers({ 'x-ratelimit-reset': 'soon' }), {
        maxWaitMs: 10_000,
        fallbackMs: 200,
        now: NOW,
      }),
    ).toBe(200);
  });

  it('never waits less than the fallback, even if the window has just reopened', () => {
    expect(
      rateLimitRetryDelayMs(headersWithReset(-2), { maxWaitMs: 0, fallbackMs: 200, now: NOW }),
    ).toBe(200);
  });
});
