import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Inter, JetBrains_Mono, Space_Grotesk } from 'next/font/google';
import { AppProviders } from '@/components/AppProviders';
import { WalletProviders } from '@/components/WalletProviders';
import { DEFAULT_APP_URL } from '@/lib/env';
import './globals.css';

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-space-grotesk',
  display: 'swap',
});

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

function resolveMetadataBase(): URL {
  const raw = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (raw) {
    try {
      return new URL(raw);
    } catch {
      // Fall back to default localhost URL if NEXT_PUBLIC_APP_URL is malformed
    }
  }
  return new URL(DEFAULT_APP_URL);
}

const APP_TITLE = 'Treefrog — Solana Real Exit Value & Drain Radar';
const APP_DESCRIPTION =
  'Measure true executable Solana exit value vs. spot paper value, detect drained liquidity pools, and execute Smart Split exits non-custodially.';

export const viewport: Viewport = {
  themeColor: '#050907',
  colorScheme: 'dark',
};

export const metadata: Metadata = {
  metadataBase: resolveMetadataBase(),
  applicationName: 'Treefrog',
  title: {
    default: APP_TITLE,
    template: '%s · Treefrog',
  },
  description: APP_DESCRIPTION,
  manifest: '/manifest.json',
  keywords: [
    'Treefrog',
    'Solana',
    'Exit Value',
    'Liquidity Haircut',
    'Drain Radar',
    'Smart Split',
    'Jupiter Swap',
    'DeFi',
  ],
  icons: {
    icon: [{ url: '/icon.svg', type: 'image/svg+xml' }],
    apple: [{ url: '/apple-icon', sizes: '180x180', type: 'image/png' }],
  },
  openGraph: {
    type: 'website',
    siteName: 'Treefrog',
    title: APP_TITLE,
    description: APP_DESCRIPTION,
    url: '/',
  },
  twitter: {
    card: 'summary_large_image',
    title: APP_TITLE,
    description: APP_DESCRIPTION,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`dark ${spaceGrotesk.variable} ${inter.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-bg font-sans text-fg antialiased selection:bg-accent/25 selection:text-fg">
        <WalletProviders>
          <AppProviders>{children}</AppProviders>
        </WalletProviders>
      </body>
    </html>
  );
}
