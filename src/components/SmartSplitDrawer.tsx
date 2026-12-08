'use client';

import { useMemo, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { VersionedTransaction } from '@solana/web3.js';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Split,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { Address } from '@/components/ui/Address';
import { InfoTip } from '@/components/ui/InfoTip';
import { SafeStrikeWarning } from '@/components/ui/SafeStrikeWarning';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toaster';
import { GUARD_TERMS, TRAP_VERDICT_NAMES } from '@/lib/copy';
import { estimateCurveLoss } from '@/lib/exit-math';
import {
  resolveSafeStrikeCap,
  resolveSolPriceUsd,
  usdToInputAmountRaw,
} from '@/lib/safe-strike';
import { formatUsd } from '@/lib/trace-utils';
import {
  SOL_MINT,
  USDC_MINT,
  type ApiErrorResponse,
  type GuardInputAsset,
  type SmartSplitEntryOption,
  type SwapTxResponse,
  type TokenGuardReportResponse,
} from '@/lib/types';

export type DrawerMode = 'safe-buy' | 'split-entry';

interface TrancheExecutionState {
  index: number;
  status: 'pending' | 'completed' | 'rejected';
  signature?: string;
  notice?: string;
}

const SLIPPAGE_PRESETS_BPS = [50, 100, 200, 500] as const;

export function decodeBase64ToBytes(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function createInitialTranches(count: 1 | 4 | 10): TrancheExecutionState[] {
  return Array.from({ length: count }, (_, index) => ({
    index,
    status: 'pending',
  }));
}

function formatInputAssetAmount(
  usdAmount: number,
  inputAsset: GuardInputAsset,
  solPriceUsd: number | null,
): string {
  if (inputAsset === 'SOL' && solPriceUsd) {
    const solAmt = usdAmount / solPriceUsd;
    return `${solAmt.toFixed(solAmt >= 1 ? 3 : 4)} SOL (~${formatUsd(usdAmount)})`;
  }
  return `${formatUsd(usdAmount)} USDC`;
}

function formatCloneCountBadge(splits: number): string {
  return splits === 1 ? '1 Shadow Clone' : `${splits} Shadow Clones`;
}

function KunaiDivider() {
  return (
    <div
      aria-hidden="true"
      className="flex items-center gap-2 py-0.5 text-[rgb(var(--hud-chakra-rgb,56_189_248))]"
    >
      <span className="h-[2px] flex-1 bg-gradient-to-r from-transparent via-[rgb(var(--hud-chakra-rgb,56_189_248)/0.5)] to-[rgb(var(--hud-chakra-rgb,56_189_248)/0.8)]" />
      <svg
        viewBox="0 0 44 12"
        fill="none"
        className="h-3 w-11 shrink-0"
      >
        <path
          d="M2 6L14 2L22 6L14 10L2 6Z"
          fill="currentColor"
          fillOpacity="0.85"
        />
        <line
          x1="22"
          y1="6"
          x2="34"
          y2="6"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle
          cx="38"
          cy="6"
          r="2.8"
          stroke="currentColor"
          strokeWidth="1.6"
        />
      </svg>
      <span className="h-[2px] flex-1 bg-gradient-to-l from-transparent via-[rgb(var(--hud-chakra-rgb,56_189_248)/0.5)] to-[rgb(var(--hud-chakra-rgb,56_189_248)/0.8)]" />
    </div>
  );
}

export interface SmartSplitDrawerProps {
  report: TokenGuardReportResponse;
  mode: DrawerMode;
  onClose: () => void;
  solPriceUsd?: number;
}

export function SmartSplitDrawer({
  report,
  mode,
  onClose,
  solPriceUsd: solPriceOverride,
}: SmartSplitDrawerProps) {
  const { connection } = useConnection();
  const { publicKey, connected, sendTransaction } = useWallet();
  const { toast } = useToast();

  const isTrapBlocked =
    report.verdict === 'TRAP_UNSELLABLE' || report.quote.trapped;

  const solPriceUsd = resolveSolPriceUsd(report, solPriceOverride);
  const safeStrikeCap = useMemo(() => resolveSafeStrikeCap(report), [report]);

  const [activeMode, setActiveMode] = useState<DrawerMode>(mode);
  const [inputAsset, setInputAsset] = useState<GuardInputAsset>('USDC');
  const [slippageBps, setSlippageBps] = useState<number>(100);
  const [safeBuyUsd, setSafeBuyUsd] = useState<number>(safeStrikeCap.defaultUsd);
  const [selectedSplits, setSelectedSplits] = useState<1 | 4 | 10>(
    mode === 'safe-buy' ? 1 : report.smartSplitEntry.recommendedSplits,
  );
  const [tranches, setTranches] = useState<TrancheExecutionState[]>(() =>
    createInitialTranches(
      mode === 'safe-buy' ? 1 : report.smartSplitEntry.recommendedSplits,
    ),
  );
  const [reviewingTrancheIdx, setReviewingTrancheIdx] = useState<number | null>(
    mode === 'safe-buy' && !isTrapBlocked ? 0 : null,
  );
  const [isSigning, setIsSigning] = useState(false);
  const [execError, setExecError] = useState<string | null>(null);

  const selectedOption: SmartSplitEntryOption = useMemo(() => {
    const found = report.smartSplitEntry.options.find(
      (o) => o.splits === selectedSplits,
    );
    if (found) return found;
    return (
      report.smartSplitEntry.options[0] ?? {
        splits: 1,
        trancheBuyUsd: report.buyUsd,
        trancheInputRaw: String(Math.round(report.buyUsd * 1_000_000)),
        estimatedEntryImpactPct: report.quote.entryImpactPct,
        estimatedRoundTripLossPct: report.quote.roundTripLossPct,
        estimatedProceedsUsd: report.quote.roundTripProceedsUsd,
        savingsUsdVsSingle: 0,
        intervalMinutes: 0,
        totalWindowMinutes: 0,
        routeAvailable: !isTrapBlocked,
      }
    );
  }, [report, selectedSplits, isTrapBlocked]);

  const effectiveTrancheUsd =
    activeMode === 'safe-buy' ? safeBuyUsd : selectedOption.trancheBuyUsd;
  const effectiveTotalUsd =
    activeMode === 'safe-buy' ? safeBuyUsd : report.buyUsd;
  const effectiveTrancheCount: 1 | 4 | 10 =
    activeMode === 'safe-buy' ? 1 : selectedSplits;
  // Safe Strike signs the size picked in the drawer, which is rarely the report's
  // target size, so its cost is read off the curve at that size.
  const estimatedLossPct =
    activeMode === 'safe-buy'
      ? estimateCurveLoss(report.curve, safeBuyUsd).roundTripLossPct
      : selectedOption.estimatedRoundTripLossPct;

  const completedCount = tranches.filter(
    (t) => t.status === 'completed',
  ).length;
  const allComplete =
    tranches.length > 0 && completedCount === tranches.length;
  const nextPendingIndex = tranches.findIndex((t) => t.status !== 'completed');

  const handleSelectSplits = (splits: 1 | 4 | 10) => {
    setSelectedSplits(splits);
    setTranches(createInitialTranches(splits));
    setReviewingTrancheIdx(null);
    setExecError(null);
  };

  const handleModeSwitch = (nextMode: DrawerMode) => {
    setActiveMode(nextMode);
    const nextSplits =
      nextMode === 'safe-buy' ? 1 : report.smartSplitEntry.recommendedSplits;
    setSelectedSplits(nextSplits);
    setTranches(createInitialTranches(nextSplits));
    setReviewingTrancheIdx(
      nextMode === 'safe-buy' && !isTrapBlocked ? 0 : null,
    );
    setExecError(null);
  };

  const handleExecuteTranche = async (trancheIndex: number) => {
    if (isTrapBlocked) return;
    if (!connected || !publicKey) {
      setExecError(
        'Connect your Solana wallet first to sign this Shadow Clone strike.',
      );
      return;
    }

    setIsSigning(true);
    setExecError(null);

    try {
      const amountRaw = usdToInputAmountRaw(
        effectiveTrancheUsd,
        inputAsset,
        solPriceUsd,
      );
      if (!amountRaw) {
        throw new Error(
          'Live SOL price is unavailable, so a SOL amount cannot be computed. Pay with USDC instead.',
        );
      }
      const inputMint = inputAsset === 'SOL' ? SOL_MINT : USDC_MINT;

      const response = await fetch('/api/exit/swap-tx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userPublicKey: publicKey.toBase58(),
          inputMint,
          outputMint: report.token.mint,
          targetMint: report.token.mint,
          inputAsset,
          amount: amountRaw,
          amountRaw,
          slippageBps,
        }),
      });

      const payload = (await response.json()) as
        | SwapTxResponse
        | ApiErrorResponse;

      if (!response.ok || !('unsignedTransactionBase64' in payload)) {
        const message =
          'error' in payload && payload.error
            ? payload.error
            : 'Failed to build unsigned entry swap transaction.';
        throw new Error(message);
      }

      const txBytes = decodeBase64ToBytes(payload.unsignedTransactionBase64);
      const transaction = VersionedTransaction.deserialize(txBytes);
      const signature = await sendTransaction(transaction, connection);

      setTranches((prev) =>
        prev.map((t) =>
          t.index === trancheIndex
            ? { ...t, status: 'completed', signature, notice: undefined }
            : t,
        ),
      );
      setReviewingTrancheIdx(null);

      toast({
        variant: 'success',
        title:
          effectiveTrancheCount === 1
            ? `Safe Strike submitted (${report.token.symbol})`
            : `Shadow Clone ${trancheIndex + 1} of ${effectiveTrancheCount} deployed`,
        description: `Signed ${formatInputAssetAmount(effectiveTrancheUsd, inputAsset, solPriceUsd)} → ${report.token.symbol}.`,
        link: {
          label: 'View on Solscan',
          href: `https://solscan.io/tx/${signature}`,
        },
      });
    } catch (err) {
      const rawMessage =
        err instanceof Error ? err.message : 'Transaction signing failed.';
      const isRejected = /reject|cancel|declined|denied/i.test(rawMessage);
      const friendlyNotice = isRejected
        ? 'Wallet signature was rejected. Previous completed Shadow Clones are preserved — you can retry when ready.'
        : rawMessage;

      setTranches((prev) =>
        prev.map((t) =>
          t.index === trancheIndex
            ? { ...t, status: 'rejected', notice: friendlyNotice }
            : t,
        ),
      );
      setExecError(friendlyNotice);
      toast({
        variant: 'error',
        title: isRejected ? 'Signature rejected' : 'Shadow Clone strike failed',
        description: friendlyNotice,
      });
    } finally {
      setIsSigning(false);
    }
  };

  const sizeQuickPills = useMemo(() => {
    const pills: Array<{ id: string; label: string; usd: number }> = [];
    if (report.maxSafeBuy.at2Pct.maxBuyUsd > 0) {
      pills.push({
        id: 'safe-2',
        label: `2% Safe (${formatUsd(report.maxSafeBuy.at2Pct.maxBuyUsd)})`,
        usd: report.maxSafeBuy.at2Pct.maxBuyUsd,
      });
    }
    if (safeStrikeCap.capUsd > 0) {
      pills.push({
        id: 'safe-5',
        label: `5% Safe Max (${formatUsd(safeStrikeCap.capUsd)})`,
        usd: safeStrikeCap.capUsd,
      });
    }
    if (report.maxSafeBuy.at10Pct.maxBuyUsd > 0) {
      pills.push({
        id: 'safe-10',
        label: `10% Cap (${formatUsd(report.maxSafeBuy.at10Pct.maxBuyUsd)})`,
        usd: report.maxSafeBuy.at10Pct.maxBuyUsd,
      });
    }
    pills.push({
      id: 'target',
      label: `Target (${formatUsd(report.buyUsd)})`,
      usd: report.buyUsd,
    });
    return pills;
  }, [report, safeStrikeCap]);

  return (
    <Sheet open={true} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        open={true}
        flush
        data-testid="smart-split-drawer"
        className="max-h-[92dvh] border-l-2 border-border bg-surface text-fg md:h-full md:max-h-none"
      >
        {/* Metallic Headband Header: Shadow Clone Split (Kage Bunshin · 影分身) */}
        <div className="headband-plate flex shrink-0 items-start justify-between gap-3 border-b-2 border-border px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-2 border-[rgb(var(--hud-chakra-rgb,56_189_248)/0.65)] bg-[rgb(var(--hud-chakra-rgb,56_189_248)/0.16)] text-[var(--color-chakra,#38bdf8)]">
                {activeMode === 'safe-buy' ? (
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Split className="h-4 w-4" aria-hidden="true" />
                )}
              </span>
              <div className="min-w-0">
                <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--color-chakra,#38bdf8)]">
                  Kage Bunshin · 影分身
                </span>
                <SheetTitle className="break-words font-display text-base font-bold leading-snug text-fg">
                  {activeMode === 'safe-buy'
                    ? `Safe Strike Cap · ${report.token.symbol}`
                    : `Shadow Clone Split · ${report.token.symbol}`}
                </SheetTitle>
              </div>
            </div>
            <SheetDescription className="mt-1.5 text-xs text-fg-muted">
              Non-custodial Jupiter Swap V2 execution ({inputAsset} →{' '}
              {report.token.symbol}). You review and sign every Shadow Clone
              tranche in your wallet.
            </SheetDescription>
          </div>

          <SheetClose asChild>
            <button
              type="button"
              aria-label="Close execution drawer"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-2 border-border bg-bg text-fg-muted transition hover:border-accent hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </SheetClose>
        </div>

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto px-4 pt-3.5 pb-6 sm:space-y-4 sm:px-5 sm:pt-4">
          {/* Token Summary Strip */}
          <div className="manga-panel flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-border bg-bg px-3 py-2 text-xs sm:px-3.5 sm:py-2.5">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="font-display font-bold text-fg">
                {report.token.symbol}
              </span>
              <Address
                address={report.token.mint}
                type="token"
                className="text-[11px]"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="rounded border border-[rgb(var(--hud-chakra-rgb,56_189_248)/0.55)] bg-[rgb(var(--hud-chakra-rgb,56_189_248)/0.14)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--color-chakra,#38bdf8)]">
                {formatCloneCountBadge(effectiveTrancheCount)}
              </span>
              <span
                className={`hanko-stamp shinobi-seal-badge shrink-0 rounded-sm border px-2 py-0.5 font-display text-[10px] font-bold uppercase tracking-wider ${
                  report.verdict === 'TRAP_UNSELLABLE' ||
                  report.verdict === 'HIGH_RISK'
                    ? 'explosive-tag border-loss/70 bg-loss/16 text-loss'
                    : report.verdict === 'CAUTION'
                      ? 'border-warn/65 bg-warn/14 text-warn'
                      : 'border-gain/65 bg-gain/14 text-gain'
                }`}
              >
                {TRAP_VERDICT_NAMES[report.verdict]}
              </span>
            </div>
          </div>

          {/* TRAP_UNSELLABLE Hard Block */}
          {isTrapBlocked ? (
            <div
              data-testid="trap-blocked-banner"
              role="alert"
              className="manga-panel explosive-tag space-y-3 rounded-xl border-2 border-loss/75 bg-loss/12 p-4 text-xs"
            >
              <div className="flex items-start gap-2.5">
                <ShieldAlert
                  className="mt-0.5 h-5 w-5 shrink-0 text-loss"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <h3 className="font-display text-sm font-bold text-loss">
                    Jutsu Sealed — {GUARD_TERMS.UNSELLABLE_TRAP}
                  </h3>
                  <p className="leading-relaxed text-fg-muted">
                    {report.verdictReasons[0] ??
                      'No viable sell-back route exists ($0 executable exit).'}
                  </p>
                  <p className="text-[11px] text-loss/90">
                    Treefrog Guard seals one-click Safe Strike and Shadow Clone
                    Split when no viable sell-back route exists ($0 executable
                    exit).
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled
                data-testid="buy-blocked-button"
                className="inline-flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-lg border-2 border-loss/55 bg-loss/18 px-4 py-2.5 font-display text-xs font-bold text-loss opacity-85"
              >
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                <span>Strike Sealed ({GUARD_TERMS.UNSELLABLE_TRAP})</span>
              </button>
            </div>
          ) : (
            <>
              {/* Mode Switch + Input Asset Selector */}
              <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                <div className="flex w-full min-w-0 rounded-lg border-2 border-border bg-bg p-0.5 sm:inline-flex sm:w-auto">
                  <button
                    type="button"
                    data-testid="drawer-mode-safe-buy"
                    aria-pressed={activeMode === 'safe-buy'}
                    onClick={() => handleModeSwitch('safe-buy')}
                    className={`inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-[11px] font-bold transition sm:flex-initial sm:px-3 sm:text-xs ${
                      activeMode === 'safe-buy'
                        ? 'bg-accent/18 text-accent-text'
                        : 'text-fg-muted hover:text-fg'
                    }`}
                  >
                    <ShieldCheck
                      className="h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    Safe Strike Cap
                  </button>
                  <button
                    type="button"
                    data-testid="drawer-mode-split-entry"
                    aria-pressed={activeMode === 'split-entry'}
                    onClick={() => handleModeSwitch('split-entry')}
                    className={`inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-[11px] font-bold transition sm:flex-initial sm:px-3 sm:text-xs ${
                      activeMode === 'split-entry'
                        ? 'bg-[rgb(var(--hud-chakra-rgb,56_189_248)/0.18)] text-[var(--color-chakra,#38bdf8)]'
                        : 'text-fg-muted hover:text-fg'
                    }`}
                  >
                    <Split
                      className="h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    Shadow Clones (1x / 4x / 10x)
                  </button>
                </div>

                {/* USDC / SOL Input Selector */}
                <div className="flex items-center justify-between gap-2 sm:justify-end">
                  <span className="text-[11px] font-semibold text-fg-muted sm:hidden">
                    Pay with
                  </span>
                  <div
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border-2 border-border bg-bg p-0.5"
                    role="group"
                    aria-label="Pay with asset"
                  >
                    {(['USDC', 'SOL'] as const).map((asset) => (
                      <button
                        key={asset}
                        type="button"
                        data-testid={`input-asset-${asset}`}
                        aria-pressed={inputAsset === asset}
                        disabled={asset === 'SOL' && !solPriceUsd}
                        title={
                          asset === 'SOL' && !solPriceUsd
                            ? 'Live SOL price unavailable — pay with USDC'
                            : undefined
                        }
                        onClick={() => setInputAsset(asset)}
                        className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                          inputAsset === asset
                            ? 'bg-surface-2 text-accent-text'
                            : 'text-fg-muted hover:text-fg'
                        }`}
                      >
                        {asset}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Safe Strike Amount Picker */}
              {activeMode === 'safe-buy' ? (
                <div className="shinobi-scroll-card space-y-2.5 rounded-xl border-2 border-border bg-bg p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-display font-bold text-fg">
                      Select Safe Strike Size
                    </span>
                    <span className="num min-w-0 break-words font-mono font-bold text-accent-text">
                      {formatInputAssetAmount(
                        safeBuyUsd,
                        inputAsset,
                        solPriceUsd,
                      )}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {sizeQuickPills.map((pill) => {
                      const active = Math.abs(safeBuyUsd - pill.usd) < 0.5;
                      return (
                        <button
                          key={pill.id}
                          type="button"
                          data-testid={`safe-buy-pill-${pill.id}`}
                          aria-pressed={active}
                          onClick={() => {
                            setSafeBuyUsd(pill.usd);
                            setTranches(createInitialTranches(1));
                            setReviewingTrancheIdx(0);
                          }}
                          className={`num rounded-md border-2 px-2.5 py-1 font-mono text-[11px] font-bold transition ${
                            active
                              ? 'border-accent bg-accent/18 text-accent-text'
                              : 'border-border bg-surface text-fg-muted hover:border-fg-subtle hover:text-fg'
                          }`}
                        >
                          {pill.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                /* Shadow Clone Split 1x / 4x / 10x Strike Cards */
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-display font-bold text-fg">
                      Shadow Clone Formations ({formatUsd(report.buyUsd)} total)
                    </span>
                    <InfoTip term="ROUND_TRIP_COST" />
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-3">
                    {report.smartSplitEntry.options.map((opt) => {
                      const isSelected = selectedSplits === opt.splits;
                      const isRecommended =
                        report.smartSplitEntry.recommendedSplits === opt.splits;
                      return (
                        <button
                          key={opt.splits}
                          type="button"
                          data-testid={`split-option-${opt.splits}x`}
                          aria-pressed={isSelected}
                          onClick={() => handleSelectSplits(opt.splits)}
                          className={`manga-panel manga-halftone relative grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 overflow-hidden rounded-xl border-2 p-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 sm:flex sm:flex-col sm:items-stretch sm:justify-between sm:gap-0 ${
                            isSelected
                              ? 'border-[var(--color-chakra,#38bdf8)] bg-[rgb(var(--hud-chakra-rgb,56_189_248)/0.12)] shadow-[0_0_20px_-6px_rgb(var(--hud-chakra-rgb,56_189_248)/0.55)]'
                              : 'border-border bg-bg hover:border-[rgb(var(--hud-chakra-rgb,56_189_248)/0.55)]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:justify-between">
                              <span className="whitespace-nowrap font-display text-sm font-bold text-fg">
                                {formatCloneCountBadge(opt.splits)}
                              </span>
                              {isRecommended ? (
                                <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded border border-[rgb(var(--hud-chakra-rgb,56_189_248)/0.65)] bg-[rgb(var(--hud-chakra-rgb,56_189_248)/0.18)] px-1.5 py-0.5 text-[9px] font-bold uppercase text-[var(--color-chakra,#38bdf8)]">
                                  <Sparkles
                                    className="h-2.5 w-2.5"
                                    aria-hidden="true"
                                  />
                                  Best
                                </span>
                              ) : null}
                            </div>

                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 sm:mt-2 sm:block">
                              <div className="num font-mono text-sm font-bold text-fg">
                                {formatUsd(opt.trancheBuyUsd)}
                                <span className="text-[10px] font-normal text-fg-muted">
                                  {' '}
                                  / clone
                                </span>
                              </div>

                              <div className="flex items-center gap-1 text-[11px] text-fg-muted sm:mt-1.5">
                                <Clock
                                  className="h-3 w-3 shrink-0 text-fg-subtle"
                                  aria-hidden="true"
                                />
                                <span>
                                  {opt.splits === 1
                                    ? 'Now (1 tx)'
                                    : `${opt.intervalMinutes} min wait`}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="min-w-0 space-y-0.5 text-right text-[11px] sm:mt-2.5 sm:space-y-1 sm:border-t-2 sm:border-border/70 sm:pt-2 sm:text-left">
                            <div className="flex items-center justify-end gap-1.5 sm:justify-between sm:gap-2">
                              <span className="text-fg-subtle">Est. Cost</span>
                              <span
                                className={`num whitespace-nowrap font-mono font-bold ${
                                  opt.estimatedRoundTripLossPct >= 15
                                    ? 'text-loss'
                                    : opt.estimatedRoundTripLossPct >= 5
                                      ? 'text-warn'
                                      : 'text-gain'
                                }`}
                              >
                                {opt.estimatedRoundTripLossPct.toFixed(1)}%
                              </span>
                            </div>
                            {opt.splits > 1 ? (
                              <div
                                data-testid={`savings-${opt.splits}x`}
                                className="num min-w-0 break-words font-mono text-[10px] font-bold text-gain"
                              >
                                {opt.savingsUsdVsSingle > 0
                                  ? `+${formatUsd(opt.savingsUsdVsSingle)} saved vs 1x`
                                  : 'Minimal split gain'}
                              </div>
                            ) : (
                              <div className="text-[10px] text-fg-subtle">
                                Single-strike baseline
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <KunaiDivider />

              {/* Slippage Control */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-border bg-bg px-3.5 py-2 text-xs">
                <span className="font-semibold text-fg-muted">
                  Max Slippage Tolerance
                </span>
                <div className="flex items-center gap-1">
                  {SLIPPAGE_PRESETS_BPS.map((bps) => (
                    <button
                      key={bps}
                      type="button"
                      aria-pressed={slippageBps === bps}
                      onClick={() => setSlippageBps(bps)}
                      className={`num rounded border px-2 py-0.5 font-mono text-[11px] font-bold transition ${
                        slippageBps === bps
                          ? 'border-accent bg-accent/18 text-accent-text'
                          : 'border-transparent text-fg-muted hover:text-fg'
                      }`}
                    >
                      {(bps / 100).toFixed(bps === 50 ? 1 : 0)}%
                    </button>
                  ))}
                </div>
              </div>

              {/* Execution Area */}
              {!connected || !publicKey ? (
                <div className="shinobi-scroll-card flex flex-col items-center gap-2.5 rounded-xl border-2 border-border bg-bg p-4 text-center sm:gap-3 sm:p-5">
                  <Wallet className="h-6 w-6 text-accent-text" aria-hidden="true" />
                  <div className="space-y-1">
                    <p className="font-display text-sm font-bold text-fg">
                      Connect your Solana wallet to sign
                    </p>
                    <p className="text-xs text-fg-muted">
                      Non-custodial Shadow Clone execution via Phantom,
                      Solflare, or Backpack.
                    </p>
                  </div>
                  <WalletMultiButton>Connect Wallet</WalletMultiButton>
                </div>
              ) : allComplete ? (
                <div
                  data-testid="all-tranches-complete"
                  className="manga-panel summoning-poof space-y-3 rounded-xl border-2 border-gain/70 bg-gain/12 p-4 text-xs"
                >
                  <div className="flex items-center gap-2 font-display text-sm font-bold text-gain">
                    <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                    <span>
                      {effectiveTrancheCount === 1
                        ? `Safe Strike Complete (${formatUsd(effectiveTotalUsd)})`
                        : `All ${effectiveTrancheCount} Shadow Clones Deployed`}
                    </span>
                  </div>
                  <p className="text-fg-muted">
                    Your {inputAsset} → {report.token.symbol} Shadow Clone
                    strikes have been signed and broadcast to Solana Mainnet.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Shadow Clone Chakra-Blue Glow Trail Progress Bar */}
                  {effectiveTrancheCount > 1 ? (
                    <div className="shinobi-scroll-card rounded-xl border-2 border-[rgb(var(--hud-chakra-rgb,56_189_248)/0.55)] bg-bg p-3 text-xs shadow-[0_0_24px_-10px_rgb(var(--hud-chakra-rgb,56_189_248)/0.45)]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-display font-bold text-fg">
                          {completedCount} of {effectiveTrancheCount} Shadow
                          Clones deployed
                        </span>
                        <span className="num rounded border border-[rgb(var(--hud-chakra-rgb,56_189_248)/0.45)] bg-[rgb(var(--hud-chakra-rgb,56_189_248)/0.14)] px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--color-chakra,#38bdf8)]">
                          {formatUsd(effectiveTrancheUsd)} / clone
                        </span>
                      </div>
                      <div className="mt-2.5 flex items-center gap-1.5">
                        {tranches.map((t) => (
                          <span
                            key={t.index}
                            className={`h-2 flex-1 rounded-full transition-all ${
                              t.status === 'completed'
                                ? 'bg-[var(--color-chakra,#38bdf8)] shadow-[0_0_10px_rgb(var(--hud-chakra-rgb,56_189_248)/0.85)]'
                                : t.status === 'rejected'
                                  ? 'bg-warn'
                                  : 'bg-surface-2'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {/* Rejection / Error Notice */}
                  {execError ? (
                    <div
                      data-testid="rejection-notice"
                      role="alert"
                      className="explosive-tag flex items-start gap-2 rounded-lg border-2 border-warn/65 bg-warn/12 p-3 text-xs font-medium text-warn"
                    >
                      <AlertCircle
                        className="mt-0.5 h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{execError}</span>
                    </div>
                  ) : null}

                  {/* Pre-Sign Shadow Clone Strike Card */}
                  {reviewingTrancheIdx !== null ? (
                    <div
                      data-testid="pre-sign-confirmation"
                      className="manga-panel chakra-aura-beam space-y-3 rounded-xl border-2 border-[rgb(var(--hud-chakra-rgb,56_189_248)/0.65)] bg-bg p-4 text-xs shadow-[0_0_26px_-10px_rgb(var(--hud-chakra-rgb,56_189_248)/0.4)]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold text-fg">
                          {effectiveTrancheCount > 1
                            ? `Shadow Clone #${reviewingTrancheIdx + 1}/${effectiveTrancheCount} · Strike Scroll`
                            : 'Safe Strike · Pre-Sign Scroll'}
                        </span>
                        <span className="shrink-0 rounded border border-[rgb(var(--hud-chakra-rgb,56_189_248)/0.55)] bg-[rgb(var(--hud-chakra-rgb,56_189_248)/0.14)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--color-chakra,#38bdf8)]">
                          Jupiter Swap V2
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        <div className="col-span-2 min-w-0 rounded-lg border-2 border-border bg-surface p-2.5 sm:col-span-1">
                          <span className="block text-[10px] font-bold uppercase tracking-wider text-fg-subtle">
                            Chakra Spend
                          </span>
                          <strong className="num mt-0.5 block break-words font-mono text-xs leading-snug text-fg">
                            {formatInputAssetAmount(
                              effectiveTrancheUsd,
                              inputAsset,
                              solPriceUsd,
                            )}
                          </strong>
                        </div>
                        <div className="min-w-0 rounded-lg border-2 border-border bg-surface p-2.5">
                          <span className="block text-[10px] font-bold uppercase tracking-wider text-fg-subtle">
                            Target Token
                          </span>
                          <strong className="mt-0.5 block break-words font-display text-xs leading-snug text-fg">
                            {report.token.symbol}
                          </strong>
                        </div>
                        <div className="min-w-0 rounded-lg border-2 border-border bg-surface p-2.5">
                          <span className="block text-[10px] font-bold uppercase tracking-wider text-fg-subtle">
                            Est. {GUARD_TERMS.ROUND_TRIP_COST}
                          </span>
                          <strong
                            data-testid="pre-sign-est-cost"
                            className={`num mt-0.5 block font-mono text-xs leading-snug ${
                              estimatedLossPct >= 15
                                ? 'text-loss'
                                : estimatedLossPct > 5
                                  ? 'text-warn'
                                  : 'text-gain'
                            }`}
                          >
                            {`${estimatedLossPct.toFixed(1)}%`}
                          </strong>
                        </div>
                      </div>

                      {activeMode === 'safe-buy' ? (
                        <SafeStrikeWarning
                          strikeUsd={safeBuyUsd}
                          cap={safeStrikeCap}
                          symbol={report.token.symbol}
                        />
                      ) : null}

                      {report.verdict === 'HIGH_RISK' ? (
                        <div className="explosive-tag flex items-start gap-2 rounded-lg border-2 border-warn/60 bg-warn/12 px-3 py-2 text-[11px] font-medium text-warn">
                          <AlertTriangle
                            className="mt-0.5 h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>
                            High Danger warning: verify your strike size is at
                            or below {GUARD_TERMS.MAX_SAFE_BUY} before signing.
                          </span>
                        </div>
                      ) : null}

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={isSigning}
                          onClick={() =>
                            void handleExecuteTranche(reviewingTrancheIdx)
                          }
                          className="kunai-cta-btn hud-cta-btn inline-flex min-w-0 flex-1 items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 font-display text-xs font-bold tracking-wide text-accent-fg transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {isSigning ? (
                            <>
                              <Loader2
                                className="h-4 w-4 shrink-0 animate-spin"
                                aria-hidden="true"
                              />
                              <span>Weaving Wallet Signature...</span>
                            </>
                          ) : (
                            <>
                              <Zap
                                className="h-4 w-4 shrink-0"
                                aria-hidden="true"
                              />
                              <span>Summon Shadow Clone Strike</span>
                            </>
                          )}
                        </button>
                        {effectiveTrancheCount > 1 ? (
                          <button
                            type="button"
                            disabled={isSigning}
                            onClick={() => setReviewingTrancheIdx(null)}
                            className="shrink-0 rounded-lg border-2 border-border bg-surface px-3 py-2.5 text-xs font-bold text-fg-muted hover:border-fg-subtle hover:text-fg"
                          >
                            Back
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ) : nextPendingIndex >= 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        setExecError(null);
                        setReviewingTrancheIdx(nextPendingIndex);
                      }}
                      className="kunai-cta-btn hud-cta-btn inline-flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 font-display text-xs font-bold tracking-wide text-accent-fg transition hover:brightness-110"
                    >
                      {tranches[nextPendingIndex]?.status === 'rejected' ? (
                        <>
                          <RotateCcw className="h-4 w-4" aria-hidden="true" />
                          <span>
                            Retry Shadow Clone #{nextPendingIndex + 1}
                          </span>
                        </>
                      ) : (
                        <>
                          <span>
                            Prepare Shadow Clone #{nextPendingIndex + 1} Strike
                          </span>
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </>
                      )}
                    </button>
                  ) : null}
                </div>
              )}
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
