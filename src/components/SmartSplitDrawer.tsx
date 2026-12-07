'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { PublicKey, VersionedTransaction } from '@solana/web3.js';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  RotateCcw,
  Scissors,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { Address } from '@/components/ui/Address';
import { ExitImpactCurveChart } from '@/components/ui/ExitCurveChart';
import { InfoTip } from '@/components/ui/InfoTip';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/ui/Sheet';
import { SwapRouteDiagram } from '@/components/ui/SwapRouteDiagram';
import { useToast } from '@/components/ui/Toaster';
import { WhatIfExitSlider } from '@/components/ui/WhatIfExitSlider';
import { TERMS } from '@/lib/copy';
import {
  SOL_MINT,
  type ApiErrorResponse,
  type SmartSplitOption,
  type SmartSplitResponse,
  type SwapTxResponse,
  type TokenExitBreakdown,
} from '@/lib/types';
import { buildWalletPath } from '@/lib/wallet-url';
import {
  formatTokenAmount,
  formatUsd,
  isTokenTrapped,
} from '@/components/WowHeroCards';

export type DrawerMode = 'smart-split' | 'exit-now';

interface TrancheExecutionState {
  index: number;
  status: 'pending' | 'completed' | 'rejected';
  signature?: string;
  notice?: string;
}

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

export interface SmartSplitDrawerProps {
  token: TokenExitBreakdown | null;
  mode: DrawerMode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onClose: () => void;
  onTxSuccess?: (signature: string, token: TokenExitBreakdown) => void;
  isSimulatedPosition?: boolean;
}

