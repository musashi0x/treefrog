import { describe, expect, it } from 'bun:test';
import {
  HeliusApiError,
  TOKEN_2022_PROGRAM_ID,
  fetchWalletFungibleTokens,
} from './helius';
import { MAX_PORTFOLIO_TOKENS, SOL_MINT, USDC_MINT } from './types';

describe('helius DAS fungible discovery', () => {
  it('excludes decimals === 0 NFTs and zero-balance accounts while parsing native SOL, SPL, and Token-2022', async () => {
    let capturedBody: Record<string, unknown> | undefined;

    const mockFetch = async (_url: string | URL | Request, init?: RequestInit) => {
      capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 'exit-value-das',
          result: {
            nativeBalance: {
              lamports: 1_500_000_000,
              price_per_sol: 180,
            },
            items: [
              {
                id: 'NftMint111111111111111111111111111111111111',
                interface: 'V1_NFT',
                token_info: { balance: 1, decimals: 0 },
              },
              {
                id: 'ZeroDecFungible1111111111111111111111111111',
                interface: 'FungibleToken',
                token_info: { balance: 100, decimals: 0 },
              },
              {
                id: 'ZeroBalMint11111111111111111111111111111111',
                interface: 'FungibleToken',
                token_info: { balance: 0, decimals: 6 },
              },
              {
                id: USDC_MINT,
                interface: 'FungibleToken',
                content: { metadata: { name: 'USD Coin', symbol: 'USDC' } },
                token_info: {
                  balance: '500000000',
                  decimals: 6,
                  symbol: 'USDC',
                  token_program: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
                },
              },
              {
                id: 'Token2022Mint111111111111111111111111111111',
                interface: 'FungibleToken',
                content: {
                  metadata: { name: 'Meme 2022', symbol: 'MEME22' },
                  links: { image: 'https://example.com/meme.png' },
                },
                token_info: {
                  balance: '250000000000',
                  decimals: 9,
                  token_program: TOKEN_2022_PROGRAM_ID,
                },
              },
            ],
          },
        }),
        { status: 200 },
      );
    };

    const result = await fetchWalletFungibleTokens('WalletDemo111', {
      apiKey: 'test-helius-key',
      fetchFn: mockFetch,
    });

    expect(capturedBody?.method).toBe('getAssetsByOwner');
    expect(
      (capturedBody?.params as { displayOptions: Record<string, boolean> })
        .displayOptions,
    ).toEqual({
      showFungible: true,
      showNativeBalance: true,
    });

    expect(result.totalFungibleTokensFound).toBe(3);
    expect(result.truncated).toBe(false);
    expect(result.tokens.map((t) => t.mint)).toEqual([
      SOL_MINT,
      USDC_MINT,
      'Token2022Mint111111111111111111111111111111',
    ]);

    const sol = result.tokens[0];
    expect(sol.uiBalance).toBe(1.5);
    expect(sol.decimals).toBe(9);

    const t22 = result.tokens[2];
    expect(t22.tokenProgram).toBe('token-2022');
    expect(t22.uiBalance).toBe(250);
    expect(t22.symbol).toBe('MEME22');
    expect(t22.logoUri).toBe('https://example.com/meme.png');
  });

  it('caps analyzed tokens at 25 and sets truncated = true when > 25 fungible tokens exist', async () => {
    const items = Array.from({ length: 30 }, (_, idx) => ({
      id: `Mint${String(idx).padStart(2, '0')}1111111111111111111111111111111111111`,
      interface: 'FungibleToken',
      content: { metadata: { name: `Token ${idx}`, symbol: `TK${idx}` } },
      token_info: {
        balance: String((idx + 1) * 1_000_000),
        decimals: 6,
      },
    }));

    const mockFetch = async () =>
      new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          result: { items },
        }),
        { status: 200 },
      );

    const result = await fetchWalletFungibleTokens('WalletManyTokens', {
      apiKey: 'test-helius-key',
      fetchFn: mockFetch,
    });

    expect(result.totalFungibleTokensFound).toBe(30);
    expect(result.tokens.length).toBe(MAX_PORTFOLIO_TOKENS);
    expect(result.truncated).toBe(true);
  });

  it('keeps a requested mint even when it ranks outside the 25-token cap', async () => {
    // 30 tokens with rising balances: Mint00 is the smallest holding and would be cut.
    const items = Array.from({ length: 30 }, (_, idx) => ({
      id: `Mint${String(idx).padStart(2, '0')}1111111111111111111111111111111111111`,
      interface: 'FungibleToken',
      content: { metadata: { name: `Token ${idx}`, symbol: `TK${idx}` } },
      token_info: { balance: String((idx + 1) * 1_000_000), decimals: 6 },
    }));
    const smallest = items[0].id;
    const mockFetch = async () =>
      new Response(JSON.stringify({ jsonrpc: '2.0', result: { items } }), {
        status: 200,
      });

    const capped = await fetchWalletFungibleTokens('WalletManyTokens', {
      apiKey: 'test-helius-key',
      fetchFn: mockFetch,
    });
    expect(capped.tokens.some((t) => t.mint === smallest)).toBe(false);

    const withMint = await fetchWalletFungibleTokens('WalletManyTokens', {
      apiKey: 'test-helius-key',
      fetchFn: mockFetch,
      alwaysIncludeMints: [smallest],
    });
    expect(withMint.tokens.some((t) => t.mint === smallest)).toBe(true);
    expect(withMint.tokens.length).toBe(MAX_PORTFOLIO_TOKENS);
    expect(withMint.truncated).toBe(true);
  });

  it('throws typed HeliusApiError on missing key, 429 rate limit, or timeout', async () => {
    await expect(
      fetchWalletFungibleTokens('WalletNoKey', { apiKey: '' }),
    ).rejects.toMatchObject({
      code: 'MISSING_API_KEY',
      statusCode: 503,
    });

    const rateLimitFetch = async () =>
      new Response('Too Many Requests', { status: 429 });
    await expect(
      fetchWalletFungibleTokens('WalletRateLimit', {
        apiKey: 'k',
        fetchFn: rateLimitFetch,
      }),
    ).rejects.toBeInstanceOf(HeliusApiError);

    const timeoutFetch = async (_url: string | URL | Request, init?: RequestInit) => {
      return await new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('The operation timed out');
          err.name = 'TimeoutError';
          reject(err);
        });
      });
    };

    await expect(
      fetchWalletFungibleTokens('WalletTimeout', {
        apiKey: 'k',
        timeoutMs: 15,
        fetchFn: timeoutFetch,
      }),
    ).rejects.toMatchObject({
      code: 'TIMEOUT',
      statusCode: 504,
    });
  });

  it('paginates DAS results when page 1 is full (1000 items)', async () => {
    let pagesRequested = 0;
    const paginatedFetch = async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as { params?: { page?: number } };
      const page = body.params?.page ?? 1;
      pagesRequested += 1;
      if (page === 1) {
        const nfts = Array.from({ length: 1000 }, (_, i) => ({
          id: `Nft${i}`,
          interface: 'V1_NFT',
          token_info: { decimals: 0, balance: 1 },
        }));
        return new Response(JSON.stringify({ result: { items: nfts } }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          result: {
            items: [
              {
                id: 'Page2FungibleMint',
                interface: 'FungibleToken',
                token_info: { symbol: 'P2', decimals: 6, balance: '5000000' },
              },
            ],
          },
        }),
        { status: 200 },
      );
    };

    const res = await fetchWalletFungibleTokens('WalletPaginated', {
      apiKey: 'k',
      fetchFn: paginatedFetch,
    });
    expect(pagesRequested).toBe(2);
    expect(res.tokens.some((t) => t.mint === 'Page2FungibleMint' && t.uiBalance === 5)).toBe(true);
  });
});
