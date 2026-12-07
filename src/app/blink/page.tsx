import type { Metadata } from 'next';
import { BlinkViewerClient } from '@/components/BlinkViewerClient';
import { buildBlinkPagePath } from '@/lib/solana-actions';
import {
  DEFAULT_TOKEN_POSITION_USD,
  isValidSolanaAddress,
  parseTokenPositionUsd,
} from '@/lib/wallet-url';

type SearchParamsInput = Promise<{
  mint?: string | string[];
  size?: string | string[];
}>;

function extractFirstParam(raw?: string | string[]): string | undefined {
  const first = Array.isArray(raw) ? raw[0] : raw;
  const trimmed = first?.trim();
  return trimmed || undefined;
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: SearchParamsInput;
}): Promise<Metadata> {
  const query = await searchParams;
  const rawMint = extractFirstParam(query?.mint);
  const validMint = rawMint && isValidSolanaAddress(rawMint) ? rawMint : undefined;
  const sizeUsd = query?.size
    ? parseTokenPositionUsd(query.size)
    : DEFAULT_TOKEN_POSITION_USD;

  const path = buildBlinkPagePath(validMint, sizeUsd);
  const ogUrl = validMint
    ? `/api/og?mint=${encodeURIComponent(validMint)}&size=${sizeUsd}`
    : '/opengraph-image';

  const shortMint = validMint
    ? `${validMint.slice(0, 4)}...${validMint.slice(-4)}`
    : null;
  const title = shortMint
    ? `Safe Entry Blink · ${shortMint} ($${sizeUsd.toLocaleString()})`
    : 'Safe Entry Blink · Treefrog Guard';
  const description = shortMint
    ? `Interactive Solana Action / Blink for ${shortMint}: chained Buy → Sell Round-Trip Cost, Max Safe Buy, and non-custodial Safe Buy execution.`
    : 'Interactive Solana Action / Blink for Treefrog Guard: simulate round-trip cost, Max Safe Buy, and honeypot traps before aping.';

  return {
    title,
    description,
    alternates: {
      canonical: path,
    },
    openGraph: {
      title,
      description,
      url: path,
      images: [
        {
          url: ogUrl,
          width: 1200,
          height: 630,
          alt: title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogUrl],
    },
  };
}

export default async function BlinkPage({
  searchParams,
}: {
  searchParams: SearchParamsInput;
}) {
  const query = await searchParams;
  const rawMint = extractFirstParam(query?.mint);
  const validMint = rawMint && isValidSolanaAddress(rawMint) ? rawMint : undefined;
  const sizeUsd = query?.size
    ? parseTokenPositionUsd(query.size)
    : DEFAULT_TOKEN_POSITION_USD;

  return (
    <BlinkViewerClient
      key={`${validMint ?? 'bare'}-${sizeUsd}`}
      initialMint={validMint}
      initialSizeUsd={sizeUsd}
    />
  );
}
