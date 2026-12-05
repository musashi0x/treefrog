import { ImageResponse } from 'next/og';
import type { NextRequest } from 'next/server';
import { getPortfolioForShareCard, isValidSolanaAddress } from '@/lib/portfolio-scan';
import { getTokenExitReportForCard } from '@/lib/token-report';
import { isTokenDrained } from '@/lib/trace-utils';
import { parseTokenPositionUsd } from '@/lib/wallet-url';
import type {
  PortfolioExitValueResponse,
  TokenExitReportResponse,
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
            Treefrog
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
          Non-Custodial Solana Terminal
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
          Solana Real Exit Value &amp; Drain Radar
        </div>
        <div
          style={{
            display: 'flex',
            fontSize: 24,
            lineHeight: 1.4,
            color: '#93ab9c',
            maxWidth: 920,
          }}
        >
          Measure true executable exit proceeds vs. spot paper value, flag drained pools, and split large exits non-custodially.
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
        <span>Paste any Solana wallet address for an instant exit reality check</span>
        <span style={{ color: '#2dd4bf', fontWeight: 700 }}>
          CoinGecko Onchain · Jupiter V2 · Helius
        </span>
      </div>
    </div>
  );
}

function renderWalletReportCard(portfolio: PortfolioExitValueResponse) {
  const paperUsd = portfolio.totalPaperValueUsd;
  const realUsd = portfolio.totalRealExitValueUsd;
  const lossUsd = portfolio.totalLossUsd;
  const haircutPct = Math.min(100, Math.max(0, portfolio.liquidityHaircutPct));
  const recoverablePct = paperUsd > 0 ? Math.max(0, Math.min(100, 100 - haircutPct)) : 100;
  const hasHaircut = lossUsd > 0 && haircutPct > 0;

  const trappedCount = portfolio.tokens.filter(
    (t) => t.status === 'ILLIQUID_TRAPPED' || !t.routeFound || t.priceImpactPct > 0.95,
  ).length;
  const drainedCount = portfolio.tokens.filter(
    (t) => t.primaryPool && isTokenDrained(t.primaryPool),
  ).length;

  const topThree = portfolio.tokens.slice(0, 3);
  const isSimulated = portfolio.dataSource === 'demo_fallback';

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
          'radial-gradient(circle at 18% 0%, rgba(101, 232, 88, 0.14), transparent 52%), radial-gradient(circle at 88% 12%, rgba(45, 212, 191, 0.14), transparent 48%)',
        padding: '44px 56px',
        color: '#edf4ef',
        fontFamily: 'sans-serif',
      }}
    >
      {/* Top Row: Brand + Wallet + Data Source */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 14,
              backgroundColor: 'rgba(101, 232, 88, 0.12)',
              border: '2px solid rgba(101, 232, 88, 0.45)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <TreefrogSvgMark />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontSize: 30, fontWeight: 700, letterSpacing: '-0.02em' }}>
              Treefrog Exit Report
            </span>
            <span style={{ fontSize: 16, color: '#93ab9c' }}>
              Wallet {truncateAddress(portfolio.walletAddress)}
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              padding: '8px 16px',
              borderRadius: 999,
              border: isSimulated
                ? '1px solid rgba(251, 191, 36, 0.5)'
                : '1px solid rgba(45, 212, 191, 0.45)',
              backgroundColor: isSimulated
                ? 'rgba(251, 191, 36, 0.14)'
                : 'rgba(45, 212, 191, 0.12)',
              color: isSimulated ? '#fbbf24' : '#2dd4bf',
              fontSize: 16,
              fontWeight: 700,
            }}
          >
            {isSimulated ? 'Simulated Demo' : 'Live Mainnet'}
          </div>
        </div>
      </div>

      {/* Middle Hero: Paper Value -> Real Exit Value + Haircut Badge + Bar */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 18,
          padding: '26px 30px',
          borderRadius: 20,
          backgroundColor: '#0b120e',
          border: '1px solid #1d2f25',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span
              style={{
                fontSize: 15,
                color: '#93ab9c',
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
              }}
            >
              Paper Value
            </span>
            <span style={{ fontSize: 44, fontWeight: 700, color: '#edf4ef' }}>
              {formatOgUsd(paperUsd)}
            </span>
          </div>

          <div style={{ display: 'flex', fontSize: 34, color: '#5d7567' }}>→</div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span
              style={{
                fontSize: 15,
                color: hasHaircut ? '#f43f5e' : '#2dd4bf',
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
              }}
            >
              Real Exit Value
            </span>
            <span
              style={{
                fontSize: 44,
                fontWeight: 700,
                color: hasHaircut ? '#edf4ef' : '#2dd4bf',
              }}
            >
              {formatOgUsd(realUsd)}
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              padding: '12px 20px',
              borderRadius: 12,
              backgroundColor: hasHaircut
                ? 'rgba(244, 63, 94, 0.14)'
                : 'rgba(45, 212, 191, 0.14)',
              border: hasHaircut
                ? '1px solid rgba(244, 63, 94, 0.45)'
                : '1px solid rgba(45, 212, 191, 0.45)',
              color: hasHaircut ? '#f43f5e' : '#2dd4bf',
              fontSize: 22,
              fontWeight: 700,
            }}
          >
            {hasHaircut
              ? `-${formatOgUsd(lossUsd)} (-${haircutPct.toFixed(1)}% Liquidity Haircut)`
              : '$0 (0% Liquidity Haircut)'}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            width: '100%',
            height: 16,
            borderRadius: 999,
            overflow: 'hidden',
            backgroundColor: '#121d17',
          }}
        >
          <div
            style={{
              width: `${recoverablePct}%`,
              height: '100%',
              backgroundColor: '#2dd4bf',
            }}
          />
          <div
            style={{
              width: `${haircutPct}%`,
              height: '100%',
              backgroundColor: '#f43f5e',
            }}
          />
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 16,
            color: '#93ab9c',
          }}
        >
          <span>Tokens Scanned: {portfolio.analyzedTokenCount}</span>
          <span style={{ color: trappedCount > 0 ? '#f43f5e' : '#2dd4bf' }}>
            Trapped / No Route: {trappedCount}
          </span>
          <span style={{ color: drainedCount > 0 ? '#fbbf24' : '#2dd4bf' }}>
            Drained Pools: {drainedCount}
          </span>
        </div>
      </div>

      {/* Bottom Row: Top 3 Worst Haircut Tokens */}
      <div
        style={{
          display: 'flex',
          alignItems: 'stretch',
          justifyContent: 'space-between',
          gap: 16,
        }}
      >
        {topThree.map((tok) => {
          const isTrapped =
            tok.status === 'ILLIQUID_TRAPPED' ||
            !tok.routeFound ||
            tok.priceImpactPct > 0.95;
          return (
            <div
              key={tok.mint}
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                padding: '16px 20px',
                borderRadius: 14,
                backgroundColor: '#0b120e',
                border: '1px solid #1d2f25',
                gap: 6,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span style={{ fontSize: 20, fontWeight: 700, color: '#edf4ef' }}>
                  {tok.symbol}
                </span>
                <span
                  style={{
                    fontSize: 13,
                    fontWeight: 700,
                    color: isTrapped ? '#f43f5e' : '#fbbf24',
                  }}
                >
                  {isTrapped
                    ? 'TRAPPED'
                    : `-${(tok.priceImpactPct * 100).toFixed(1)}% impact`}
                </span>
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: 16,
                }}
              >
                <span style={{ color: '#93ab9c' }}>
                  {formatOgUsd(tok.paperValueUsd)} → {formatOgUsd(tok.realExitValueUsd)}
                </span>
                <span style={{ color: '#f43f5e', fontWeight: 700 }}>
                  {tok.lossUsd > 0.01 ? `-${formatOgUsd(tok.lossUsd)}` : '$0'}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function renderTokenReportCard(report: TokenExitReportResponse) {
  const { token, smartSplit, positionUsd } = report;
  const trapped =
    token.status === 'ILLIQUID_TRAPPED' ||
    !token.routeFound ||
    token.priceImpactPct > 0.95;
  const riskScore = token.exitRisk?.score ?? 0;
  const riskLabel = token.exitRisk?.label ?? 'Checked';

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
        padding: '48px 56px',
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
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <TreefrogSvgMark />
          <span style={{ fontSize: 30, fontWeight: 700, letterSpacing: '-0.02em' }}>
            Treefrog · {token.symbol} Exit Blink
          </span>
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '8px 18px',
            borderRadius: 999,
            border: '1px solid #2b4435',
            backgroundColor: '#0b120e',
            fontSize: 20,
            color: riskScore >= 40 ? '#f43f5e' : '#65e858',
            fontWeight: 700,
          }}
        >
          CoinGecko Risk {riskScore}/100 ({riskLabel})
        </div>
      </div>

      <div style={{ display: 'flex', gap: 24, alignItems: 'stretch' }}>
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: '26px 30px',
            borderRadius: 20,
            backgroundColor: '#0b120e',
            border: '1px solid #1d2f25',
          }}
        >
          <span style={{ fontSize: 18, color: '#93ab9c', textTransform: 'uppercase' }}>
            Simulated Position (Paper)
          </span>
          <span style={{ fontSize: 54, fontWeight: 800, marginTop: 10 }}>
            {formatOgUsd(positionUsd)}
          </span>
          <span style={{ fontSize: 18, color: '#93ab9c', marginTop: 10 }}>
            {token.name} ({truncateAddress(token.mint)})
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
            backgroundColor: trapped ? '#1b0d12' : '#0b1812',
            border: `2px solid ${trapped ? '#f43f5e' : '#22c55e'}`,
          }}
        >
          <span
            style={{
              fontSize: 18,
              color: trapped ? '#f43f5e' : '#22c55e',
              textTransform: 'uppercase',
              fontWeight: 700,
            }}
          >
            Real Exit Value (Jupiter V2)
          </span>
          <span style={{ fontSize: 54, fontWeight: 800, marginTop: 10 }}>
            {trapped ? '$0' : formatOgUsd(token.realExitValueUsd)}
          </span>
          <span
            style={{
              fontSize: 20,
              color: trapped || token.haircutPct > 0 ? '#f43f5e' : '#22c55e',
              fontWeight: 700,
              marginTop: 10,
            }}
          >
            {trapped
              ? 'Trapped / No Route (>95% impact)'
              : token.lossUsd > 0.01
                ? `-${formatOgUsd(token.lossUsd)} (-${token.haircutPct.toFixed(1)}% Liquidity Haircut)`
                : '$0 (0% Liquidity Haircut)'}
          </span>
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '16px 22px',
          borderRadius: 14,
          backgroundColor: '#0b120e',
          border: '1px solid #1d2f25',
          fontSize: 20,
          color: '#cbd5e1',
        }}
      >
        <span>
          {smartSplit.timeRisk?.reason ??
            `Primary Pool: ${token.primaryPool?.dex ?? 'Jupiter V2'} · Reserve ${formatOgUsd(token.primaryPool?.reserveInUsd ?? 0)}`}
        </span>
      </div>
    </div>
  );
}

