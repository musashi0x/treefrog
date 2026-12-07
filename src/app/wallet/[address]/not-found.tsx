import Link from 'next/link';
import { AlertTriangle, ArrowLeft, ArrowRight } from 'lucide-react';
import { TreefrogLogo } from '@/components/ui/TreefrogLogo';
import { DEMO_WALLET_PRESETS } from '@/lib/types';
import { buildWalletPath } from '@/lib/wallet-url';

function truncateAddress(address: string): string {
  const trimmed = address.trim();
  if (trimmed.length <= 10) return trimmed;
  return `${trimmed.slice(0, 4)}…${trimmed.slice(-4)}`;
}

export default function WalletNotFound() {
  return (
    <main className="treefrog-canopy-bg flex min-h-screen w-full flex-col overflow-x-clip bg-bg text-fg">
      <header className="sticky top-0 z-40 w-full border-b border-border bg-bg/92 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-accent/40 bg-accent/10 shadow-sm shadow-accent/15">
              <TreefrogLogo className="h-6 w-6" />
            </div>
            <span className="font-display text-base font-bold tracking-tight text-fg sm:text-lg">
              Treefrog
            </span>
          </Link>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 py-12 sm:px-6 lg:px-8">
        <section className="treefrog-hero-glow rounded-xl border border-border bg-surface p-6 sm:p-8">
          <div className="inline-flex items-center gap-2 rounded-full border border-warn/40 bg-warn/10 px-3 py-1 text-xs font-semibold text-warn">
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            404 · Invalid Address
          </div>

          <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-fg">
            Invalid Solana Wallet Address
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-fg-muted">
            The wallet address in this URL is not a valid Base58 Solana public
            key. Return to the scanner to paste a valid address or open one of
            the live mainnet wallets below.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-accent-fg transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to Scanner
            </Link>
          </div>

          <div className="mt-6 border-t border-border/70 pt-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">
              Live Mainnet Wallets
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {DEMO_WALLET_PRESETS.map((preset) => (
                <Link
                  key={preset.id}
                  href={buildWalletPath(preset.address)}
                  title={preset.address}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-bg px-3 py-1.5 text-xs font-medium text-fg-muted transition hover:border-accent/60 hover:text-accent"
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-gain"
                    aria-hidden="true"
                  />
                  <span className="num font-mono font-semibold text-fg">
                    {truncateAddress(preset.address)}
                  </span>
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </Link>
              ))}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
