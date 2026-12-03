import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { AppProviders } from '@/components/AppProviders';
import { WalletProviders } from '@/components/WalletProviders';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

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
    <html lang="en" className={`dark ${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-screen bg-bg font-sans text-fg antialiased selection:bg-accent/25 selection:text-fg">
        <WalletProviders>
          <AppProviders>{children}</AppProviders>
        </WalletProviders>
      </body>
    </html>
  );
}