export async function GET(request: NextRequest) {
  const wallet = request.nextUrl.searchParams.get('wallet')?.trim() ?? '';
  const mint = request.nextUrl.searchParams.get('mint')?.trim() ?? '';
  const sizeUsd = parseTokenPositionUsd(
    request.nextUrl.searchParams.get('size') ?? undefined,
  );
  const downloadParam = request.nextUrl.searchParams.get('download');
  const isDownload = downloadParam === '1' || downloadParam === 'true';

  const tokenReport =
    !wallet && mint && isValidSolanaAddress(mint)
      ? await getTokenExitReportForCard(mint, sizeUsd, 3000)
      : null;

  const portfolio =
    !tokenReport && wallet && isValidSolanaAddress(wallet)
      ? await getPortfolioForShareCard(wallet, 3000)
      : null;

  const element = tokenReport
    ? renderTokenReportCard(tokenReport)
    : portfolio
      ? renderWalletReportCard(portfolio)
      : renderDefaultBrandedCard();

  const headers: Record<string, string> = {
    'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
  };

  if (isDownload) {
    const slug = tokenReport
      ? tokenReport.mint.slice(0, 6)
      : portfolio
        ? portfolio.walletAddress.slice(0, 6)
        : 'solana';
    headers['Content-Disposition'] =
      `attachment; filename="treefrog-exit-report-${slug}.png"`;
  }

  return new ImageResponse(element, {
    width: OG_WIDTH,
    height: OG_HEIGHT,
    headers,
  });
}
