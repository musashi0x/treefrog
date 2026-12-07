import { afterEach, describe, expect, it } from 'bun:test';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DiscoverySafetyBoard } from './DiscoverySafetyBoard';
import { TRAP_VERDICT_LABELS } from '@/lib/copy';
import type {
  DiscoveredSolanaPool,
  QuickVerdictResult,
  QuickVerdictStatus,
} from '@/lib/types';

function pool(mint: string, symbol: string): DiscoveredSolanaPool {
  return {
    poolAddress: `pool-${mint}`,
    mint,
    symbol,
    name: `${symbol} Token`,
    decimals: 6,
    dex: 'Raydium',
    priceUsd: 0.1,
    reserveInUsd: 250_000,
    volume24hUsd: 90_000,
  };
}

function verdict(
  mint: string,
  status: QuickVerdictStatus,
  cost?: number,
): QuickVerdictResult {
  return {
    mint,
    sizeUsd: 1000,
    status,
    label: status,
    ...(cost !== undefined ? { roundTripLossPct: cost } : {}),
    topReason: `${status} reason`,
    ...(status === 'UNVERIFIED' ? { unverifiedReason: 'RATE_LIMITED' as const } : {}),
    dataSource: 'live',
    cacheHit: false,
    scannedAt: new Date().toISOString(),
  };
}

describe('DiscoverySafetyBoard', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('groups pools progressively and retries unverified scans', async () => {
    const calls: string[] = [];
    let retryCount = 0;
    const responses: Record<string, QuickVerdictResult> = {
      SAFE1: verdict('SAFE1', 'SAFE', 1.2),
      TRAP1: verdict('TRAP1', 'TRAP_UNSELLABLE', 100),
      RISK1: verdict('RISK1', 'HIGH_RISK', 22),
      UNV1: verdict('UNV1', 'UNVERIFIED'),
    };

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost');
      const mint = url.searchParams.get('mint') ?? '';
      calls.push(`${mint}:${url.searchParams.get('size')}`);
      if (mint === 'UNV1' && url.searchParams.get('refresh') === '1') {
        retryCount += 1;
        return new Response(JSON.stringify(verdict('UNV1', 'SAFE', 3)));
      }
      return new Response(JSON.stringify(responses[mint]));
    }) as typeof fetch;

    render(
      <DiscoverySafetyBoard
        pools={[
          pool('RISK1', 'RISK'),
          pool('SAFE1', 'SAFE'),
          pool('UNV1', 'UNV'),
          pool('TRAP1', 'TRAP'),
        ]}
        scanSizeUsd={1000}
        buildHref={(mint) => `/token/${mint}?size=1234`}
      />,
    );

    // Plain throws: failing DOM matchers pretty-print elements and are slow.
    await waitFor(() => {
      if (screen.queryByTestId('safety-group-scanning')) throw new Error('scanning');
    });

    expect(calls.sort()).toEqual(['RISK1:1000', 'SAFE1:1000', 'TRAP1:1000', 'UNV1:1000']);

    const safe = screen.getByTestId('safety-group-safe');
    expect(within(safe).getByTestId('safety-row-SAFE1')).toBeTruthy();
    expect(screen.getByTestId('safety-badge-SAFE1').textContent).toContain('C-Rank');
    expect(screen.getByTestId('safety-badge-SAFE1').textContent).toContain(
      TRAP_VERDICT_LABELS.SAFE,
    );

    const avoid = screen.getByTestId('safety-group-avoid');
    const avoidRows = Array.from(avoid.querySelectorAll('li'));
    expect(avoidRows.map((r) => r.getAttribute('data-testid'))).toEqual([
      'safety-row-TRAP1',
      'safety-row-RISK1',
    ]);
    expect(screen.getByTestId('safety-badge-TRAP1').textContent).toContain('S-Rank');
    expect(screen.getByTestId('safety-badge-TRAP1').textContent).toContain(
      TRAP_VERDICT_LABELS.TRAP_UNSELLABLE,
    );
    expect(screen.getByTestId('safety-badge-RISK1').textContent).toContain('A-Rank');
    expect(screen.getByTestId('safety-badge-RISK1').textContent).toContain(
      TRAP_VERDICT_LABELS.HIGH_RISK,
    );

    expect(
      screen.getByTestId('discovery-pool-SAFE1').getAttribute('href'),
    ).toBe('/token/SAFE1?size=1234');

    const unverified = screen.getByTestId('safety-group-unverified');
    expect(within(unverified).getByTestId('safety-row-UNV1')).toBeTruthy();

    fireEvent.click(screen.getByTestId('safety-retry-UNV1'));

    await waitFor(() => {
      if (screen.queryByTestId('safety-group-unverified')) throw new Error('unverified');
    });
    expect(retryCount).toBe(1);
    expect(
      screen.getByTestId('safety-group-safe').querySelectorAll('li'),
    ).toHaveLength(2);
  }, 15_000);
});
