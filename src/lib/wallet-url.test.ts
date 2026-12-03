import { describe, expect, it } from 'bun:test';
import { DEMO_WALLET_PRESETS } from './types';
import {
  buildWalletPath,
  decodeWalletRouteParam,
  extractValidWalletParam,
  isValidSolanaAddress,
  parseWalletQueryParam,
} from './wallet-url';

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

describe('wallet route helpers', () => {
  it('builds canonical /wallet/[address] paths with trimmed encoding', () => {
    expect(buildWalletPath(`  ${DEFAULT_WALLET}  `)).toBe(
      `/wallet/${DEFAULT_WALLET}`,
    );
  });

  it('decodes route params safely including malformed percent sequences', () => {
    expect(decodeWalletRouteParam(`%20${OTHER_WALLET}%20`)).toBe(OTHER_WALLET);
    expect(decodeWalletRouteParam('%E0%A4%A')).toBe('%E0%A4%A');
  });

  it('extracts valid or invalid wallet query params across string and string[]', () => {
    expect(extractValidWalletParam(undefined)).toEqual({});
    expect(extractValidWalletParam('   ')).toEqual({});
    expect(extractValidWalletParam(` ${OTHER_WALLET} `)).toEqual({
      wallet: OTHER_WALLET,
    });
    expect(extractValidWalletParam([DEFAULT_WALLET, OTHER_WALLET])).toEqual({
      wallet: DEFAULT_WALLET,
    });
    expect(extractValidWalletParam('not-a-valid-pubkey')).toEqual({
      invalidRaw: 'not-a-valid-pubkey',
    });
    expect(extractValidWalletParam(['bad-key', OTHER_WALLET])).toEqual({
      invalidRaw: 'bad-key',
    });
  });
});
