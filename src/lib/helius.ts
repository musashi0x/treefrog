import { getEnv } from './env';
import { MAX_PORTFOLIO_TOKENS, SOL_MINT, USDC_MINT } from './types';

export const TOKEN_2022_PROGRAM_ID =
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
export const DEFAULT_HELIUS_TIMEOUT_MS = 4000;

const NON_FUNGIBLE_INTERFACES = new Set([
  'V1_NFT',
  'V2_NFT',
  'ProgrammableNFT',
  'ExecutableNFT',
  'MplCoreAsset',
  'MplCoreCollection',
  'V1_PRINT',
  'Identity',
  'Executable',
]);

export type HeliusErrorCode =
  | 'MISSING_API_KEY'
  | 'RATE_LIMITED'
  | 'TIMEOUT'
  | 'UPSTREAM_ERROR';

export class HeliusApiError extends Error {
  readonly code: HeliusErrorCode;
  readonly statusCode: number;

  constructor(message: string, code: HeliusErrorCode, statusCode: number) {
    super(message);
    this.name = 'HeliusApiError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface DiscoveredFungibleToken {
  mint: string;
  symbol: string;
  name: string;
  logoUri?: string;
  tokenProgram: 'spl-token' | 'token-2022';
  decimals: number;
  rawBalance: string;
  uiBalance: number;
  heliusPriceUsd?: number;
}

export interface HeliusPortfolioDiscoveryResult {
  walletAddress: string;
  tokens: DiscoveredFungibleToken[];
  totalFungibleTokensFound: number;
  truncated: boolean;
}

interface HeliusDasAsset {
  id?: string;
  interface?: string;
  content?: {
    metadata?: {
      name?: string;
      symbol?: string;
    };
    links?: {
      image?: string;
    };
    files?: Array<{
      uri?: string;
    }>;
  };
  token_info?: {
    symbol?: string;
    balance?: number | string;
    decimals?: number;
    token_program?: string;
    price_info?: {
      price_per_token?: number;
      total_price?: number;
    };
  };
}

interface HeliusDasResponse {
  result?: {
    items?: HeliusDasAsset[];
    nativeBalance?: {
      lamports?: number | string;
      price_per_sol?: number;
      total_price?: number;
    };
  };
  error?: {
    code?: number;
    message?: string;
  };
}

export type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

export interface HeliusFetchOptions {
  apiKey?: string;
  rpcUrl?: string;
  timeoutMs?: number;
  fetchFn?: FetchLike;
  /**
   * Mints that must survive the 25-token cap whatever their value, e.g. the token
   * a report is about: its holding must be found even in a wallet full of dust.
   */
  alwaysIncludeMints?: readonly string[];
}

function parseBigIntSafe(value: number | string | undefined): bigint {
  if (value === undefined || value === null) {
    return 0n;
  }
  try {
    if (typeof value === 'number') {
      if (!Number.isFinite(value) || value <= 0) {
        return 0n;
      }
      return BigInt(Math.trunc(value));
    }
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) {
      return 0n;
    }
    return BigInt(trimmed);
  } catch {
    return 0n;
  }
}

function toUiBalance(rawBalance: bigint, decimals: number): number {
  const divisor = 10 ** decimals;
  const numeric = Number(rawBalance) / divisor;
  return Number.isFinite(numeric) ? numeric : 0;
}

function shortenMint(mint: string): string {
  if (mint.length <= 10) {
    return mint;
  }
  return `${mint.slice(0, 4)}...${mint.slice(-4)}`;
}

