import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DashboardClient } from '@/components/DashboardClient';
import {
  buildWalletPath,
  decodeWalletRouteParam,
  isValidSolanaAddress,
} from '@/lib/wallet-url';

type ParamsInput = Promise<{ address: string }>;

export async function generateMetadata({
  params,
}: {
  params: ParamsInput;
}): Promise<Metadata> {
  const { address } = await params;
  const wallet = decodeWalletRouteParam(address);

  if (!isValidSolanaAddress(wallet)) {
    return {
      title: 'Invalid Wallet',
    };
  }

  const shortWallet = `${wallet.slice(0, 4)}...${wallet.slice(-4)}`;
  const walletPath = buildWalletPath(wallet);
  const ogUrl = `/api/og?wallet=${encodeURIComponent(wallet)}`;
  const title = `Exit Report ${shortWallet}`;
  const description = `Executable Solana exit value, liquidity haircut, and Drain Radar analysis for wallet ${shortWallet}.`;

  return {
    title,
    description,
    alternates: {
      canonical: walletPath,
    },
    openGraph: {
      title: `${title} · Treefrog`,
      description,
      url: walletPath,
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

export default async function WalletDetailPage({
  params,
}: {
  params: ParamsInput;
}) {
  const { address } = await params;
  const wallet = decodeWalletRouteParam(address);

  if (!isValidSolanaAddress(wallet)) {
    notFound();
  }

  return <DashboardClient key={wallet} walletAddress={wallet} />;
}
