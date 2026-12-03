import type { Metadata } from 'next';
import { DashboardClient } from '@/components/DashboardClient';
import { isValidSolanaAddress } from '@/lib/portfolio-scan';

type SearchParamsInput = Promise<{ wallet?: string | string[] }>;

function extractWalletParam(
  resolved: { wallet?: string | string[] },
): string | undefined {
  const raw = Array.isArray(resolved.wallet)
    ? resolved.wallet[0]
    : resolved.wallet;
  const trimmed = raw?.trim();
  if (!trimmed || !isValidSolanaAddress(trimmed)) {
    return undefined;
  }
  return trimmed;
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: SearchParamsInput;
}): Promise<Metadata> {
  const resolved = await searchParams;
  const wallet = extractWalletParam(resolved);

  if (!wallet) {
    return {};
  }

  const shortWallet = `${wallet.slice(0, 4)}...${wallet.slice(-4)}`;
  const ogUrl = `/api/og?wallet=${encodeURIComponent(wallet)}`;
  const title = `Exit Report ${shortWallet}`;
  const description = `Executable Solana exit value, liquidity haircut, and Drain Radar analysis for wallet ${shortWallet}.`;

  return {
    title,
    description,
    openGraph: {
      title: `${title} · Treefrog`,
      description,
      url: `/?wallet=${encodeURIComponent(wallet)}`,
      images: [
        {
          url: ogUrl,
          width: 1200,
          height: 630,
          alt: `Treefrog Exit Report for ${shortWallet}`,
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

export default async function HomePage({
  searchParams,
}: {
  searchParams: SearchParamsInput;
}) {
  const resolved = await searchParams;
  const wallet = extractWalletParam(resolved);

  return <DashboardClient initialWallet={wallet} />;
}
