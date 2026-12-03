import { z } from 'zod';
import { DEMO_WALLET_PRESETS } from './types';

export const ENV_KEYS = [
  'HELIUS_API_KEY',
  'COINGECKO_API_KEY',
  'JUPITER_API_KEY',
  'UPSTASH_REDIS_REST_URL',
  'UPSTASH_REDIS_REST_TOKEN',
  'NEXT_PUBLIC_SOLANA_RPC_URL',
  'NEXT_PUBLIC_APP_URL',
  'DEMO_WALLET_HEAVY_MEME',
  'DEMO_WALLET_DRAINED_POOL',
  'DEMO_WALLET_LONG_TAIL',
] as const;

export type EnvKey = (typeof ENV_KEYS)[number];

export const DEFAULT_SOLANA_RPC_URL = 'https://api.mainnet-beta.solana.com';
export const DEFAULT_APP_URL = 'http://localhost:3000';

const optionalTrimmedString = z
  .string()
  .optional()
  .transform((value) => {
    const trimmed = value?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  });

export const envSchema = z.object({
  HELIUS_API_KEY: optionalTrimmedString,
  COINGECKO_API_KEY: optionalTrimmedString,
  JUPITER_API_KEY: optionalTrimmedString,
  UPSTASH_REDIS_REST_URL: optionalTrimmedString,
  UPSTASH_REDIS_REST_TOKEN: optionalTrimmedString,
  NEXT_PUBLIC_SOLANA_RPC_URL: optionalTrimmedString.transform(
    (value) => value ?? DEFAULT_SOLANA_RPC_URL,
  ),
  NEXT_PUBLIC_APP_URL: optionalTrimmedString.transform(
    (value) => value ?? DEFAULT_APP_URL,
  ),
  DEMO_WALLET_HEAVY_MEME: optionalTrimmedString.transform(
    (value) => value ?? DEMO_WALLET_PRESETS[0].address,
  ),
  DEMO_WALLET_DRAINED_POOL: optionalTrimmedString.transform(
    (value) => value ?? DEMO_WALLET_PRESETS[1].address,
  ),
  DEMO_WALLET_LONG_TAIL: optionalTrimmedString.transform(
    (value) => value ?? DEMO_WALLET_PRESETS[2].address,
  ),
});

export type AppEnv = z.infer<typeof envSchema>;

export const REQUIRED_SERVER_ENV_KEYS = [
  'HELIUS_API_KEY',
  'COINGECKO_API_KEY',
  'JUPITER_API_KEY',
] as const;

export const REDIS_ENV_KEYS = [
  'UPSTASH_REDIS_REST_URL',
  'UPSTASH_REDIS_REST_TOKEN',
] as const;

export function getEnv(
  source: Record<string, string | undefined> = process.env,
): AppEnv {
  return envSchema.parse(source);
}

export interface EnvValidationResult {
  ok: boolean;
  missing: EnvKey[];
  invalid: EnvKey[];
  redisConfigured: boolean;
  env: AppEnv;
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function validateServerEnv(
  source: Record<string, string | undefined> = process.env,
): EnvValidationResult {
  const env = getEnv(source);
  const missing: EnvKey[] = [];
  const invalid: EnvKey[] = [];

  for (const key of REQUIRED_SERVER_ENV_KEYS) {
    if (!env[key]) {
      missing.push(key);
    }
  }

  if (env.UPSTASH_REDIS_REST_URL && !isValidHttpUrl(env.UPSTASH_REDIS_REST_URL)) {
    invalid.push('UPSTASH_REDIS_REST_URL');
  }

  if (!isValidHttpUrl(env.NEXT_PUBLIC_SOLANA_RPC_URL)) {
    invalid.push('NEXT_PUBLIC_SOLANA_RPC_URL');
  }

  if (!isValidHttpUrl(env.NEXT_PUBLIC_APP_URL)) {
    invalid.push('NEXT_PUBLIC_APP_URL');
  }

  const redisConfigured = Boolean(
    env.UPSTASH_REDIS_REST_URL &&
      env.UPSTASH_REDIS_REST_TOKEN &&
      isValidHttpUrl(env.UPSTASH_REDIS_REST_URL),
  );

  return {
    ok: missing.length === 0 && invalid.length === 0,
    missing,
    invalid,
    redisConfigured,
    env,
  };
}

export function requireEnvKeys(
  keys: readonly EnvKey[],
  source: Record<string, string | undefined> = process.env,
): Record<string, string> {
  const env = getEnv(source);
  const missing = keys.filter((key) => !env[key]);
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variable(s): ${missing.join(', ')}`,
    );
  }
  const resolved: Record<string, string> = {};
  for (const key of keys) {
    resolved[key] = env[key] as string;
  }
  return resolved;
}
