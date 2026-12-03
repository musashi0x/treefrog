import { getEnv } from './env';
import { isTrappedExit, roundTo } from './exit-math';
import {
  SOL_MINT,
  TRAPPED_PRICE_IMPACT_THRESHOLD,
  USDC_MINT,
  type SwapRouteHop,
  type SwapTxResponse,
} from './types';

export const DEFAULT_JUPITER_ORDER_URL = 'https://api.jup.ag/swap/v2/order';
export const DEFAULT_JUPITER_CONCURRENCY = 4;
export const MAX_JUPITER_CONCURRENCY = 5;
export const DEFAULT_JUPITER_TIMEOUT_MS = 2500;
export const DEFAULT_JUPITER_429_RETRY_DELAY_MS = 200;

export type JupiterErrorCode =
  | 'MISSING_API_KEY'
  | 'RATE_LIMITED'
  | 'TIMEOUT'
  | 'ILLIQUID_TRAPPED'
  | 'INVALID_TX'
  | 'UPSTREAM_ERROR';

export class JupiterApiError extends Error {
  readonly code: JupiterErrorCode;
  readonly statusCode: number;
  readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    code: JupiterErrorCode,
    statusCode: number,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'JupiterApiError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

export interface JupiterClientOptions {
  apiKey?: string;
  orderUrl?: string;
  timeoutMs?: number;
  retryDelayMs?: number;
  maxRetries429?: number;
  concurrency?: number;
  fetchFn?: FetchLike;
}

export interface JupiterOrderQuoteResult {
  routeFound: boolean;
  trapped: boolean;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  outUsd: number;
  priceImpactPct: number;
  requestId?: string;
  transactionBase64?: string;
  lastValidBlockHeight?: number;
  degradedRateLimit?: boolean;
  routeHops?: SwapRouteHop[];
}

interface JupiterRoutePlanStep {
  swapInfo?: {
    ammKey?: string;
    label?: string;
    inputMint?: string;
    outputMint?: string;
    inAmount?: string;
    outAmount?: string;
  };
  percent?: number;
}

interface JupiterOrderApiResponse {
  inputMint?: string;
  outputMint?: string;
  inAmount?: string;
  outAmount?: string;
  priceImpactPct?: string | number;
  priceImpact?: string | number;
  transaction?: string | null;
  swapTransaction?: string | null;
  requestId?: string;
  lastValidBlockHeight?: number;
  routePlan?: JupiterRoutePlanStep[];
  errorCode?: number | string;
  errorMessage?: string;
  error?: string;
  code?: string | number;
  message?: string;
}

function resolveKnownMintSymbol(mint?: string): string | undefined {
  if (!mint) return undefined;
  if (mint === USDC_MINT) return 'USDC';
  if (mint === SOL_MINT) return 'SOL';
  if (mint.length > 10) return `${mint.slice(0, 4)}…${mint.slice(-4)}`;
  return mint;
}

export function parseRoutePlan(data: JupiterOrderApiResponse): SwapRouteHop[] {
  if (!Array.isArray(data.routePlan) || data.routePlan.length === 0) {
    return [];
  }
  const hops: SwapRouteHop[] = [];
  for (const step of data.routePlan) {
    const info = step.swapInfo;
    if (!info) continue;
    const inputMint = info.inputMint ?? data.inputMint ?? '';
    const outputMint = info.outputMint ?? data.outputMint ?? '';
    hops.push({
      ...(info.ammKey ? { ammKey: info.ammKey } : {}),
      dexLabel: info.label?.trim() || 'Jupiter Route',
      inputMint,
      outputMint,
      inputSymbol: resolveKnownMintSymbol(inputMint),
      outputSymbol: resolveKnownMintSymbol(outputMint),
      percent:
        typeof step.percent === 'number' && Number.isFinite(step.percent)
          ? step.percent
          : 100,
    });
  }
  return hops;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) {
    return [];
  }
  const limit = Math.max(
    1,
    Math.min(MAX_JUPITER_CONCURRENCY, Math.floor(concurrency)),
  );
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function worker() {
    while (true) {
      const current = nextIndex;
      nextIndex += 1;
      if (current >= items.length) {
        return;
      }
      results[current] = await fn(items[current], current);
    }
  }

  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    () => worker(),
  );
  await Promise.all(workers);
  return results;
}

