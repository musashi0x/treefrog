import type { NextRequest } from 'next/server';
import { getEnv } from './env';

const LOCAL_HOST = /^(localhost|127\.0\.0\.1)(:\d+)?$/i;

function configuredAppUrl(): URL | null {
  try {
    return new URL(getEnv(process.env).NEXT_PUBLIC_APP_URL);
  } catch {
    return null;
  }
}

/**
 * Public origin used to build absolute links in Solana Action payloads.
 *
 * `X-Forwarded-Host` is client-controlled unless a trusted proxy overwrites it, and
 * these links point wallets at the endpoint that builds transactions. So a forwarded
 * host is honored only when it is the configured app host; otherwise the origin comes
 * from the request's own Host.
 */
export function resolvePublicOrigin(request: NextRequest): string {
  const appUrl = configuredAppUrl();
  const forwardedHost = request.headers.get('x-forwarded-host')?.trim().toLowerCase();
  if (appUrl && forwardedHost && forwardedHost === appUrl.host.toLowerCase()) {
    return appUrl.origin;
  }

  const host = request.headers.get('host')?.trim();
  if (!host) {
    return request.nextUrl.origin;
  }

  const forwardedProto = request.headers.get('x-forwarded-proto')?.trim().toLowerCase();
  const proto =
    forwardedProto === 'http' || forwardedProto === 'https'
      ? forwardedProto
      : LOCAL_HOST.test(host)
        ? 'http'
        : request.nextUrl.protocol.replace(/:$/, '') || 'https';
  return `${proto}://${host}`;
}
