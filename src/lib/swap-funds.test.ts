import { describe, expect, it } from 'bun:test';
import { buildUnsignedSwapTx, JupiterApiError } from './jupiter';
import { insufficientFundsMessage } from './swap-funds';
import { SOL_MINT, USDC_MINT } from './types';

const TOKEN_MINT = '2j5SaS7xy776qCBpyPQbZjyQSAtKiFgrwjfErthnW2ZM';
const WALLET = '6GmAFSYs4gk3FDao5FzzySQpPZaWsa4rUJHacpMpUNgx';

describe('insufficientFundsMessage', () => {
  it('says which asset is short, how much the trade needs, and on which network', () => {
    const message = insufficientFundsMessage({ inputMint: USDC_MINT, amountRaw: '5000000000' });

    expect(message).toContain('5,000 USDC');
    expect(message).toContain('mainnet');
  });

  it('warns that testnet and devnet balances do not count', () => {
    const message = insufficientFundsMessage({ inputMint: USDC_MINT, amountRaw: '10000000' });

    expect(message).toMatch(/testnet/i);
  });

  it('counts SOL in SOL and reminds the visitor to leave some for fees', () => {
    const message = insufficientFundsMessage({ inputMint: SOL_MINT, amountRaw: '27500000000' });

    expect(message).toContain('27.5 SOL');
    expect(message).toMatch(/fees/i);
  });

  it('does not invent a unit when the visitor is selling some other token', () => {
    const message = insufficientFundsMessage({ inputMint: TOKEN_MINT, amountRaw: '123456789' });

    expect(message).not.toContain('USDC');
    expect(message).not.toContain('SOL ');
    expect(message).toMatch(/this token/i);
  });
});

describe('buildUnsignedSwapTx when the wallet cannot cover the trade', () => {
  // What Jupiter really answers for a wallet without the funds: HTTP 200, no transaction.
  const insufficientFundsReply = async () =>
    new Response(
      JSON.stringify({
        inAmount: '5000000000',
        outAmount: '353668491293',
        router: 'okx',
        transaction: '',
        errorCode: 1,
        errorMessage: 'Insufficient funds',
        error: 'Insufficient funds',
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );

  it('reports it as the wallet being short, not as an upstream failure', async () => {
    const attempt = buildUnsignedSwapTx(
      {
        userPublicKey: WALLET,
        inputMint: USDC_MINT,
        outputMint: TOKEN_MINT,
        amount: '5000000000',
      },
      { fetchFn: insufficientFundsReply },
    );

    const error = await attempt.catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(JupiterApiError);
    const jupiterError = error as JupiterApiError;
    expect(jupiterError.code).toBe('INSUFFICIENT_FUNDS');
    expect(jupiterError.statusCode).toBe(422);
    expect(jupiterError.message).toContain('5,000 USDC');
    expect(jupiterError.message).toContain('mainnet');
  });
});
