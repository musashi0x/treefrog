import { NextResponse, type NextRequest } from 'next/server';
import { fetchTokenSpotPrices } from '@/lib/coingecko';
import { getEnv } from '@/lib/env';
import { HeliusApiError, fetchWalletFungibleTokens } from '@/lib/helius';
import { JupiterApiError, buildUnsignedSwapTx } from '@/lib/jupiter';
import {
  ACTIONS_CORS_HEADERS,
  type ActionErrorResponse,
  type ActionGetResponse,
  type ActionPostResponse,
} from '@/lib/solana-actions';
import {
  TokenReportError,
  generateTokenExitReport,
} from '@/lib/token-report';
import { SOL_MINT, USDC_MINT } from '@/lib/types';
import {
  DEFAULT_TOKEN_POSITION_USD,
  isValidSolanaAddress,
  parseTokenPositionUsd,
} from '@/lib/wallet-url';

function formatCompactUsd(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '$0';
  if (amount >= 1) {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 0,
    }).format(amount);
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(amount);
}

function actionError(status: number, message: string) {
  const body: ActionErrorResponse = { message };
  return NextResponse.json(body, {
    status,
    headers: ACTIONS_CORS_HEADERS,
  });
}

function resolveOrigin(request: NextRequest): string {
  const host =
    request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  const forwardedProto = request.headers.get('x-forwarded-proto');
  const fallbackProto =
    host && /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)
      ? 'http'
      : request.nextUrl.protocol.replace(/:$/, '') || 'https';
  const proto = forwardedProto ?? fallbackProto;
  if (host) {
    return `${proto}://${host}`;
  }
  return request.nextUrl.origin;
}

async function buildTokenBlinkPayload(
  origin: string,
  mint: string,
  sizeUsd: number,
): Promise<ActionGetResponse> {
  if (mint === USDC_MINT) {
    return {
      type: 'action',
      icon: `${origin}/api/og?mint=${encodeURIComponent(mint)}&size=${sizeUsd}`,
      title: `USDC: ${formatCompactUsd(sizeUsd)} Real Exit (0% Haircut)`,
      description:
        'USDC is already pegged at $1.00 with zero liquidity haircut.',
      label: 'Already USDC',
      disabled: true,
    };
  }

  const report = await generateTokenExitReport({
    mint,
    positionUsd: sizeUsd,
  });

  const { token, smartSplit } = report;
  const trapped =
    token.status === 'ILLIQUID_TRAPPED' ||
    !token.routeFound ||
    token.priceImpactPct > 0.95;

  const riskText = token.exitRisk
    ? `CoinGecko Risk ${token.exitRisk.score}/100 (${token.exitRisk.label})`
    : 'CoinGecko Onchain verified';
  const timeRiskNote = smartSplit.timeRisk?.reason
    ? ` · ${smartSplit.timeRisk.reason}`
    : '';

  const title = trapped
    ? `${token.symbol}: Trapped / No Route ($0 Real Exit)`
    : `${token.symbol}: Real Exit ${formatCompactUsd(token.realExitValueUsd)} (-${token.haircutPct.toFixed(1)}% vs ${formatCompactUsd(token.paperValueUsd)})`;

  const description = `Simulated ${formatCompactUsd(sizeUsd)} ${token.symbol} exit via Jupiter V2 · ${riskText}${timeRiskNote}`;
  const icon = `${origin}/api/og?mint=${encodeURIComponent(mint)}&size=${sizeUsd}`;

  if (trapped) {
    return {
      type: 'action',
      icon,
      title,
      description,
      label: 'Trapped / No Liquid Route',
      disabled: true,
    };
  }

  const encodedMint = encodeURIComponent(mint);
  return {
    type: 'action',
    icon,
    title,
    description,
    label: 'Exit 100% Now',
    links: {
      actions: [
        {
          type: 'transaction',
          label: 'Exit 100% Now',
          href: `${origin}/api/actions/exit?mint=${encodedMint}&pct=100`,
        },
        {
          type: 'transaction',
          label: 'Exit 25% Tranche',
          href: `${origin}/api/actions/exit?mint=${encodedMint}&pct=25`,
        },
        {
          type: 'transaction',
          label: 'Custom Exit %',
          href: `${origin}/api/actions/exit?mint=${encodedMint}&pct={pct}`,
          parameters: [
            {
              name: 'pct',
              label: 'Percent of your balance (1-100)',
              required: true,
              type: 'number',
            },
          ],
        },
      ],
    },
  };
}

