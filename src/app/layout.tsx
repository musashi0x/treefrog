import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { WalletProviders } from '@/components/WalletProviders';
import './globals.css';

export const metadata: Metadata = {
  title: 'Exit Value — Solana Real Exit Valuation & Drain Radar',
  description:
    'Measure true executable exit value vs. spot paper value, detect drained Solana liquidity pools, and execute Smart Split exits non-custodially.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased selection:bg-emerald-500/30 selection:text-emerald-200">
        <WalletProviders>{children}</WalletProviders>
      </body>
    </html>
  );
}
