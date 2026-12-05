'use client';

import {
  type FormEvent,
  useEffect,
  useState,
  useSyncExternalStore,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useWallet } from '@solana/wallet-adapter-react';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import {
  AlertTriangle,
  ArrowRight,
  Coins,
  Flame,
  FlaskConical,
  History,
  Radar,
  Scissors,
  Search,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { formatUsd } from '@/components/WowHeroCards';
import { TreefrogLogo } from '@/components/ui/TreefrogLogo';
import {
  type RecentWalletEntry,
  clearRecentWallets,
  formatCompactUsd,
  loadRecentWallets,
} from '@/lib/trace-utils';
import {
  DEMO_WALLET_PRESETS,
  type DiscoveredSolanaPool,
  type DiscoveryPoolKind,
  type DiscoveryPoolsResponse,
  type PortfolioDataSource,
} from '@/lib/types';
import {
  DEFAULT_TOKEN_POSITION_USD,
  TOKEN_POSITION_PRESETS,
  buildTokenPath,
  buildWalletPath,
  isValidSolanaAddress,
} from '@/lib/wallet-url';

const emptySubscribe = () => () => {};

function truncateAddress(address: string): string {
  const trimmed = address.trim();
  if (trimmed.length <= 10) return trimmed;
  return `${trimmed.slice(0, 4)}…${trimmed.slice(-4)}`;
}

export function LandingClient({
  invalidWalletParam,
}: {
  invalidWalletParam?: string;
}) {
  const router = useRouter();
  const { publicKey, connected, connecting } = useWallet();
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const [scanMode, setScanMode] = useState<'wallet' | 'token'>('wallet');
  const [walletInput, setWalletInput] = useState('');
  const [mintInput, setMintInput] = useState('');
  const [positionUsd, setPositionUsd] = useState<number>(
    DEFAULT_TOKEN_POSITION_USD,
  );
  const [inputHint, setInputHint] = useState<string | null>(null);
  const [isNavigating, setIsNavigating] = useState(false);
  const [recentWallets, setRecentWallets] = useState<RecentWalletEntry[]>([]);

  const [discoveryKind, setDiscoveryKind] =
    useState<DiscoveryPoolKind>('trending');
  const [discoveredPools, setDiscoveredPools] = useState<
    DiscoveredSolanaPool[]
  >([]);
  const [discoveryDataSource, setDiscoveryDataSource] =
    useState<PortfolioDataSource | null>(null);
  const [isLoadingDiscovery, setIsLoadingDiscovery] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRecentWallets(loadRecentWallets());
  }, []);

  useEffect(() => {
    if (typeof fetch !== 'function') {
      return;
    }
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsLoadingDiscovery(true);

    fetch(`/api/tokens/discovery?kind=${discoveryKind}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as DiscoveryPoolsResponse;
      })
      .then((data) => {
        if (controller.signal.aborted || !data?.pools) return;
        setDiscoveredPools(data.pools);
        setDiscoveryDataSource(data.dataSource ?? null);
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingDiscovery(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [discoveryKind]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (scanMode === 'token') {
      const trimmedMint = mintInput.trim();
      if (!trimmedMint) {
        setInputHint(
          'Enter or paste a Solana token mint address, or pick a CoinGecko pool below.',
        );
        return;
      }
      if (!isValidSolanaAddress(trimmedMint)) {
        setInputHint(
          'Invalid Solana token mint address. Paste a valid Base58 mint.',
        );
        return;
      }
      setInputHint(null);
      setIsNavigating(true);
      router.push(buildTokenPath(trimmedMint, positionUsd));
      return;
    }

    const trimmed = walletInput.trim();
    if (!trimmed) {
      setInputHint(
        'Enter or paste a Solana wallet address, or select a demo wallet below.',
      );
      return;
    }
    if (!isValidSolanaAddress(trimmed)) {
      setInputHint(
        'Invalid Solana wallet address. Paste a valid Base58 public key.',
      );
      return;
    }
    setInputHint(null);
    setIsNavigating(true);
    router.push(buildWalletPath(trimmed));
  };

  const handleScanConnected = () => {
    if (!publicKey) return;
    setInputHint(null);
    setIsNavigating(true);
    router.push(buildWalletPath(publicKey.toBase58()));
  };

  return (
    <main className="treefrog-canopy-bg flex min-h-screen w-full flex-col overflow-x-clip bg-bg text-fg">
      {/* Slim Sticky Header */}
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

          <div className="flex items-center gap-2">
            {mounted && connected && publicKey ? (
              <button
                type="button"
                onClick={handleScanConnected}
                disabled={isNavigating}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/10 px-2.5 text-xs font-semibold text-accent transition hover:bg-accent/20 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                Scan Connected
              </button>
            ) : null}

            <div className="shrink-0" data-testid="connect-wallet-slot">
              {mounted ? (
                <WalletMultiButton>
                  {!connected && !connecting ? 'Connect Wallet' : undefined}
                </WalletMultiButton>
              ) : (
                <button
                  type="button"
                  disabled
                  className="inline-flex h-9 items-center justify-center rounded-lg border border-border bg-surface-2 px-3.5 text-xs font-semibold text-fg opacity-90"
                >
                  Connect Wallet
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        {/* Invalid URL Warning Banner */}
        {invalidWalletParam ? (
          <div
            role="alert"
            data-testid="invalid-wallet-banner"
            className="flex items-start gap-2.5 rounded-xl border border-warn/45 bg-warn/10 px-4 py-3 text-xs text-fg"
          >
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-warn"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold text-warn">
                Invalid wallet parameter in URL
              </p>
              <p className="mt-0.5 text-fg-muted">
                <span className="font-mono text-fg">{invalidWalletParam}</span>{' '}
                is not a valid Base58 Solana public key. Paste a wallet address
                below or choose a demo preset.
              </p>
            </div>
          </div>
        ) : null}

        {/* Hero Scanner Card */}
        <section
          aria-label="Solana Exit Value Scanner"
          className="treefrog-hero-glow rounded-xl border border-border bg-surface p-6 sm:p-8"
        >
          <div className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-accent">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            Non-Custodial Solana Exit Terminal
          </div>

          <h1 className="mt-3 font-display text-2xl font-bold tracking-tight text-fg sm:text-4xl">
            Solana Real Exit Value &amp; Drain Radar
          </h1>

          <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-fg-muted sm:text-base">
            Measure true executable proceeds with live Jupiter Swap V2 quotes vs.
            spot paper value, inspect drained liquidity pools with Drain Radar,
            and split large exits cleanly.
          </p>

          {/* Mode Switcher: Wallet Scan vs Token Mode */}
          <div
            role="tablist"
            aria-label="Scan mode"
            className="mt-5 inline-flex rounded-lg border border-border bg-bg p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={scanMode === 'wallet'}
              data-testid="mode-tab-wallet"
              onClick={() => {
                setScanMode('wallet');
                setInputHint(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                scanMode === 'wallet'
                  ? 'bg-accent text-accent-fg shadow-xs'
                  : 'text-fg-muted hover:text-fg'
              }`}
            >
              <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
              Wallet Scan
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={scanMode === 'token'}
              data-testid="mode-tab-token"
              onClick={() => {
                setScanMode('token');
                setInputHint(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                scanMode === 'token'
                  ? 'bg-accent text-accent-fg shadow-xs'
                  : 'text-fg-muted hover:text-fg'
              }`}
            >
              <Coins className="h-3.5 w-3.5" aria-hidden="true" />
              Token Mode (No Wallet)
            </button>
          </div>

          <form
            onSubmit={handleSubmit}
            className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center"
          >
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-fg-subtle"
                aria-hidden="true"
              />
              {scanMode === 'wallet' ? (
                <input
                  type="text"
                  value={walletInput}
                  onChange={(e) => {
                    setInputHint(null);
                    setWalletInput(e.target.value);
                  }}
                  aria-label="Solana wallet address"
                  placeholder="Paste any Solana wallet address (read-only)..."
                  className="h-11 w-full rounded-lg border border-border bg-bg pr-3.5 pl-10 font-mono text-xs text-fg placeholder-fg-subtle transition focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 sm:text-sm"
                />
              ) : (
                <input
                  type="text"
                  value={mintInput}
                  onChange={(e) => {
                    setInputHint(null);
                    setMintInput(e.target.value);
                  }}
                  aria-label="Solana token mint address"
                  placeholder="Paste any Solana token mint address (no wallet needed)..."
                  className="h-11 w-full rounded-lg border border-border bg-bg pr-3.5 pl-10 font-mono text-xs text-fg placeholder-fg-subtle transition focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 sm:text-sm"
                />
              )}
            </div>
            <button
              type="submit"
              disabled={isNavigating}
              className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-accent px-5 text-sm font-semibold text-accent-fg transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isNavigating
                ? 'Opening...'
                : scanMode === 'token'
                  ? 'Simulate Token Exit'
                  : 'Scan Exit Value'}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>

          {scanMode === 'token' ? (
            <div
              data-testid="landing-token-size-presets"
              className="mt-3 flex flex-wrap items-center gap-2 text-xs"
            >
              <span className="text-fg-muted">Simulated position:</span>
              {TOKEN_POSITION_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setPositionUsd(preset)}
                  className={`num rounded-md border px-2.5 py-1 font-semibold transition ${
                    positionUsd === preset
                      ? 'border-accent bg-accent/15 text-accent'
                      : 'border-border bg-bg text-fg-muted hover:border-fg-subtle hover:text-fg'
                  }`}
                >
                  {formatUsd(preset)}
                </button>
              ))}
            </div>
          ) : null}

          {inputHint ? (
            <p className="mt-2.5 text-xs text-warn" role="alert">
              {inputHint}
            </p>
          ) : null}
        </section>

        {/* Live CoinGecko Long-Tail Pool Discovery */}
        {discoveredPools.length > 0 || isLoadingDiscovery ? (
          <section
            aria-label="Live CoinGecko Pool Discovery"
            data-testid="landing-trending-tokens"
            className="space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="inline-flex items-center gap-1.5 font-display text-sm font-semibold uppercase tracking-wider text-fg-muted">
                  <Flame className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  Instant Token Exit Simulator
                </h2>
                <span className="rounded border border-border bg-surface-2 px-1.5 py-0.5 text-[10px] font-medium text-fg-muted">
                  Powered by CoinGecko Onchain
                </span>
                {discoveryDataSource === 'demo_fallback' ? (
                  <span
                    data-testid="discovery-demo-badge"
                    className="inline-flex items-center gap-1 rounded border border-warn/45 bg-warn/10 px-1.5 py-0.5 text-[10px] font-semibold text-warn"
                  >
                    <FlaskConical className="h-2.5 w-2.5" aria-hidden="true" />
                    Simulated Demo
                  </span>
                ) : null}
                {isLoadingDiscovery && discoveredPools.length > 0 ? (
                  <span
                    data-testid="discovery-updating-indicator"
                    role="status"
                    className="animate-pulse rounded border border-accent/35 bg-accent/10 px-1.5 py-0.5 text-[10px] font-medium text-accent"
                  >
                    Updating pools...
                  </span>
                ) : null}
              </div>

              <div className="inline-flex rounded-lg border border-border bg-surface p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setDiscoveryKind('trending')}
                  className={`rounded-md px-2.5 py-1 font-semibold transition ${
                    discoveryKind === 'trending'
                      ? 'bg-accent/15 text-accent'
                      : 'text-fg-muted hover:text-fg'
                  }`}
                >
                  Trending Pools
                </button>
                <button
                  type="button"
                  onClick={() => setDiscoveryKind('new')}
                  className={`rounded-md px-2.5 py-1 font-semibold transition ${
                    discoveryKind === 'new'
                      ? 'bg-accent/15 text-accent'
                      : 'text-fg-muted hover:text-fg'
                  }`}
                >
                  New Pools
                </button>
              </div>
            </div>

            {isLoadingDiscovery && discoveredPools.length === 0 ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="h-24 animate-pulse rounded-xl border border-border bg-surface p-4"
                  />
                ))}
              </div>
            ) : (
              <div
                data-testid="discovery-pools-grid"
                aria-busy={isLoadingDiscovery}
                className={`grid gap-3 transition-opacity duration-150 sm:grid-cols-2 lg:grid-cols-4 ${
                  isLoadingDiscovery ? 'pointer-events-none opacity-60' : ''
                }`}
              >
                {discoveredPools.slice(0, 4).map((pool) => (
                  <Link
                    key={`${pool.poolAddress}-${pool.mint}`}
                    href={buildTokenPath(pool.mint, positionUsd)}
                    className="group flex flex-col justify-between rounded-xl border border-border bg-surface p-3.5 transition hover:border-accent/55 hover:bg-surface-2/60"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="block truncate font-display text-sm font-bold text-fg group-hover:text-accent">
                          {pool.symbol}
                        </span>
                        <span className="mt-0.5 block truncate text-[11px] text-fg-subtle">
                          {pool.dex}
                        </span>
                      </div>
                      {pool.priceChange24hPct !== undefined ? (
                        <span
                          className={`num shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            pool.priceChange24hPct >= 0
                              ? 'bg-gain/10 text-gain'
                              : 'bg-loss/10 text-loss'
                          }`}
                        >
                          {pool.priceChange24hPct >= 0 ? '+' : ''}
                          {pool.priceChange24hPct.toFixed(1)}%
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border/60 pt-2 text-[11px]">
                      <span className="num whitespace-nowrap text-fg-muted">
                        Liq: {formatCompactUsd(pool.reserveInUsd)}
                      </span>
                      <span className="shrink-0 whitespace-nowrap font-medium text-accent">
                        Simulate {formatUsd(positionUsd)} →
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        ) : null}

        {/* Demo Wallets Grid */}
        <section
          aria-label="Demo Wallets"
          data-testid="landing-demo-wallets"
          className="space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-semibold uppercase tracking-wider text-fg-muted">
              Demo Wallets
            </h2>
            <span className="text-xs text-fg-subtle">
              One-click mainnet exit reports
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {DEMO_WALLET_PRESETS.map((preset) => (
              <Link
                key={preset.id}
                href={buildWalletPath(preset.address)}
                className="group flex flex-col justify-between rounded-xl border border-border bg-surface p-4 transition hover:border-accent/55 hover:bg-surface-2/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-semibold text-fg group-hover:text-accent">
                      {preset.label}
                    </span>
                    <ArrowRight
                      className="h-4 w-4 shrink-0 text-fg-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-accent"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-fg-muted">
                    {preset.description}
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-border/60 pt-2.5">
                  <span className="font-mono text-[11px] text-fg-subtle">
                    {truncateAddress(preset.address)}
                  </span>
                  <span className="text-[11px] font-medium text-accent opacity-80 group-hover:opacity-100">
                    Open report
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* Recent Wallets Section */}
        {recentWallets.length > 0 ? (
          <section
            aria-label="Recent Wallets"
            data-testid="landing-recent-wallets"
            className="space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="inline-flex items-center gap-1.5 font-display text-sm font-semibold uppercase tracking-wider text-fg-muted">
                <History className="h-3.5 w-3.5" aria-hidden="true" />
                Recent Wallets
              </h2>
              <button
                type="button"
                onClick={() => setRecentWallets(clearRecentWallets())}
                className="text-xs text-fg-subtle underline-offset-2 transition hover:text-fg hover:underline"
              >
                Clear
              </button>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {recentWallets.map((entry) => {
                const hasValues =
                  entry.paperValueUsd !== undefined &&
                  entry.realExitValueUsd !== undefined;
                return (
                  <Link
                    key={entry.address}
                    href={buildWalletPath(entry.address)}
                    className="group flex items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3 transition hover:border-accent/55 hover:bg-surface-2/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-fg group-hover:text-accent">
                          {truncateAddress(entry.address)}
                        </span>
                        {entry.grade ? (
                          <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[10px] font-semibold text-fg">
                            {entry.grade}
                          </span>
                        ) : null}
                      </div>
                      {hasValues ? (
                        <p className="num mt-1 text-[11px] text-fg-muted">
                          {formatUsd(entry.paperValueUsd!)} →{' '}
                          <span className="text-fg">
                            {formatUsd(entry.realExitValueUsd!)}
                          </span>
                        </p>
                      ) : null}
                    </div>
                    <ArrowRight
                      className="h-3.5 w-3.5 shrink-0 text-fg-subtle group-hover:text-accent"
                      aria-hidden="true"
                    />
                  </Link>
                );
              })}
            </div>
          </section>
        ) : null}

        {/* Compact 3-Pillar Strip */}
        <section
          aria-label="Core Capabilities"
          className="grid gap-3 pt-1 sm:grid-cols-3"
        >
          <div className="rounded-xl border border-border bg-surface/80 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-fg">
              <Search className="h-4 w-4 text-accent" aria-hidden="true" />
              Real Exit Quotes (Jupiter V2)
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-fg-muted">
              Simulates 100% position liquidations against live AMM &amp; CLMM
              depth so you see true executable proceeds, not paper illusions.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface/80 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-fg">
              <Radar className="h-4 w-4 text-gain" aria-hidden="true" />
              Drain Radar (CoinGecko Onchain)
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-fg-muted">
              Flags LP removals, reserve drops, and trapped pools before you
              route into thin or rug-pulled markets.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface/80 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-fg">
              <Scissors className="h-4 w-4 text-warn" aria-hidden="true" />
              Smart Split (Non-Custodial)
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-fg-muted">
              Compares 1x, 4x, and 10x exit tranches and builds unsigned
              transactions for your wallet to inspect and sign.
            </p>
          </div>
        </section>
      </div>

      <footer className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 border-t border-border/70 px-4 py-4 text-[11px] text-fg-subtle sm:px-6 lg:px-8">
        <span className="font-medium text-fg-muted">Treefrog</span>
        <span>
          Non-custodial · Data via CoinGecko Onchain API, Jupiter Swap V2 &amp;
          Helius DAS
        </span>
      </footer>
    </main>
  );
}
