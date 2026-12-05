import { PublicKey } from '@solana/web3.js';

export interface ParsedWalletParam {
  address: string;
  isFromUrl: boolean;
  isInvalid: boolean;
}

/**
 * Validate whether a string is a valid 32-byte Base58 Solana public key.
 */
export function isValidSolanaAddress(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length < 32 || trimmed.length > 44) {
    return false;
  }
  try {
    const pk = new PublicKey(trimmed);
    return pk.toBase58().length >= 32;
  } catch {
    return false;
  }
}

/**
 * Parse and validate the `?wallet=` query parameter from a URL search string.
 * Falls back to `defaultAddress` when missing or invalid.
 */
export function parseWalletQueryParam(
  search: string,
  defaultAddress: string,
): ParsedWalletParam {
  const params = new URLSearchParams(search);
  const raw = params.get('wallet')?.trim() ?? '';
  if (!raw) {
    return {
      address: defaultAddress,
      isFromUrl: false,
      isInvalid: false,
    };
  }

  if (isValidSolanaAddress(raw)) {
    return {
      address: raw,
      isFromUrl: true,
      isInvalid: false,
    };
  }

  return {
    address: defaultAddress,
    isFromUrl: false,
    isInvalid: true,
  };
}

export const DEFAULT_TOKEN_POSITION_USD = 5000;
export const TOKEN_POSITION_PRESETS = [1000, 5000, 25000] as const;

/**
 * Build the canonical Token Mode route path (`/token/[mint]?size=...`).
 */
export function buildTokenPath(
  mint: string,
  positionUsd = DEFAULT_TOKEN_POSITION_USD,
): string {
  const clamped = Number.isFinite(positionUsd)
    ? Math.min(10_000_000, Math.max(10, Math.round(positionUsd)))
    : DEFAULT_TOKEN_POSITION_USD;
  return `/token/${encodeURIComponent(mint.trim())}?size=${clamped}`;
}

/**
 * Parse `?size=` position USD parameter into [10, 10_000_000].
 */
export function parseTokenPositionUsd(raw?: string | string[]): number {
  const first = Array.isArray(raw) ? raw[0] : raw;
  if (!first) {
    return DEFAULT_TOKEN_POSITION_USD;
  }
  const parsed = Number(first.trim());
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_TOKEN_POSITION_USD;
  }
  return Math.min(10_000_000, Math.max(10, Math.round(parsed)));
}

/**
 * Build the canonical wallet detail route path.
 */
export function buildWalletPath(address: string): string {
  return `/wallet/${encodeURIComponent(address.trim())}`;
}

/**
 * Safely decode a dynamic `[address]` route parameter.
 */
export function decodeWalletRouteParam(raw: string): string {
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return raw.trim();
  }
}

/**
 * Extract and validate a `?wallet=` query param (string or string[]).
 */
export function extractValidWalletParam(raw?: string | string[]): {
  wallet?: string;
  invalidRaw?: string;
} {
  const first = Array.isArray(raw) ? raw[0] : raw;
  const trimmed = first?.trim();
  if (!trimmed) {
    return {};
  }
  if (isValidSolanaAddress(trimmed)) {
    return { wallet: trimmed };
  }
  return { invalidRaw: trimmed };
}
