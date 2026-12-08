import { describe, expect, it } from 'bun:test';
import { assessPoolDrain } from './coingecko';
import { RedisCacheClient } from './redis';

const NOW = Date.parse('2026-12-02T12:00:00Z');

function assess(
  reserveInUsd: number,
  events: Array<{ type: 'add' | 'remove'; usd: number; at: string }>,
) {
  const fetchFn = async () =>
    new Response(
      JSON.stringify({
        data: events.map((event, i) => ({
          attributes: {
            tx_hash: `tx${i}`,
            type: event.type,
            amount_usd: String(event.usd),
            block_timestamp: event.at,
          },
        })),
      }),
      { status: 200 },
    );
  return assessPoolDrain(
    { poolAddress: 'PumpPool111', dex: 'PumpSwap', reserveInUsd, volume24hUsd: 45_000 },
    { apiKey: 'cg-key', cache: new RedisCacheClient(null), fetchFn, nowMs: () => NOW },
  );
}

describe('Drain Radar — liquidity_events ordering', () => {
  it('flags liquidity that was added and then pulled (rug pattern)', async () => {
    const radar = await assess(2_000, [
      { type: 'add', usd: 50_000, at: '2026-12-02T08:00:00Z' },
      { type: 'remove', usd: 50_000, at: '2026-12-02T11:00:00Z' },
    ]);

    expect(radar.status).toBe('Liquidity Drained');
    expect(radar.drainSeverity).toBe('CRITICAL');
  });

  it('stays healthy when liquidity is pulled and then put back', async () => {
    const radar = await assess(52_000, [
      { type: 'remove', usd: 50_000, at: '2026-12-02T08:00:00Z' },
      { type: 'add', usd: 50_000, at: '2026-12-02T11:00:00Z' },
    ]);

    expect(radar.status).toBe('Healthy');
    expect(radar.isDrained).toBe(false);
  });
});