function normalizePriceImpact(data: JupiterOrderApiResponse): number {
  if (data.priceImpactPct !== undefined && data.priceImpactPct !== null) {
    const parsed = Math.abs(Number(data.priceImpactPct));
    if (Number.isFinite(parsed)) {
      return Math.min(1, parsed);
    }
  }
  if (data.priceImpact !== undefined && data.priceImpact !== null) {
    const parsedPctPoints = Math.abs(Number(data.priceImpact));
    if (Number.isFinite(parsedPctPoints)) {
      return Math.min(1, parsedPctPoints / 100);
    }
  }
  return 0;
}

function isNoRoutePayload(data: JupiterOrderApiResponse, status: number): boolean {
  if (status === 404) {
    return true;
  }
  const msg = `${data.errorMessage ?? ''} ${data.error ?? ''} ${data.message ?? ''} ${data.errorCode ?? ''} ${data.code ?? ''}`.toLowerCase();
  if (
    msg.includes('no_route') ||
    msg.includes('no route') ||
    msg.includes('could_not_find_any_route') ||
    msg.includes('route_not_found') ||
    msg.includes('insufficient liquidity')
  ) {
    return true;
  }
  if (status === 200 && (!data.outAmount || data.outAmount === '0')) {
    return true;
  }
  return false;
}