export function OPTIONS() {
  return new NextResponse(null, {
    status: 200,
    headers: ACTIONS_CORS_HEADERS,
  });
}

export async function GET(request: NextRequest) {
  const origin = resolveOrigin(request);
  const rawMint = request.nextUrl.searchParams.get('mint')?.trim() ?? '';
  const sizeUsd = request.nextUrl.searchParams.has('size')
    ? parseTokenPositionUsd(request.nextUrl.searchParams.get('size') ?? undefined)
    : DEFAULT_TOKEN_POSITION_USD;

  if (!rawMint || !isValidSolanaAddress(rawMint)) {
    const payload: ActionGetResponse = {
      type: 'action',
      icon: `${origin}/opengraph-image`,
      title: 'Treefrog — Real Exit Value & CoinGecko Risk Check',
      description:
        'Check executable Jupiter exit proceeds, CoinGecko Exit Risk score, and 1-tap Exit Now for any Solana token.',
      label: 'Check Exit Value',
      links: {
        actions: [
          {
            type: 'post',
            label: 'Check Token Exit',
            href: `${origin}/api/actions/exit?mode=check&mint={mint}&size=${sizeUsd}`,
            parameters: [
              {
                name: 'mint',
                label: 'Paste Solana token mint address',
                required: true,
                type: 'text',
              },
            ],
          },
        ],
      },
    };
    return NextResponse.json(payload, {
      status: 200,
      headers: ACTIONS_CORS_HEADERS,
    });
  }

  try {
    const payload = await buildTokenBlinkPayload(origin, rawMint, sizeUsd);
    return NextResponse.json(payload, {
      status: 200,
      headers: ACTIONS_CORS_HEADERS,
    });
  } catch (err) {
    if (err instanceof TokenReportError) {
      return actionError(err.statusCode, err.message);
    }
    return actionError(
      502,
      err instanceof Error
        ? err.message
        : 'Unable to evaluate Solana token exit.',
    );
  }
}

function parsePercentParam(
  rawQuery: string | null,
  rawBodyPct: unknown,
): number | null {
  const candidate =
    rawQuery !== null && rawQuery.trim() !== '' ? rawQuery.trim() : rawBodyPct;
  if (candidate === undefined || candidate === null || candidate === '') {
    return 100;
  }
  const num = Number(candidate);
  if (!Number.isFinite(num) || num < 1 || num > 100) {
    return null;
  }
  return Math.round(num);
}

