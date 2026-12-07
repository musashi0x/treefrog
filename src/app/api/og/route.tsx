import { ImageResponse } from 'next/og';
import type { NextRequest } from 'next/server';
import {
  OG_DUMP_PRESSURE_BUDGET_MS,
  fetchDumpPressureWithBudget,
} from '@/lib/dump-pressure';
import { buildOgCardSummary } from '@/lib/dump-pressure-math';
import { getTokenGuardReportForCard } from '@/lib/token-report';
import { isValidSolanaAddress, parseTokenPositionUsd } from '@/lib/wallet-url';
import type {
  DumpPressureResponse,
  TokenGuardReportResponse,
  TrapVerdict,
} from '@/lib/types';

export const runtime = 'nodejs';

const OG_WIDTH = 1200;
const OG_HEIGHT = 630;

function formatOgUsd(amount: number): string {
  if (!Number.isFinite(amount) || Number.isNaN(amount)) {
    return '$0';
  }
  const abs = Math.abs(amount);
  if (abs < 0.0001) {
    return '$0';
  }
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1) {
    const isWhole = Math.abs(abs - Math.round(abs)) < 0.005;
    const formatted = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: isWhole ? 0 : 2,
      maximumFractionDigits: isWhole ? 0 : 2,
    }).format(abs);
    return `${sign}${formatted}`;
  }
  const formattedSmall = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: abs < 0.01 ? 4 : 2,
  }).format(abs);
  return `${sign}${formattedSmall}`;
}

function truncateAddress(address: string): string {
  const trimmed = address.trim();
  if (trimmed.length <= 10) return trimmed;
  return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}

function getVerdictPalette(verdict: TrapVerdict): {
  text: string;
  bg: string;
  border: string;
} {
  switch (verdict) {
    case 'SAFE':
      return {
        text: '#2dd4bf',
        bg: 'rgba(45, 212, 191, 0.14)',
        border: 'rgba(45, 212, 191, 0.5)',
      };
    case 'CAUTION':
      return {
        text: '#fbbf24',
        bg: 'rgba(251, 191, 36, 0.14)',
        border: 'rgba(251, 191, 36, 0.5)',
      };
    case 'HIGH_RISK':
      return {
        text: '#fb923c',
        bg: 'rgba(251, 146, 60, 0.14)',
        border: 'rgba(251, 146, 60, 0.5)',
      };
    case 'TRAP_UNSELLABLE':
      return {
        text: '#f43f5e',
        bg: 'rgba(244, 63, 94, 0.18)',
        border: 'rgba(244, 63, 94, 0.6)',
      };
  }
}

function TreefrogSvgMark() {
  return (
    <svg
      width="40"
      height="40"
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M14 23C18.5 14 24.8 10 32 10C39.2 10 45.5 14 50 23"
        stroke="#2dd4bf"
        strokeWidth="3"
        strokeLinecap="round"
        opacity="0.85"
      />
      <path
        d="M16 34C13 34 11 31.2 11 27.5C11 23 14.5 19.5 19 19.5C22.4 19.5 25.1 21.6 26.2 24.6C28.1 23.9 30 23.5 32 23.5C34 23.5 35.9 23.9 37.8 24.6C38.9 21.6 41.6 19.5 45 19.5C49.5 19.5 53 23 53 27.5C53 31.2 51 34 48 34C49.2 37.6 48.2 42.6 44.5 46.5C41 50.2 36.7 52 32 52C27.3 52 23 50.2 19.5 46.5C15.8 42.6 14.8 37.6 16 34Z"
        fill="#65e858"
      />
      <circle cx="19.5" cy="27.5" r="4.2" fill="#050907" />
      <circle cx="20.7" cy="26.3" r="1.4" fill="#edf4ef" />
      <circle cx="44.5" cy="27.5" r="4.2" fill="#050907" />
      <circle cx="45.7" cy="26.3" r="1.4" fill="#edf4ef" />
      <path
        d="M23 41.5C26.2 44.2 37.8 44.2 41 41.5"
        stroke="#050907"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function renderDefaultBrandedCard() {
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        backgroundColor: '#050907',
        backgroundImage:
          'radial-gradient(circle at 20% 0%, rgba(101, 232, 88, 0.16), transparent 55%), radial-gradient(circle at 88% 15%, rgba(45, 212, 191, 0.14), transparent 50%)',
        padding: '56px 64px',
        color: '#edf4ef',
        fontFamily: 'sans-serif',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: 16,
              backgroundColor: 'rgba(101, 232, 88, 0.12)',
              border: '2px solid rgba(101, 232, 88, 0.45)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <TreefrogSvgMark />
          </div>
          <span style={{ fontSize: 38, fontWeight: 700, letterSpacing: '-0.02em' }}>
            Treefrog Guard
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            padding: '10px 18px',
            borderRadius: 999,
            border: '1px solid #1d2f25',
            backgroundColor: '#0b120e',
            color: '#93ab9c',
            fontSize: 18,
            fontWeight: 600,
          }}
        >
          Pre-Trade Solana Safety Terminal
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div
          style={{
            display: 'flex',
            fontSize: 54,
            fontWeight: 700,
            lineHeight: 1.12,
            letterSpacing: '-0.03em',
            color: '#edf4ef',
          }}
        >
          Pre-Trade Liquidity &amp; Max Safe Buy Guard
        </div>
        <div
          style={{
            display: 'flex',
            fontSize: 24,
            lineHeight: 1.4,
            color: '#93ab9c',
            maxWidth: 940,
          }}
        >
          Simulate chained Buy → Sell round-trip cost, calculate your Max Safe Buy size, stress-test LP drains, and block honeypot traps before aping.
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '22px 28px',
          borderRadius: 18,
          backgroundColor: '#0b120e',
          border: '1px solid #1d2f25',
          fontSize: 20,
          color: '#93ab9c',
        }}
      >
        <span>Paste any Solana token mint for an instant pre-trade safety report</span>
        <span style={{ color: '#2dd4bf', fontWeight: 700 }}>
          CoinGecko Onchain · Jupiter V2 · Helius
        </span>
      </div>
    </div>
  );
}

