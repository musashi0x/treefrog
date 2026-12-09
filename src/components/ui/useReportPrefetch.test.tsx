import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { renderHook } from '@testing-library/react';
import { DEMO_MINT_ADDRESSES, getDemoTokenGuardReport } from '@/lib/demo-wallets';
import { clearGuardReportCache } from '@/lib/guard-report-cache';
import { PREFETCH_DWELL_MS, useReportPrefetch } from './useReportPrefetch';

const MINT = DEMO_MINT_ADDRESSES.LIQFROG;
const ORIGINAL_FETCH = globalThis.fetch;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let requests: Array<{ mint: string; buyUsd: number; walletAddress?: string; intent?: string }>;

beforeEach(() => {
  clearGuardReportCache();
  requests = [];
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    requests.push(body);
    return Response.json(getDemoTokenGuardReport(body.mint, body.buyUsd));
  }) as unknown as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
});

describe('useReportPrefetch', () => {
  it('starts the report once the pointer has rested on a link', async () => {
    const { result } = renderHook(() => useReportPrefetch());

    result.current.intentHandlers(MINT, 1000).onPointerEnter();
    expect(requests).toHaveLength(0);
    await pause(PREFETCH_DWELL_MS + 30);

    expect(requests).toEqual([{ mint: MINT, buyUsd: 1000, intent: 'prefetch' }]);
  });

  it('spends nothing on a pointer that only passes over', async () => {
    const { result } = renderHook(() => useReportPrefetch());
    const handlers = result.current.intentHandlers(MINT, 1000);

    handlers.onPointerEnter();
    handlers.onPointerLeave();
    await pause(PREFETCH_DWELL_MS + 30);

    expect(requests).toHaveLength(0);
  });

  it('starts at once on press, which is the first signal a touch screen gives', () => {
    const { result } = renderHook(() => useReportPrefetch());

    result.current.intentHandlers(MINT, 1000).onPointerDown();

    expect(requests).toHaveLength(1);
  });

  it('starts on keyboard focus too', async () => {
    const { result } = renderHook(() => useReportPrefetch());

    result.current.intentHandlers(MINT, 2500).onFocus();
    await pause(PREFETCH_DWELL_MS + 30);

    expect(requests).toEqual([{ mint: MINT, buyUsd: 2500, intent: 'prefetch' }]);
  });

  it('prefetches the report the page will ask for when a wallet is connected', () => {
    const { result } = renderHook(() => useReportPrefetch('wallet-a'));

    result.current.prefetchNow(MINT, 1000);

    expect(requests).toEqual([
      { mint: MINT, buyUsd: 1000, walletAddress: 'wallet-a', intent: 'prefetch' },
    ]);
  });

  it('drops a pending prefetch when the page goes away', async () => {
    const { result, unmount } = renderHook(() => useReportPrefetch());

    result.current.intentHandlers(MINT, 1000).onPointerEnter();
    unmount();
    await pause(PREFETCH_DWELL_MS + 30);

    expect(requests).toHaveLength(0);
  });
});
