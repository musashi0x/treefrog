'use client';

import { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowUpDown,
  Flame,
  Radar,
  Scissors,
  Zap,
} from 'lucide-react';
import {
  type PoolDrainSummary,
  type TokenExitBreakdown,
  USDC_MINT,
} from '@/lib/types';
import {
  formatTokenAmount,
  formatUsd,
  isTokenTrapped,
} from '@/components/WowHeroCards';

export interface TokenExitTableProps {
  tokens: TokenExitBreakdown[];
  isLoading?: boolean;
  onSelectSmartSplit: (token: TokenExitBreakdown) => void;
  onSelectExitNow: (token: TokenExitBreakdown) => void;
  onInspectDrain?: (token: TokenExitBreakdown, pool: PoolDrainSummary) => void;
  inspectingPoolAddress?: string | null;
}

function TokenAvatar({
  symbol,
  logoUri,
}: {
  symbol: string;
  logoUri?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  if (logoUri && !imgFailed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={logoUri}
        alt={`${symbol} logo`}
        width={36}
        height={36}
        onError={() => setImgFailed(true)}
        className="h-9 w-9 shrink-0 rounded-full border border-slate-700/80 bg-slate-800 object-cover"
      />
    );
  }

  const initials = (symbol || 'TK').slice(0, 3).toUpperCase();
  return (
    <div
      aria-hidden="true"
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-slate-800 font-mono text-xs font-bold text-slate-200"
    >
      {initials}
    </div>
  );
}

function getRowHaircutUsd(token: TokenExitBreakdown): number {
  if (Number.isFinite(token.lossUsd)) {
    return token.lossUsd;
  }
  return Math.max(0, token.paperValueUsd - token.realExitValueUsd);
}

function isPoolDrained(pool?: PoolDrainSummary): boolean {
  if (!pool) return false;
  return (
    pool.isDrained ||
    pool.status === 'Liquidity Drained' ||
    pool.drainSeverity === 'CRITICAL'
  );
}