export async function POST(request: NextRequest) {
  let rawBody: { account?: unknown; data?: { pct?: unknown; mint?: unknown } };
  try {
    rawBody = (await request.json()) as {
      account?: unknown;
      data?: { pct?: unknown; mint?: unknown };
    };
  } catch {
    return actionError(400, 'Invalid JSON request body.');
  }

  const account =
    typeof rawBody?.account === 'string' ? rawBody.account.trim() : '';
  if (!account || !isValidSolanaAddress(account)) {
    return actionError(
      400,
      'Invalid or missing Solana account public key in Action POST body.',
    );
  }

  const mint =
    request.nextUrl.searchParams.get('mint')?.trim() ||
    (typeof rawBody?.data?.mint === 'string' ? rawBody.data.mint.trim() : '');
  if (!mint || !isValidSolanaAddress(mint)) {
    return actionError(400, 'Invalid or missing Solana token mint.');
  }

  const mode = request.nextUrl.searchParams.get('mode')?.trim();
  if (mode === 'check') {
    const origin = resolveOrigin(request);
    const sizeUsd = request.nextUrl.searchParams.has('size')
      ? parseTokenPositionUsd(request.nextUrl.searchParams.get('size') ?? undefined)
      : DEFAULT_TOKEN_POSITION_USD;
    try {
      const nextAction = await buildTokenBlinkPayload(origin, mint, sizeUsd);
      const chainRes: ActionPostResponse = {
        type: 'post',
        links: {
          next: {
            type: 'inline',
            action: nextAction,
          },
        },
      };
      return NextResponse.json(chainRes, {
        status: 200,
        headers: ACTIONS_CORS_HEADERS,
      });
    } catch (err) {
      if (err instanceof TokenReportError) {
        return actionError(err.statusCode, err.message);
      }
      return actionError(
        502,
        err instanceof Error
          ? err.message
          : 'Unable to evaluate Solana token exit.',
      );
    }
  }

  if (mint === USDC_MINT) {
    return actionError(400, 'USDC is already cash-equivalent ($1.00 peg).');
  }

  const pct = parsePercentParam(
    request.nextUrl.searchParams.get('pct'),
    rawBody?.data?.pct,
  );
  if (pct === null) {
    return actionError(400, 'Exit percentage must be between 1 and 100.');
  }

  const hasExplicitAmount = request.nextUrl.searchParams.has('amount');
  const explicitAmount = request.nextUrl.searchParams.get('amount')?.trim() ?? '';
  if (hasExplicitAmount && explicitAmount !== '') {
    if (!/^\d+$/.test(explicitAmount) || BigInt(explicitAmount) <= 0n) {
      return actionError(
        400,
        'Invalid amount query parameter (must be a positive base-unit integer).',
      );
    }
  }

  const env = getEnv(process.env);
  if (!env.JUPITER_API_KEY) {
    return actionError(
      503,
      'JUPITER_API_KEY is not configured for building swap transactions.',
    );
  }

  let sellRawAmount = '';
  let usedExplicitAmount = false;

  if (hasExplicitAmount && explicitAmount !== '') {
    sellRawAmount = explicitAmount;
    usedExplicitAmount = true;
  } else {
    try {
      const discovery = await fetchWalletFungibleTokens(account);
      const holding = discovery.tokens.find((t) => t.mint === mint);
      if (!holding) {
        return actionError(
          400,
          'Connected wallet holds 0 balance of this token.',
        );
      }
      const totalRaw = BigInt(holding.rawBalance);
      if (totalRaw <= 0n) {
        return actionError(
          400,
          'Connected wallet holds 0 balance of this token.',
        );
      }
      const scaled = (totalRaw * BigInt(pct)) / 100n;
      sellRawAmount = (scaled > 0n ? scaled : 1n).toString();
    } catch (err) {
      if (err instanceof HeliusApiError) {
        return actionError(err.statusCode, err.message);
      }
      return actionError(
        502,
        err instanceof Error
          ? err.message
          : 'Failed to check connected wallet balance.',
      );
    }
  }

  const spotResult = await fetchTokenSpotPrices([SOL_MINT]);
  const solPriceUsd = spotResult.prices[SOL_MINT] ?? 0;

  try {
    const swapTx = await buildUnsignedSwapTx({
      userPublicKey: account,
      inputMint: mint,
      amount: sellRawAmount,
      slippageBps: 100,
      solPriceUsd,
    });

    const impactPct = (swapTx.priceImpactPct * 100).toFixed(1);
    const outSymbol = swapTx.outputMint === SOL_MINT ? 'SOL' : 'USDC';
    const exitDescriptor = usedExplicitAmount
      ? `Exit ${sellRawAmount} base units`
      : `Exit ${pct}%`;
    const payload: ActionPostResponse = {
      type: 'transaction',
      transaction: swapTx.unsignedTransactionBase64,
      message: `${exitDescriptor} to ~${formatCompactUsd(swapTx.expectedOutUsd)} ${outSymbol} (${impactPct}% impact) via Treefrog & Jupiter V2`,
    };

    return NextResponse.json(payload, {
      status: 200,
      headers: ACTIONS_CORS_HEADERS,
    });
  } catch (err) {
    if (err instanceof JupiterApiError) {
      return actionError(err.statusCode, err.message);
    }
    return actionError(
      502,
      err instanceof Error
        ? err.message
        : 'Failed to prepare unsigned swap transaction.',
    );
  }
}
