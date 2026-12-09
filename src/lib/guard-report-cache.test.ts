import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { getDemoTokenGuardReport, DEMO_MINT_ADDRESSES } from './demo-wallets';
import {
  REPORT_FRESH_MS,
  REPORT_STALE_MS,
  clearGuardReportCache,
  loadGuardReport,
  peekGuardReport,
  prefetchGuardReport,
} from './guard-report-cache';

const MINT = DEMO_MINT_ADDRESSES.LIQFROG;
const REQUEST = { mint: MINT, buyUsd: 1000 };
const ORIGINAL_FETCH = globalThis.fetch;

let calls: Array<{
  mint: string;
  buyUsd: number;
  walletAddress?: string;
  forceRefresh?: boolean;
  intent?: string;
}>;

function stubReportApi(reply?: () => Response | Promise<Response>) {
  calls = [];
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    calls.push(body);
    if (reply) return reply();
    return Response.json(getDemoTokenGuardReport(body.mint, body.buyUsd));
  }) as unknown as typeof fetch;
}

beforeEach(() => {
  clearGuardReportCache();
  stubReportApi();
});

afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
});

describe('guard report cache', () => {
  it('has nothing for a report that was never loaded', () => {
    expect(peekGuardReport(REQUEST)).toBeNull();
  });

  it('keeps a loaded report so the next view of it needs no request', async () => {
    const report = await loadGuardReport(REQUEST);

    expect(report.mint).toBe(MINT);
    expect(peekGuardReport(REQUEST)).toEqual({ report, fresh: true });
    expect(calls).toHaveLength(1);
  });

  it('shares one request between a prefetch and the page that opens right after', async () => {
    prefetchGuardReport(REQUEST);
    const report = await loadGuardReport(REQUEST);

    expect(report.buyUsd).toBe(1000);
    expect(calls).toHaveLength(1);
  });

  it('does not prefetch a report it already holds fresh', async () => {
    await loadGuardReport(REQUEST);
    prefetchGuardReport(REQUEST);

    expect(calls).toHaveLength(1);
  });

  it('marks a report stale after the fresh window, then drops it', async () => {
    const report = await loadGuardReport(REQUEST);
    const loadedAt = Date.now();

    expect(peekGuardReport(REQUEST, loadedAt + REPORT_FRESH_MS + 1)).toEqual({
      report,
      fresh: false,
    });
    expect(peekGuardReport(REQUEST, loadedAt + REPORT_STALE_MS + 1_000)).toBeNull();
  });

  it('keeps reports for different sizes and wallets apart', async () => {
    await loadGuardReport(REQUEST);

    expect(peekGuardReport({ ...REQUEST, buyUsd: 5000 })).toBeNull();
    expect(peekGuardReport({ ...REQUEST, walletAddress: 'wallet-a' })).toBeNull();
  });

  it('sends the wallet with the request, so the combined-bag report is the one cached', async () => {
    await loadGuardReport({ ...REQUEST, walletAddress: 'wallet-a' });

    expect(calls[0]).toMatchObject({ mint: MINT, buyUsd: 1000, walletAddress: 'wallet-a' });
  });

  it('a forced refresh always asks the server and replaces the kept report', async () => {
    const first = await loadGuardReport(REQUEST);
    const second = await loadGuardReport(REQUEST, { forceRefresh: true });

    expect(calls).toHaveLength(2);
    expect(calls[1].forceRefresh).toBe(true);
    expect(peekGuardReport(REQUEST)?.report).toBe(second);
    expect(second).not.toBe(first);
  });

  it('never keeps a failed check, and reports the server message', async () => {
    stubReportApi(() =>
      Response.json({ error: 'Quotes are unavailable right now.', code: 'QUOTE_UNAVAILABLE' }, { status: 503 }),
    );

    await expect(loadGuardReport(REQUEST)).rejects.toThrow('Quotes are unavailable right now.');
    expect(peekGuardReport(REQUEST)).toBeNull();

    stubReportApi();
    await loadGuardReport(REQUEST);
    expect(calls).toHaveLength(1);
  });

  it('a failed prefetch stays silent', async () => {
    stubReportApi(() => Response.json({ error: 'nope', code: 'X' }, { status: 502 }));

    prefetchGuardReport(REQUEST);
    await new Promise((resolve) => setTimeout(resolve, 5));

    expect(peekGuardReport(REQUEST)).toBeNull();
  });

  it('forgets the oldest reports instead of growing without bound', async () => {
    for (let size = 1; size <= 30; size += 1) {
      await loadGuardReport({ mint: MINT, buyUsd: size * 100 });
    }

    expect(peekGuardReport({ mint: MINT, buyUsd: 100 })).toBeNull();
    expect(peekGuardReport({ mint: MINT, buyUsd: 3000 })).not.toBeNull();
  });
});

describe('guard report cache under a rate limit', () => {
  const refused = () =>
    Response.json(
      { error: 'Jupiter quotes are temporarily unavailable.', code: 'QUOTE_UNAVAILABLE' },
      { status: 503 },
    );

  it('marks a prefetch as one, so the server never makes a waiting visitor queue behind it', async () => {
    prefetchGuardReport(REQUEST);
    await loadGuardReport(REQUEST);

    expect(calls[0].intent).toBe('prefetch');
  });

  it("does not mark the visitor's own request as a prefetch", async () => {
    await loadGuardReport(REQUEST);

    expect(calls[0].intent).toBeUndefined();
  });

  it('asks again for real when the prefetch it joined was turned away', async () => {
    let answered = 0;
    stubReportApi(() => {
      answered += 1;
      return answered === 1
        ? refused()
        : Response.json(getDemoTokenGuardReport(MINT, REQUEST.buyUsd));
    });

    prefetchGuardReport(REQUEST);
    const report = await loadGuardReport(REQUEST);

    expect(report.mint).toBe(MINT);
    expect(calls).toHaveLength(2);
    expect(calls[1].intent).toBeUndefined();
  });

  it('still reports the failure when the real request is turned away too', async () => {
    stubReportApi(refused);

    prefetchGuardReport(REQUEST);

    await expect(loadGuardReport(REQUEST)).rejects.toThrow('temporarily unavailable');
    expect(calls).toHaveLength(2);
  });
});
