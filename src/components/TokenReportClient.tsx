'use client';

import {
  type CSSProperties,
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { useWallet } from '@solana/wallet-adapter-react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Calculator,
  Check,
  Clock,
  FlaskConical,
  Link2,
  Radar,
  RefreshCw,
  ScrollText,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Split,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { Address } from '@/components/ui/Address';
import {
  CalcWalkthroughSheet,
  type CalcWalkthroughVariant,
} from '@/components/ui/CalcWalkthroughSheet';
import { CountUp } from '@/components/ui/CountUp';
import {
  LiquidityEventTimeline,
  OhlcvSparkline,
} from '@/components/ui/DrainRadarCharts';
import { RoundTripCurveChart } from '@/components/ui/ExitCurveChart';
import {
  HolderDumpPressurePanel,
  type HolderDumpPressureState,
} from '@/components/ui/HolderDumpPressurePanel';
import { InfoTip } from '@/components/ui/InfoTip';
import {
  GuardScanLoader,
  ScanningProgressBar,
} from '@/components/ui/LoadingStates';
import { RiskGauge } from '@/components/ui/RiskGauge';
import { HudCorners, updateSpotlightVars } from '@/components/ui/SpotlightCard';
import { ThemeSwitcher } from '@/components/ui/ThemeSwitcher';
import { TreefrogLogo } from '@/components/ui/TreefrogLogo';
import { useToast } from '@/components/ui/Toaster';
import { LpDrainStressTester } from '@/components/ui/WhatIfExitSlider';
import {
  type DrawerMode,
  SmartSplitDrawer,
} from '@/components/SmartSplitDrawer';
import {
  BRAND_NAME,
  GUARD_TERMS,
  TRAP_VERDICT_LABELS,
  TRAP_VERDICT_NAMES,
  WALKTHROUGH_COPY,
} from '@/lib/copy';
import type {
  RiskFocusKey,
  RoundTripFocusKey,
  WalkthroughFocusKey,
} from '@/lib/calc-walkthrough';
import { buildBlinkPagePath } from '@/lib/solana-actions';
import { applyDumpPressureEscalation } from '@/lib/exit-math';
import {
  formatCompactUsd,
  formatDetectionMethodLabel,
  formatRelativeTime,
  formatSpotPrice,
  formatTokenAmount,
  formatUsd,
} from '@/lib/trace-utils';
import {
  GUARD_BUY_SIZE_PRESETS,
  type ApiErrorResponse,
  type DumpCohortId,
  type DumpPressureResponse,
  type TokenGuardReportResponse,
  type TrapVerdict,
} from '@/lib/types';
import { buildTokenPath, isValidSolanaAddress } from '@/lib/wallet-url';

const emptySubscribe = () => () => {};

const WALKTHROUGH_TILE_CLASS =
  'manga-panel manga-halftone hud-spotlight-card group relative flex min-w-0 cursor-pointer flex-col justify-between rounded-xl border-2 border-border bg-bg/92 p-3.5 transition hover:-translate-y-0.5 hover:border-accent focus-within:border-accent';

/**
 * Stretched invisible button covering the whole KPI tile, so the tile opens the
 * walkthrough while the InfoTip (raised above it) stays independently usable.
 */
function WalkthroughTileTrigger({
  focusKey,
  label,
  onOpen,
}: {
  focusKey: RoundTripFocusKey;
  label: string;
  onOpen: (focus: RoundTripFocusKey) => void;
}) {
  return (
    <button
      type="button"
      data-testid={`walkthrough-trigger-${focusKey}`}
      aria-label={`${WALKTHROUGH_COPY.SEE_HOW}: how we got ${label}`}
      onClick={() => onOpen(focusKey)}
      className="absolute inset-0 z-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
    />
  );
}

function TileHeaderActions({ children }: { children: ReactNode }) {
  return (
    <span className="flex items-center gap-1">
      <span
        aria-hidden="true"
        className="pointer-events-none inline-flex items-center gap-0.5 text-[10px] font-semibold text-accent-text opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100"
      >
        {WALKTHROUGH_COPY.SEE_HOW}
        <ArrowRight className="h-2.5 w-2.5" />
      </span>
      <span className="relative z-10">{children}</span>
    </span>
  );
}

function HeadbandSectionDivider({
  kanji,
  title,
  subtitle,
}: {
  kanji: string;
  title: string;
  subtitle?: string;
}) {
  return (
    <div className="headband-plate flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-border px-4 py-2">
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className="hanko-stamp inline-flex h-7 w-7 items-center justify-center rounded-md border border-accent/65 bg-accent/15 font-display text-xs font-bold text-accent-text"
        >
          {kanji}
        </span>
        <span className="font-display text-xs font-bold uppercase tracking-wider text-fg sm:text-sm">
          {title}
        </span>
      </div>
      {subtitle ? (
        <span className="font-sans text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
          {subtitle}
        </span>
      ) : null}
    </div>
  );
}

function getVerdictKanji(verdict: TrapVerdict): string {
  switch (verdict) {
    case 'SAFE':
      return '忍';
    case 'CAUTION':
      return '警';
    case 'HIGH_RISK':
      return '危';
    case 'TRAP_UNSELLABLE':
      return '封';
  }
}

function getVerdictBannerStyle(verdict: TrapVerdict): {
  border: string;
  badge: string;
  text: string;
} {
  switch (verdict) {
    case 'SAFE':
      return {
        border: 'border-gain/55 bg-gain/10',
        badge: 'hanko-stamp shinobi-seal-badge border-gain/70 bg-gain/15 text-gain',
        text: 'text-gain',
      };
    case 'CAUTION':
      return {
        border: 'border-warn/60 bg-warn/10',
        badge: 'hanko-stamp shinobi-seal-badge border-warn/70 bg-warn/15 text-warn',
        text: 'text-warn',
      };
    case 'HIGH_RISK':
      return {
        border: 'explosive-tag border-loss/65 bg-loss/12',
        badge:
          'hanko-stamp explosive-tag shinobi-seal-badge border-loss/75 bg-loss/18 text-loss',
        text: 'text-loss',
      };
    case 'TRAP_UNSELLABLE':
      return {
        border: 'explosive-tag border-loss/80 bg-loss/16',
        badge:
          'hanko-stamp explosive-tag shinobi-seal-badge border-loss/85 bg-loss/22 text-loss',
        text: 'text-loss',
      };
  }
}

export interface TokenReportClientProps {
  mint: string;
  initialPositionUsd: number;
  dumpRetryDelayMs?: number;
}

export function TokenReportClient({
  mint,
  initialPositionUsd,
  dumpRetryDelayMs = 2000,
}: TokenReportClientProps) {
  const router = useRouter();
  const { publicKey, connected, connecting } = useWallet();
  const prefersReducedMotion = useReducedMotion();
  const isInstantMotion =
    Boolean(prefersReducedMotion) || process.env.NODE_ENV === 'test';
  const { toast } = useToast();
  const toastRef = useRef(toast);
  useEffect(() => {
    toastRef.current = toast;
  }, [toast]);

  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const [buyUsd, setBuyUsd] = useState<number>(initialPositionUsd);
  const [customBuyInput, setCustomBuyInput] = useState<string>('');
  const [mintInput, setMintInput] = useState<string>(mint);
  const [mintHint, setMintHint] = useState<string | null>(null);
  const [report, setReport] = useState<TokenGuardReportResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [drawerMode, setDrawerMode] = useState<DrawerMode | null>(null);
  const [dumpPressureState, setDumpPressureState] =
    useState<HolderDumpPressureState>({ status: 'loading' });
  const [dumpRefreshState, setDumpRefreshState] = useState<{
    nonce: number;
    force: boolean;
  }>({ nonce: 0, force: false });
  const [walkthrough, setWalkthrough] = useState<{
    variant: CalcWalkthroughVariant;
    focus?: WalkthroughFocusKey;
    dumpCohortId?: DumpCohortId;
  } | null>(null);
  const openRiskWalkthrough = useCallback(
    (focus: RiskFocusKey) => setWalkthrough({ variant: 'risk-score', focus }),
    [],
  );
  const openRoundTripWalkthrough = useCallback(
    (focus: RoundTripFocusKey) =>
      setWalkthrough({ variant: 'round-trip', focus }),
    [],
  );
  const openDumpPressureWalkthrough = useCallback(
    (cohortId: DumpCohortId) =>
      setWalkthrough({ variant: 'dump-pressure', dumpCohortId: cohortId }),
    [],
  );

  const activeWalletAddress =
    connected && publicKey ? publicKey.toBase58() : undefined;

  const fetchGuardReport = useCallback(
    async (
      targetMint: string,
      targetBuyUsd: number,
      walletAddress?: string,
      forceRefresh = false,
      signal?: AbortSignal,
    ) => {
      setIsLoading(true);
      setError(null);

      try {
        const response = await fetch('/api/guard/report', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal,
          body: JSON.stringify({
            mint: targetMint,
            buyUsd: targetBuyUsd,
            ...(walletAddress ? { walletAddress } : {}),
            ...(forceRefresh ? { forceRefresh: true } : {}),
          }),
        });

        const payload = (await response.json()) as
          | TokenGuardReportResponse
          | ApiErrorResponse;

        if (!response.ok || 'error' in payload) {
          throw new Error(
            'error' in payload
              ? payload.error
              : `Guard check failed (HTTP ${response.status}).`,
          );
        }

        setReport(payload);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to run Pre-Trade Guard check for this token.';
        setError(message);
        toastRef.current({
          variant: 'error',
          title: 'Pre-Trade Guard check failed',
          description: message,
        });
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchGuardReport(
      mint,
      buyUsd,
      activeWalletAddress,
      false,
      controller.signal,
    );
    return () => controller.abort();
  }, [mint, buyUsd, activeWalletAddress, fetchGuardReport]);

  useEffect(() => {
    if (!report) {
      return;
    }
    const controller = new AbortController();
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const runFetch = async (attempt: number) => {
      if (controller.signal.aborted) return;
      if (attempt === 0) {
        setDumpPressureState({ status: 'loading' });
      }
      try {
        const refreshParam = dumpRefreshState.force ? '&refresh=1' : '';
        const response = await fetch(
          `/api/guard/dump-pressure?mint=${encodeURIComponent(report.mint)}&size=${encodeURIComponent(String(report.buyUsd))}${refreshParam}`,
          { signal: controller.signal },
        );
        const payload = (await response.json().catch(() => null)) as
          | (DumpPressureResponse & Partial<ApiErrorResponse>)
          | null;

        if (
          response.ok &&
          payload &&
          typeof payload.available === 'boolean' &&
          Array.isArray(payload.scenarios)
        ) {
          if (
            !payload.available &&
            payload.unavailableReason === 'UPSTREAM_ERROR' &&
            attempt === 0
          ) {
            retryTimer = setTimeout(() => {
              void runFetch(1);
            }, dumpRetryDelayMs);
            return;
          }
          if (!controller.signal.aborted) {
            setDumpPressureState({ status: 'ready', data: payload });
          }
          return;
        }

        const errorMsg =
          payload && typeof payload.error === 'string'
            ? payload.error
            : `Dump pressure scan failed (HTTP ${response.status}).`;

        if (attempt === 0 && response.status >= 500) {
          retryTimer = setTimeout(() => {
            void runFetch(1);
          }, dumpRetryDelayMs);
          return;
        }
        if (!controller.signal.aborted) {
          setDumpPressureState({ status: 'error', message: errorMsg });
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        if (attempt === 0) {
          retryTimer = setTimeout(() => {
            void runFetch(1);
          }, dumpRetryDelayMs);
          return;
        }
        if (!controller.signal.aborted) {
          setDumpPressureState({
            status: 'error',
            message:
              err instanceof Error
                ? err.message
                : 'Holder data is temporarily unavailable.',
          });
        }
      }
    };

    void runFetch(0);

    return () => {
      controller.abort();
      if (retryTimer !== undefined) {
        clearTimeout(retryTimer);
      }
    };
  }, [report, dumpRefreshState, dumpRetryDelayMs]);

  const handleSelectBuySize = (nextUsd: number) => {
    setCustomBuyInput('');
    setBuyUsd(nextUsd);
    router.replace(buildTokenPath(mint, nextUsd), { scroll: false });
  };

  const handleApplyCustomBuy = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = Number(customBuyInput.trim());
    if (!Number.isFinite(parsed) || parsed < 10 || parsed > 1_000_000) {
      toast({
        variant: 'warn',
        title: 'Invalid strike size',
        description: 'Enter a target buy size between $10 and $1,000,000.',
      });
      return;
    }
    const rounded = Math.round(parsed);
    setBuyUsd(rounded);
    router.replace(buildTokenPath(mint, rounded), { scroll: false });
  };

  const handleJumpMint = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = mintInput.trim();
    if (!isValidSolanaAddress(trimmed)) {
      setMintHint('Paste a valid Base58 Solana token mint address.');
      return;
    }
    setMintHint(null);
    router.push(buildTokenPath(trimmed, buyUsd));
  };

  const dumpPressureData =
    dumpPressureState.status === 'ready' ? dumpPressureState.data : null;

  const effectiveVerdict = useMemo(
    () =>
      report
        ? applyDumpPressureEscalation({
            verdict: report.verdict,
            reasons: report.verdictReasons,
            dumpPressure: dumpPressureData,
          })
        : null,
    [report, dumpPressureData],
  );

  const displayedVerdict = effectiveVerdict?.verdict ?? report?.verdict;
  const displayedReasons =
    effectiveVerdict?.reasons ?? report?.verdictReasons ?? [];

  const sharePath = buildTokenPath(mint, buyUsd);
  const origin =
    mounted && typeof window !== 'undefined' ? window.location.origin : '';
  const fullShareUrl = `${origin}${sharePath}`;
  const blinkPath = buildBlinkPagePath(mint, buyUsd);
  const shareTweetText =
    report && displayedVerdict
      ? `${BRAND_NAME} Shinobi Threat Scroll on $${report.token.symbol} (${formatUsd(report.buyUsd)} strike): ${report.quote.roundTripLossPct.toFixed(1)}% ${GUARD_TERMS.ROUND_TRIP_COST} · ${GUARD_TERMS.MAX_SAFE_BUY} ${formatUsd(report.maxSafeBuy.at5Pct.maxBuyUsd)} · Seal: ${TRAP_VERDICT_LABELS[displayedVerdict]}`
      : `${BRAND_NAME} pre-trade liquidity scroll`;
  const xShareHref = `https://x.com/intent/tweet?text=${encodeURIComponent(shareTweetText)}&url=${encodeURIComponent(fullShareUrl)}`;

  const handleCopyShareLink = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(fullShareUrl);
      }
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
      toast({
        variant: 'success',
        title: 'Threat Scroll link copied',
        description: 'Shareable Pre-Trade Guard URL copied to clipboard.',
      });
    } catch {
      toast({
        variant: 'error',
        title: 'Could not copy link',
        description: 'Clipboard permission denied.',
      });
    }
  };

  const isTrapped =
    displayedVerdict === 'TRAP_UNSELLABLE' || Boolean(report?.quote.trapped);
  const isDangerVerdict =
    displayedVerdict === 'HIGH_RISK' || displayedVerdict === 'TRAP_UNSELLABLE';
  const isRefetching = isLoading && Boolean(report);
  const verdictStyle = displayedVerdict
    ? getVerdictBannerStyle(displayedVerdict)
    : getVerdictBannerStyle('SAFE');
  const verdictKanji = displayedVerdict
    ? getVerdictKanji(displayedVerdict)
    : '忍';

  return (
    <div
      data-verdict={displayedVerdict}
      className="hud-verdict-bg flex min-h-screen w-full flex-col overflow-x-clip bg-bg text-fg"
    >
      {/* Verdict-Reactive Chakra Atmosphere & Tactile Grain */}
      <div
        aria-hidden="true"
        style={
          {
            '--hud-orb-primary': 'var(--verdict-rgb)',
            '--hud-orb-secondary': 'var(--hud-accent-rgb)',
          } as CSSProperties
        }
        className="hud-aurora-layer"
      >
        <div className="hud-aurora-orb-1" />
        <div className="hud-aurora-orb-2" />
        <div className="hud-noise-overlay" />
      </div>

      {/* Metallic Headband Top Navigation Bar */}
      <header className="headband-plate sticky top-0 z-40 w-full border-b-2 border-border bg-bg/92 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 sm:gap-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <Link
              href="/"
              aria-label="Back to Discovery"
              title="Back to Mission Board"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-2 border-border bg-surface text-fg-muted transition hover:border-accent hover:bg-surface-2 hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </Link>
            <span
              aria-hidden="true"
              className="hidden h-5 w-px shrink-0 bg-border sm:block"
            />
            <Link
              href="/"
              className="group flex min-w-0 items-center gap-2.5 rounded-xl py-0.5 pr-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              <div className="manga-panel flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-2 border-accent/60 bg-accent/15 transition group-hover:border-accent group-hover:bg-accent/25">
                <TreefrogLogo
                  variant="gamakichi"
                  className="h-6 w-6"
                  animate={isInstantMotion ? 'none' : 'idle'}
                />
              </div>
              <span className="truncate font-display text-base font-bold tracking-normal text-fg transition group-hover:text-accent-text">
                {BRAND_NAME}
              </span>
            </Link>
          </div>

          <form
            onSubmit={handleJumpMint}
            className="order-3 w-full min-w-0 md:order-2 md:min-w-[240px] md:max-w-md md:flex-1 lg:max-w-lg"
          >
            <div className="group flex h-9 w-full items-center gap-1.5 rounded-xl border-2 border-border bg-surface pl-3 pr-1 transition hover:border-fg-subtle focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/25">
              <Search
                className="h-3.5 w-3.5 shrink-0 text-fg-subtle transition group-focus-within:text-accent-text"
                aria-hidden="true"
              />
              <input
                type="text"
                value={mintInput}
                onChange={(e) => {
                  setMintHint(null);
                  setMintInput(e.target.value);
                }}
                aria-label="Inspect another Solana token mint"
                placeholder="Paste Solana token mint..."
                className="h-full min-w-0 flex-1 bg-transparent font-mono text-xs text-fg placeholder-fg-subtle focus:outline-none"
              />
              {mintInput ? (
                <button
                  type="button"
                  onClick={() => {
                    setMintHint(null);
                    setMintInput('');
                  }}
                  aria-label="Clear mint input"
                  title="Clear"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-fg-subtle transition hover:bg-surface-2 hover:text-fg"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
              <button
                type="submit"
                aria-label="Check token mint"
                title="Unseal mint scroll"
                className="kunai-cta-btn inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-fg transition hover:brightness-110 active:scale-95"
              >
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </form>

          <div className="order-2 flex shrink-0 items-center gap-2 md:order-3">
            <ThemeSwitcher />
            <div
              className="shrink-0"
              data-testid="connect-wallet-slot"
              title={!connected && !connecting ? 'Connect Wallet' : undefined}
            >
              {mounted ? (
                <WalletMultiButton
                  className={
                    !connected && !connecting
                      ? 'wallet-adapter-icon-only'
                      : undefined
                  }
                >
                  {!connected && !connecting ? (
                    <>
                      <Wallet className="h-4 w-4" aria-hidden="true" />
                      <span className="sr-only">Connect Wallet</span>
                    </>
                  ) : undefined}
                </WalletMultiButton>
              ) : (
                <button
                  type="button"
                  disabled
                  aria-label="Connect Wallet"
                  title="Connect Wallet"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border-2 border-border bg-surface-2 text-fg-muted opacity-90"
                >
                  <Wallet className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
        {mintHint ? (
          <div className="mx-auto max-w-6xl px-4 pb-2 text-xs font-semibold text-warn sm:px-6 lg:px-8">
            {mintHint}
          </div>
        ) : null}
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 py-5 sm:px-6 lg:px-8">
        {/* Strike Size Control Bar */}
        <section
          aria-label="Target Buy Size Controls"
          className="shinobi-scroll-card relative flex flex-col gap-3 overflow-hidden rounded-xl border-2 border-border bg-surface px-4 py-3 lg:flex-row lg:items-center lg:justify-between"
        >
          <ScanningProgressBar
            active={isRefetching}
            label="Recalculating Shinobi Threat Scroll"
            className="absolute inset-x-0 top-0 rounded-none"
          />
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <span className="font-sans text-[10px] font-bold uppercase tracking-wider text-fg-subtle sm:text-[11px]">
              Strike Size:
            </span>
            {GUARD_BUY_SIZE_PRESETS.map((preset) => {
              const isSelected = buyUsd === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  data-testid={`report-size-${preset}`}
                  aria-pressed={isSelected}
                  onClick={() => handleSelectBuySize(preset)}
                  className={`num relative inline-flex h-8 items-center justify-center rounded-md border-2 px-2 font-mono text-xs font-bold transition sm:px-2.5 ${
                    isSelected
                      ? 'border-accent text-accent-text'
                      : 'border-border bg-bg text-fg-muted hover:border-fg-subtle hover:text-fg'
                  }`}
                >
                  {isSelected ? (
                    isInstantMotion ? (
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 rounded-[4px] bg-accent/18"
                      />
                    ) : (
                      <motion.span
                        layoutId="report-buy-pill"
                        aria-hidden="true"
                        transition={{
                          type: 'spring',
                          stiffness: 450,
                          damping: 34,
                        }}
                        className="absolute inset-0 rounded-[4px] bg-accent/18"
                      />
                    )
                  ) : null}
                  <span className="relative z-10">{formatUsd(preset)}</span>
                </button>
              );
            })}

            <form
              onSubmit={handleApplyCustomBuy}
              className="flex items-center gap-1.5"
            >
              <div className="relative flex items-center">
                <span className="pointer-events-none absolute left-2.5 font-mono text-xs font-bold text-fg-subtle">
                  $
                </span>
                <input
                  type="number"
                  min={10}
                  max={1_000_000}
                  value={customBuyInput}
                  onChange={(e) => setCustomBuyInput(e.target.value)}
                  aria-label="Custom buy size USD"
                  placeholder={String(buyUsd)}
                  className="num h-8 w-24 rounded-md border-2 border-border bg-bg pr-2.5 pl-6 font-mono text-xs text-fg placeholder-fg-subtle focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                />
              </div>
              <button
                type="submit"
                className="inline-flex h-8 items-center justify-center rounded-md border-2 border-border bg-surface-2 px-2.5 font-display text-[11px] font-bold text-fg transition hover:border-accent hover:text-accent-text"
              >
                Set
              </button>
            </form>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 border-t-2 border-border/60 pt-2.5 lg:shrink-0 lg:border-t-0 lg:pt-0">
            <button
              type="button"
              onClick={() => void handleCopyShareLink()}
              aria-label="Copy share link"
              title="Copy share link"
              className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md border-2 border-border bg-bg px-2.5 text-[11px] font-semibold text-fg-muted transition hover:border-accent hover:text-accent-text sm:text-xs"
            >
              {copiedLink ? (
                <Check className="h-3.5 w-3.5 text-gain" aria-hidden="true" />
              ) : (
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{copiedLink ? 'Copied' : 'Share'}</span>
            </button>

            <a
              href={xShareHref}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Share Pre-Trade Report on X"
              className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md border-2 border-border bg-bg px-2.5 text-[11px] font-semibold text-fg-muted transition hover:border-accent hover:text-accent-text sm:text-xs"
            >
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Post on X</span>
            </a>

            <Link
              href={blinkPath}
              data-testid="open-safe-entry-blink"
              className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md border-2 border-accent/65 bg-accent/15 px-2.5 font-display text-[11px] font-bold text-accent-text transition hover:bg-accent/25 sm:text-xs"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Summoning Blink</span>
            </Link>

            <button
              type="button"
              disabled={isLoading}
              onClick={() => {
                void fetchGuardReport(mint, buyUsd, activeWalletAddress, true);
                setDumpRefreshState((prev) => ({
                  nonce: prev.nonce + 1,
                  force: true,
                }));
              }}
              aria-label="Refresh Pre-Trade Guard check"
              className="ml-auto inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border-2 border-border bg-bg text-fg-muted transition hover:border-accent hover:text-accent-text disabled:opacity-50 sm:ml-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>
        </section>

        {/* Loading Skeleton */}
        {isLoading && !report ? (
          <GuardScanLoader mint={mint} buyUsd={buyUsd} />
        ) : error && !report ? (
          <section
            role="alert"
            data-testid="guard-report-error"
            className="manga-panel explosive-tag flex flex-col items-center gap-3 rounded-xl border-2 border-loss/65 bg-loss/10 p-8 text-center"
          >
            <AlertCircle className="h-7 w-7 text-loss" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-fg">
              Unable to unseal Shinobi Threat Scroll
            </h2>
            <p className="max-w-md text-xs text-fg-muted">{error}</p>
            <button
              type="button"
              onClick={() =>
                void fetchGuardReport(mint, buyUsd, activeWalletAddress, true)
              }
              className="kunai-cta-btn inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 font-display text-xs font-bold text-accent-fg"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry Summon Audit
            </button>
          </section>
        ) : report ? (
          <>
            {/* Active LP Drain Explosive-Tag Alert Banner */}
            {report.primaryPool?.isDrained ? (
              <div
                role="alert"
                data-testid="active-lp-drain-banner"
                className="manga-panel explosive-tag flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-loss/75 bg-loss/14 px-4 py-3 text-xs text-loss"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    className="mt-0.5 h-5 w-5 shrink-0"
                    aria-hidden="true"
                  />
                  <div>
                    <strong className="font-display text-sm font-bold uppercase tracking-wide">
                      {GUARD_TERMS.RECENTLY_DRAINED} — Active Chakra Drain
                      Detected
                    </strong>
                    <p className="mt-0.5 text-fg-muted">
                      CoinGecko Onchain detected{' '}
                      {report.primaryPool.recentRemoveUsd > 0
                        ? `${formatCompactUsd(report.primaryPool.recentRemoveUsd)} in recent LP withdrawals`
                        : report.primaryPool.reserveDropPct
                          ? `a ${report.primaryPool.reserveDropPct.toFixed(1)}% reserve drop`
                          : 'abnormal liquidity removal'}{' '}
                      on {report.primaryPool.dex}. Entering now carries severe
                      genjutsu trap risk.
                    </p>
                  </div>
                </div>
                <span className="hanko-stamp shinobi-seal-badge rounded-sm border border-loss/80 bg-loss/22 px-2.5 py-0.5 font-sans text-[10px] font-bold uppercase tracking-wider text-loss">
                  Chakra Drained
                </span>
              </div>
            ) : null}

            {/* Hero Card: Anime Shinobi Threat Scroll */}
            <motion.section
              aria-label="Pre-Trade Round-Trip Summary"
              data-testid="guard-hero-card"
              aria-busy={isRefetching || undefined}
              initial={isInstantMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: isInstantMotion ? 0 : 0.24,
                ease: [0.22, 1, 0.36, 1],
              }}
              style={{ '--beam-rgb': 'var(--verdict-rgb)' } as CSSProperties}
              className={`manga-panel shinobi-scroll-card manga-halftone chakra-aura-beam hud-verdict-hero hud-border-beam relative overflow-hidden rounded-xl border-2 p-5 sm:p-6 ${
                isDangerVerdict ? 'manga-speedlines' : ''
              }`}
            >
              <HudCorners tone="verdict" />
              <ScanningProgressBar
                active={isRefetching}
                label="Updating round-trip quote"
                className="absolute inset-x-0 top-0 rounded-none"
              />

              {/* Background Kanji Threat Watermark */}
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute -top-4 right-8 select-none font-display text-[6.5rem] leading-none font-bold opacity-8 ${verdictStyle.text}`}
              >
                {verdictKanji}
              </span>

              {/* Token Identity + Threat Seal Row */}
              <div className="relative z-10 flex flex-col gap-3 border-b-2 border-border/80 pb-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 rounded border border-border bg-bg/90 px-2 py-0.5 font-sans text-[10px] font-bold uppercase tracking-wider text-accent-text">
                    <ScrollText className="h-3 w-3" aria-hidden="true" />
                    <span>Shinobi Threat Scroll · {verdictKanji}</span>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
                    <h1 className="break-words font-display text-2xl font-bold tracking-normal text-fg sm:text-3xl">
                      {report.token.symbol}
                    </h1>
                    <span className="min-w-0 break-words text-sm text-fg-muted">
                      {report.token.name}
                    </span>
                    <Address
                      address={report.token.mint}
                      type="token"
                      className="shrink-0 rounded border-2 border-border bg-bg/90 px-2 py-0.5 text-xs"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-fg-muted">
                    <span>
                      Spot:{' '}
                      <strong className="num font-mono text-fg">
                        {formatSpotPrice(report.token.spotPriceUsd)}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="min-w-0 break-words">
                      Jutsu Route:{' '}
                      <strong className="font-mono text-fg">
                        {report.quote.quoteAsset} → {report.token.symbol} →{' '}
                        {report.quote.quoteAsset}
                      </strong>
                    </span>
                    {report.dataSource === 'demo_fallback' ? (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-warn/55 bg-warn/12 px-2 py-0.5 text-[10px] font-bold text-warn">
                        <FlaskConical className="h-3 w-3" aria-hidden="true" />
                        Training Scroll
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded border border-gain/50 bg-gain/12 px-2 py-0.5 text-[10px] font-bold text-gain">
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 rounded-full bg-gain"
                        />
                        Live Jupiter V2 · Mainnet
                      </span>
                    )}
                  </div>
                </div>

                {/* Hanko Verdict Stamp Slam */}
                <div className="flex shrink-0 flex-col items-start gap-1.5 sm:items-end">
                  <span
                    data-testid="trap-verdict-badge"
                    data-escalated={
                      effectiveVerdict?.escalated ? 'true' : 'false'
                    }
                    className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-sm border-2 px-3 py-1 font-display text-xs font-bold uppercase tracking-wider ${
                      isInstantMotion ? '' : 'hanko-stamp-slam'
                    } ${verdictStyle.badge}`}
                  >
                    {displayedVerdict === 'TRAP_UNSELLABLE' ? (
                      <ShieldAlert
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                    ) : displayedVerdict === 'SAFE' ? (
                      <ShieldCheck
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <AlertTriangle
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    {TRAP_VERDICT_NAMES[displayedVerdict ?? report.verdict]}
                  </span>
                  <span className="inline-flex items-center gap-1 whitespace-nowrap font-mono text-[11px] text-fg-subtle">
                    {isRefetching ? (
                      <>
                        <RefreshCw
                          className={`h-3 w-3 text-accent-text ${isInstantMotion ? '' : 'animate-spin'}`}
                          aria-hidden="true"
                        />
                        <span className="text-accent-text">Updating…</span>
                      </>
                    ) : (
                      <>
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {report.cacheHit ? 'Cached (30s)' : 'Live Quote'}
                      </>
                    )}
                  </span>
                </div>
              </div>

              {/* Bento Body: Left Chakra Threat Gauge + Verdict Reason | Right 2x2 Cel-Shaded KPI Matrix */}
              <div
                className={`relative z-10 mt-4 grid items-stretch gap-3.5 transition-opacity duration-200 lg:grid-cols-12 ${
                  isRefetching ? 'opacity-65' : 'opacity-100'
                }`}
              >
                {/* Left Telemetry Column: Risk Gauge + Verdict Reason */}
                <div className="flex min-w-0 flex-col justify-between gap-2.5 lg:col-span-4">
                  <RiskGauge
                    roundTripLossPct={report.quote.roundTripLossPct}
                    riskScore={
                      report.riskAssessment?.score ??
                      (isTrapped
                        ? 100
                        : Math.min(
                            95,
                            Math.round(report.quote.roundTripLossPct * 2),
                          ))
                    }
                    verdict={displayedVerdict ?? report.verdict}
                    isTrapped={isTrapped}
                    instant={isInstantMotion}
                    onInspectRisk={
                      report.riskAssessment
                        ? () => openRiskWalkthrough('risk-score')
                        : undefined
                    }
                  />

                  <div
                    data-testid="verdict-reason-banner"
                    className={`rounded-xl border-2 px-3.5 py-2.5 text-xs ${verdictStyle.border}`}
                  >
                    <p className="font-semibold leading-relaxed text-fg">
                      {displayedReasons[0] ?? report.verdictLabel}
                    </p>
                    {effectiveVerdict?.escalation?.reason &&
                    displayedReasons[0] !==
                      effectiveVerdict.escalation.reason ? (
                      <p
                        data-testid="verdict-dump-reason"
                        className="mt-1 text-[11px] leading-relaxed text-fg-muted"
                      >
                        {effectiveVerdict.escalation.reason}
                      </p>
                    ) : null}
                  </div>
                </div>

                {/* Right 2x2 Cel-Shaded Manga Metric Cards */}
                <div className="grid min-w-0 items-stretch gap-3 sm:grid-cols-2 lg:col-span-8">
                  <div
                    onMouseMove={updateSpotlightVars}
                    className="manga-panel manga-halftone hud-spotlight-card flex min-w-0 flex-col justify-between rounded-xl border-2 border-border bg-bg/92 p-3.5"
                  >
                    <div className="relative z-10 flex min-h-[1.25rem] items-center justify-between gap-2">
                      <span className="font-sans text-[10px] font-bold uppercase tracking-wider text-fg-subtle">
                        Target Strike Size
                      </span>
                    </div>
                    <div className="num relative z-10 my-1.5 font-mono text-2xl font-bold tracking-tight text-fg sm:text-[1.85rem]">
                      <CountUp value={report.buyUsd} format={formatUsd} />
                    </div>
                    <span className="relative z-10 text-[11px] text-fg-muted">
                      Simulated immediate entry
                    </span>
                  </div>

                  <div
                    onMouseMove={updateSpotlightVars}
                    className={WALKTHROUGH_TILE_CLASS}
                  >
                    <WalkthroughTileTrigger
                      focusKey="sell-back"
                      label="Immediate Sell-Back"
                      onOpen={openRoundTripWalkthrough}
                    />
                    <div className="relative z-10 flex min-h-[1.25rem] items-center justify-between gap-2">
                      <span className="font-sans text-[10px] font-bold uppercase tracking-wider text-fg-subtle">
                        Immediate Sell-Back
                      </span>
                      <TileHeaderActions>
                        <InfoTip term="ROUND_TRIP_COST" />
                      </TileHeaderActions>
                    </div>
                    <div
                      data-testid="round-trip-proceeds"
                      className={`num relative z-10 my-1.5 font-mono text-2xl font-bold tracking-tight sm:text-[1.85rem] ${
                        isTrapped ? 'text-loss' : 'text-fg'
                      }`}
                    >
                      {isTrapped ? (
                        '$0'
                      ) : (
                        <CountUp
                          value={report.quote.roundTripProceedsUsd}
                          format={formatUsd}
                        />
                      )}
                    </div>
                    <span className="relative z-10 text-[11px] text-fg-muted">
                      {isTrapped
                        ? 'Genjutsu trap / no viable exit route'
                        : `Returned in ${report.quote.quoteAsset}`}
                    </span>
                  </div>

                  <div
                    onMouseMove={updateSpotlightVars}
                    className={WALKTHROUGH_TILE_CLASS}
                  >
                    <WalkthroughTileTrigger
                      focusKey="round-trip-cost"
                      label={GUARD_TERMS.ROUND_TRIP_COST}
                      onOpen={openRoundTripWalkthrough}
                    />
                    <div className="relative z-10 flex min-h-[1.25rem] items-center justify-between gap-2">
                      <span className="font-sans text-[10px] font-bold uppercase tracking-wider text-fg-subtle">
                        {GUARD_TERMS.ROUND_TRIP_COST}
                      </span>
                      <TileHeaderActions>
                        <InfoTip term="ROUND_TRIP_COST" />
                      </TileHeaderActions>
                    </div>
                    <div
                      data-testid="round-trip-cost-pct"
                      className={`num relative z-10 my-1.5 font-mono text-2xl font-bold tracking-tight sm:text-[1.85rem] ${verdictStyle.text}`}
                    >
                      {isTrapped ? (
                        '100.0%'
                      ) : (
                        <CountUp
                          value={report.quote.roundTripLossPct}
                          format={(n) => `${n.toFixed(1)}%`}
                        />
                      )}
                    </div>
                    <span className="num relative z-10 text-[11px] text-fg-muted">
                      -
                      <CountUp
                        value={report.quote.roundTripLossUsd}
                        format={formatUsd}
                      />{' '}
                      instant chakra friction
                    </span>
                  </div>

                  <div
                    onMouseMove={updateSpotlightVars}
                    className={WALKTHROUGH_TILE_CLASS}
                  >
                    <WalkthroughTileTrigger
                      focusKey="entry-exit-impact"
                      label="Entry + Exit Chakra Impact"
                      onOpen={openRoundTripWalkthrough}
                    />
                    <div className="relative z-10 flex min-h-[1.25rem] items-center justify-between gap-2">
                      <span className="font-sans text-[10px] font-bold uppercase tracking-wider text-fg-subtle">
                        Entry + Exit Chakra Impact
                      </span>
                      <TileHeaderActions>
                        <InfoTip term="ENTRY_IMPACT" />
                      </TileHeaderActions>
                    </div>
                    <div
                      data-testid="entry-exit-impact"
                      className="relative z-10 mt-2 space-y-1.5 font-mono text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-fg-muted">
                          {GUARD_TERMS.ENTRY_IMPACT}
                        </span>
                        <strong className="num shrink-0 text-fg">
                          {report.quote.buyRouteAvailable
                            ? `${report.quote.entryImpactPct.toFixed(1)}%`
                            : 'No route'}
                        </strong>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-fg-muted">
                          {GUARD_TERMS.EXIT_IMPACT}
                        </span>
                        <strong
                          className={`num shrink-0 ${
                            !report.quote.sellRouteAvailable ||
                            report.quote.exitImpactPct >= 15
                              ? 'text-loss'
                              : report.quote.exitImpactPct >= 5
                                ? 'text-warn'
                                : 'text-gain'
                          }`}
                        >
                          {report.quote.sellRouteAvailable
                            ? `${report.quote.exitImpactPct.toFixed(1)}%`
                            : 'Trapped'}
                        </strong>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Safe Strike Cap Thresholds + Primary Kunai CTAs */}
              <div className="relative z-10 mt-5 flex flex-col gap-4 border-t-2 border-border pt-4 lg:flex-row lg:items-end lg:justify-between">
                <div className="min-w-0 space-y-2">
                  <div className="flex items-center gap-1.5 font-display text-xs font-bold text-fg">
                    <span>{GUARD_TERMS.MAX_SAFE_BUY} Thresholds</span>
                    <InfoTip term="MAX_SAFE_BUY" />
                    <button
                      type="button"
                      data-testid="walkthrough-trigger-max-safe-buy"
                      aria-label={`${WALKTHROUGH_COPY.HOW} How we got the ${GUARD_TERMS.MAX_SAFE_BUY} thresholds`}
                      onClick={() =>
                        setWalkthrough({
                          variant: 'max-safe-buy',
                          focus: 'msb-5',
                        })
                      }
                      className="inline-flex h-5 items-center gap-0.5 rounded px-1 font-sans text-[11px] font-semibold text-accent-text underline decoration-dotted underline-offset-2 transition hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                    >
                      <Calculator className="h-3 w-3" aria-hidden="true" />
                      {WALKTHROUGH_COPY.HOW}
                    </button>
                  </div>
                  <div
                    data-testid="max-safe-buy-badges"
                    className="flex flex-wrap gap-2"
                  >
                    {(
                      [
                        {
                          key: '2',
                          label: '2% Strict',
                          t: report.maxSafeBuy.at2Pct,
                          highlight: false,
                        },
                        {
                          key: '5',
                          label: '5% Recommended',
                          t: report.maxSafeBuy.at5Pct,
                          highlight: true,
                        },
                        {
                          key: '10',
                          label: '10% Aggressive',
                          t: report.maxSafeBuy.at10Pct,
                          highlight: false,
                        },
                      ] as const
                    ).map(({ key, label, t, highlight }) => (
                      <button
                        key={key}
                        type="button"
                        disabled={t.maxBuyUsd <= 0}
                        data-testid={`max-safe-buy-${key}pct`}
                        onClick={() =>
                          t.maxBuyUsd > 0 &&
                          handleSelectBuySize(Math.round(t.maxBuyUsd))
                        }
                        className={`num inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border-2 px-2.5 font-mono text-xs transition disabled:cursor-not-allowed disabled:opacity-60 ${
                          highlight
                            ? 'border-accent bg-accent/15 text-accent-text hover:bg-accent/25'
                            : 'border-border bg-bg text-fg-muted hover:border-fg-subtle hover:text-fg'
                        }`}
                      >
                        <span className="font-sans text-[10px] font-bold uppercase">
                          {label}:
                        </span>
                        <strong className="text-fg">
                          {t.maxBuyUsd > 0
                            ? `${t.exceedsSampledMax ? '≥' : ''}${formatUsd(t.maxBuyUsd)}`
                            : '$0'}
                        </strong>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Primary Execution Buttons */}
                <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center lg:shrink-0">
                  <button
                    type="button"
                    disabled={isTrapped}
                    data-testid="cta-buy-safe-max"
                    onClick={() => setDrawerMode('safe-buy')}
                    className="kunai-cta-btn hud-cta-btn inline-flex h-10 w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 font-display text-xs font-bold tracking-wide text-accent-fg transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto"
                  >
                    <Zap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {isTrapped
                        ? 'Entry Sealed (Genjutsu Trap)'
                        : report.maxSafeBuy.at5Pct.maxBuyUsd > 0 &&
                            report.maxSafeBuy.at5Pct.maxBuyUsd < report.buyUsd
                          ? `Safe Strike Cap (${formatUsd(report.maxSafeBuy.at5Pct.maxBuyUsd)})`
                          : `Summon Safe Strike (${formatUsd(report.buyUsd)})`}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={isTrapped}
                    data-testid="cta-split-entry"
                    onClick={() => setDrawerMode('split-entry')}
                    className="inline-flex h-10 w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg border-2 border-accent/70 bg-accent/12 px-4 font-display text-xs font-bold text-accent-text transition hover:bg-accent/22 disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto"
                  >
                    <Split className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      Shadow Clone Split (
                      {report.smartSplitEntry.recommendedSplits}x)
                    </span>
                  </button>
                </div>
              </div>
            </motion.section>

            {/* Connected-Wallet Combined-Bag Awareness Card */}
            {report.combinedBag ? (
              <motion.section
                aria-label="Connected Wallet Combined-Bag Impact"
                data-testid="combined-bag-card"
                initial={isInstantMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: isInstantMotion ? 0 : 0.24,
                  delay: isInstantMotion ? 0 : 0.04,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className={`manga-panel shinobi-scroll-card rounded-xl border-2 border-accent/60 p-4 text-xs transition-opacity duration-200 ${
                  isRefetching ? 'opacity-70' : 'opacity-100'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-display text-sm font-bold text-fg">
                    <Wallet
                      className="h-4 w-4 text-accent-text"
                      aria-hidden="true"
                    />
                    <span>{GUARD_TERMS.COMBINED_BAG_IMPACT}</span>
                    <InfoTip term="COMBINED_BAG_IMPACT" />
                  </div>
                  <Address
                    address={report.combinedBag.walletAddress}
                    type="account"
                    className="rounded border-2 border-border bg-bg px-2 py-0.5 text-[11px]"
                  />
                </div>

                <div className="mt-3 grid items-stretch gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="min-w-0 rounded-lg border-2 border-border bg-bg px-3 py-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-fg-subtle">
                      Existing Bag
                    </span>
                    <strong className="num mt-0.5 block truncate font-mono text-sm text-fg">
                      {formatUsd(report.combinedBag.existingValueUsd)}
                    </strong>
                    <span className="num block truncate text-[10px] text-fg-muted">
                      {formatTokenAmount(report.combinedBag.existingUiBalance)}{' '}
                      {report.token.symbol}
                    </span>
                  </div>

                  <div className="min-w-0 rounded-lg border-2 border-border bg-bg px-3 py-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-fg-subtle">
                      Combined Position
                    </span>
                    <strong className="num mt-0.5 block truncate font-mono text-sm text-fg">
                      {formatUsd(report.combinedBag.combinedPositionUsd)}
                    </strong>
                    <span className="block truncate text-[10px] text-fg-muted">
                      Existing + {formatUsd(report.buyUsd)} strike
                    </span>
                  </div>

                  <div className="min-w-0 rounded-lg border-2 border-border bg-bg px-3 py-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-fg-subtle">
                      Combined Exit Impact
                    </span>
                    <strong
                      className={`num mt-0.5 block font-mono text-sm ${
                        report.combinedBag.combinedExitImpactPct >= 15
                          ? 'text-loss'
                          : report.combinedBag.combinedExitImpactPct >= 5
                            ? 'text-warn'
                            : 'text-gain'
                      }`}
                    >
                      {report.combinedBag.combinedExitImpactPct.toFixed(1)}%
                    </strong>
                    <span className="num block truncate text-[10px] text-fg-muted">
                      {report.combinedBag.combinedRoundTripLossPct.toFixed(1)}%
                      combined cost
                    </span>
                  </div>

                  <div className="min-w-0 rounded-lg border-2 border-accent/60 bg-accent/10 px-3 py-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-accent-text">
                      Safe Additional Strike
                    </span>
                    <strong className="num mt-0.5 block truncate font-mono text-sm text-accent-text">
                      {formatUsd(report.combinedBag.maxSafeAdditionalBuyUsd)}
                    </strong>
                    <span className="block truncate text-[10px] text-fg-muted">
                      To stay within 5% cap
                    </span>
                  </div>
                </div>
              </motion.section>
            ) : !connected ? (
              <div className="shinobi-scroll-card flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-border bg-surface/85 px-4 py-2.5 text-xs text-fg-muted">
                <div className="flex items-center gap-2">
                  <Wallet
                    className="h-3.5 w-3.5 text-accent-text"
                    aria-hidden="true"
                  />
                  <span>
                    Already hold{' '}
                    <strong className="text-fg">{report.token.symbol}</strong>?
                    Connect your wallet to sense combined-bag exit chakra via
                    Helius.
                  </span>
                </div>
              </div>
            ) : null}

            {/* Headband Section Divider: Jutsu Curve & Drain Stress Test */}
            <HeadbandSectionDivider
              kanji="術"
              title="Jutsu Depth Curve & Chakra Drain Stress Test"
              subtitle="Jupiter V2 Multi-Size Quotes · AMM Reserve Stress"
            />

            {/* Round-Trip Cost Curve + Interactive LP Drain Stress Test */}
            <motion.div
              initial={isInstantMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: isInstantMotion ? 0 : 0.26,
                delay: isInstantMotion ? 0 : 0.07,
                ease: [0.22, 1, 0.36, 1],
              }}
              className={`grid items-stretch gap-4 transition-opacity duration-200 lg:grid-cols-2 ${
                isRefetching ? 'opacity-70' : 'opacity-100'
              }`}
            >
              <RoundTripCurveChart
                curve={report.curve}
                activeBuyUsd={report.buyUsd}
                maxSafeBuy={report.maxSafeBuy}
                onSelectBuyUsd={(nextUsd) => handleSelectBuySize(nextUsd)}
              />

              <LpDrainStressTester
                symbol={report.token.symbol}
                positionUsd={report.buyUsd}
                quote={report.quote}
                stressSummary={report.lpDrainStress}
              />
            </motion.div>

            {/* Headband Section Divider: Whale Ambush Pressure */}
            <HeadbandSectionDivider
              kanji="影"
              title="Whale Ambush & Top-Holder Dump Pressure"
              subtitle="Simulated Simultaneous Top-Holder Exits"
            />

            {/* Holder Dump Pressure Simulation */}
            <motion.section
              aria-label="Holder Dump Pressure"
              initial={isInstantMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: isInstantMotion ? 0 : 0.26,
                delay: isInstantMotion ? 0 : 0.095,
                ease: [0.22, 1, 0.36, 1],
              }}
              className={`transition-opacity duration-200 ${
                isRefetching ? 'opacity-75' : 'opacity-100'
              }`}
            >
              <HolderDumpPressurePanel
                symbol={report.token.symbol}
                state={dumpPressureState}
                onOpenWalkthrough={openDumpPressureWalkthrough}
                onRetry={() =>
                  setDumpRefreshState((prev) => ({
                    nonce: prev.nonce + 1,
                    force: true,
                  }))
                }
              />
            </motion.section>

            {/* Headband Section Divider: Drain Scroll & Security Seals */}
            <HeadbandSectionDivider
              kanji="封"
              title="Live Drain Scroll & Shinobi Security Seals"
              subtitle="CoinGecko Onchain · Token Authorities · 24h Activity"
            />

            {/* Live CoinGecko Drain Radar + Token Security Panel */}
            <motion.section
              aria-label="Live Drain Radar and Token Security"
              data-testid="drain-radar-security-panel"
              initial={isInstantMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: isInstantMotion ? 0 : 0.26,
                delay: isInstantMotion ? 0 : 0.12,
                ease: [0.22, 1, 0.36, 1],
              }}
              className={`grid items-start gap-4 transition-opacity duration-200 lg:grid-cols-2 ${
                isRefetching ? 'opacity-75' : 'opacity-100'
              }`}
            >
              {/* Pool Drain Scroll */}
              <div className="manga-panel shinobi-scroll-card relative flex h-full min-w-0 flex-col justify-between gap-3.5 overflow-hidden rounded-xl border-2 border-border p-4 text-xs sm:p-5">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute right-3 bottom-2 select-none font-display text-5xl font-bold text-accent/8"
                >
                  危
                </span>
                <div className="relative z-10 min-w-0 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2 font-display text-sm font-bold text-fg">
                      <Radar
                        className="h-4 w-4 shrink-0 text-accent-text"
                        aria-hidden="true"
                      />
                      <span className="truncate">
                        Live CoinGecko Drain Scroll
                      </span>
                    </div>
                    {report.primaryPool ? (
                      <span
                        className={`hanko-stamp shinobi-seal-badge shrink-0 whitespace-nowrap rounded-sm border px-2 py-0.5 font-display text-[10px] font-bold uppercase tracking-wider ${
                          report.primaryPool.isDrained
                            ? 'explosive-tag border-loss/70 bg-loss/18 text-loss'
                            : 'border-gain/65 bg-gain/14 text-gain'
                        }`}
                      >
                        {report.primaryPool.status ?? 'Healthy'}
                      </span>
                    ) : null}
                  </div>

                  {report.primaryPool ? (
                    <>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="min-w-0 rounded-lg border-2 border-border bg-bg p-2.5">
                          <span className="block text-[10px] font-bold uppercase tracking-wider text-fg-subtle">
                            DEX
                          </span>
                          <strong className="mt-0.5 block truncate text-fg">
                            {report.primaryPool.dex}
                          </strong>
                        </div>
                        <div className="min-w-0 rounded-lg border-2 border-border bg-bg p-2.5">
                          <span className="block text-[10px] font-bold uppercase tracking-wider text-fg-subtle">
                            Pool Depth
                          </span>
                          <strong className="num mt-0.5 block truncate font-mono text-fg">
                            {formatCompactUsd(report.primaryPool.reserveInUsd)}
                          </strong>
                        </div>
                        <div className="min-w-0 rounded-lg border-2 border-border bg-bg p-2.5">
                          <span className="block text-[10px] font-bold uppercase tracking-wider text-fg-subtle">
                            24h Volume
                          </span>
                          <strong className="num mt-0.5 block truncate font-mono text-fg">
                            {formatCompactUsd(report.primaryPool.volume24hUsd)}
                          </strong>
                        </div>
                        <div className="min-w-0 rounded-lg border-2 border-border bg-bg p-2.5">
                          <span className="block text-[10px] font-bold uppercase tracking-wider text-fg-subtle">
                            Detection
                          </span>
                          <strong className="mt-0.5 block truncate text-[11px] text-fg">
                            {formatDetectionMethodLabel(
                              report.primaryPool.detectionMethod,
                            )}
                          </strong>
                        </div>
                      </div>

                      {report.primaryPool.poolCreatedAt ||
                      (typeof report.primaryPool.reserveDropPct === 'number' &&
                        report.primaryPool.reserveDropPct > 0) ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-border bg-bg px-3 py-2 text-[11px]">
                          {report.primaryPool.poolCreatedAt ? (
                            <span className="text-fg-subtle">
                              Pool Age:{' '}
                              <strong className="font-mono text-fg">
                                {formatRelativeTime(
                                  report.primaryPool.poolCreatedAt,
                                )}
                              </strong>
                            </span>
                          ) : null}
                          {typeof report.primaryPool.reserveDropPct ===
                            'number' &&
                          report.primaryPool.reserveDropPct > 0 ? (
                            <span className="text-fg-subtle">
                              Reserve Delta:{' '}
                              <strong className="num font-mono text-loss">
                                -{report.primaryPool.reserveDropPct.toFixed(1)}%
                              </strong>
                            </span>
                          ) : null}
                        </div>
                      ) : null}

                      {report.drainRadar?.ohlcv24h &&
                      report.drainRadar.ohlcv24h.length >= 2 ? (
                        <OhlcvSparkline candles={report.drainRadar.ohlcv24h} />
                      ) : null}

                      <LiquidityEventTimeline
                        events={report.drainRadar?.events ?? []}
                        detectionMethod={
                          report.drainRadar?.detectionMethod ??
                          report.primaryPool.detectionMethod
                        }
                        isDrained={report.primaryPool.isDrained}
                        reserveDropPct={report.primaryPool.reserveDropPct}
                      />
                    </>
                  ) : (
                    <p className="rounded-lg border-2 border-border bg-bg p-3 text-fg-muted">
                      No primary CoinGecko pool metadata found for this mint.
                    </p>
                  )}
                </div>
              </div>

              {/* Token Security & Ambush Seals */}
              <div className="manga-panel shinobi-scroll-card relative flex h-full min-w-0 flex-col gap-3 overflow-hidden rounded-xl border-2 border-border p-4 text-xs sm:p-5">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute right-3 bottom-2 select-none font-display text-5xl font-bold text-accent/8"
                >
                  封
                </span>
                <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2 font-display text-sm font-bold text-fg">
                    <ShieldCheck
                      className="h-4 w-4 shrink-0 text-accent-text"
                      aria-hidden="true"
                    />
                    <span className="truncate">
                      Token Security &amp; Ambush Seals
                    </span>
                  </div>
                  {report.riskAssessment ? (
                    <button
                      type="button"
                      data-testid="risk-trigger-score"
                      aria-label={`${WALKTHROUGH_COPY.SEE_HOW}: how we scored ${report.riskAssessment.label} (${report.riskAssessment.score}/100)`}
                      onClick={() => openRiskWalkthrough('risk-score')}
                      className={`hanko-stamp shinobi-seal-badge shrink-0 cursor-pointer whitespace-nowrap rounded-sm border px-2 py-0.5 font-mono text-[10px] font-bold uppercase underline decoration-dotted underline-offset-2 transition hover:brightness-125 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                        report.riskAssessment.level === 'CRITICAL' ||
                        report.riskAssessment.level === 'HIGH'
                          ? 'explosive-tag border-loss/70 bg-loss/18 text-loss'
                          : report.riskAssessment.level === 'MEDIUM'
                            ? 'border-warn/65 bg-warn/16 text-warn'
                            : 'border-gain/65 bg-gain/14 text-gain'
                      }`}
                    >
                      {report.riskAssessment.label} (
                      {report.riskAssessment.score}/100)
                    </button>
                  ) : null}
                </div>

                {report.riskAssessment &&
                report.riskAssessment.factors.length > 0 ? (
                  <div
                    data-testid="security-factors-grid"
                    className="relative z-10 grid grid-cols-1 gap-2.5 sm:grid-cols-2"
                  >
                    {report.riskAssessment.factors.map((factor, idx) => {
                      const isTrailingOdd =
                        report.riskAssessment!.factors.length % 2 === 1 &&
                        idx === report.riskAssessment!.factors.length - 1;
                      return (
                        <button
                          type="button"
                          key={factor.id}
                          data-testid={`risk-trigger-${factor.id}`}
                          aria-label={`${WALKTHROUGH_COPY.SEE_HOW}: how ${factor.label} is scored (${factor.detail})`}
                          onClick={() =>
                            openRiskWalkthrough(`risk-${factor.id}`)
                          }
                          className={`group min-w-0 cursor-pointer rounded-lg border-2 border-border bg-bg p-2.5 text-left transition hover:border-accent hover:bg-accent/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                            isTrailingOdd ? 'sm:col-span-2' : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="min-w-0 break-words text-[10px] font-bold uppercase tracking-wider text-fg-subtle">
                              {factor.label}
                            </span>
                            <span className="flex shrink-0 items-center gap-1.5">
                              <span
                                aria-hidden="true"
                                className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-accent-text opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100"
                              >
                                {WALKTHROUGH_COPY.SEE_HOW}
                                <ArrowRight className="h-2.5 w-2.5" />
                              </span>
                              <span
                                className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
                                  factor.severity === 'danger'
                                    ? 'bg-loss'
                                    : factor.severity === 'warn'
                                      ? 'bg-warn'
                                      : 'bg-gain'
                                }`}
                              />
                            </span>
                          </div>
                          <strong className="mt-1 block break-words text-xs text-fg">
                            {factor.detail}
                          </strong>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="relative z-10 rounded-lg border-2 border-border bg-bg p-3 text-fg-muted">
                    CoinGecko token security metadata unavailable for this mint.
                  </p>
                )}

                {report.drainRadar &&
                (typeof report.drainRadar.txns24hBuys === 'number' ||
                  typeof report.drainRadar.txns24hSells === 'number') ? (
                  <button
                    type="button"
                    data-testid="risk-trigger-pool-activity"
                    aria-label={`${WALKTHROUGH_COPY.SEE_HOW}: what the 24h pool activity means`}
                    onClick={() => openRiskWalkthrough('risk-pool-activity')}
                    className="group relative z-10 flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-border bg-bg px-3 py-2 text-left text-[11px] transition hover:border-accent hover:bg-accent/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                  >
                    <span className="inline-flex items-center gap-1.5 font-semibold text-fg-subtle">
                      24h Pool Activity
                      <span
                        aria-hidden="true"
                        className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-accent-text opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100"
                      >
                        {WALKTHROUGH_COPY.SEE_HOW}
                        <ArrowRight className="h-2.5 w-2.5" />
                      </span>
                    </span>
                    <span className="num font-mono font-bold text-fg">
                      <span className="text-gain">
                        {report.drainRadar.txns24hBuys ?? 0} Buys
                      </span>{' '}
                      /{' '}
                      <span className="text-loss">
                        {report.drainRadar.txns24hSells ?? 0} Sells
                      </span>
                    </span>
                  </button>
                ) : null}
              </div>
            </motion.section>
          </>
        ) : null}
      </main>

      {/* Walkthrough Sheet */}
      {report ? (
        <CalcWalkthroughSheet
          open={walkthrough !== null}
          onOpenChange={(next) => {
            if (!next) setWalkthrough(null);
          }}
          report={report}
          variant={walkthrough?.variant ?? 'round-trip'}
          focus={walkthrough?.focus}
          dumpPressure={dumpPressureData ?? undefined}
          dumpCohortId={walkthrough?.dumpCohortId}
        />
      ) : null}

      {/* Shadow Clone Split & Safe Strike Drawer */}
      {drawerMode && report ? (
        <SmartSplitDrawer
          key={`${report.token.mint}-${report.buyUsd}-${drawerMode}`}
          report={report}
          mode={drawerMode}
          onClose={() => setDrawerMode(null)}
        />
      ) : null}
    </div>
  );
}