async function fetchJupiterOrderRaw(
  params: {
    inputMint: string;
    outputMint: string;
    amount: string;
    taker?: string;
    slippageBps?: number;
  },
  options: JupiterClientOptions,
): Promise<{ ok: boolean; status: number; data: JupiterOrderApiResponse }> {
  const env = getEnv(process.env);
  const apiKey = options.apiKey ?? env.JUPITER_API_KEY;
  const orderUrl = (
    options.orderUrl ??
    process.env.JUPITER_ORDER_API_URL ??
    DEFAULT_JUPITER_ORDER_URL
  ).replace(/\/$/, '');
  const timeoutMs = options.timeoutMs ?? DEFAULT_JUPITER_TIMEOUT_MS;
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_JUPITER_429_RETRY_DELAY_MS;
  const maxRetries429 = options.maxRetries429 ?? 1;
  const fetchImpl = options.fetchFn ?? fetch;

  const url = new URL(orderUrl);
  url.searchParams.set('inputMint', params.inputMint);
  url.searchParams.set('outputMint', params.outputMint);
  url.searchParams.set('amount', params.amount);
  if (params.taker) {
    url.searchParams.set('taker', params.taker);
  }
  if (params.slippageBps !== undefined) {
    url.searchParams.set('slippageBps', String(params.slippageBps));
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (apiKey) {
    headers['x-api-key'] = apiKey;
  }

  let attempt = 0;
  while (true) {
    let response: Response;
    try {
      response = await fetchImpl(url.toString(), {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const isTimeout =
        error instanceof Error &&
        (error.name === 'TimeoutError' || error.name === 'AbortError');
      throw new JupiterApiError(
        isTimeout
          ? `Jupiter /order timed out after ${timeoutMs}ms.`
          : `Jupiter /order network error: ${error instanceof Error ? error.message : 'Unknown error'}`,
        isTimeout ? 'TIMEOUT' : 'UPSTREAM_ERROR',
        isTimeout ? 504 : 502,
      );
    }

    if (response.status === 429) {
      if (attempt < maxRetries429) {
        attempt += 1;
        await sleep(retryDelayMs);
        continue;
      }
      throw new JupiterApiError(
        'Jupiter Swap V2 rate limit reached (429).',
        'RATE_LIMITED',
        429,
      );
    }

    let data: JupiterOrderApiResponse = {};
    try {
      data = (await response.json()) as JupiterOrderApiResponse;
    } catch {
      data = {};
    }

    return { ok: response.ok, status: response.status, data };
  }
}

function outAmountToUsd(
  outAmount: string,
  outputMint: string,
  solPriceUsd: number,
): number {
  const numeric = Number(outAmount);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return 0;
  }
  if (outputMint === USDC_MINT) {
    return roundTo(numeric / 1e6, 4);
  }
  if (outputMint === SOL_MINT) {
    if (!Number.isFinite(solPriceUsd) || solPriceUsd <= 0) {
      return 0;
    }
    return roundTo((numeric / 1e9) * solPriceUsd, 4);
  }
  return 0;
}

export async function quoteTokenExitToUsd(
  params: {
    inputMint: string;
    amount: string;
    solPriceUsd?: number;
  },
  options: JupiterClientOptions = {},
): Promise<JupiterOrderQuoteResult> {
  const { inputMint, amount, solPriceUsd = 0 } = params;

  if (inputMint === USDC_MINT) {
    const outUsd = outAmountToUsd(amount, USDC_MINT, solPriceUsd);
    return {
      routeFound: true,
      trapped: false,
      outputMint: USDC_MINT,
      inAmount: amount,
      outAmount: amount,
      outUsd,
      priceImpactPct: 0,
    };
  }

  let parsedAmount = 0n;
  try {
    parsedAmount = BigInt(amount);
  } catch {
    parsedAmount = 0n;
  }
  if (parsedAmount <= 0n) {
    return {
      routeFound: false,
      trapped: true,
      outputMint: USDC_MINT,
      inAmount: amount,
      outAmount: '0',
      outUsd: 0,
      priceImpactPct: 1,
    };
  }

  const tryTargetMint = async (
    targetMint: string,
  ): Promise<JupiterOrderQuoteResult | null> => {
    const { ok, status, data } = await fetchJupiterOrderRaw(
      {
        inputMint,
        outputMint: targetMint,
        amount,
      },
      options,
    );

    if (isNoRoutePayload(data, status)) {
      return null;
    }

    if (!ok || data.errorCode || data.error) {
      throw new JupiterApiError(
        data.errorMessage ?? data.error ?? `Jupiter /order returned HTTP ${status}.`,
        'UPSTREAM_ERROR',
        502,
      );
    }

    const outAmount = data.outAmount ?? '0';
    const priceImpactPct = normalizePriceImpact(data);
    const outUsd = outAmountToUsd(outAmount, targetMint, solPriceUsd);
    const trapped = isTrappedExit(true, priceImpactPct);
    const routeHops = parseRoutePlan(data);

    return {
      routeFound: true,
      trapped,
      outputMint: targetMint,
      inAmount: data.inAmount ?? amount,
      outAmount,
      outUsd: trapped ? 0 : outUsd,
      priceImpactPct,
      requestId: data.requestId,
      lastValidBlockHeight: data.lastValidBlockHeight,
      ...(routeHops.length > 0 ? { routeHops } : {}),
    };
  };

  try {
    const usdcQuote = await tryTargetMint(USDC_MINT);
    if (usdcQuote) {
      return usdcQuote;
    }

    // Fallback to SOL -> USD when no direct USDC route exists
    if (inputMint !== SOL_MINT && solPriceUsd > 0) {
      const solQuote = await tryTargetMint(SOL_MINT);
      if (solQuote) {
        return solQuote;
      }
    }

    return {
      routeFound: false,
      trapped: true,
      outputMint: USDC_MINT,
      inAmount: amount,
      outAmount: '0',
      outUsd: 0,
      priceImpactPct: 1,
    };
  } catch (error) {
    if (error instanceof JupiterApiError && error.code === 'RATE_LIMITED') {
      return {
        routeFound: false,
        trapped: true,
        outputMint: USDC_MINT,
        inAmount: amount,
        outAmount: '0',
        outUsd: 0,
        priceImpactPct: 1,
        degradedRateLimit: true,
      };
    }
    if (error instanceof JupiterApiError && error.code === 'TIMEOUT') {
      return {
        routeFound: false,
        trapped: true,
        outputMint: USDC_MINT,
        inAmount: amount,
        outAmount: '0',
        outUsd: 0,
        priceImpactPct: 1,
      };
    }
    return {
      routeFound: false,
      trapped: true,
      outputMint: USDC_MINT,
      inAmount: amount,
      outAmount: '0',
      outUsd: 0,
      priceImpactPct: 1,
    };
  }
}

export async function quoteTokensBatch(
  requests: ReadonlyArray<{
    inputMint: string;
    amount: string;
    solPriceUsd?: number;
  }>,
  options: JupiterClientOptions = {},
): Promise<JupiterOrderQuoteResult[]> {
  const concurrency = options.concurrency ?? DEFAULT_JUPITER_CONCURRENCY;
  return mapWithConcurrency(requests, concurrency, (req) =>
    quoteTokenExitToUsd(req, options),
  );
}

export async function buildUnsignedSwapTx(
  params: {
    userPublicKey: string;
    inputMint: string;
    outputMint?: string;
    amount: string;
    slippageBps?: number;
    solPriceUsd?: number;
  },
  options: JupiterClientOptions = {},
): Promise<SwapTxResponse> {
  const requestedOutputMint = params.outputMint ?? USDC_MINT;
  const solPriceUsd = params.solPriceUsd ?? 0;

  const tryBuildForOutput = async (
    outputMint: string,
  ): Promise<SwapTxResponse | null> => {
    const { ok, status, data } = await fetchJupiterOrderRaw(
      {
        inputMint: params.inputMint,
        outputMint,
        amount: params.amount,
        taker: params.userPublicKey,
        slippageBps: params.slippageBps,
      },
      options,
    );

    if (isNoRoutePayload(data, status)) {
      return null;
    }

    if (!ok || data.errorCode || data.error) {
      throw new JupiterApiError(
        data.errorMessage ?? data.error ?? `Jupiter /order returned HTTP ${status}.`,
        'UPSTREAM_ERROR',
        502,
      );
    }

    const priceImpactPct = normalizePriceImpact(data);
    if (priceImpactPct > TRAPPED_PRICE_IMPACT_THRESHOLD) {
      throw new JupiterApiError(
        'Trapped / No Route — $0 Real Exit (price impact exceeds 95%)',
        'ILLIQUID_TRAPPED',
        422,
        {
          statusLabel: 'Trapped / No Route',
          realExitLabel: '$0 Real Exit',
          priceImpactPct,
        },
      );
    }

    const rawTx = (data.transaction ?? data.swapTransaction ?? '').trim();
    if (!rawTx || Buffer.from(rawTx, 'base64').length === 0) {
      throw new JupiterApiError(
        'Jupiter /order did not return an unsigned serialized transaction.',
        'INVALID_TX',
        502,
      );
    }

    const outAmount = data.outAmount ?? '0';
    const expectedOutUsd = outAmountToUsd(outAmount, outputMint, solPriceUsd);

    return {
      unsignedTransactionBase64: rawTx,
      requestId: data.requestId,
      inputMint: data.inputMint ?? params.inputMint,
      outputMint: data.outputMint ?? outputMint,
      inAmount: data.inAmount ?? params.amount,
      outAmount,
      expectedOutUsd,
      priceImpactPct,
      lastValidBlockHeight: data.lastValidBlockHeight,
    };
  };

  const primary = await tryBuildForOutput(requestedOutputMint);
  if (primary) {
    return primary;
  }

  // Fallback to SOL when caller didn't force an outputMint and USDC route is unavailable
  if (!params.outputMint && params.inputMint !== SOL_MINT) {
    const solFallback = await tryBuildForOutput(SOL_MINT);
    if (solFallback) {
      return solFallback;
    }
  }

  throw new JupiterApiError(
    'Trapped / No Route — $0 Real Exit (no swap route available)',
    'ILLIQUID_TRAPPED',
    422,
    {
      statusLabel: 'Trapped / No Route',
      realExitLabel: '$0 Real Exit',
    },
  );
}