function renderTokenGuardCard(
  report: TokenGuardReportResponse,
  dumpPressure?: DumpPressureResponse | null,
) {
  const { token, buyUsd, quote, maxSafeBuy, primaryPool } = report;
  const { verdict, verdictLabel, dumpLine } = buildOgCardSummary(
    report,
    dumpPressure,
  );
  const palette = getVerdictPalette(verdict);
  const isTrap = verdict === 'TRAP_UNSELLABLE';
  const drainStatus = primaryPool?.isDrained
    ? `Drain Radar: ACTIVE LP DRAIN (${primaryPool.drainSeverity})`
    : primaryPool
      ? `Drain Radar: Healthy · ${primaryPool.dex} Reserve ${formatOgUsd(primaryPool.reserveInUsd)}`
      : 'Drain Radar: No active LP removals detected';

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        backgroundColor: '#050907',
        backgroundImage:
          'radial-gradient(circle at 15% 0%, rgba(101, 232, 88, 0.14), transparent 55%), radial-gradient(circle at 85% 20%, rgba(45, 212, 191, 0.12), transparent 50%)',
        padding: dumpLine ? '38px 56px' : '44px 56px',
        color: '#edf4ef',
        fontFamily: 'sans-serif',
      }}
    >
      {/* Top bar: Brand + Symbol + Trap Verdict */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <TreefrogSvgMark />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontSize: 30, fontWeight: 700, letterSpacing: '-0.02em' }}>
              Treefrog Guard · {token.symbol}
            </span>
            <span style={{ fontSize: 16, color: '#93ab9c' }}>
              {token.name} ({truncateAddress(token.mint)}) · Target Buy {formatOgUsd(buyUsd)}
            </span>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            padding: '10px 20px',
            borderRadius: 999,
            border: `2px solid ${palette.border}`,
            backgroundColor: palette.bg,
            fontSize: 20,
            color: palette.text,
            fontWeight: 700,
          }}
        >
          {verdictLabel}
        </div>
      </div>

      {/* Main Metrics: Round-Trip Cost + Max Safe Buy */}
      <div style={{ display: 'flex', gap: 24, alignItems: 'stretch' }}>
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: '26px 30px',
            borderRadius: 20,
            backgroundColor: isTrap ? '#1b0d12' : '#0b120e',
            border: `2px solid ${isTrap ? '#f43f5e' : '#1d2f25'}`,
          }}
        >
          <span
            style={{
              fontSize: 17,
              color: isTrap ? '#f43f5e' : '#93ab9c',
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              fontWeight: 700,
            }}
          >
            Round-Trip Cost ({formatOgUsd(buyUsd)} Buy)
          </span>
          <span
            style={{
              fontSize: 54,
              fontWeight: 800,
              marginTop: 8,
              color: palette.text,
            }}
          >
            {isTrap ? '100%' : `${quote.roundTripLossPct.toFixed(1)}%`}
          </span>
          <span style={{ fontSize: 18, color: '#cbd5e1', marginTop: 8 }}>
            {isTrap
              ? 'Unsellable / No Exit Route ($0 recoverable)'
              : `Entry ${quote.entryImpactPct.toFixed(1)}% + Exit ${quote.exitImpactPct.toFixed(1)}% (-${formatOgUsd(quote.roundTripLossUsd)})`}
          </span>
        </div>

        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: '26px 30px',
            borderRadius: 20,
            backgroundColor: '#0b1812',
            border: '2px solid rgba(45, 212, 191, 0.45)',
          }}
        >
          <span
            style={{
              fontSize: 17,
              color: '#2dd4bf',
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              fontWeight: 700,
            }}
          >
            Max Safe Buy (5% Tolerance)
          </span>
          <span style={{ fontSize: 54, fontWeight: 800, marginTop: 8, color: '#edf4ef' }}>
            {isTrap
              ? '$0'
              : maxSafeBuy.at5Pct.exceedsSampledMax
                ? `≥ ${formatOgUsd(maxSafeBuy.at5Pct.maxBuyUsd)}`
                : formatOgUsd(maxSafeBuy.recommendedMaxBuyUsd)}
          </span>
          <span style={{ fontSize: 18, color: '#93ab9c', marginTop: 8 }}>
            {isTrap
              ? 'Safe Buy & Split Entry blocked by Guard'
              : `2% cap: ${formatOgUsd(maxSafeBuy.at2Pct.maxBuyUsd)} · 10% cap: ${formatOgUsd(maxSafeBuy.at10Pct.maxBuyUsd)}`}
          </span>
        </div>
      </div>

      {/* Bottom Footer: Optional Dump Pressure Line + Drain Radar Status */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {dumpLine ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 20px',
              borderRadius: 12,
              backgroundColor: 'rgba(251, 191, 36, 0.1)',
              border: '1px solid rgba(251, 191, 36, 0.45)',
              fontSize: 18,
              color: '#fbbf24',
              fontWeight: 700,
            }}
          >
            <span>Holder Dump Pressure</span>
            <span>{dumpLine}</span>
          </div>
        ) : null}

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '16px 22px',
            borderRadius: 14,
            backgroundColor: '#0b120e',
            border: primaryPool?.isDrained
              ? '1px solid rgba(244, 63, 94, 0.55)'
              : '1px solid #1d2f25',
            fontSize: 19,
            color: primaryPool?.isDrained ? '#f43f5e' : '#cbd5e1',
            fontWeight: primaryPool?.isDrained ? 700 : 500,
          }}
        >
          <span>{drainStatus}</span>
          <span style={{ color: '#2dd4bf', fontWeight: 700 }}>
            Jupiter V2 · CoinGecko Onchain
          </span>
        </div>
      </div>
    </div>
  );
}

