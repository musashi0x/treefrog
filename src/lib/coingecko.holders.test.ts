import { describe, expect, it } from 'bun:test';
import {
  CoinGeckoHolderDataError,
  fetchTokenTopHolders,
  fetchTokenTopTraders,
  type FetchLike,
} from './coingecko';

const MINT = 'So11111111111111111111111111111111111111112';

function jsonFetch(status: number, body: unknown, seen?: string[]): FetchLike {
  return async (input) => {
    seen?.push(String(input));
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  };
}

describe('coingecko top holders / top traders', () => {
  it('parses top holders with PnL details and requests 40 holders with PnL', async () => {
    const seen: string[] = [];
    const result = await fetchTokenTopHolders(MINT, {
      apiKey: 'k',
      baseUrl: 'https://pro-api.coingecko.com/api/v3',
      fetchFn: jsonFetch(
        200,
        {
          data: {
            attributes: {
              last_updated_at: '2026-12-07T00:00:00Z',
              holders: [
                {
                  rank: 2,
                  address: 'B',
                  label: null,
                  amount: '500.5',
                  percentage: '5.0',
                  value: '1000',
                  unrealized_pnl_usd: null,
                },
                {
                  rank: 1,
                  address: 'A',
                  label: 'Raydium Authority',
                  amount: '1000',
                  percentage: '10.0',
                  value: '2000',
                  unrealized_pnl_usd: '150.5',
                  unrealized_pnl_percentage: '12',
                  explorer_url: 'https://solscan.io/account/A',
                },
                { rank: 3, address: '', amount: '1' },
              ],
            },
          },
        },
        seen,
      ),
    });
    expect(seen[0]).toContain(`/onchain/networks/solana/tokens/${MINT}/top_holders`);
    expect(seen[0]).toContain('holders=40');
    expect(seen[0]).toContain('include_pnl_details=true');
    expect(result.lastUpdatedAt).toBe('2026-12-07T00:00:00Z');
    expect(result.holders).toHaveLength(2);
    expect(result.holders[0]).toMatchObject({
      rank: 1,
      address: 'A',
      label: 'Raydium Authority',
      amountUi: 1000,
      supplyPct: 10,
      unrealizedPnlUsd: 150.5,
      unrealizedPnlPct: 12,
    });
    expect(result.holders[1].unrealizedPnlUsd).toBeUndefined();
    expect(result.holders[1].label).toBeUndefined();
  });

  it('parses top traders sorted by token balance', async () => {
    const seen: string[] = [];
    const traders = await fetchTokenTopTraders(MINT, {
      apiKey: 'k',
      fetchFn: jsonFetch(
        200,
        {
          data: {
            attributes: {
              traders: [
                {
                  address: 'T1',
                  token_balance: '42',
                  unrealized_pnl_usd: '900',
                  realized_pnl_usd: '-5',
                },
                { address: 'T2', token_balance: null, unrealized_pnl_usd: null },
              ],
            },
          },
        },
        seen,
      ),
    });
    expect(seen[0]).toContain('/top_traders?traders=50&sort=token_balance_desc');
    expect(traders).toHaveLength(2);
    expect(traders[0]).toMatchObject({
      address: 'T1',
      tokenBalanceUi: 42,
      unrealizedPnlUsd: 900,
      realizedPnlUsd: -5,
    });
    expect(traders[1].tokenBalanceUi).toBeUndefined();
  });

  it('maps 401/403 to PLAN_UNAVAILABLE', async () => {
    for (const status of [401, 403]) {
      const err = await fetchTokenTopHolders(MINT, {
        apiKey: 'k',
        fetchFn: jsonFetch(status, { error: 'plan' }),
      }).catch((e) => e);
      expect(err).toBeInstanceOf(CoinGeckoHolderDataError);
      expect((err as CoinGeckoHolderDataError).code).toBe('PLAN_UNAVAILABLE');
    }
  });

  it('maps 5xx, timeouts, and missing key to UPSTREAM_ERROR', async () => {
    const e500 = await fetchTokenTopTraders(MINT, {
      apiKey: 'k',
      fetchFn: jsonFetch(500, {}),
    }).catch((e) => e);
    expect((e500 as CoinGeckoHolderDataError).code).toBe('UPSTREAM_ERROR');

    const traders404 = await fetchTokenTopTraders(MINT, {
      apiKey: 'k',
      fetchFn: jsonFetch(404, {}),
    });
    expect(traders404).toEqual([]);

    const timeout = await fetchTokenTopHolders(MINT, {
      apiKey: 'k',
      fetchFn: async () => {
        throw new DOMException('The operation timed out.', 'TimeoutError');
      },
    }).catch((e) => e);
    expect((timeout as CoinGeckoHolderDataError).code).toBe('UPSTREAM_ERROR');

    const noKey = await fetchTokenTopHolders(MINT, {
      apiKey: '',
      fetchFn: jsonFetch(200, {}),
    }).catch((e) => e);
    expect((noKey as CoinGeckoHolderDataError).code).toBe('UPSTREAM_ERROR');
  });
});
