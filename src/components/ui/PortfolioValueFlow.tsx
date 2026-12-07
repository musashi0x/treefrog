'use client';

import { useMemo } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Flame,
  Radar,
  Scissors,
  Sparkles,
} from 'lucide-react';
import {
  type PortfolioGrade,
  type TokenFocusAction,
  computePortfolioInsights,
  formatUsdValue,
} from '@/lib/trace-utils';
import type { PortfolioExitValueResponse } from '@/lib/types';

function getGradeStyles(grade: PortfolioGrade): {
  badge: string;
  ring: string;
  label: string;
} {
  switch (grade) {
    case 'A':
      return {
        badge: 'border-gain/50 bg-gain/15 text-gain',
        ring: 'text-gain',
        label: 'text-gain',
      };
    case 'B':
      return {
        badge: 'border-accent/50 bg-accent/15 text-accent',
        ring: 'text-accent',
        label: 'text-accent',
      };
    case 'C':
      return {
        badge: 'border-warn/50 bg-warn/15 text-warn',
        ring: 'text-warn',
        label: 'text-warn',
      };
    case 'D':
    case 'F':
      return {
        badge: 'border-loss/50 bg-loss/15 text-loss',
        ring: 'text-loss',
        label: 'text-loss',
      };
  }
}

export interface PortfolioValueFlowProps {
  portfolio: PortfolioExitValueResponse;
  onFocusToken?: (mint: string, action: TokenFocusAction) => void;
}

