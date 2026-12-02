'use client';

import { useEffect, useMemo, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { VersionedTransaction } from '@solana/web3.js';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import type {
  ApiErrorResponse,
  SmartSplitOption,
  SmartSplitResponse,
  SwapTxResponse,
  TokenExitBreakdown,
} from '@/lib/types';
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
  onClose: () => void;
  onTxSuccess?: (signature: string, token: TokenExitBreakdown) => void;
}

export function SmartSplitDrawer({
  token,
  mode,
  onClose,
  onTxSuccess,
}: SmartSplitDrawerProps) {
  const { connection } = useConnection();
  const { publicKey, connected, sendTransaction, signTransaction } = useWallet();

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

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
  }, []);

  // Reset state whenever selected token or mode changes
  useEffect(() => {
    if (!token) {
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
    setPendingConfirmation(mode === 'exit-now' && !isTokenTrapped(token));
  }, [token, mode]);

  // Fetch 1x / 4x / 10x Smart Split simulation when in smart-split mode
  useEffect(() => {
    if (!token || mode !== 'smart-split') {
      return;
    }

    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsSimulating(true);
    setSimError(null);

    fetch('/api/exit/smart-split', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        inputMint: token.mint,
        decimals: token.decimals,
        rawBalance: token.rawBalance,
        spotPriceUsd: token.spotPriceUsd,
        poolAddress: token.primaryPool?.poolAddress,
        volume24hUsd: token.primaryPool?.volume24hUsd ?? 0,
        reserveInUsd: token.primaryPool?.reserveInUsd,
      }),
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
        if (controller.signal.aborted) return;
        setSimulation(data);
        setSelectedSplits(data.recommendedSplits);
        setTranches(createInitialTranches(data.recommendedSplits));
        setActiveTrancheIndex(0);
        setPendingConfirmation(false);
        setIsSimulating(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to simulate Smart Split options.';
        setSimError(message);
        setIsSimulating(false);
      });

    return () => {
      controller.abort();
    };
  }, [token, mode, retryTick]);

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
    return null;
  }

  const trapped = isTokenTrapped(token);
  const completedCount = tranches.filter((t) => t.status === 'completed').length;
  const allCompleted =
    tranches.length > 0 && completedCount === tranches.length;

  const trancheUiAmount = activeOption
    ? token.uiBalance / activeOption.splits
    : token.uiBalance;

  const handleSelectStrategy = (splits: 1 | 4 | 10) => {
    setSelectedSplits(splits);
    setTranches(createInitialTranches(splits));
    setActiveTrancheIndex(0);
    setPendingConfirmation(false);
    setTxError(null);
    setRejectionNotice(null);
  };

  const handleExecuteActiveTranche = async () => {
    if (!activeOption || !publicKey || !activeOption.routeAvailable) {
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
      } else {
        setTxError(message);
      }
    } finally {
      setIsSigning(false);
    }
  };

  return (
    <aside
      aria-label="Smart Split Exit Panel"
      data-testid="smart-split-drawer"
      className="rounded-2xl border border-slate-700/90 bg-slate-900/95 p-5 shadow-2xl shadow-black/50 sm:p-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-400" />
            <h2 className="text-lg font-bold text-white">
              {mode === 'exit-now'
                ? `Exit Now — ${token.symbol}`
                : `Smart Split Exit — ${token.symbol}`}
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Balance: {formatTokenAmount(token.uiBalance)} {token.symbol} • Paper Value:{' '}
            <span className="font-mono text-slate-200">
              {formatUsd(token.paperValueUsd)}
            </span>
            {token.primaryPool ? (
              <>
                {' '}
                • {token.primaryPool.dex} Liquidity:{' '}
                <span className="font-mono text-slate-200">
                  {formatUsd(token.primaryPool.reserveInUsd)}
                </span>
              </>
            ) : null}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close Smart Split panel"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-300 transition hover:border-slate-600 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Trapped Warning Guard */}
      {trapped ? (
        <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-950/40 p-4 text-sm text-rose-200">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 text-rose-400" />
            Trapped / No Route (Kẹt thanh khoản) — $0 Real Exit
          </div>
          <p className="mt-1 text-xs text-rose-300/90">
            Jupiter Swap V2 returned no viable exit route or price impact exceeds 95%. Swap execution is blocked to protect you from total loss.
          </p>
        </div>
      ) : null}

      {/* Smart Split 3-Option Comparison */}
      {mode === 'smart-split' ? (
        <div className="mt-5">
          {isSimulating ? (
            <div
              data-testid="smart-split-skeleton"
              aria-busy="true"
              className="grid gap-3 md:grid-cols-3"
            >
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="h-36 animate-pulse rounded-xl border border-slate-800 bg-slate-800/60 p-4"
                />
              ))}
            </div>
          ) : simError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-950/40 p-4"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <div>
                  <p className="text-sm font-semibold text-rose-200">
                    Could not load Smart Split simulation
                  </p>
                  <p className="text-xs text-rose-300/90">{simError}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRetryTick((prev) => prev + 1)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/50 bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-100 transition hover:bg-rose-500/30"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry
              </button>
            </div>
          ) : simulation ? (
            <div className="grid gap-3 md:grid-cols-3">
              {simulation.options.map((opt) => {
                const isSelected = selectedSplits === opt.splits;
                const isRecommended =
                  simulation.recommendedSplits === opt.splits;
                const impactPct = opt.estimatedPriceImpactPct * 100;

                return (
                  <button
                    key={opt.splits}
                    type="button"
                    data-testid={`split-option-${opt.splits}x`}
                    onClick={() => handleSelectStrategy(opt.splits)}
                    className={`flex flex-col justify-between rounded-xl border p-4 text-left transition ${
                      isSelected
                        ? 'border-emerald-400/70 bg-emerald-950/30 ring-1 ring-emerald-400/40'
                        : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-sm font-bold text-white">
                          {opt.splits}x ({opt.splitPct}%)
                        </span>
                        {isRecommended ? (
                          <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                            Recommended
                          </span>
                        ) : null}
                      </div>

                      <div className="mt-3 font-mono text-2xl font-bold text-emerald-300">
                        {opt.routeAvailable
                          ? formatUsd(opt.totalExpectedOutUsd)
                          : '$0 Real Exit'}
                      </div>

                      <div className="mt-1.5 flex items-center justify-between text-xs">
                        <span className="text-slate-400">Price Impact</span>
                        <span
                          className={`font-mono font-semibold ${
                            impactPct >= 20
                              ? 'text-rose-400'
                              : impactPct >= 5
                                ? 'text-orange-300'
                                : 'text-emerald-400'
                          }`}
                        >
                          {opt.routeAvailable
                            ? `${impactPct.toFixed(1)}%`
                            : 'Trapped / No Route'}
                        </span>
                      </div>

                      <div className="mt-1 flex items-center justify-between text-xs text-slate-400">
                        <span>Interval</span>
                        <span className="inline-flex items-center gap-1 font-mono text-slate-200">
                          <Clock className="h-3 w-3 text-slate-400" />
                          {opt.intervalMinutes === 0
                            ? '0 min (Immediate)'
                            : `${opt.intervalMinutes} min`}
                        </span>
                      </div>
                    </div>

                    <div className="mt-3 border-t border-slate-800/80 pt-2.5">
                      {!opt.routeAvailable ? (
                        <span className="text-xs font-semibold text-rose-300">
                          Trapped / No Route
                        </span>
                      ) : opt.savingsUsdVsSingle > 0 ? (
                        <span
                          data-testid={`savings-${opt.splits}x`}
                          className="inline-flex items-center rounded-md border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 font-mono text-xs font-semibold text-emerald-300"
                        >
                          +{formatUsd(opt.savingsUsdVsSingle)} saved vs 1x
                        </span>
                      ) : (
                        <span className="text-xs text-slate-500">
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
          ) : null}
        </div>
      ) : null}

      {/* Step-by-Step Execution & Pre-Sign Confirmation */}
      {activeOption && activeOption.routeAvailable && !trapped ? (
        <div className="mt-5 space-y-4 rounded-xl border border-slate-800 bg-slate-950/70 p-4">
          {/* Tranche Progress */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Non-Custodial Execution ({activeOption.splits}x Plan)
              </h3>
              <p className="text-xs text-slate-400">
                {completedCount} of {activeOption.splits} tranche
                {activeOption.splits === 1 ? '' : 's'} signed &amp; submitted
              </p>
            </div>
            {activeOption.intervalMinutes > 0 && !allCompleted ? (
              <span className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-xs text-slate-300">
                <Clock className="h-3.5 w-3.5 text-emerald-400" />
                Recommended wait: {activeOption.intervalMinutes} min between tranches
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-2">
            {tranches.map((tranche) => (
              <div
                key={tranche.index}
                data-testid={`tranche-step-${tranche.index + 1}`}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                  tranche.status === 'completed'
                    ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
                    : tranche.index === activeTrancheIndex
                      ? 'border-orange-400/50 bg-orange-500/15 text-orange-200'
                      : 'border-slate-800 bg-slate-900 text-slate-400'
                }`}
              >
                {tranche.status === 'completed' ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                ) : null}
                <span>
                  Tranche {tranche.index + 1}/{activeOption.splits}
                </span>
              </div>
            ))}
          </div>

          {/* Non-Destructive Signature Rejection Notice */}
          {rejectionNotice ? (
            <div
              role="status"
              data-testid="rejection-notice"
              className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-950/35 p-3 text-xs text-amber-200"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <span>{rejectionNotice}</span>
            </div>
          ) : null}

          {/* API or RPC Error */}
          {txError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-xs text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{txError}</span>
            </div>
          ) : null}

          {allCompleted ? (
            <div
              data-testid="all-tranches-complete"
              className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/40 p-3.5 text-sm font-medium text-emerald-200"
            >
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              All {activeOption.splits} exit tranche
              {activeOption.splits === 1 ? '' : 's'} submitted via your Solana wallet!
            </div>
          ) : !connected || !publicKey ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/90 p-3.5">
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <Wallet className="h-4 w-4 text-emerald-400" />
                Connect Phantom or Solflare to review and sign transactions locally.
              </div>
              {mounted ? (
                <WalletMultiButton>Connect Wallet</WalletMultiButton>
              ) : null}
            </div>
          ) : pendingConfirmation ? (
            /* Explicit Pre-Sign Confirmation Step */
            <div
              data-testid="pre-sign-confirmation"
              className="rounded-xl border border-emerald-500/40 bg-slate-900/95 p-4"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                Pre-Sign Transaction Confirmation (Tranche{' '}
                {activeTrancheIndex + 1} of {activeOption.splits})
              </div>

              <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-3">
                <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5">
                  <dt className="text-slate-400">Token Amount</dt>
                  <dd className="mt-0.5 font-mono font-semibold text-white">
                    {formatTokenAmount(trancheUiAmount)} {token.symbol}
                  </dd>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5">
                  <dt className="text-slate-400">Estimated USD Received</dt>
                  <dd className="mt-0.5 font-mono font-semibold text-emerald-300">
                    {formatUsd(activeOption.perChunkExpectedOutUsd)}
                  </dd>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5">
                  <dt className="text-slate-400">Estimated Price Impact</dt>
                  <dd className="mt-0.5 font-mono font-semibold text-orange-300">
                    {(activeOption.estimatedPriceImpactPct * 100).toFixed(1)}%
                  </dd>
                </div>
              </dl>

              <p className="mt-3 text-[11px] text-slate-400">
                Non-custodial: An unsigned Jupiter Swap V2 transaction will be sent to your Phantom/Solflare wallet for your explicit signature.
              </p>

              <div className="mt-4 flex flex-wrap items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setPendingConfirmation(false)}
                  disabled={isSigning}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleExecuteActiveTranche}
                  disabled={isSigning}
                  className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSigning
                    ? 'Awaiting Wallet Signature...'
                    : 'Confirm & Sign in Wallet'}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-300">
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
                className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
              >
                {rejectionNotice
                  ? `Retry Tranche ${activeTrancheIndex + 1}`
                  : activeOption.splits === 1
                    ? 'Review & Sign Exit Now'
                    : `Review & Sign Tranche ${activeTrancheIndex + 1}`}
              </button>
            </div>
          )}
        </div>
      ) : null}
    </aside>
  );
}