export async function GET(request: NextRequest) {
  const mint = request.nextUrl.searchParams.get('mint')?.trim() ?? '';
  const sizeUsd = parseTokenPositionUsd(
    request.nextUrl.searchParams.get('size') ?? undefined,
  );
  const downloadParam = request.nextUrl.searchParams.get('download');
  const isDownload = downloadParam === '1' || downloadParam === 'true';

  const guardReport =
    mint && isValidSolanaAddress(mint)
      ? await getTokenGuardReportForCard(mint, sizeUsd, 3000)
      : null;

  const dumpPressure =
    guardReport && mint
      ? await fetchDumpPressureWithBudget(mint, sizeUsd, OG_DUMP_PRESSURE_BUDGET_MS)
      : null;

  const element = guardReport
    ? renderTokenGuardCard(guardReport, dumpPressure)
    : renderDefaultBrandedCard();

  const headers: Record<string, string> = {
    'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
  };

  if (isDownload) {
    const slug = guardReport ? guardReport.mint.slice(0, 6) : 'solana';
    headers['Content-Disposition'] =
      `attachment; filename="treefrog-guard-report-${slug}.png"`;
  }

  return new ImageResponse(element, {
    width: OG_WIDTH,
    height: OG_HEIGHT,
    headers,
  });
}