export function PortfolioValueFlow({
  portfolio,
  onFocusToken,
}: PortfolioValueFlowProps) {
  const prefersReducedMotion = useReducedMotion();
  const skipAnimation =
    Boolean(prefersReducedMotion) || process.env.NODE_ENV === 'test';

  const insightsData = useMemo(
    () => computePortfolioInsights(portfolio),
    [portfolio],
  );

  const paperUsd = Math.max(0, portfolio.totalPaperValueUsd);
  const realUsd = Math.max(0, portfolio.totalRealExitValueUsd);
  const gradeStyle = getGradeStyles(insightsData.grade);

  const trappedPct =
    paperUsd > 0
      ? Math.min(100, Math.max(0, (insightsData.trappedLossUsd / paperUsd) * 100))
      : 0;
  const slippagePct =
    paperUsd > 0
      ? Math.min(100, Math.max(0, (insightsData.slippageLossUsd / paperUsd) * 100))
      : 0;
  const cashOutPct =
    paperUsd > 0 ? Math.min(100, Math.max(0, (realUsd / paperUsd) * 100)) : 0;

  const trappedBarWidth = `${Math.max(insightsData.trappedLossUsd > 0 ? 4 : 0, trappedPct)}%`;
  const slippageBarWidth = `${Math.max(insightsData.slippageLossUsd > 0 ? 4 : 0, slippagePct)}%`;
  const cashOutBarWidth = `${Math.max(realUsd > 0 ? 4 : 0, cashOutPct)}%`;

  return (
    <div
      data-testid="portfolio-value-flow"
      className="mt-3 space-y-3 rounded-lg border border-border bg-bg p-4"
    >
      {/* Grade + Plain-English Takeaway */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            data-testid="portfolio-health-grade"
            className={`flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-lg border font-display ${gradeStyle.badge}`}
          >
            <span className="text-lg font-bold leading-none">
              {insightsData.grade}
            </span>
            <span className="num mt-0.5 text-[9px] font-medium opacity-85">
              {insightsData.score}/100
            </span>
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-display text-xs font-semibold uppercase tracking-wider text-fg-muted">
                What This Means
              </span>
              <span className={`text-xs font-semibold ${gradeStyle.label}`}>
                {insightsData.gradeLabel}
              </span>
            </div>
            <p
              data-testid="plain-english-summary"
              className="mt-1 text-xs leading-relaxed text-fg"
            >
              {insightsData.summarySentence}
            </p>
          </div>
        </div>
      </div>

      {/* Visual Value-Loss Waterfall */}
      {paperUsd > 0 ? (
        <div
          data-testid="value-loss-waterfall"
          className="grid items-stretch gap-2 pt-1 md:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr]"
        >
          {/* Node 1: Displayed Total */}
          <motion.div
            initial={skipAnimation ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={
              skipAnimation
                ? { duration: 0 }
                : { duration: 0.3, delay: 0, ease: [0.22, 1, 0.36, 1] }
            }
            className="rounded-md border border-border bg-surface px-3 py-2.5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.03)]"
          >
            <p className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
              Displayed Total
            </p>
            <p className="num mt-0.5 text-sm font-bold text-fg">
              Start {formatUsdValue(paperUsd)}
            </p>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
              <motion.div
                className="h-full rounded-full bg-fg-muted/75"
                initial={skipAnimation ? false : { width: '0%' }}
                animate={{ width: '100%' }}
                transition={
                  skipAnimation
                    ? { duration: 0 }
                    : { duration: 0.5, delay: 0.04, ease: [0.22, 1, 0.36, 1] }
                }
                style={skipAnimation ? { width: '100%' } : undefined}
              />
            </div>
            <p className="mt-1 text-[10px] text-fg-muted">
              100% starting sticker price
            </p>
          </motion.div>

          <div
            className="hidden items-center justify-center text-fg-subtle md:flex"
            aria-hidden="true"
          >
            <ArrowRight className="h-3.5 w-3.5" />
          </div>

          {/* Node 2: Trapped Loss */}
          <motion.div
            initial={skipAnimation ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={
              skipAnimation
                ? { duration: 0 }
                : { duration: 0.3, delay: 0.06, ease: [0.22, 1, 0.36, 1] }
            }
            className="rounded-md border border-border bg-surface px-3 py-2.5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.03)]"
          >
            <p className="text-[10px] font-semibold uppercase tracking-wider text-loss">
              Trapped Loss
            </p>
            <p className="num mt-0.5 text-sm font-bold text-loss">
              {insightsData.trappedLossUsd > 0
                ? `-${formatUsdValue(insightsData.trappedLossUsd)}`
                : '$0'}
            </p>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
              <motion.div
                className="h-full rounded-full bg-loss"
                initial={skipAnimation ? false : { width: '0%' }}
                animate={{ width: trappedBarWidth }}
                transition={
                  skipAnimation
                    ? { duration: 0 }
                    : { duration: 0.55, delay: 0.12, ease: [0.22, 1, 0.36, 1] }
                }
                style={skipAnimation ? { width: trappedBarWidth } : undefined}
              />
            </div>
            <p className="mt-1 text-[10px] text-fg-muted">
              {insightsData.trappedCount > 0
                ? `${insightsData.trappedCount} no-route token${insightsData.trappedCount === 1 ? '' : 's'} (${trappedPct.toFixed(1)}%)`
                : '0 trapped tokens'}
            </p>
          </motion.div>

          <div
            className="hidden items-center justify-center text-fg-subtle md:flex"
            aria-hidden="true"
          >
            <ArrowRight className="h-3.5 w-3.5" />
          </div>

          {/* Node 3: Slippage Loss */}
          <motion.div
            initial={skipAnimation ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={
              skipAnimation
                ? { duration: 0 }
                : { duration: 0.3, delay: 0.12, ease: [0.22, 1, 0.36, 1] }
            }
            className="rounded-md border border-border bg-surface px-3 py-2.5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.03)]"
          >
            <p className="text-[10px] font-semibold uppercase tracking-wider text-warn">
              Slippage Loss
            </p>
            <p className="num mt-0.5 text-sm font-bold text-warn">
              {insightsData.slippageLossUsd > 0
                ? `-${formatUsdValue(insightsData.slippageLossUsd)}`
                : '$0'}
            </p>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
              <motion.div
                className="h-full rounded-full bg-warn"
                initial={skipAnimation ? false : { width: '0%' }}
                animate={{ width: slippageBarWidth }}
                transition={
                  skipAnimation
                    ? { duration: 0 }
                    : { duration: 0.55, delay: 0.2, ease: [0.22, 1, 0.36, 1] }
                }
                style={skipAnimation ? { width: slippageBarWidth } : undefined}
              />
            </div>
            <p className="mt-1 text-[10px] text-fg-muted">
              Thin-pool price impact ({slippagePct.toFixed(1)}%)
            </p>
          </motion.div>

          <div
            className="hidden items-center justify-center text-fg-subtle md:flex"
            aria-hidden="true"
          >
            <ArrowRight className="h-3.5 w-3.5" />
          </div>

          {/* Node 4: Cash Out */}
          <motion.div
            initial={skipAnimation ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={
              skipAnimation
                ? { duration: 0 }
                : { duration: 0.3, delay: 0.18, ease: [0.22, 1, 0.36, 1] }
            }
            className="rounded-md border border-gain/40 bg-gain/5 px-3 py-2.5 shadow-[inset_0_1px_0_0_rgba(45,212,191,0.12)]"
          >
            <p className="text-[10px] font-semibold uppercase tracking-wider text-gain">
              Cash Out
            </p>
            <p className="num mt-0.5 text-sm font-bold text-gain">
              Net {formatUsdValue(realUsd)}
            </p>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
              <motion.div
                className="h-full rounded-full bg-gain"
                initial={skipAnimation ? false : { width: '0%' }}
                animate={{ width: cashOutBarWidth }}
                transition={
                  skipAnimation
                    ? { duration: 0 }
                    : { duration: 0.55, delay: 0.28, ease: [0.22, 1, 0.36, 1] }
                }
                style={skipAnimation ? { width: cashOutBarWidth } : undefined}
              />
            </div>
            <p className="mt-1 text-[10px] text-fg-muted">
              {cashOutPct.toFixed(1)}% executable today
            </p>
          </motion.div>
        </div>
      ) : null}

      {/* Actionable Insights Strip */}
      {insightsData.insights.length > 0 ? (
        <div
          data-testid="actionable-insights"
          className="grid gap-2 pt-1 sm:grid-cols-2 lg:grid-cols-3"
        >
          {insightsData.insights.map((item) => {
            const borderTone =
              item.severity === 'critical'
                ? 'border-loss/35 bg-loss/5'
                : item.severity === 'warn'
                  ? 'border-warn/35 bg-warn/5'
                  : item.severity === 'good'
                    ? 'border-gain/35 bg-gain/5'
                    : 'border-border bg-surface';

            return (
              <div
                key={item.id}
                className={`flex flex-col justify-between gap-2 rounded-md border px-3 py-2.5 text-xs ${borderTone}`}
              >
                <div>
                  <div className="flex items-center gap-1.5 font-semibold text-fg">
                    {item.severity === 'critical' ? (
                      item.actionType === 'drain' ? (
                        <Flame className="h-3.5 w-3.5 shrink-0 text-loss" aria-hidden="true" />
                      ) : (
                        <AlertOctagon className="h-3.5 w-3.5 shrink-0 text-loss" aria-hidden="true" />
                      )
                    ) : item.severity === 'warn' ? (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warn" aria-hidden="true" />
                    ) : item.severity === 'good' ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-gain" aria-hidden="true" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                    )}
                    <span className="truncate">{item.title}</span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-fg-muted">
                    {item.description}
                  </p>
                </div>

                {item.tokenMint && item.actionType && onFocusToken ? (
                  <button
                    type="button"
                    onClick={() => onFocusToken(item.tokenMint!, item.actionType!)}
                    className="inline-flex w-fit items-center gap-1 rounded border border-border bg-surface px-2 py-1 text-[11px] font-semibold text-accent transition hover:border-accent/60 hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                  >
                    {item.actionType === 'smart-split' ? (
                      <Scissors className="h-3 w-3" aria-hidden="true" />
                    ) : item.actionType === 'drain' ? (
                      <Radar className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>{item.actionLabel ?? 'Inspect'}</span>
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
