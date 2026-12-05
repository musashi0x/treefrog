import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { TokenReportClient } from '@/components/TokenReportClient';
import {
  buildTokenPath,
  decodeWalletRouteParam,
  isValidSolanaAddress,
  parseTokenPositionUsd,
} from '@/lib/wallet-url';

type ParamsInput = Promise<{ mint: string }>;
type SearchParamsInput = Promise<{ size?: string | string[] }>;

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: ParamsInput;
  searchParams: SearchParamsInput;
}): Promise<Metadata> {
  const { mint: rawMint } = await params;
  const query = await searchParams;
  const mint = decodeWalletRouteParam(rawMint);

  if (!isValidSolanaAddress(mint)) {
    return {
      title: 'Invalid Token Mint',
    };
  }

  const sizeUsd = parseTokenPositionUsd(query?.size);
  const shortMint = `${mint.slice(0, 4)}...${mint.slice(-4)}`;
  const path = buildTokenPath(mint, sizeUsd);
  const ogUrl = `/api/og?mint=${encodeURIComponent(mint)}&size=${sizeUsd}`;

  const title = `Token Exit Report ${shortMint} ($${sizeUsd.toLocaleString()})`;
  const description = `Simulated $${sizeUsd.toLocaleString()} exit value, CoinGecko Exit Risk score, and Smart Split analysis for Solana token ${shortMint}.`;

  return {
    title,
    description,
    alternates: {
      canonical: path,
    },
    openGraph: {
      title: `${title} · Treefrog`,
      description,
      url: path,
      images: [
        {
          url: ogUrl,
          width: 1200,
          height: 630,
          alt: `Treefrog Exit Blink for ${shortMint}`,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} · Treefrog`,
      description,
      images: [ogUrl],
    },
  };
}

export default async function TokenDetailPage({
  params,
  searchParams,
}: {
  params: ParamsInput;
  searchParams: SearchParamsInput;
}) {
  const { mint: rawMint } = await params;
  const query = await searchParams;
  const mint = decodeWalletRouteParam(rawMint);

  if (!isValidSolanaAddress(mint)) {
    notFound();
  }

  const sizeUsd = parseTokenPositionUsd(query?.size);
  return (
    <TokenReportClient
      key={mint}
      mint={mint}
      initialPositionUsd={sizeUsd}
    />
  );
}