export function TokenExitTable({
  tokens,
  isLoading = false,
  onSelectSmartSplit,
  onSelectExitNow,
  onInspectDrain,
  inspectingPoolAddress = null,
}: TokenExitTableProps) {
  const sortedTokens = useMemo(() => {
    return [...tokens].sort((a, b) => getRowHaircutUsd(b) - getRowHaircutUsd(a));
  }, [tokens]);

  if (isLoading && sortedTokens.length === 0) {
    return (
      <section
        data-testid="token-table-skeleton"
        aria-busy="true"
        className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5"
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="h-5 w-52 animate-pulse rounded bg-slate-800" />
          <div className="h-4 w-36 animate-pulse rounded bg-slate-800" />
        </div>
        <div className="space-y-3">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-16 animate-pulse rounded-xl bg-slate-800/60"
            />
          ))}
        </div>
      </section>
    );
  }

  if (sortedTokens.length === 0) {
    return (
      <section
        data-testid="empty-wallet-notice"
        className="rounded-2xl border border-slate-800 bg-slate-900/80 p-8 text-center"
      >
        <p className="text-base font-semibold text-slate-200">
          No fungible tokens found in this wallet
        </p>
        <p className="mt-1.5 text-sm text-slate-400">
          This Solana address currently holds zero SPL or Token-2022 balances above 0. Try pasting another wallet or choosing one of the Demo Wallets above.
        </p>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-slate-800/90 bg-slate-900/85 shadow-xl shadow-black/25">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3.5 sm:px-6">
        <div>
          <h2 className="text-base font-semibold text-white">
            Token Breakdown &amp; Drain Radar
          </h2>
          <p className="text-xs text-slate-400">
            All positions shown transparently, including trapped or no-route tokens.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-800/70 px-2.5 py-1 text-xs font-medium text-slate-300">
          <ArrowUpDown className="h-3.5 w-3.5 text-orange-400" />
          Sorted by USD Haircut (High → Low)
        </span>
      </div>

      <div className="w-full overflow-x-auto">
        <table className="w-full min-w-[820px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-800/80 bg-slate-950/60 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <th scope="col" className="px-4 py-3 sm:px-6">
                Token &amp; Balance
              </th>
              <th scope="col" className="px-4 py-3">
                Paper vs. Exit
              </th>
              <th scope="col" className="px-4 py-3">
                Pool &amp; Drain Status
              </th>
              <th scope="col" className="px-4 py-3">
                Liquidity Status
              </th>
              <th scope="col" className="px-4 py-3 text-right sm:px-6">
                Actions
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-800/80">
            {sortedTokens.map((token) => {
              const trapped = isTokenTrapped(token);
              const isUsdc = token.mint === USDC_MINT;
              const drained = isPoolDrained(token.primaryPool);
              const haircutUsd = getRowHaircutUsd(token);
              const impactPct = Number.isFinite(token.priceImpactPct)
                ? token.priceImpactPct * 100
                : 0;
              const displayRealExit = trapped ? 0 : token.realExitValueUsd;
              const actionsDisabled = trapped || isUsdc;

              return (
                <tr
                  key={token.mint}
                  data-testid={`token-row-${token.mint}`}
                  className={`transition hover:bg-slate-800/35 ${
                    trapped
                      ? 'bg-rose-950/15'
                      : drained
                        ? 'bg-orange-950/10'
                        : ''
                  }`}
                >
                  {/* Column 1: Token & Balance */}
                  <td className="px-4 py-4 align-top sm:px-6">
                    <div className="flex items-start gap-3">
                      <TokenAvatar
                        symbol={token.symbol}
                        logoUri={token.logoUri}
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-white">
                            {token.symbol}
                          </span>
                          {token.tokenProgram === 'token-2022' ? (
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                              Token-2022
                            </span>
                          ) : null}
                        </div>
                        <p className="max-w-[180px] truncate text-xs text-slate-400">
                          {token.name}
                        </p>
                        <p className="mt-1 font-mono text-xs text-slate-300">
                          {formatTokenAmount(token.uiBalance)} {token.symbol}
                        </p>
                      </div>
                    </div>
                  </td>

                  {/* Column 2: Paper vs. Exit */}
                  <td className="px-4 py-4 align-top">
                    <div className="space-y-1 font-mono text-xs">
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-sans text-slate-400">
                          Trên giấy:
                        </span>
                        <span className="text-slate-200">
                          {formatUsd(token.paperValueUsd)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-sans text-slate-400">
                          Bán được thật:
                        </span>
                        <span
                          className={`font-semibold ${
                            trapped
                              ? 'text-rose-400'
                              : impactPct >= 10
                                ? 'text-orange-300'
                                : 'text-emerald-400'
                          }`}
                        >
                          {formatUsd(displayRealExit)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-sans text-slate-400">
                          Price Impact:
                        </span>
                        {trapped && !token.routeFound ? (
                          <span className="font-semibold text-rose-400">
                            No Route
                          </span>
                        ) : impactPct <= 0.05 ? (
                          <span className="text-emerald-400">0%</span>
                        ) : (
                          <span
                            className={`font-semibold ${
                              impactPct >= 20
                                ? 'text-rose-400'
                                : impactPct >= 5
                                  ? 'text-orange-400'
                                  : 'text-amber-300'
                            }`}
                          >
                            Impact -{impactPct.toFixed(1)}%
                          </span>
                        )}
                      </div>
                      {haircutUsd > 0.01 ? (
                        <div className="text-[11px] text-rose-300/90">
                          Loss: -{formatUsd(haircutUsd)}
                        </div>
                      ) : null}
                    </div>
                  </td>

                  {/* Column 3: Pool & Drain Status */}
                  <td className="px-4 py-4 align-top">
                    {token.primaryPool ? (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-slate-100">
                            {token.primaryPool.dex}
                          </span>
                          {onInspectDrain ? (
                            <button
                              type="button"
                              onClick={() =>
                                onInspectDrain(token, token.primaryPool!)
                              }
                              disabled={
                                inspectingPoolAddress ===
                                token.primaryPool.poolAddress
                              }
                              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800/80 px-1.5 py-0.5 text-[11px] text-slate-300 transition hover:border-slate-500 hover:text-white disabled:opacity-50"
                            >
                              <Radar className="h-3 w-3 text-emerald-400" />
                              {inspectingPoolAddress ===
                              token.primaryPool.poolAddress
                                ? 'Checking...'
                                : 'Drain Radar'}
                            </button>
                          ) : null}
                        </div>

                        <p className="font-mono text-xs text-slate-400">
                          Liquidity: {formatUsd(token.primaryPool.reserveInUsd)}
                        </p>

                        {drained ? (
                          <div className="flex flex-col items-start gap-1 pt-0.5">
                            <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/50 bg-rose-500/20 px-2.5 py-0.5 text-xs font-semibold text-rose-200">
                              <Flame className="h-3.5 w-3.5 text-rose-400" />
                              Liquidity Drained
                            </span>
                            <span className="text-[11px] font-medium text-rose-300">
                              Rút thanh khoản gần đây
                              {token.primaryPool.recentRemoveUsd > 0
                                ? ` (-${formatUsd(token.primaryPool.recentRemoveUsd)})`
                                : ''}
                            </span>
                          </div>
                        ) : token.primaryPool.drainSeverity === 'WARNING' ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-orange-500/40 bg-orange-500/15 px-2 py-0.5 text-[11px] font-medium text-orange-300">
                            <AlertTriangle className="h-3 w-3" />
                            Thin Pool / Drain Risk
                          </span>
                        ) : token.primaryPool.status === 'Unknown' ? (
                          <span className="inline-flex items-center rounded-full border border-slate-700 bg-slate-800/70 px-2 py-0.5 text-[11px] text-slate-400">
                            Drain Status: Unknown
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-300">
                            Pool Healthy
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <span className="text-xs font-medium text-slate-400">
                          No Active Pool
                        </span>
                        <p className="text-[11px] text-slate-500">
                          Drain Status: Unknown
                        </p>
                      </div>
                    )}
                  </td>

                  {/* Column 4: Liquidity Status */}
                  <td className="px-4 py-4 align-top">
                    {trapped ? (
                      <div className="flex flex-col items-start gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/55 bg-rose-500/20 px-2.5 py-0.5 text-xs font-semibold text-rose-200">
                          <AlertOctagon className="h-3.5 w-3.5 text-rose-400" />
                          Trapped / No Route
                        </span>
                        <span className="rounded border border-rose-500/35 bg-rose-950/60 px-2 py-0.5 text-[11px] font-medium text-rose-300">
                          Kẹt thanh khoản
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-rose-300">
                          $0 Real Exit
                        </span>
                      </div>
                    ) : token.status === 'HIGH_IMPACT' || impactPct >= 5 ? (
                      <div className="flex flex-col items-start gap-1">
                        <span className="inline-flex items-center gap-1 rounded-full border border-orange-500/45 bg-orange-500/15 px-2.5 py-0.5 text-xs font-semibold text-orange-200">
                          <AlertTriangle className="h-3.5 w-3.5 text-orange-400" />
                          High Impact
                        </span>
                        <span className="text-[11px] text-slate-400">
                          Split recommended
                        </span>
                      </div>
                    ) : (
                      <span className="inline-flex items-center rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
                        Liquid
                      </span>
                    )}
                  </td>

                  {/* Column 5: Actions */}
                  <td className="px-4 py-4 text-right align-top sm:px-6">
                    <div className="flex flex-col items-end gap-2">
                      <div className="flex flex-wrap justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectSmartSplit(token)}
                          disabled={actionsDisabled}
                          title={
                            trapped
                              ? 'Blocked: Trapped / No Route'
                              : isUsdc
                                ? 'Already held in USDC'
                                : 'Simulate 1x / 4x / 10x Smart Split Exit'
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:border-slate-700 disabled:bg-slate-800/60 disabled:text-slate-500"
                        >
                          <Scissors className="h-3.5 w-3.5" />
                          Smart Split
                        </button>

                        <button
                          type="button"
                          onClick={() => onSelectExitNow(token)}
                          disabled={actionsDisabled}
                          title={
                            trapped
                              ? 'Blocked: Trapped / No Route'
                              : isUsdc
                                ? 'Already held in USDC'
                                : 'Prepare 1x Exit Now swap transaction'
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-orange-500/40 bg-orange-500/15 px-3 py-1.5 text-xs font-semibold text-orange-200 transition hover:bg-orange-500/25 disabled:cursor-not-allowed disabled:border-slate-700 disabled:bg-slate-800/60 disabled:text-slate-500"
                        >
                          <Zap className="h-3.5 w-3.5" />
                          Exit Now
                        </button>
                      </div>

                      {trapped ? (
                        <span className="text-[11px] text-rose-400/90">
                          Swap blocked — no liquid route
                        </span>
                      ) : isUsdc ? (
                        <span className="text-[11px] text-slate-400">
                          Already USDC
                        </span>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
