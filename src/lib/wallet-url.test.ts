import { describe, expect, it } from 'bun:test';
import { DEMO_WALLET_PRESETS } from './types';
import { isValidSolanaAddress, parseWalletQueryParam } from './wallet-url';

const DEFAULT_WALLET = DEMO_WALLET_PRESETS[0].address;
const OTHER_WALLET = DEMO_WALLET_PRESETS[1].address;

describe('wallet-url query helper', () => {
  it('returns default address when ?wallet= is missing or empty', () => {
    expect(parseWalletQueryParam('', DEFAULT_WALLET)).toEqual({
      address: DEFAULT_WALLET,
      isFromUrl: false,
      isInvalid: false,
    });
    expect(parseWalletQueryParam('?wallet=   ', DEFAULT_WALLET)).toEqual({
      address: DEFAULT_WALLET,
      isFromUrl: false,
      isInvalid: false,
    });
  });

  it('returns parsed address when ?wallet= is a valid Solana public key', () => {
    expect(
      parseWalletQueryParam(`?wallet=${OTHER_WALLET}`, DEFAULT_WALLET),
    ).toEqual({
      address: OTHER_WALLET,
      isFromUrl: true,
      isInvalid: false,
    });
  });

  it('flags invalid ?wallet= parameter and falls back to default address', () => {
    expect(
      parseWalletQueryParam('?wallet=not-a-valid-pubkey', DEFAULT_WALLET),
    ).toEqual({
      address: DEFAULT_WALLET,
      isFromUrl: false,
      isInvalid: true,
    });
    expect(isValidSolanaAddress('123')).toBe(false);
    expect(isValidSolanaAddress(OTHER_WALLET)).toBe(true);
  });
});
