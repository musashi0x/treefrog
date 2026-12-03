import { redirect } from 'next/navigation';
import { LandingClient } from '@/components/LandingClient';
import { buildWalletPath, extractValidWalletParam } from '@/lib/wallet-url';

type SearchParamsInput = Promise<{ wallet?: string | string[] }>;

export default async function HomePage({
  searchParams,
}: {
  searchParams: SearchParamsInput;
}) {
  const resolved = await searchParams;
  const { wallet, invalidRaw } = extractValidWalletParam(resolved.wallet);

  if (wallet) {
    redirect(buildWalletPath(wallet));
  }

  return <LandingClient invalidWalletParam={invalidRaw} />;
}