export async function fetchWalletFungibleTokens(
  walletAddress: string,
  options: HeliusFetchOptions = {},
): Promise<HeliusPortfolioDiscoveryResult> {
  const env = getEnv(process.env);
  const apiKey = options.apiKey ?? env.HELIUS_API_KEY;
  const rpcUrl =
    options.rpcUrl ??
    (apiKey
      ? `https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(apiKey)}`
      : undefined);

  if (!rpcUrl) {
    throw new HeliusApiError(
      'HELIUS_API_KEY is not configured for live wallet discovery.',
      'MISSING_API_KEY',
      503,
    );
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_HELIUS_TIMEOUT_MS;
  const fetchImpl = options.fetchFn ?? fetch;

  const MAX_DAS_PAGES = 3;
  const DAS_PAGE_LIMIT = 1000;
  const items: HeliusDasAsset[] = [];
  let nativeBalance: NonNullable<HeliusDasResponse['result']>['nativeBalance'];

  for (let page = 1; page <= MAX_DAS_PAGES; page += 1) {
    let response: Response;
    try {
      response = await fetchImpl(rpcUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: `exit-value-das-p${page}`,
          method: 'getAssetsByOwner',
          params: {
            ownerAddress: walletAddress,
            page,
            limit: DAS_PAGE_LIMIT,
            displayOptions: {
              showFungible: true,
              showNativeBalance: page === 1,
            },
          },
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      if (page > 1) {
        break;
      }
      const isTimeout =
        error instanceof Error &&
        (error.name === 'TimeoutError' || error.name === 'AbortError');
      throw new HeliusApiError(
        isTimeout
          ? `Helius DAS request timed out after ${timeoutMs}ms.`
          : `Helius DAS network error: ${error instanceof Error ? error.message : 'Unknown error'}`,
        isTimeout ? 'TIMEOUT' : 'UPSTREAM_ERROR',
        isTimeout ? 504 : 502,
      );
    }

    if (response.status === 429) {
      if (page > 1) {
        break;
      }
      throw new HeliusApiError(
        'Helius DAS rate limit reached (429).',
        'RATE_LIMITED',
        429,
      );
    }

    if (!response.ok) {
      if (page > 1) {
        break;
      }
      throw new HeliusApiError(
        `Helius DAS returned HTTP ${response.status}.`,
        'UPSTREAM_ERROR',
        502,
      );
    }

    const payload = (await response.json()) as HeliusDasResponse;
    if (payload.error) {
      if (page > 1) {
        break;
      }
      throw new HeliusApiError(
        payload.error.message ?? 'Helius DAS JSON-RPC error.',
        'UPSTREAM_ERROR',
        502,
      );
    }

    if (page === 1) {
      nativeBalance = payload.result?.nativeBalance;
    }

    const pageItems = payload.result?.items ?? [];
    items.push(...pageItems);
    if (pageItems.length < DAS_PAGE_LIMIT) {
      break;
    }
  }

  const byMint = new Map<string, DiscoveredFungibleToken>();

  const nativeLamports = parseBigIntSafe(nativeBalance?.lamports);
  if (nativeLamports > 0n) {
    const uiBalance = toUiBalance(nativeLamports, 9);
    const pricePerSol = nativeBalance?.price_per_sol;
    byMint.set(SOL_MINT, {
      mint: SOL_MINT,
      symbol: 'SOL',
      name: 'Solana',
      tokenProgram: 'spl-token',
      decimals: 9,
      rawBalance: nativeLamports.toString(),
      uiBalance,
      heliusPriceUsd:
        typeof pricePerSol === 'number' && Number.isFinite(pricePerSol)
          ? pricePerSol
          : undefined,
    });
  }

  for (const item of items) {
    if (!item.id || !item.token_info) {
      continue;
    }
    if (item.interface && NON_FUNGIBLE_INTERFACES.has(item.interface)) {
      continue;
    }

    const decimals = item.token_info.decimals;
    // Exclude NFTs and assets with decimals === 0 or invalid decimals
    if (typeof decimals !== 'number' || !Number.isInteger(decimals) || decimals <= 0) {
      continue;
    }

    const rawBalance = parseBigIntSafe(item.token_info.balance);
    if (rawBalance <= 0n) {
      continue;
    }

    const mint = item.id;
    const tokenProgram: 'spl-token' | 'token-2022' =
      item.token_info.token_program === TOKEN_2022_PROGRAM_ID
        ? 'token-2022'
        : 'spl-token';

    const symbol =
      item.token_info.symbol?.trim() ||
      item.content?.metadata?.symbol?.trim() ||
      (mint === SOL_MINT ? 'SOL' : shortenMint(mint));
    const name =
      item.content?.metadata?.name?.trim() ||
      (mint === SOL_MINT ? 'Solana' : symbol);
    const logoUri =
      item.content?.links?.image?.trim() ||
      item.content?.files?.[0]?.uri?.trim() ||
      undefined;
    const heliusPriceUsd =
      typeof item.token_info.price_info?.price_per_token === 'number' &&
      Number.isFinite(item.token_info.price_info.price_per_token)
        ? item.token_info.price_info.price_per_token
        : undefined;

    const existing = byMint.get(mint);
    if (existing) {
      const mergedRaw = BigInt(existing.rawBalance) + rawBalance;
      existing.rawBalance = mergedRaw.toString();
      existing.uiBalance = toUiBalance(mergedRaw, existing.decimals);
      if (!existing.logoUri && logoUri) {
        existing.logoUri = logoUri;
      }
      if (!existing.heliusPriceUsd && heliusPriceUsd) {
        existing.heliusPriceUsd = heliusPriceUsd;
      }
    } else {
      byMint.set(mint, {
        mint,
        symbol,
        name,
        logoUri,
        tokenProgram,
        decimals,
        rawBalance: rawBalance.toString(),
        uiBalance: toUiBalance(rawBalance, decimals),
        heliusPriceUsd,
      });
    }
  }

  const allTokens = Array.from(byMint.values());
  const totalFungibleTokensFound = allTokens.length;
  const truncated = totalFungibleTokensFound > MAX_PORTFOLIO_TOKENS;

  if (!truncated) {
    return {
      walletAddress,
      tokens: allTokens,
      totalFungibleTokensFound,
      truncated: false,
    };
  }

  // Deterministic prioritization when > 25 tokens: pinned mints (USDC/SOL and any requested) first, then highest known USD value / UI balance
  const pinned = new Set<string>([
    USDC_MINT,
    SOL_MINT,
    ...(options.alwaysIncludeMints ?? []),
  ]);
  const sortedForCap = [...allTokens].sort((a, b) => {
    const aCore = pinned.has(a.mint) ? 1 : 0;
    const bCore = pinned.has(b.mint) ? 1 : 0;
    if (bCore !== aCore) {
      return bCore - aCore;
    }
    const aEstUsd = a.uiBalance * (a.heliusPriceUsd ?? 0);
    const bEstUsd = b.uiBalance * (b.heliusPriceUsd ?? 0);
    if (bEstUsd !== aEstUsd) {
      return bEstUsd - aEstUsd;
    }
    if (b.uiBalance !== a.uiBalance) {
      return b.uiBalance - a.uiBalance;
    }
    return a.mint.localeCompare(b.mint);
  });

  return {
    walletAddress,
    tokens: sortedForCap.slice(0, MAX_PORTFOLIO_TOKENS),
    totalFungibleTokensFound,
    truncated: true,
  };
}
