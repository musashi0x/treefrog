import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PublicKey } from '@solana/web3.js';
import {
  DEFAULT_APP_URL,
  DEFAULT_SOLANA_RPC_URL,
  ENV_KEYS,
  getEnv,
  requireEnvKeys,
  validateServerEnv,
} from './env';
import { DEMO_WALLET_PRESETS } from './types';

function parseDotEnv(content: string): Record<string, string> {
  const parsed: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const eqIndex = line.indexOf('=');
    if (eqIndex === -1) {
      continue;
    }
    const key = line.slice(0, eqIndex).trim();
    const value = line.slice(eqIndex + 1).trim();
    parsed[key] = value;
  }
  return parsed;
}

describe('env configuration and .env.example contract', () => {
  it('documents every expected key in .env.example and loads cleanly', () => {
    const envExamplePath = resolve(process.cwd(), '.env.example');
    const content = readFileSync(envExamplePath, 'utf8');
    const parsed = parseDotEnv(content);

    for (const key of ENV_KEYS) {
      expect(parsed[key]).toBeDefined();
      expect(parsed[key].length).toBeGreaterThan(0);
    }

    const loaded = getEnv(parsed);
    expect(loaded.HELIUS_API_KEY).toBe(parsed.HELIUS_API_KEY);
    expect(loaded.COINGECKO_API_KEY).toBe(parsed.COINGECKO_API_KEY);
    expect(loaded.JUPITER_API_KEY).toBe(parsed.JUPITER_API_KEY);
    expect(loaded.UPSTASH_REDIS_REST_URL).toBe(parsed.UPSTASH_REDIS_REST_URL);
    expect(loaded.UPSTASH_REDIS_REST_TOKEN).toBe(
      parsed.UPSTASH_REDIS_REST_TOKEN,
    );
    expect(loaded.NEXT_PUBLIC_SOLANA_RPC_URL).toBe(
      parsed.NEXT_PUBLIC_SOLANA_RPC_URL,
    );
    expect(loaded.NEXT_PUBLIC_APP_URL).toBe(parsed.NEXT_PUBLIC_APP_URL);
    expect(loaded.DEMO_WALLET_HEAVY_MEME).toBe(parsed.DEMO_WALLET_HEAVY_MEME);
    expect(loaded.DEMO_WALLET_DRAINED_POOL).toBe(
      parsed.DEMO_WALLET_DRAINED_POOL,
    );
    expect(loaded.DEMO_WALLET_LONG_TAIL).toBe(parsed.DEMO_WALLET_LONG_TAIL);

    const validation = validateServerEnv(parsed);
    expect(validation.ok).toBe(true);
    expect(validation.missing).toEqual([]);
    expect(validation.invalid).toEqual([]);
    expect(validation.redisConfigured).toBe(true);
  });

  it('uses valid default Base58 Solana addresses for all demo presets', () => {
    const env = getEnv({});
    expect(env.NEXT_PUBLIC_SOLANA_RPC_URL).toBe(DEFAULT_SOLANA_RPC_URL);
    expect(env.NEXT_PUBLIC_APP_URL).toBe(DEFAULT_APP_URL);

    for (const preset of DEMO_WALLET_PRESETS) {
      const pubkey = new PublicKey(preset.address);
      expect(pubkey.toBase58()).toBe(preset.address);
    }
  });

  it('reports missing or malformed environment keys cleanly', () => {
    const validation = validateServerEnv({
      HELIUS_API_KEY: '  ',
      UPSTASH_REDIS_REST_URL: 'not-a-valid-url',
      NEXT_PUBLIC_SOLANA_RPC_URL: 'ftp://invalid',
    });

    expect(validation.ok).toBe(false);
    expect(validation.missing).toContain('HELIUS_API_KEY');
    expect(validation.missing).toContain('COINGECKO_API_KEY');
    expect(validation.missing).toContain('JUPITER_API_KEY');
    expect(validation.invalid).toContain('UPSTASH_REDIS_REST_URL');
    expect(validation.invalid).toContain('NEXT_PUBLIC_SOLANA_RPC_URL');
    expect(validation.redisConfigured).toBe(false);
  });

  it('throws clear error when requireEnvKeys lacks requested keys', () => {
    expect(() =>
      requireEnvKeys(['HELIUS_API_KEY', 'COINGECKO_API_KEY'], {
        HELIUS_API_KEY: 'abc',
      }),
    ).toThrow('Missing required environment variable(s): COINGECKO_API_KEY');
  });
});
