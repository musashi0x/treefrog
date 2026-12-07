'use client';

import { useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { AlertTriangle, ArrowRight, CornerDownRight } from 'lucide-react';
import { RISK_WALKTHROUGH_COPY, WALKTHROUGH_COPY } from '@/lib/copy';
import type { WalkthroughSource, WalkthroughStep } from '@/lib/calc-walkthrough';

const SOURCE_STYLES: Record<WalkthroughSource, string> = {
  input: 'border-border bg-bg text-fg-muted',
  jupiter: 'border-accent/45 bg-accent/10 text-accent',
  coingecko: 'border-warn/45 bg-warn/10 text-warn',
  calculated: 'border-fg-subtle/40 bg-surface-2 text-fg',
};

export interface StepRailProps {
  steps: WalkthroughStep[];
  visibleCount: number;
  /** Index of the step that produced the clicked number (highlighted). */
  focusIndex?: number;
  isComplete: boolean;
}

export function StepRail({
  steps,
  visibleCount,
  focusIndex,
  isComplete,
}: StepRailProps) {
  const prefersReducedMotion = useReducedMotion();
  const instant =
    Boolean(prefersReducedMotion) || process.env.NODE_ENV === 'test';
  const listRef = useRef<HTMLOListElement | null>(null);
  const prevVisibleCountRef = useRef(visibleCount);
  const didMountScrollRef = useRef(false);

  useEffect(() => {
    const prev = prevVisibleCountRef.current;
    prevVisibleCountRef.current = visibleCount;
    const items = listRef.current?.children;
    if (!items) return;

    const behavior: ScrollBehavior = instant ? 'auto' : 'smooth';
    const focusEl =
      focusIndex !== undefined
        ? (items[focusIndex] as HTMLElement | undefined)
        : undefined;
    const latestEl =
      visibleCount > 0
        ? (items[visibleCount - 1] as HTMLElement | undefined)
        : undefined;

    if (!didMountScrollRef.current) {
      didMountScrollRef.current = true;
      if (isComplete && focusEl?.scrollIntoView) {
        focusEl.scrollIntoView({ block: 'nearest', behavior });
      }
      return;
    }

    if (visibleCount > prev) {
      const jumped = visibleCount - prev > 1;
      const target = jumped && focusEl ? focusEl : latestEl;
      target?.scrollIntoView?.({ block: 'nearest', behavior });
    } else if (visibleCount < prev) {
      latestEl?.scrollIntoView?.({ block: 'nearest', behavior });
    }
  }, [visibleCount, focusIndex, isComplete, instant]);

  const visible = steps.slice(0, visibleCount);

  return (
    <ol ref={listRef} data-testid="step-rail" className="relative space-y-3">
      {visible.map((step, idx) => {
        const isLast = idx === steps.length - 1;
        const isFocus = focusIndex === idx;
        const failed = step.status === 'failed';
        const unavailable = step.status === 'unavailable';
        const context = step.status === 'context';
        return (
          <motion.li
            key={step.id}
            data-testid={`walkthrough-step-${step.id}`}
            data-status={step.status}
            data-focus={isFocus ? 'true' : undefined}
            initial={instant ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: instant ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="relative flex scroll-mt-48 scroll-mb-6 gap-3"
          >
            {/* Rail: number bubble + connector */}
            <div className="flex flex-col items-center">
              <span
                aria-hidden="true"
                className={`num flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-mono text-xs font-bold ${
                  unavailable
                    ? 'border-dashed border-fg-subtle/50 bg-bg text-fg-subtle'
                    : failed
                    ? 'border-loss/60 bg-loss/15 text-loss'
                    : isFocus
                      ? 'border-accent bg-accent text-accent-fg'
                      : 'border-accent/50 bg-accent/10 text-accent'
                }`}
              >
                {failed ? <AlertTriangle className="h-3.5 w-3.5" /> : idx + 1}
              </span>
              {!isLast ? (
                <span
                  aria-hidden="true"
                  className={`mt-1 w-px flex-1 ${
                    idx < visibleCount - 1 ? 'bg-accent/50' : 'bg-border'
                  }`}
                />
              ) : null}
            </div>

            {/* Step card */}
            <div
              className={`mb-1 min-w-0 flex-1 rounded-xl border p-3 text-xs ${
                unavailable
                  ? `border-dashed border-border bg-bg opacity-60 ${isFocus ? 'ring-2 ring-accent/30' : ''}`
                  : context
                  ? `border-border bg-surface ${isFocus ? 'border-accent/70 ring-2 ring-accent/30' : ''}`
                  : failed
                  ? `border-loss/50 bg-loss/8 ${isFocus ? 'ring-2 ring-accent/40' : ''}`
                  : isFocus
                    ? 'border-accent/70 bg-accent/8 ring-2 ring-accent/30'
                    : 'border-border bg-bg'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="sr-only">Step {idx + 1}:</span>
                  <h4 className="font-display text-sm font-bold text-fg">
                    {step.title}
                  </h4>
                  <span
                    data-testid="step-source"
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${SOURCE_STYLES[step.source]}`}
                  >
                    {WALKTHROUGH_COPY.SOURCE_LABELS[step.source]}
                  </span>
                  {context ? (
                    <span
                      data-testid="step-not-scored"
                      className="rounded border border-dashed border-fg-subtle/50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle"
                    >
                      {RISK_WALKTHROUGH_COPY.NOT_SCORED_BADGE}
                    </span>
                  ) : null}
                </div>
                {step.result ? (
                  <strong
                    data-testid="step-result"
                    className={`num font-mono text-sm ${failed ? 'text-loss' : 'text-fg'}`}
                  >
                    {step.result}
                  </strong>
                ) : null}
              </div>

              <p className="mt-1.5 leading-relaxed text-fg-muted">{step.sentence}</p>

              {step.why ? (
                <p data-testid="step-why" className="mt-1.5 leading-relaxed text-fg-subtle">
                  <span className="font-semibold text-fg-muted">Why it matters: </span>
                  {step.why}
                </p>
              ) : null}

              {step.formulaLines && step.formulaLines.length > 0 ? (
                <div
                  data-testid="step-formula-lines"
                  className="num mt-2 space-y-1 overflow-x-auto rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-[11px] text-fg"
                >
                  {step.formulaLines.map((line, lineIdx) => (
                    <p key={lineIdx} className="whitespace-nowrap">
                      {line}
                    </p>
                  ))}
                </div>
              ) : null}

              {step.rules && step.rules.length > 0 ? (
                <div className="mt-2">
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
                    {RISK_WALKTHROUGH_COPY.RULE_TABLE_LABEL}
                  </p>
                  <table
                    data-testid="step-rules"
                    className="num w-full border-separate border-spacing-0 overflow-hidden rounded-md border border-border font-mono text-[11px]"
                  >
                    <tbody>
                      {step.rules.map((row, rowIdx) => (
                        <tr
                          key={`${row.label}-${rowIdx}`}
                          data-matched={row.matched ? 'true' : undefined}
                          className={
                            row.matched
                              ? failed
                                ? 'bg-loss/15 font-bold text-loss'
                                : 'bg-accent/12 font-bold text-accent'
                              : 'text-fg-muted'
                          }
                        >
                          <td className={`px-2.5 py-1 ${rowIdx > 0 ? 'border-t border-border' : ''}`}>
                            {row.matched ? '▸ ' : ''}
                            {row.label}
                          </td>
                          <td
                            className={`px-2.5 py-1 text-right ${rowIdx > 0 ? 'border-t border-border' : ''}`}
                          >
                            {row.value}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}

              {step.formula ? (
                <p
                  data-testid="step-formula"
                  className="num mt-2 overflow-x-auto whitespace-nowrap rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-[11px] text-fg"
                >
                  {step.formula}
                </p>
              ) : null}

              {step.hops && step.hops.length > 0 ? (
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] text-fg-muted">
                  <span className="font-semibold uppercase tracking-wider text-fg-subtle">
                    {WALKTHROUGH_COPY.ROUTE_LABEL}
                  </span>
                  {step.hops.map((hop, hopIdx) => (
                    <span
                      key={`${hop.ammKey ?? hop.dexLabel}-${hopIdx}`}
                      className="inline-flex items-center gap-1 rounded border border-border bg-surface px-1.5 py-0.5 font-mono"
                    >
                      <span>{hop.inputSymbol ?? hop.inputMint.slice(0, 4)}</span>
                      <ArrowRight className="h-2.5 w-2.5" aria-hidden="true" />
                      <span>{hop.outputSymbol ?? hop.outputMint.slice(0, 4)}</span>
                      <span className="text-fg-subtle">
                        · {hop.dexLabel}
                        {hop.percent < 100 ? ` ${hop.percent}%` : ''}
                      </span>
                    </span>
                  ))}
                </div>
              ) : null}

              {isFocus ? (
                <p
                  data-testid="step-clicked-tag"
                  className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-accent"
                >
                  <CornerDownRight className="h-3 w-3" aria-hidden="true" />
                  {WALKTHROUGH_COPY.CLICKED_TAG}
                </p>
              ) : null}

            </div>
          </motion.li>
        );
      })}
    </ol>
  );
}
