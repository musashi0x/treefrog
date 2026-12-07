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
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toaster';
import { GUARD_TERMS, TRAP_VERDICT_LABELS } from '@/lib/copy';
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
const DEFAULT_FALLBACK_SOL_USD = 180;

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

function computeInputAmountRaw(
  usdAmount: number,
  inputAsset: GuardInputAsset,
  solPriceUsd: number,
): string {
  const safeUsd = Math.max(1, usdAmount);
  if (inputAsset === 'SOL') {
    const safeSolPrice = solPriceUsd > 0 ? solPriceUsd : DEFAULT_FALLBACK_SOL_USD;
    const lamports = Math.max(1, Math.round((safeUsd / safeSolPrice) * 1_000_000_000));
    return String(lamports);
  }
  const usdcRaw = Math.max(1, Math.round(safeUsd * 1_000_000));
  return String(usdcRaw);
}

function formatInputAssetAmount(
  usdAmount: number,
  inputAsset: GuardInputAsset,
  solPriceUsd: number,
): string {
  if (inputAsset === 'SOL') {
    const safeSolPrice = solPriceUsd > 0 ? solPriceUsd : DEFAULT_FALLBACK_SOL_USD;
    const solAmt = usdAmount / safeSolPrice;
    return `${solAmt.toFixed(solAmt >= 1 ? 3 : 4)} SOL (~${formatUsd(usdAmount)})`;
  }
  return `${formatUsd(usdAmount)} USDC`;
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
  solPriceUsd = DEFAULT_FALLBACK_SOL_USD,
}: SmartSplitDrawerProps) {
  const { connection } = useConnection();
  const { publicKey, connected, sendTransaction } = useWallet();
  const { toast } = useToast();

  const isTrapBlocked =
    report.verdict === 'TRAP_UNSELLABLE' || report.quote.trapped;

  const safeMax5Usd = report.maxSafeBuy.at5Pct.maxBuyUsd;
  const defaultSafeBuyUsd =
    safeMax5Usd > 0 && safeMax5Usd < report.buyUsd
      ? safeMax5Usd
      : report.buyUsd;

  const [activeMode, setActiveMode] = useState<DrawerMode>(mode);
  const [inputAsset, setInputAsset] = useState<GuardInputAsset>('USDC');
  const [slippageBps, setSlippageBps] = useState<number>(100);
  const [safeBuyUsd, setSafeBuyUsd] = useState<number>(defaultSafeBuyUsd);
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

  const completedCount = tranches.filter((t) => t.status === 'completed').length;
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
    setReviewingTrancheIdx(nextMode === 'safe-buy' && !isTrapBlocked ? 0 : null);
    setExecError(null);
  };

  const handleExecuteTranche = async (trancheIndex: number) => {
    if (isTrapBlocked) return;
    if (!connected || !publicKey) {
      setExecError('Connect your Solana wallet first to sign this entry swap.');
      return;
    }

    setIsSigning(true);
    setExecError(null);

    try {
      const amountRaw = computeInputAmountRaw(
        effectiveTrancheUsd,
        inputAsset,
        solPriceUsd,
      );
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
            ? `Safe Buy submitted (${report.token.symbol})`
            : `Entry tranche ${trancheIndex + 1} of ${effectiveTrancheCount} submitted`,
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
        ? 'Wallet signature was rejected. Previous completed tranches are preserved — you can retry when ready.'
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
        title: isRejected ? 'Signature rejected' : 'Entry swap failed',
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
    if (report.maxSafeBuy.at5Pct.maxBuyUsd > 0) {
      pills.push({
        id: 'safe-5',
        label: `5% Safe Max (${formatUsd(report.maxSafeBuy.at5Pct.maxBuyUsd)})`,
        usd: report.maxSafeBuy.at5Pct.maxBuyUsd,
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
  }, [report]);

  return (
    <Sheet open={true} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        open={true}
        flush
        data-testid="smart-split-drawer"
        className="max-h-[92dvh] bg-surface text-fg md:h-full md:max-h-none"
      >
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-accent/40 bg-accent/15 text-accent">
                {activeMode === 'safe-buy' ? (
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Split className="h-4 w-4" aria-hidden="true" />
                )}
              </span>
              <SheetTitle className="font-display text-base font-bold leading-snug text-fg break-words">
                {activeMode === 'safe-buy'
                  ? `Safe-Sized Buy · ${report.token.symbol}`
                  : `Smart Split Entry · ${report.token.symbol}`}
              </SheetTitle>
            </div>
            <SheetDescription className="mt-1 text-xs text-fg-muted">
              Non-custodial Jupiter Swap V2 entry ({inputAsset} →{' '}
              {report.token.symbol}). You review and sign every transaction in
              your wallet.
            </SheetDescription>
          </div>

          <SheetClose asChild>
            <button
              type="button"
              aria-label="Close execution drawer"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-bg text-fg-muted transition hover:border-fg-subtle hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </SheetClose>
        </div>

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pt-3.5 pb-6 sm:space-y-4 sm:px-5 sm:pt-4">
          {/* Token Summary Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-bg px-3 py-2 text-xs sm:px-3.5 sm:py-2.5">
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
            <span
              className={`shinobi-seal-badge shrink-0 rounded-sm border px-2 py-0.5 font-display text-[10px] font-bold uppercase tracking-wider ring-1 ring-inset ${
                report.verdict === 'TRAP_UNSELLABLE' ||
                report.verdict === 'HIGH_RISK'
                  ? 'border-loss/55 bg-loss/14 text-loss ring-loss/30'
                  : report.verdict === 'CAUTION'
                    ? 'border-warn/55 bg-warn/14 text-warn ring-warn/30'
                    : 'border-gain/55 bg-gain/14 text-gain ring-gain/30'
              }`}
            >
              {TRAP_VERDICT_LABELS[report.verdict]}
            </span>
          </div>

          {/* TRAP_UNSELLABLE Hard Block */}
          {isTrapBlocked ? (
            <div
              data-testid="trap-blocked-banner"
              role="alert"
              className="space-y-3 rounded-xl border border-loss/55 bg-loss/10 p-4 text-xs"
            >
              <div className="flex items-start gap-2.5">
                <ShieldAlert
                  className="mt-0.5 h-5 w-5 shrink-0 text-loss"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <h3 className="font-display text-sm font-bold text-loss">
                    Execution Blocked — {GUARD_TERMS.UNSELLABLE_TRAP}
                  </h3>
                  <p className="leading-relaxed text-fg-muted">
                    {report.verdictReasons[0] ??
                      'No viable sell-back route exists ($0 executable exit).'}
                  </p>
                  <p className="text-[11px] text-loss/90">
                    Treefrog Guard disables one-click Safe Buy and Split Entry
                    when no viable sell-back route exists ($0 executable exit).
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled
                data-testid="buy-blocked-button"
                className="inline-flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-lg border border-loss/40 bg-loss/15 px-4 py-2.5 text-xs font-semibold text-loss opacity-80"
              >
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                <span>Buy Disabled (Unsellable Trap)</span>
              </button>
            </div>
          ) : (
            <>
              {/* Mode Switch + Input Asset Selector */}
              <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                <div className="flex w-full min-w-0 rounded-lg border border-border bg-bg p-0.5 sm:inline-flex sm:w-auto">
                  <button
                    type="button"
                    data-testid="drawer-mode-safe-buy"
                    aria-pressed={activeMode === 'safe-buy'}
                    onClick={() => handleModeSwitch('safe-buy')}
                    className={`inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition sm:flex-initial sm:px-3 sm:text-xs ${
                      activeMode === 'safe-buy'
                        ? 'bg-accent/15 text-accent'
                        : 'text-fg-muted hover:text-fg'
                    }`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Buy Safe Max
                  </button>
                  <button
                    type="button"
                    data-testid="drawer-mode-split-entry"
                    aria-pressed={activeMode === 'split-entry'}
                    onClick={() => handleModeSwitch('split-entry')}
                    className={`inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition sm:flex-initial sm:px-3 sm:text-xs ${
                      activeMode === 'split-entry'
                        ? 'bg-accent/15 text-accent'
                        : 'text-fg-muted hover:text-fg'
                    }`}
                  >
                    <Split className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Split Entry (1x / 4x / 10x)
                  </button>
                </div>

                {/* USDC / SOL Input Selector */}
                <div className="flex items-center justify-between gap-2 sm:justify-end">
                  <span className="text-[11px] font-medium text-fg-muted sm:hidden">
                    Pay with
                  </span>
                  <div
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border bg-bg p-0.5"
                    role="group"
                    aria-label="Pay with asset"
                  >
                    {(['USDC', 'SOL'] as const).map((asset) => (
                      <button
                        key={asset}
                        type="button"
                        data-testid={`input-asset-${asset}`}
                        aria-pressed={inputAsset === asset}
                        onClick={() => setInputAsset(asset)}
                        className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-semibold transition ${
                          inputAsset === asset
                            ? 'bg-surface-2 text-accent'
                            : 'text-fg-muted hover:text-fg'
                        }`}
                      >
                        {asset}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Safe-Sized Buy Amount Picker */}
              {activeMode === 'safe-buy' ? (
                <div className="space-y-2.5 rounded-xl border border-border bg-bg p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-fg">
                      Select Safe Entry Size
                    </span>
                    <span className="num min-w-0 break-words font-mono text-accent">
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
                          className={`num rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold transition ${
                            active
                              ? 'border-accent/70 bg-accent/15 text-accent'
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
                /* Smart Split Entry 1x / 4x / 10x Options */
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-display font-semibold text-fg">
                      Compare Entry Tranches ({formatUsd(report.buyUsd)}{' '}
                      total)
                    </span>
                    <InfoTip term="ROUND_TRIP_COST" />
                  </div>

                  <div className="grid gap-2 sm:grid-cols-3 sm:gap-2.5">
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
                          className={`grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 rounded-xl border p-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 sm:flex sm:flex-col sm:items-stretch sm:justify-between sm:gap-0 sm:p-3 ${
                            isSelected
                              ? 'border-accent/75 bg-accent/10 shadow-xs shadow-accent/15'
                              : 'border-border bg-bg hover:border-fg-subtle'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:justify-between">
                              <span className="whitespace-nowrap font-display text-sm font-bold text-fg">
                                {opt.splits}x Entry
                              </span>
                              {isRecommended ? (
                                <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded bg-accent/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-accent">
                                  <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                                  Best
                                </span>
                              ) : null}
                            </div>

                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 sm:mt-2 sm:block">
                              <div className="num font-mono text-sm font-bold text-fg">
                                {formatUsd(opt.trancheBuyUsd)}
                                <span className="text-[10px] font-normal text-fg-muted">
                                  {' '}
                                  / tx
                                </span>
                              </div>

                              <div className="flex items-center gap-1 text-[11px] text-fg-muted sm:mt-1.5">
                                <Clock className="h-3 w-3 shrink-0 text-fg-subtle" aria-hidden="true" />
                                <span>
                                  {opt.splits === 1
                                    ? 'Now (1 tx)'
                                    : `${opt.intervalMinutes} min wait`}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="min-w-0 space-y-0.5 text-right text-[11px] sm:mt-2.5 sm:space-y-1 sm:border-t sm:border-border/70 sm:pt-2 sm:text-left">
                            <div className="flex items-center justify-end gap-1.5 sm:justify-between sm:gap-2">
                              <span className="text-fg-subtle">Est. Cost</span>
                              <span
                                className={`num whitespace-nowrap font-mono font-semibold ${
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
                                className="num min-w-0 break-words font-mono text-[10px] font-semibold text-gain"
                              >
                                {opt.savingsUsdVsSingle > 0
                                  ? `+${formatUsd(opt.savingsUsdVsSingle)} saved vs 1x`
                                  : 'Minimal split gain'}
                              </div>
                            ) : (
                              <div className="text-[10px] text-fg-subtle">
                                Single-tx baseline
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Slippage Control */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-bg px-3.5 py-2 text-xs">
                <span className="text-fg-muted">Max Slippage Tolerance</span>
                <div className="flex items-center gap-1">
                  {SLIPPAGE_PRESETS_BPS.map((bps) => (
                    <button
                      key={bps}
                      type="button"
                      aria-pressed={slippageBps === bps}
                      onClick={() => setSlippageBps(bps)}
                      className={`num rounded px-2 py-0.5 font-mono text-[11px] font-semibold transition ${
                        slippageBps === bps
                          ? 'bg-accent/15 text-accent'
                          : 'text-fg-muted hover:text-fg'
                      }`}
                    >
                      {(bps / 100).toFixed(bps === 50 ? 1 : 0)}%
                    </button>
                  ))}
                </div>
              </div>

              {/* Execution Area */}
              {!connected || !publicKey ? (
                <div className="flex flex-col items-center gap-2.5 rounded-xl border border-border bg-bg p-3.5 text-center sm:gap-3 sm:p-5">
                  <Wallet className="h-6 w-6 text-accent" aria-hidden="true" />
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-fg">
                      Connect your Solana wallet to sign
                    </p>
                    <p className="text-xs text-fg-muted">
                      Non-custodial execution via Phantom, Solflare, or Backpack.
                    </p>
                  </div>
                  <WalletMultiButton>Connect Wallet</WalletMultiButton>
                </div>
              ) : allComplete ? (
                <div
                  data-testid="all-tranches-complete"
                  className="space-y-3 rounded-xl border border-gain/45 bg-gain/10 p-4 text-xs"
                >
                  <div className="flex items-center gap-2 font-display text-sm font-bold text-gain">
                    <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                    <span>
                      {effectiveTrancheCount === 1
                        ? `Safe Buy Complete (${formatUsd(effectiveTotalUsd)})`
                        : `All ${effectiveTrancheCount} Entry Tranches Submitted`}
                    </span>
                  </div>
                  <p className="text-fg-muted">
                    Your {inputAsset} → {report.token.symbol} entry swaps have
                    been signed and broadcast to Solana Mainnet.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Tranche Progress Bar for Split Entry */}
                  {effectiveTrancheCount > 1 ? (
                    <div className="rounded-lg border border-border bg-bg p-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-fg">
                          {completedCount} of {effectiveTrancheCount} tranches
                          signed &amp; submitted
                        </span>
                        <span className="num font-mono text-fg-muted">
                          {formatUsd(effectiveTrancheUsd)} each
                        </span>
                      </div>
                      <div className="mt-2 flex gap-1">
                        {tranches.map((t) => (
                          <span
                            key={t.index}
                            className={`h-1.5 flex-1 rounded-full ${
                              t.status === 'completed'
                                ? 'bg-gain'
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
                      className="flex items-start gap-2 rounded-lg border border-warn/45 bg-warn/10 p-3 text-xs text-warn"
                    >
                      <AlertCircle
                        className="mt-0.5 h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{execError}</span>
                    </div>
                  ) : null}

                  {/* Pre-Sign Confirmation Card */}
                  {reviewingTrancheIdx !== null ? (
                    <div
                      data-testid="pre-sign-confirmation"
                      className="space-y-3 rounded-xl border border-accent/45 bg-bg p-4 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold text-fg">
                          Pre-Sign Confirmation
                          {effectiveTrancheCount > 1
                            ? ` · Tranche ${reviewingTrancheIdx + 1}/${effectiveTrancheCount}`
                            : ''}
                        </span>
                        <span className="shrink-0 rounded bg-accent/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-accent">
                          Jupiter Swap V2
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        <div className="col-span-2 min-w-0 rounded-lg border border-border bg-surface p-2.5 sm:col-span-1">
                          <span className="block text-[10px] uppercase tracking-wider text-fg-subtle">
                            You Pay
                          </span>
                          <strong className="num mt-0.5 block break-words font-mono text-xs leading-snug text-fg">
                            {formatInputAssetAmount(
                              effectiveTrancheUsd,
                              inputAsset,
                              solPriceUsd,
                            )}
                          </strong>
                        </div>
                        <div className="min-w-0 rounded-lg border border-border bg-surface p-2.5">
                          <span className="block text-[10px] uppercase tracking-wider text-fg-subtle">
                            Target Token
                          </span>
                          <strong className="mt-0.5 block break-words font-display text-xs leading-snug text-fg">
                            {report.token.symbol}
                          </strong>
                        </div>
                        <div className="min-w-0 rounded-lg border border-border bg-surface p-2.5">
                          <span className="block text-[10px] uppercase tracking-wider text-fg-subtle">
                            Est. Round-Trip Cost
                          </span>
                          <strong
                            className={`num mt-0.5 block font-mono text-xs leading-snug ${
                              selectedOption.estimatedRoundTripLossPct >= 15
                                ? 'text-loss'
                                : selectedOption.estimatedRoundTripLossPct >= 5
                                  ? 'text-warn'
                                  : 'text-gain'
                            }`}
                          >
                            {selectedOption.estimatedRoundTripLossPct.toFixed(1)}
                            %
                          </strong>
                        </div>
                      </div>

                      {report.verdict === 'HIGH_RISK' ? (
                        <div className="flex items-start gap-2 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[11px] text-warn">
                          <AlertTriangle
                            className="mt-0.5 h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>
                            High-risk pool warning: verify your position size is
                            at or below {GUARD_TERMS.MAX_SAFE_BUY} before
                            signing.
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
                          className="inline-flex min-w-0 flex-1 items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-xs font-bold text-accent-fg shadow-sm shadow-accent/20 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {isSigning ? (
                            <>
                              <Loader2
                                className="h-4 w-4 shrink-0 animate-spin"
                                aria-hidden="true"
                              />
                              <span>Awaiting Wallet Signature...</span>
                            </>
                          ) : (
                            <>
                              <Zap className="h-4 w-4 shrink-0" aria-hidden="true" />
                              <span>Confirm &amp; Sign in Wallet</span>
                            </>
                          )}
                        </button>
                        {effectiveTrancheCount > 1 ? (
                          <button
                            type="button"
                            disabled={isSigning}
                            onClick={() => setReviewingTrancheIdx(null)}
                            className="shrink-0 rounded-lg border border-border bg-surface px-3 py-2.5 text-xs font-semibold text-fg-muted hover:text-fg"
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
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-xs font-bold text-accent-fg shadow-sm shadow-accent/20 transition hover:brightness-110"
                    >
                      {tranches[nextPendingIndex]?.status === 'rejected' ? (
                        <>
                          <RotateCcw className="h-4 w-4" aria-hidden="true" />
                          <span>Retry Tranche {nextPendingIndex + 1}</span>
                        </>
                      ) : (
                        <>
                          <span>
                            Review &amp; Sign Tranche {nextPendingIndex + 1}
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