export function SmartSplitDrawer({
  token,
  mode,
  open,
  onOpenChange,
  onClose,
  onTxSuccess,
  isSimulatedPosition = false,
}: SmartSplitDrawerProps) {
  const { connection } = useConnection();
  const { publicKey, connected, sendTransaction, signTransaction } = useWallet();
  const { toast } = useToast();
  const toastRef = useRef(toast);
  useEffect(() => {
    toastRef.current = toast;
  }, [toast]);
  const simRequestSeqRef = useRef(0);

  const [mounted, setMounted] = useState(false);
  const [simulation, setSimulation] = useState<SmartSplitResponse | null>(null);
  const [isSimulating, setIsSimulating] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  const [selectedSplits, setSelectedSplits] = useState<1 | 4 | 10>(4);
  const [tranches, setTranches] = useState<TrancheExecutionState[]>(() =>
    createInitialTranches(4),
  );
  const [activeTrancheIndex, setActiveTrancheIndex] = useState(0);
  const [pendingConfirmation, setPendingConfirmation] = useState(false);
  const [isSigning, setIsSigning] = useState(false);
  const [txError, setTxError] = useState<string | null>(null);
  const [rejectionNotice, setRejectionNotice] = useState<string | null>(null);
  const [showWhatIf, setShowWhatIf] = useState(false);
  const [walletBalanceState, setWalletBalanceState] = useState<{
    status: 'idle' | 'loading' | 'loaded' | 'error';
    rawBalance?: string;
    uiBalance?: number;
  }>({ status: 'idle' });

  const isOpen = open ?? token !== null;

  const handleOpenChange = (nextOpen: boolean) => {
    onOpenChange?.(nextOpen);
    if (!nextOpen) {
      onClose();
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
  }, []);

  const tokenMint = token?.mint ?? null;
  const tokenRawBalance = token?.rawBalance ?? null;
  const tokenDecimals = token?.decimals ?? 0;
  const tokenSpotPriceUsd = token?.spotPriceUsd ?? 0;
  const tokenPoolAddress = token?.primaryPool?.poolAddress;
  const tokenVolume24hUsd = token?.primaryPool?.volume24hUsd ?? 0;
  const tokenReserveInUsd = token?.primaryPool?.reserveInUsd;
  const tokenPriceChange24hPct = token?.primaryPool?.priceChange24hPct;
  const tokenIsDrained = token?.primaryPool?.isDrained;
  const tokenIsTrapped = token ? isTokenTrapped(token) : false;

  // Primitive serialized payload prevents parent re-renders with cloned token objects from aborting in-flight fetches
  const simPayloadJson = useMemo(() => {
    if (!tokenMint || !tokenRawBalance) {
      return null;
    }
    return JSON.stringify({
      inputMint: tokenMint,
      decimals: tokenDecimals,
      rawBalance: tokenRawBalance,
      spotPriceUsd: tokenSpotPriceUsd,
      poolAddress: tokenPoolAddress,
      volume24hUsd: tokenVolume24hUsd,
      reserveInUsd: tokenReserveInUsd,
      priceChange24hPct: tokenPriceChange24hPct,
      isDrained: tokenIsDrained,
    });
  }, [
    tokenMint,
    tokenDecimals,
    tokenRawBalance,
    tokenSpotPriceUsd,
    tokenPoolAddress,
    tokenVolume24hUsd,
    tokenReserveInUsd,
    tokenPriceChange24hPct,
    tokenIsDrained,
  ]);

  // Reset state whenever selected token identity or mode changes
  useEffect(() => {
    if (!tokenMint) {
      return;
    }

    const defaultSplits: 1 | 4 | 10 = mode === 'exit-now' ? 1 : 4;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelectedSplits(defaultSplits);
    setTranches(createInitialTranches(defaultSplits));
    setActiveTrancheIndex(0);
    setTxError(null);
    setRejectionNotice(null);
    setSimError(null);
    setSimulation(null);
    setShowWhatIf(false);
    setPendingConfirmation(
      mode === 'exit-now' && !tokenIsTrapped && !isSimulatedPosition,
    );
  }, [tokenMint, tokenRawBalance, tokenIsTrapped, mode, isSimulatedPosition]);

  // In simulated Token Mode, verify connected wallet's actual balance before allowing live swaps
  useEffect(() => {
    if (!isSimulatedPosition || !isOpen || !tokenMint || !connected || !publicKey) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setWalletBalanceState({ status: 'idle' });
      return;
    }

    let cancelled = false;
    setWalletBalanceState({ status: 'loading' });

    const loadBalance = async () => {
      try {
        if (tokenMint === SOL_MINT) {
          const lamports = await connection.getBalance(publicKey);
          if (cancelled) return;
          setWalletBalanceState({
            status: 'loaded',
            rawBalance: String(lamports),
            uiBalance: lamports / 1e9,
          });
          return;
        }
        const accounts = await connection.getParsedTokenAccountsByOwner(
          publicKey,
          { mint: new PublicKey(tokenMint) },
        );
        if (cancelled) return;
        let totalRaw = 0n;
        for (const item of accounts.value) {
          const parsed = item.account.data.parsed as {
            info?: { tokenAmount?: { amount?: string } };
          };
          const amt = parsed?.info?.tokenAmount?.amount;
          if (amt && /^\d+$/.test(amt)) {
            totalRaw += BigInt(amt);
          }
        }
        setWalletBalanceState({
          status: 'loaded',
          rawBalance: totalRaw.toString(),
          uiBalance: Number(totalRaw) / 10 ** Math.max(0, tokenDecimals),
        });
      } catch {
        if (cancelled) return;
        setWalletBalanceState({ status: 'error' });
      }
    };

    void loadBalance();
    return () => {
      cancelled = true;
    };
  }, [
    isSimulatedPosition,
    isOpen,
    tokenMint,
    tokenDecimals,
    connected,
    publicKey,
    connection,
  ]);

  // Fetch 1x / 4x / 10x Smart Split simulation when in smart-split mode
  useEffect(() => {
    if (!simPayloadJson || mode !== 'smart-split' || !isOpen) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setIsSimulating(false);
      return;
    }

    const seq = ++simRequestSeqRef.current;
    const controller = new AbortController();
    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 20_000);

    setIsSimulating(true);
    setSimError(null);

    fetch('/api/exit/smart-split', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: simPayloadJson,
    })
      .then(async (res) => {
        if (!res.ok) {
          const payload = (await res
            .json()
            .catch(() => null)) as ApiErrorResponse | null;
          throw new Error(
            payload?.error || `Smart Split simulation failed (HTTP ${res.status})`,
          );
        }
        return (await res.json()) as SmartSplitResponse;
      })
      .then((data) => {
        if (simRequestSeqRef.current !== seq) return;
        setSimulation(data);
        setSelectedSplits(data.recommendedSplits);
        setTranches(createInitialTranches(data.recommendedSplits));
        setActiveTrancheIndex(0);
        setPendingConfirmation(false);
      })
      .catch((err: unknown) => {
        if (simRequestSeqRef.current !== seq) return;
        if (controller.signal.aborted && !timedOut) return;
        const message = timedOut
          ? 'Smart Split simulation timed out. Please retry.'
          : err instanceof Error
            ? err.message
            : 'Unable to simulate Smart Split options.';
        setSimError(message);
        toastRef.current({
          variant: 'error',
          title: 'Smart Split simulation failed',
          description: message,
          action: {
            label: 'Retry',
            onClick: () => setRetryTick((prev) => prev + 1),
          },
        });
      })
      .finally(() => {
        clearTimeout(timeoutId);
        if (simRequestSeqRef.current === seq) {
          setIsSimulating(false);
        }
      });

    return () => {
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [simPayloadJson, mode, isOpen, retryTick]);

  const fallbackExitNowOption: SmartSplitOption | null = useMemo(() => {
    if (!token) return null;
    const trapped = isTokenTrapped(token);
    return {
      splits: 1,
      splitPct: 100,
      chunkRawAmount: token.rawBalance,
      chunkUsdPaper: token.paperValueUsd,
      perChunkExpectedOutUsd: trapped ? 0 : token.realExitValueUsd,
      totalExpectedOutUsd: trapped ? 0 : token.realExitValueUsd,
      estimatedPriceImpactPct: token.priceImpactPct,
      intervalMinutes: 0,
      savingsUsdVsSingle: 0,
      routeAvailable: !trapped,
    };
  }, [token]);

  const activeOption: SmartSplitOption | null = useMemo(() => {
    if (!token) return null;
    if (mode === 'exit-now') {
      return fallbackExitNowOption;
    }
    if (!simulation) return null;
    return (
      simulation.options.find((opt) => opt.splits === selectedSplits) ??
      simulation.options[0]
    );
  }, [token, mode, fallbackExitNowOption, simulation, selectedSplits]);

  if (!token) {
    return (
      <Sheet open={false} onOpenChange={handleOpenChange}>
        <SheetContent
          open={false}
          aria-label="Smart Split Exit Panel"
          data-testid="smart-split-drawer"
        >
          <SheetTitle className="sr-only">Smart Split Exit</SheetTitle>
          <SheetDescription className="sr-only">
            Non-custodial exit comparison and signing panel.
          </SheetDescription>
        </SheetContent>
      </Sheet>
    );
  }

  const trapped = isTokenTrapped(token);
  const completedCount = tranches.filter((t) => t.status === 'completed').length;
  const allCompleted =
    tranches.length > 0 && completedCount === tranches.length;

  const trancheUiAmount = activeOption
    ? token.uiBalance / activeOption.splits
    : token.uiBalance;

  const simulatedBalanceInsufficient = (() => {
    if (!isSimulatedPosition || !activeOption) return false;
    if (walletBalanceState.status !== 'loaded' || !walletBalanceState.rawBalance) {
      return false;
    }
    try {
      return BigInt(walletBalanceState.rawBalance) < BigInt(activeOption.chunkRawAmount);
    } catch {
      return true;
    }
  })();

  const simulatedExecutionBlocked =
    isSimulatedPosition &&
    connected &&
    Boolean(publicKey) &&
    (walletBalanceState.status !== 'loaded' || simulatedBalanceInsufficient);

  const handleSelectStrategy = (splits: 1 | 4 | 10) => {
    setSelectedSplits(splits);
    setTranches(createInitialTranches(splits));
    setActiveTrancheIndex(0);
    setPendingConfirmation(false);
    setTxError(null);
    setRejectionNotice(null);
  };

  const handleExecuteActiveTranche = async () => {
    if (
      !activeOption ||
      !publicKey ||
      !activeOption.routeAvailable ||
      simulatedExecutionBlocked
    ) {
      return;
    }

    setIsSigning(true);
    setTxError(null);
    setRejectionNotice(null);

    try {
      const res = await fetch('/api/exit/swap-tx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userPublicKey: publicKey.toBase58(),
          inputMint: token.mint,
          amount: activeOption.chunkRawAmount,
          slippageBps: 100,
        }),
      });

      if (!res.ok) {
        const errPayload = (await res
          .json()
          .catch(() => null)) as ApiErrorResponse | null;
        throw new Error(
          errPayload?.error || `Failed to prepare swap transaction (HTTP ${res.status})`,
        );
      }

      const swapTx = (await res.json()) as SwapTxResponse;
      const bytes = decodeBase64ToBytes(swapTx.unsignedTransactionBase64);
      const transaction = VersionedTransaction.deserialize(bytes);

      let signature = '';
      if (sendTransaction) {
        signature = await sendTransaction(transaction, connection);
      } else if (signTransaction) {
        const signed = await signTransaction(transaction);
        signature = await connection.sendRawTransaction(signed.serialize());
      } else {
        throw new Error(
          'Connected wallet does not support signing Solana transactions.',
        );
      }

      setTranches((prev) =>
        prev.map((item) =>
          item.index === activeTrancheIndex
            ? {
                ...item,
                status: 'completed',
                signature,
                notice: undefined,
              }
            : item,
        ),
      );
      setPendingConfirmation(false);

      if (activeTrancheIndex + 1 < activeOption.splits) {
        setActiveTrancheIndex(activeTrancheIndex + 1);
      }

      toast({
        variant: 'success',
        title:
          activeOption.splits === 1
            ? `${token.symbol} exit transaction submitted`
            : `Tranche ${activeTrancheIndex + 1}/${activeOption.splits} submitted`,
        description: `${formatTokenAmount(trancheUiAmount)} ${token.symbol} swap sent via wallet.`,
        link: {
          label: 'View on Solscan',
          href: `https://solscan.io/tx/${encodeURIComponent(signature)}`,
        },
      });

      onTxSuccess?.(signature, token);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Transaction signing failed.';
      const isUserRejection =
        /reject|cancel|declined|denied|abort/i.test(message);

      if (isUserRejection) {
        const notice = `Signature cancelled in wallet. Progress preserved — you can retry Tranche ${activeTrancheIndex + 1} whenever ready.`;
        setRejectionNotice(notice);
        setTranches((prev) =>
          prev.map((item) =>
            item.index === activeTrancheIndex
              ? { ...item, status: 'rejected', notice }
              : item,
          ),
        );
        setPendingConfirmation(false);
        toast({
          variant: 'warn',
          title: 'Signature cancelled',
          description: notice,
        });
      } else {
        setTxError(message);
        toast({
          variant: 'error',
          title: 'Swap transaction failed',
          description: message,
        });
      }
    } finally {
      setIsSigning(false);
    }
  };

  return (
    <Sheet open={isOpen} onOpenChange={handleOpenChange}>
      <SheetContent
        open={isOpen}
        aria-label="Smart Split Exit Panel"
        data-testid="smart-split-drawer"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {mode === 'exit-now' ? (
                <Zap className="h-4 w-4 text-warn" aria-hidden="true" />
              ) : (
                <Scissors className="h-4 w-4 text-accent" aria-hidden="true" />
              )}
              <SheetTitle className="font-display text-base font-bold text-fg sm:text-lg">
                {mode === 'exit-now'
                  ? `Exit Now — ${token.symbol}`
                  : `Smart Split Exit — ${token.symbol}`}
              </SheetTitle>
            </div>
            <SheetDescription className="mt-1 text-xs text-fg-muted">
              Balance:{' '}
              <span className="num text-fg">
                {formatTokenAmount(token.uiBalance)} {token.symbol}
              </span>{' '}
              • {TERMS.PAPER_VALUE}:{' '}
              <span className="num text-fg">
                {formatUsd(token.paperValueUsd)}
              </span>
              {token.primaryPool ? (
                <>
                  {' '}
                  • {token.primaryPool.dex} Liquidity:{' '}
                  <span className="num text-fg">
                    {formatUsd(token.primaryPool.reserveInUsd)}
                  </span>
                </>
              ) : null}
            </SheetDescription>
            <div className="mt-2">
              <Address address={token.mint} type="token" label={token.symbol} />
            </div>
          </div>

          <SheetClose asChild>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Smart Split panel"
              title="Close"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-2 text-fg-muted transition hover:border-fg-subtle hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </SheetClose>
        </div>

        {/* Trapped Warning Guard */}
        {trapped ? (
          <div className="mt-4 rounded-xl border border-loss/45 bg-loss/10 p-4 text-sm text-loss">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              {TERMS.TRAPPED} — $0 Real Exit
            </div>
            <p className="mt-1 text-xs text-fg-muted">
              Jupiter Swap V2 returned no viable exit route or price impact exceeds 95%. Swap execution is blocked to protect you from total loss.
            </p>
          </div>
        ) : null}

        {/* Smart Split 3-Option Comparison */}
        {mode === 'smart-split' ? (
          <div className="mt-5">
            <div className="mb-2.5 flex items-center justify-between text-xs text-fg-muted">
              <span>Compare Exit Strategies</span>
              <span className="inline-flex items-center gap-1">
                {TERMS.PRICE_IMPACT}
                <InfoTip term="PRICE_IMPACT" />
              </span>
            </div>
            {isSimulating ? (
              <div
                data-testid="smart-split-skeleton"
                aria-busy="true"
                className="grid gap-3 sm:grid-cols-3"
              >
                {[0, 1, 2].map((idx) => (
                  <div
                    key={idx}
                    className="h-36 animate-pulse rounded-xl border border-border bg-surface-2/70 p-4"
                  />
                ))}
              </div>
            ) : simError ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-loss/45 bg-loss/10 p-4"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-loss"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-sm font-semibold text-fg">
                      Could not load Smart Split simulation
                    </p>
                    <p className="text-xs text-fg-muted">{simError}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setRetryTick((prev) => prev + 1)}
                  aria-label="Retry"
                  title="Retry simulation"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-loss/50 bg-loss/15 text-loss transition hover:bg-loss/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-loss/60"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ) : simulation ? (
              <div>
                {simulation.curve && simulation.curve.length >= 2 ? (
                  <ExitImpactCurveChart
                    curve={simulation.curve}
                    selectedSplits={selectedSplits}
                    paperValueUsd={simulation.paperValueUsd}
                    onSelectSplits={handleSelectStrategy}
                  />
                ) : null}

                {simulation.timeRisk ? (
                  <div
                    data-testid="time-risk-verdict"
                    className={`mb-3 rounded-xl border p-3.5 text-xs ${
                      simulation.timeRisk.verdict === 'EXIT_NOW'
                        ? 'border-loss/40 bg-loss/10'
                        : 'border-accent/35 bg-accent/10'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {simulation.timeRisk.verdict === 'EXIT_NOW' ? (
                          <Zap
                            className="h-4 w-4 shrink-0 text-loss"
                            aria-hidden="true"
                          />
                        ) : (
                          <Scissors
                            className="h-4 w-4 shrink-0 text-accent"
                            aria-hidden="true"
                          />
                        )}
                        <span className="font-semibold text-fg">
                          {simulation.timeRisk.verdict === 'EXIT_NOW'
                            ? 'Exit Now Recommended'
                            : simulation.timeRisk.verdict === 'SPLIT_4X'
                              ? 'Split 4x Recommended'
                              : 'Split 10x Recommended'}
                        </span>
                      </div>
                      <span className="rounded border border-border bg-surface-2 px-1.5 py-0.5 text-[10px] font-medium text-fg-muted">
                        Powered by CoinGecko OHLCV
                      </span>
                    </div>
                    <p className="mt-1.5 leading-relaxed text-fg">
                      {simulation.timeRisk.reason}
                    </p>
                    <div className="num mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-fg-muted">
                      <span>
                        Drift{' '}
                        <strong
                          className={
                            simulation.timeRisk.hourlyDriftPct < 0
                              ? 'text-loss'
                              : 'text-gain'
                          }
                        >
                          {simulation.timeRisk.hourlyDriftPct >= 0 ? '+' : ''}
                          {simulation.timeRisk.hourlyDriftPct.toFixed(1)}%/hr
                        </strong>
                      </span>
                      <span>
                        Vol{' '}
                        <strong className="text-fg">
                          {simulation.timeRisk.hourlyVolatilityPct.toFixed(1)}%/hr
                        </strong>
                      </span>
                      {simulation.timeRisk.isDrainedPool ? (
                        <span className="font-medium text-loss">
                          Active LP drain penalty
                        </span>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                <div className="grid gap-3 sm:grid-cols-3">
                {simulation.options.map((opt) => {
                  const isSelected = selectedSplits === opt.splits;
                  const isRecommended =
                    simulation.recommendedSplits === opt.splits;
                  const impactPct = opt.estimatedPriceImpactPct * 100;
                  const hasTimeRisk =
                    (opt.timeRiskCostUsd ?? 0) > 0 &&
                    opt.netExpectedOutUsd !== undefined;
                  const headlineUsd = hasTimeRisk
                    ? opt.netExpectedOutUsd!
                    : opt.totalExpectedOutUsd;
                  const netSavings = opt.netSavingsUsdVsSingle ?? 0;
                  const isVolatilityDrivenTimeRisk =
                    (simulation.timeRisk?.hourlyDriftPct ?? 0) >= 0 &&
                    !simulation.timeRisk?.isDrainedPool;

                  return (
                    <button
                      key={opt.splits}
                      type="button"
                      data-testid={`split-option-${opt.splits}x`}
                      aria-pressed={isSelected}
                      onClick={() => handleSelectStrategy(opt.splits)}
                      className={`relative flex flex-col justify-between overflow-hidden rounded-xl border p-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                        isSelected
                          ? 'border-accent bg-gradient-to-b from-accent/14 via-accent/6 to-bg ring-1 ring-accent/45 shadow-md shadow-accent/10'
                          : isRecommended
                            ? 'border-accent/45 bg-gradient-to-b from-accent/8 to-bg hover:border-accent/70'
                            : 'border-border bg-bg hover:border-fg-subtle'
                      }`}
                    >
                      {isRecommended ? (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-accent/40 via-accent to-gain/70"
                        />
                      ) : null}
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="num text-sm font-bold text-fg">
                            {opt.splits}x ({opt.splitPct}%)
                          </span>
                          {isRecommended ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-accent/45 bg-accent/15 px-2 py-0.5 text-[10px] font-semibold text-accent shadow-xs shadow-accent/10">
                              <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                              Recommended
                            </span>
                          ) : null}
                        </div>

                        <div className="num mt-3 text-2xl font-bold text-gain">
                          {opt.routeAvailable
                            ? formatUsd(headlineUsd)
                            : '$0 Real Exit'}
                        </div>

                        {hasTimeRisk && opt.routeAvailable ? (
                          <div className="mt-1.5 space-y-1 rounded-md border border-border/70 bg-surface px-2 py-1.5 text-[11px]">
                            <div className="flex items-center justify-between text-fg-muted">
                              <span>Raw quote</span>
                              <span className="num text-fg">
                                {formatUsd(opt.totalExpectedOutUsd)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-fg-muted">
                              <span>Time risk</span>
                              <span className="num font-semibold text-loss">
                                -{formatUsd(opt.timeRiskCostUsd!)}
                              </span>
                            </div>
                          </div>
                        ) : null}

                        <div className="mt-1.5 flex items-center justify-between text-xs">
                          <span className="text-fg-muted">
                            {TERMS.PRICE_IMPACT}
                          </span>
                          <span
                            className={`num font-semibold ${
                              impactPct >= 20
                                ? 'text-loss'
                                : impactPct >= 5
                                  ? 'text-warn'
                                  : 'text-gain'
                            }`}
                          >
                            {opt.routeAvailable
                              ? `${impactPct.toFixed(1)}%`
                              : TERMS.TRAPPED}
                          </span>
                        </div>

                        <div className="mt-1 flex items-center justify-between gap-2 text-xs text-fg-muted">
                          <span className="shrink-0">Interval</span>
                          <span className="num inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-fg">
                            <Clock
                              className="h-3 w-3 shrink-0 text-fg-muted"
                              aria-hidden="true"
                            />
                            {opt.intervalMinutes === 0
                              ? 'Now (1 tx)'
                              : `${opt.intervalMinutes} min`}
                          </span>
                        </div>
                      </div>

                      <div className="mt-3 border-t border-border pt-2.5">
                        {!opt.routeAvailable ? (
                          <span className="text-xs font-semibold text-loss">
                            {TERMS.TRAPPED}
                          </span>
                        ) : hasTimeRisk ? (
                          netSavings > 0 ? (
                            <span
                              data-testid={`savings-${opt.splits}x`}
                              className="num inline-flex items-center rounded border border-gain/40 bg-gain/15 px-2 py-0.5 text-xs font-semibold text-gain"
                            >
                              +{formatUsd(netSavings)} net saved vs 1x
                            </span>
                          ) : netSavings < 0 ? (
                            <span
                              data-testid={`savings-${opt.splits}x`}
                              className="num inline-flex items-center rounded border border-loss/40 bg-loss/10 px-2 py-0.5 text-[11px] font-semibold text-loss"
                            >
                              {formatUsd(netSavings)} net vs 1x (
                              {isVolatilityDrivenTimeRisk
                                ? 'vol risk > slippage'
                                : 'decay > slippage'}
                              )
                            </span>
                          ) : (
                            <span className="text-xs text-fg-subtle">
                              No net savings vs 1x
                            </span>
                          )
                        ) : opt.savingsUsdVsSingle > 0 ? (
                          <span
                            data-testid={`savings-${opt.splits}x`}
                            className="num inline-flex items-center rounded border border-gain/40 bg-gain/15 px-2 py-0.5 text-xs font-semibold text-gain"
                          >
                            +{formatUsd(opt.savingsUsdVsSingle)} saved vs 1x
                          </span>
                        ) : (
                          <span className="text-xs text-fg-subtle">
                            {opt.splits === 1
                              ? '100% single order baseline'
                              : 'No additional savings vs 1x'}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
                </div>

                {/* Route preview & optional What-If custom sell slider */}
                <div className="mt-3 space-y-2.5">
                  <SwapRouteDiagram
                    token={token}
                    compact
                    displayOutUsd={simulation.options[0]?.totalExpectedOutUsd}
                  />

                  <div>
                    <button
                      type="button"
                      data-testid="toggle-drawer-what-if"
                      aria-expanded={showWhatIf}
                      aria-label={
                        showWhatIf
                          ? 'Hide Custom Sell % Simulator'
                          : 'Simulate Custom Sell % (10%–100%)'
                      }
                      title={
                        showWhatIf
                          ? 'Hide Custom Sell % Simulator'
                          : 'Simulate Custom Sell % (10%–100%)'
                      }
                      onClick={() => setShowWhatIf((prev) => !prev)}
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                        showWhatIf
                          ? 'border-accent bg-accent/15 text-accent'
                          : 'border-border bg-surface-2 text-fg-muted hover:border-accent/50 hover:text-accent'
                      }`}
                    >
                      <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                    </button>

                    {showWhatIf ? (
                      <div className="mt-2.5">
                        <WhatIfExitSlider
                          token={token}
                          curve={simulation.curve}
                        />
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Step-by-Step Execution & Pre-Sign Confirmation */}
        {activeOption && activeOption.routeAvailable && !trapped ? (
          <div className="mt-5 space-y-4 rounded-xl border border-border bg-bg p-4">
            {/* Tranche Progress */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-semibold text-fg">
                  Non-Custodial Execution ({activeOption.splits}x Plan)
                </h3>
                <p className="text-xs text-fg-muted">
                  {completedCount} of {activeOption.splits} tranche
                  {activeOption.splits === 1 ? '' : 's'} signed &amp; submitted
                </p>
              </div>
              {activeOption.intervalMinutes > 0 && !allCompleted ? (
                <span className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-2 px-2.5 py-1 text-xs text-fg-muted">
                  <Clock className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  Wait ~{activeOption.intervalMinutes} min between tranches
                </span>
              ) : null}
            </div>

            {/* Visual Tranche Progress Bar */}
            <div className="space-y-1.5" data-testid="tranche-progress-bar">
              <div className="flex items-center justify-between text-[11px] text-fg-muted">
                <span>Execution Progress</span>
                <span className="num font-semibold text-fg">
                  {Math.round((completedCount / Math.max(1, activeOption.splits)) * 100)}%
                </span>
              </div>
              <div
                className="flex h-2 w-full gap-1"
                role="progressbar"
                aria-label="Tranche execution progress"
                aria-valuemin={0}
                aria-valuemax={activeOption.splits}
                aria-valuenow={completedCount}
              >
                {tranches.map((tranche) => {
                  const isCurrent =
                    !allCompleted && tranche.index === activeTrancheIndex;
                  const segClass =
                    tranche.status === 'completed'
                      ? 'bg-gain shadow-xs shadow-gain/30'
                      : tranche.status === 'rejected'
                        ? 'bg-warn/80'
                        : isCurrent
                          ? 'bg-accent/70'
                          : 'bg-surface-2';
                  return (
                    <span
                      key={tranche.index}
                      className={`h-full flex-1 rounded-full transition-colors duration-200 ${segClass}`}
                    />
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {tranches.map((tranche) => (
                <div
                  key={tranche.index}
                  data-testid={`tranche-step-${tranche.index + 1}`}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                    tranche.status === 'completed'
                      ? 'border-gain/45 bg-gain/15 text-gain'
                      : tranche.index === activeTrancheIndex
                        ? 'border-accent/55 bg-accent/15 text-accent'
                        : 'border-border bg-surface text-fg-muted'
                  }`}
                >
                  {tranche.status === 'completed' ? (
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : null}
                  <span>
                    Tranche {tranche.index + 1}/{activeOption.splits}
                  </span>
                </div>
              ))}
            </div>

            {/* Simulated Token Mode Guard Banner */}
            {isSimulatedPosition ? (
              <div
                data-testid="simulated-position-guard"
                className="flex items-start gap-2 rounded-xl border border-warn/45 bg-warn/10 p-3 text-xs text-warn"
              >
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <p className="font-semibold">
                    Simulated Token Mode position ({formatUsd(token.paperValueUsd)}) — not your scanned wallet balance.
                  </p>
                  {connected && publicKey ? (
                    walletBalanceState.status === 'loading' ? (
                      <p className="text-fg-muted">
                        Checking your connected wallet&apos;s actual {token.symbol} balance...
                      </p>
                    ) : walletBalanceState.status === 'error' ? (
                      <p className="text-fg-muted">
                        Could not verify your connected wallet&apos;s {token.symbol} balance.{' '}
                        <Link
                          href={buildWalletPath(publicKey.toBase58())}
                          className="font-semibold text-accent underline underline-offset-2"
                        >
                          Scan your wallet
                        </Link>{' '}
                        to exit your real holdings.
                      </p>
                    ) : simulatedBalanceInsufficient ? (
                      <p className="text-fg-muted">
                        Your connected wallet holds{' '}
                        <strong className="num text-fg">
                          {formatTokenAmount(walletBalanceState.uiBalance ?? 0)} {token.symbol}
                        </strong>
                        , which is less than the simulated{' '}
                        <strong className="num text-fg">
                          {formatTokenAmount(trancheUiAmount)} {token.symbol}
                        </strong>{' '}
                        tranche. Live execution is blocked —{' '}
                        <Link
                          href={buildWalletPath(publicKey.toBase58())}
                          className="font-semibold text-accent underline underline-offset-2"
                        >
                          scan your wallet
                        </Link>{' '}
                        to exit your real balance.
                      </p>
                    ) : (
                      <p className="text-fg-muted">
                        Connected wallet holds{' '}
                        <strong className="num text-fg">
                          {formatTokenAmount(walletBalanceState.uiBalance ?? 0)} {token.symbol}
                        </strong>
                        . Signing will swap the simulated tranche ({formatTokenAmount(trancheUiAmount)} {token.symbol}), not your full wallet balance.
                      </p>
                    )
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* Non-Destructive Signature Rejection Notice */}
            {rejectionNotice ? (
              <div
                role="status"
                data-testid="rejection-notice"
                className="flex items-start gap-2 rounded-xl border border-warn/45 bg-warn/10 p-3 text-xs text-warn"
              >
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{rejectionNotice}</span>
              </div>
            ) : null}

            {/* API or RPC Error */}
            {txError ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-loss/45 bg-loss/10 p-3 text-xs text-loss"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{txError}</span>
              </div>
            ) : null}

            {allCompleted ? (
              <div
                data-testid="all-tranches-complete"
                className="flex items-center gap-2 rounded-xl border border-gain/45 bg-gain/15 p-3.5 text-sm font-medium text-gain"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                All {activeOption.splits} exit tranche
                {activeOption.splits === 1 ? '' : 's'} submitted via your Solana wallet!
              </div>
            ) : !connected || !publicKey ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3.5">
                <div className="flex items-center gap-2 text-xs text-fg-muted">
                  <Wallet className="h-4 w-4 text-accent" aria-hidden="true" />
                  Connect Phantom or Solflare to review and sign transactions locally.
                </div>
                {mounted ? (
                  <WalletMultiButton>Connect Wallet</WalletMultiButton>
                ) : null}
              </div>
            ) : simulatedExecutionBlocked ? (
              <div
                data-testid="simulated-execution-blocked"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warn/40 bg-surface p-3.5 text-xs text-fg-muted"
              >
                <span>
                  {walletBalanceState.status === 'loading'
                    ? `Verifying your connected wallet balance of ${token.symbol}...`
                    : `Live swap disabled for unbacked simulated size. Scan your connected wallet to exit your real ${token.symbol} holdings.`}
                </span>
                {publicKey ? (
                  <Link
                    href={buildWalletPath(publicKey.toBase58())}
                    aria-label="Scan My Wallet"
                    title="Scan My Wallet"
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-fg transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                  >
                    <Wallet className="h-4 w-4" aria-hidden="true" />
                  </Link>
                ) : null}
              </div>
            ) : pendingConfirmation ? (
              /* Explicit Pre-Sign Confirmation Step */
              <div
                data-testid="pre-sign-confirmation"
                className="rounded-xl border border-accent/45 bg-surface p-4"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                  <ShieldCheck className="h-4 w-4 text-accent" aria-hidden="true" />
                  Pre-Sign Transaction Confirmation (Tranche{' '}
                  {activeTrancheIndex + 1} of {activeOption.splits})
                </div>

                <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-3">
                  <div className="rounded-lg border border-border bg-bg p-2.5">
                    <dt className="text-fg-muted">Token Amount</dt>
                    <dd className="num mt-0.5 font-semibold text-fg">
                      {formatTokenAmount(trancheUiAmount)} {token.symbol}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-border bg-bg p-2.5">
                    <dt className="text-fg-muted">Estimated USD Received</dt>
                    <dd className="num mt-0.5 font-semibold text-gain">
                      {formatUsd(activeOption.perChunkExpectedOutUsd)}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-border bg-bg p-2.5">
                    <dt className="text-fg-muted">Estimated Price Impact</dt>
                    <dd className="num mt-0.5 font-semibold text-warn">
                      {(activeOption.estimatedPriceImpactPct * 100).toFixed(1)}%
                    </dd>
                  </div>
                </dl>

                <p className="mt-3 text-[11px] text-fg-muted">
                  Non-custodial: An unsigned Jupiter Swap V2 transaction will be sent to your Phantom/Solflare wallet for your explicit signature.
                </p>

                <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingConfirmation(false)}
                    disabled={isSigning}
                    aria-label="Cancel"
                    title="Cancel"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface-2 text-fg-muted transition hover:border-fg-subtle hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={handleExecuteActiveTranche}
                    disabled={isSigning}
                    aria-label={
                      isSigning
                        ? 'Awaiting Wallet Signature...'
                        : 'Confirm & Sign in Wallet'
                    }
                    title={
                      isSigning
                        ? 'Awaiting Wallet Signature...'
                        : 'Confirm & Sign in Wallet'
                    }
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-accent-fg transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isSigning ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Check className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-fg-muted">
                  {activeTrancheIndex > 0 && activeOption.intervalMinutes > 0
                    ? `Previous tranche completed. Wait ~${activeOption.intervalMinutes} min before executing Tranche ${activeTrancheIndex + 1}, or proceed when ready.`
                    : `Ready to prepare Tranche ${activeTrancheIndex + 1} of ${activeOption.splits} (${formatTokenAmount(trancheUiAmount)} ${token.symbol}).`}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setTxError(null);
                    setRejectionNotice(null);
                    setPendingConfirmation(true);
                  }}
                  aria-label={
                    rejectionNotice
                      ? `Retry Tranche ${activeTrancheIndex + 1}`
                      : activeOption.splits === 1
                        ? 'Review & Sign Exit Now'
                        : `Review & Sign Tranche ${activeTrancheIndex + 1}`
                  }
                  title={
                    rejectionNotice
                      ? `Retry Tranche ${activeTrancheIndex + 1}`
                      : activeOption.splits === 1
                        ? 'Review & Sign Exit Now'
                        : `Review & Sign Tranche ${activeTrancheIndex + 1}`
                  }
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-fg transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                >
                  {rejectionNotice ? (
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            )}
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
