import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { JetBrains_Mono, Reggae_One, Space_Grotesk } from 'next/font/google';
import { AppProviders } from '@/components/AppProviders';
import { WalletProviders } from '@/components/WalletProviders';
import { DEFAULT_APP_URL } from '@/lib/env';
import { DEFAULT_THEME, THEME_INIT_SCRIPT } from '@/lib/theme';
import './globals.css';

const reggaeOne = Reggae_One({
  subsets: ['latin'],
  weight: '400',
  variable: '--font-reggae-one',
  display: 'swap',
});

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-space-grotesk',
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

const APP_TITLE = 'Treefrog Guard — Shinobi Pre-Trade Liquidity & Safe Strike Cap Scroll for Solana';
const APP_DESCRIPTION =
  'Unseal the liquidity scroll before you strike. Simulate chained Buy → Sell Jutsu Round-Trip Cost, calculate your Safe Strike Cap, run Chakra Drain Stress Tests, and block Genjutsu Traps non-custodially on Solana.';

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#09080c' },
    { media: '(prefers-color-scheme: light)', color: '#f6ebd4' },
  ],
  colorScheme: 'dark light',
};

export const metadata: Metadata = {
  metadataBase: resolveMetadataBase(),
  applicationName: 'Treefrog Guard',
  title: {
    default: APP_TITLE,
    template: '%s · Treefrog Guard',
  },
  description: APP_DESCRIPTION,
  manifest: '/manifest.json',
  keywords: [
    'Treefrog Guard',
    'Solana',
    'Pre-Trade Guard',
    'Round-Trip Cost',
    'Max Safe Buy',
    'LP Drain Stress Test',
    'Drain Radar',
    'Smart Split Entry',
    'Jupiter Swap',
    'DeFi',
  ],
  icons: {
    icon: [{ url: '/icon.svg', type: 'image/svg+xml' }],
    apple: [{ url: '/apple-icon', sizes: '180x180', type: 'image/png' }],
  },
  openGraph: {
    type: 'website',
    siteName: 'Treefrog Guard',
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
      data-theme={DEFAULT_THEME}
      suppressHydrationWarning
      className={`dark ${reggaeOne.variable} ${spaceGrotesk.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-bg font-sans text-fg antialiased selection:bg-accent/25 selection:text-fg">
        <WalletProviders>
          <AppProviders>{children}</AppProviders>
        </WalletProviders>
      </body>
    </html>
  );
}
