import { PublicKey } from '@solana/web3.js';
import { NextResponse, type NextRequest } from 'next/server';
import { assessPoolDrain, fetchPoolOhlcv24h } from '@/lib/coingecko';
import { getDemoDrainRadarFallback } from '@/lib/demo-wallets';
import { getEnv } from '@/lib/env';
import { assessPriceCollapse } from '@/lib/exit-math';
import { CACHE_TTLS, drainRadarKey, getRedisCache } from '@/lib/redis';
import type { ApiErrorResponse, DrainRadarResponse } from '@/lib/types';

const BASE58_ADDRESS_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function isValidSolanaAddress(value: string): boolean {
  const trimmed = value.trim();
  if (!BASE58_ADDRESS_REGEX.test(trimmed)) {
    return false;
  }
  try {
    new PublicKey(trimmed);
    return true;
  } catch {
    return false;
  }
}

function parseOptionalNumber(raw: string | null): number | undefined {
  if (raw === null || raw.trim() === '') {
    return undefined;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ poolAddress: string }> },
) {
  const { poolAddress: rawPoolAddress } = await context.params;
  const poolAddress = rawPoolAddress?.trim() ?? '';

  if (!isValidSolanaAddress(poolAddress)) {
    const errBody: ApiErrorResponse = {
      error: 'Invalid Solana pool address (expected Base58 public key).',
      code: 'INVALID_POOL_ADDRESS',
    };
    return NextResponse.json(errBody, { status: 400 });
  }

  const searchParams = request.nextUrl.searchParams;
  const dex = searchParams.get('dex')?.trim() || undefined;
  const forceRefreshParam = searchParams.get('forceRefresh');
  const forceRefresh =
    forceRefreshParam === 'true' || forceRefreshParam === '1';
  const reserveInUsd = parseOptionalNumber(searchParams.get('reserveInUsd'));
  const volume24hUsd = parseOptionalNumber(searchParams.get('volume24hUsd'));

  const env = getEnv(process.env);
  const cache = getRedisCache();

  try {
    if (!env.COINGECKO_API_KEY) {
      if (!forceRefresh) {
        const cached = await cache.getWithStatus<DrainRadarResponse>(
          drainRadarKey(poolAddress),
        );
        if (cached.value) {
          return NextResponse.json(
            {
              ...cached.value,
              cacheHit: true,
            } satisfies DrainRadarResponse,
            { status: 200 },
          );
        }
      }

      const demoFallback = getDemoDrainRadarFallback(poolAddress);
      if (demoFallback) {
        await cache.setWithStatus(
          drainRadarKey(poolAddress),
          demoFallback,
          CACHE_TTLS.drain,
        );
        return NextResponse.json(demoFallback, { status: 200 });
      }
    }

    const [assessment, ohlcv] = await Promise.all([
      assessPoolDrain({
        poolAddress,
        dex,
        reserveInUsd,
        volume24hUsd,
        forceRefresh,
      }),
      fetchPoolOhlcv24h(poolAddress, { forceRefresh }),
    ]);

    if (assessment.degraded && assessment.status === 'Unknown') {
      const demoFallback = getDemoDrainRadarFallback(poolAddress);
      if (demoFallback) {
        await cache.setWithStatus(
          drainRadarKey(poolAddress),
          demoFallback,
          CACHE_TTLS.drain,
        );
        return NextResponse.json(demoFallback, { status: 200 });
      }
    }

    const priceCollapse = assessPriceCollapse({
      priceChange24hPct: assessment.priceChange24hPct,
      ohlcv24h: ohlcv.candles,
    });

    return NextResponse.json(
      {
        ...assessment,
        ...priceCollapse,
        dataSource: assessment.dataSource ?? 'live',
        ...(ohlcv.candles.length > 0 ? { ohlcv24h: ohlcv.candles } : {}),
      } satisfies DrainRadarResponse,
      { status: 200 },
    );
  } catch (error) {
    const errBody: ApiErrorResponse = {
      error:
        error instanceof Error
          ? error.message
          : 'Upstream error while evaluating pool Drain Radar.',
      code: 'UPSTREAM_ERROR',
    };
    return NextResponse.json(errBody, { status: 502 });
  }
}
