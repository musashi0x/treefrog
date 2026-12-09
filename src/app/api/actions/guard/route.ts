import { NextResponse, type NextRequest } from 'next/server';
import { fetchTokenSpotPrices } from '@/lib/coingecko';
import { getGuardDemoScenario } from '@/lib/demo-wallets';
import { getEnv } from '@/lib/env';
import { buildGuardBlinkPayload, formatCompactUsd } from '@/lib/guard-blink';
import {
  JupiterApiError,
  buildUnsignedSwapTx,
  quoteTokenExitToUsd,
} from '@/lib/jupiter';
import {
  ACTIONS_CORS_HEADERS,
  type ActionErrorResponse,
  type ActionGetResponse,
  type ActionPostResponse,
} from '@/lib/solana-actions';
import { resolvePublicOrigin } from '@/lib/request-origin';
import { TokenReportError } from '@/lib/token-report';
import { SOL_MINT, USDC_MINT } from '@/lib/types';
import {
  DEFAULT_TOKEN_POSITION_USD,
  isValidSolanaAddress,
  parseTokenPositionUsd,
} from '@/lib/wallet-url';

function actionError(status: number, message: string) {
  const body: ActionErrorResponse = { message };
  return NextResponse.json(body, {
    status,
    headers: ACTIONS_CORS_HEADERS,
  });
}

export function OPTIONS() {
  return new NextResponse(null, {
    status: 200,
    headers: ACTIONS_CORS_HEADERS,
  });
}

export async function GET(request: NextRequest) {
  const origin = resolvePublicOrigin(request);
  const rawMint = request.nextUrl.searchParams.get('mint')?.trim() ?? '';
  const sizeUsd = request.nextUrl.searchParams.has('size')
    ? parseTokenPositionUsd(request.nextUrl.searchParams.get('size') ?? undefined)
    : DEFAULT_TOKEN_POSITION_USD;

  if (!rawMint || !isValidSolanaAddress(rawMint)) {
    const payload: ActionGetResponse = {
      type: 'action',
      icon: `${origin}/opengraph-image`,
      title: 'Treefrog Guard — Safe Entry Check & Max Safe Buy',
      description:
        'Simulate chained Buy → Sell round-trip cost, calculate your Max Safe Buy size, and detect honeypot traps before aping on Solana.',
      label: 'Check Safe Entry',
      links: {
        actions: [
          {
            type: 'post',
            label: 'Check Token Safety',
            href: `${origin}/api/actions/guard?mode=check&mint={mint}&size=${sizeUsd}`,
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
    const payload = await buildGuardBlinkPayload(origin, rawMint, sizeUsd);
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
        : 'Unable to evaluate Solana token pre-trade safety.',
    );
  }
}

function parseBuyUsdParam(
  rawQuery: string | null,
  rawBodyUsd: unknown,
): number | null {
  const candidate =
    rawQuery !== null && rawQuery.trim() !== '' ? rawQuery.trim() : rawBodyUsd;
  if (candidate === undefined || candidate === null || candidate === '') {
    return null;
  }
  const num = Number(candidate);
  if (!Number.isFinite(num) || num < 10 || num > 1_000_000) {
    return null;
  }
  return Math.round(num * 100) / 100;
}

export async function POST(request: NextRequest) {
  let rawBody: { account?: unknown; data?: { usd?: unknown; mint?: unknown } };
  try {
    rawBody = (await request.json()) as {
      account?: unknown;
      data?: { usd?: unknown; mint?: unknown };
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
    const origin = resolvePublicOrigin(request);
    const sizeUsd = request.nextUrl.searchParams.has('size')
      ? parseTokenPositionUsd(request.nextUrl.searchParams.get('size') ?? undefined)
      : DEFAULT_TOKEN_POSITION_USD;
    try {
      const nextAction = await buildGuardBlinkPayload(origin, mint, sizeUsd);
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
          : 'Unable to evaluate Solana token pre-trade safety.',
      );
    }
  }

  if (mint === USDC_MINT) {
    return actionError(400, 'USDC is already the $1.00 quote asset.');
  }

  const demoScenario = getGuardDemoScenario(mint);
  if (demoScenario?.expectedVerdict === 'TRAP_UNSELLABLE') {
    return actionError(
      422,
      'Blocked: Target token is TRAP_UNSELLABLE — no viable exit route exists.',
    );
  }

  const buyUsd = parseBuyUsdParam(
    request.nextUrl.searchParams.get('usd'),
    rawBody?.data?.usd,
  );
  if (buyUsd === null) {
    return actionError(400, 'Buy amount must be between $10 and $1,000,000.');
  }

  const assetParam = (
    request.nextUrl.searchParams.get('asset')?.trim() ?? 'USDC'
  ).toUpperCase();
  const inputAsset: 'USDC' | 'SOL' = assetParam === 'SOL' ? 'SOL' : 'USDC';
  const inputMint = inputAsset === 'SOL' ? SOL_MINT : USDC_MINT;
  if (inputMint === mint) {
    return actionError(400, 'Input asset and target token cannot be identical.');
  }

  const env = getEnv(process.env);
  if (!env.JUPITER_API_KEY) {
    return actionError(
      503,
      'JUPITER_API_KEY is not configured for building Safe Buy transactions.',
    );
  }

  const spotResult = await fetchTokenSpotPrices([SOL_MINT]);
  const solPriceUsd = spotResult.prices[SOL_MINT] ?? 0;

  let rawInAmount: string;
  if (inputAsset === 'SOL') {
    if (solPriceUsd <= 0) {
      return actionError(
        502,
        'Unable to resolve live SOL price for SOL-denominated Safe Buy.',
      );
    }
    rawInAmount = Math.max(1, Math.round((buyUsd / solPriceUsd) * 1e9)).toString();
  } else {
    rawInAmount = Math.max(1, Math.round(buyUsd * 1e6)).toString();
  }

  try {
    const swapTx = await buildUnsignedSwapTx({
      userPublicKey: account,
      inputMint,
      outputMint: mint,
      amount: rawInAmount,
      slippageBps: 100,
      solPriceUsd,
    });

    const sellBack = await quoteTokenExitToUsd({
      inputMint: mint,
      amount: swapTx.outAmount,
      solPriceUsd,
      preferredOutputMint: inputMint,
    });

    // A rate limit, timeout or 5xx on the sell-back quote proves nothing about the
    // token. Never hand out a buy whose exit could not be verified.
    if (sellBack.degradedError) {
      return actionError(
        503,
        'Could not verify a sell route for this token right now. No transaction was built; try again in a few seconds.',
      );
    }

    if (!sellBack.routeFound || sellBack.trapped || sellBack.outUsd <= 0) {
      return actionError(
        422,
        'Blocked: Target token is TRAP_UNSELLABLE — chained sell-back quote failed or exceeded 95% impact.',
      );
    }

    const splitsParam = request.nextUrl.searchParams.get('splits')?.trim();
    const actionLabel =
      splitsParam === '4' || splitsParam === '10'
        ? `Split Entry (${splitsParam}x tranche · ${formatCompactUsd(buyUsd)} ${inputAsset})`
        : `Safe Buy ${formatCompactUsd(buyUsd)} ${inputAsset}`;
    const entryImpactPct = (swapTx.priceImpactPct * 100).toFixed(1);

    const payload: ActionPostResponse = {
      type: 'transaction',
      transaction: swapTx.unsignedTransactionBase64,
      message: `${actionLabel} (${entryImpactPct}% entry impact) via Treefrog Guard & Jupiter V2`,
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
        : 'Failed to prepare unsigned Safe Buy transaction.',
    );
  }
}
