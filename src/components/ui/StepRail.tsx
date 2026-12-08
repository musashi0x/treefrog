'use client';

import { type RefObject, useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { AlertTriangle, ArrowRight, CornerDownRight } from 'lucide-react';
import { RISK_WALKTHROUGH_COPY, WALKTHROUGH_COPY } from '@/lib/copy';
import type { WalkthroughSource, WalkthroughStep } from '@/lib/calc-walkthrough';

const SOURCE_STYLES: Record<WalkthroughSource, string> = {
  input: 'border-border bg-bg text-fg-muted',
  jupiter: 'border-accent/70 bg-accent/12 text-accent-text',
  coingecko: 'border-warn/70 bg-warn/12 text-warn',
  calculated: 'border-fg-subtle/60 bg-surface-2 text-fg',
};

export interface StepRailProps {
  steps: WalkthroughStep[];
  visibleCount: number;
  /** Index of the step that produced the clicked number (highlighted). */
  focusIndex?: number;
  isComplete: boolean;
  /** Optional scroll container for slow, eased ninja-scroll auto-reading. */
  scrollContainerRef?: RefObject<HTMLDivElement | null>;
  /** When true, skips automatic scroll glide (e.g., user took manual scroll control). */
  autoScrollPausedRef?: RefObject<boolean>;
}

/** Smoothly glides `container.scrollTop` to `targetTop` with a calm ease-in-out curve. */
function glideScrollTo(
  container: HTMLElement,
  targetTop: number,
  durationMs: number,
  cancelRef: RefObject<number | null>,
  pausedRef?: RefObject<boolean>,
) {
  if (cancelRef.current !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(cancelRef.current);
    cancelRef.current = null;
  }
  const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
  const clamped = Math.max(0, Math.min(maxScroll, targetTop));
  const startTop = container.scrollTop;
  const delta = clamped - startTop;
  if (Math.abs(delta) < 2 || typeof requestAnimationFrame !== 'function') {
    container.scrollTop = clamped;
    return;
  }

  const startTime = performance.now();
  const step = (now: number) => {
    if (pausedRef?.current) {
      cancelRef.current = null;
      return;
    }
    const elapsed = now - startTime;
    const t = Math.min(1, elapsed / durationMs);
    // Ease-in-out cubic for a deliberate, unhurried scroll-reading glide
    const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    container.scrollTop = startTop + delta * eased;
    if (t < 1) {
      cancelRef.current = requestAnimationFrame(step);
    } else {
      cancelRef.current = null;
    }
  };
  cancelRef.current = requestAnimationFrame(step);
}

export function StepRail({
  steps,
  visibleCount,
  focusIndex,
  isComplete,
  scrollContainerRef,
  autoScrollPausedRef,
}: StepRailProps) {
  const prefersReducedMotion = useReducedMotion();
  const instant =
    Boolean(prefersReducedMotion) || process.env.NODE_ENV === 'test';
  const listRef = useRef<HTMLOListElement | null>(null);
  const prevVisibleCountRef = useRef(visibleCount);
  const didMountScrollRef = useRef(false);
  const glideRafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (glideRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(glideRafRef.current);
        glideRafRef.current = null;
      }
    };
  }, []);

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

    const container = scrollContainerRef?.current ?? null;

    const scrollToTarget = (
      target: HTMLElement | undefined,
      durationMs: number,
      { force = false, alignTop = false }: { force?: boolean; alignTop?: boolean } = {},
    ) => {
      if (!target) return;
      if (!container || instant) {
        target.scrollIntoView?.({ block: 'nearest', behavior });
        return;
      }
      if (!force && autoScrollPausedRef?.current) return;

      const containerRect = container.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      const relativeTop = targetRect.top - containerRect.top + container.scrollTop;
      const stickyOffset = 152;

      if (alignTop) {
        glideScrollTo(
          container,
          Math.max(0, relativeTop - stickyOffset),
          durationMs,
          glideRafRef,
          force ? undefined : autoScrollPausedRef,
        );
        return;
      }

      // Gently glide downward so the newly revealed step sits comfortably in the lower-middle of the scroll
      const desiredBottom = relativeTop + targetRect.height + 28;
      const targetScrollTop = Math.max(
        container.scrollTop,
        desiredBottom - container.clientHeight,
      );
      if (targetScrollTop > container.scrollTop + 2) {
        glideScrollTo(
          container,
          targetScrollTop,
          durationMs,
          glideRafRef,
          autoScrollPausedRef,
        );
      }
    };

    if (!didMountScrollRef.current) {
      didMountScrollRef.current = true;
      if (isComplete && focusEl) {
        scrollToTarget(focusEl, 520, { force: true, alignTop: true });
      }
      return;
    }

    if (visibleCount > prev) {
      const jumped = visibleCount - prev > 1;
      const target = jumped && focusEl ? focusEl : latestEl;
      scrollToTarget(target, jumped ? 520 : 780, {
        force: jumped,
        alignTop: jumped && Boolean(focusEl),
      });
    } else if (visibleCount < prev) {
      if (container && !instant) {
        glideScrollTo(container, 0, 460, glideRafRef);
      } else {
        latestEl?.scrollIntoView?.({ block: 'nearest', behavior });
      }
    }
  }, [visibleCount, focusIndex, isComplete, instant, scrollContainerRef, autoScrollPausedRef]);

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
            initial={
              instant
                ? false
                : { opacity: 0, y: 14, clipPath: 'inset(0 0 24% 0)' }
            }
            animate={{ opacity: 1, y: 0, clipPath: 'inset(0 0 0% 0)' }}
            transition={{
              duration: instant ? 0 : 0.56,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="relative flex scroll-mt-48 scroll-mb-6 gap-3"
          >
            {/* Chakra Thread Rail: Hanko-style Step Seal + Connector */}
            <div className="flex flex-col items-center">
              <span
                aria-hidden="true"
                className={`num flex h-7 w-7 shrink-0 items-center justify-center rounded-md border-2 font-mono text-xs font-black shadow-[2px_2px_0_0_var(--hud-shadow)] ${
                  unavailable
                    ? 'border-dashed border-fg-subtle/60 bg-bg text-fg-subtle'
                    : failed
                      ? 'border-loss bg-loss/18 text-loss'
                      : isFocus
                        ? 'border-accent bg-accent text-accent-fg'
                        : 'border-accent/70 bg-accent/12 text-accent-text'
                }`}
              >
                {failed ? <AlertTriangle className="h-3.5 w-3.5" /> : idx + 1}
              </span>
              {!isLast ? (
                <span
                  aria-hidden="true"
                  className={`mt-1 w-[2px] flex-1 rounded-full ${
                    idx < visibleCount - 1 ? 'bg-accent/70' : 'bg-border'
                  }`}
                />
              ) : null}
            </div>

            {/* Unrolled Technique Scroll Card */}
            <div
              className={`shinobi-scroll-card mb-1 min-w-0 flex-1 rounded-xl border-2 p-3.5 text-xs shadow-[3px_3px_0_0_var(--hud-shadow)] sm:p-4 sm:text-[13px] ${
                unavailable
                  ? `border-dashed border-border bg-bg opacity-65 ${isFocus ? 'ring-2 ring-accent/40' : ''}`
                  : context
                    ? `border-border bg-surface ${isFocus ? 'border-accent ring-2 ring-accent/35' : ''}`
                    : failed
                      ? `explosive-tag border-loss bg-loss/10 ${isFocus ? 'ring-2 ring-accent/40' : ''}`
                      : isFocus
                        ? 'border-accent bg-accent/10 ring-2 ring-accent/30'
                        : 'border-border bg-bg'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="sr-only">Step {idx + 1}:</span>
                  <h4 className="font-display text-sm font-black text-fg">
                    {step.title}
                  </h4>
                  <span
                    data-testid="step-source"
                    className={`rounded border-2 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${SOURCE_STYLES[step.source]}`}
                  >
                    {WALKTHROUGH_COPY.SOURCE_LABELS[step.source]}
                  </span>
                  {context ? (
                    <span
                      data-testid="step-not-scored"
                      className="rounded border border-dashed border-fg-subtle/60 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-fg-subtle"
                    >
                      {RISK_WALKTHROUGH_COPY.NOT_SCORED_BADGE}
                    </span>
                  ) : null}
                </div>
                {step.result ? (
                  <strong
                    data-testid="step-result"
                    className={`num font-mono text-sm font-black ${failed ? 'text-loss' : 'text-fg'}`}
                  >
                    {step.result}
                  </strong>
                ) : null}
              </div>

              <p className="mt-1.5 leading-relaxed text-fg-muted">{step.sentence}</p>

              {step.why ? (
                <p data-testid="step-why" className="mt-1.5 leading-relaxed text-fg-subtle">
                  <span className="font-bold text-fg-muted">Why it matters: </span>
                  {step.why}
                </p>
              ) : null}

              {step.formulaLines && step.formulaLines.length > 0 ? (
                <div
                  data-testid="step-formula-lines"
                  className="num mt-2 space-y-1 rounded-md border-2 border-border bg-surface px-3 py-2 font-mono text-xs text-fg"
                >
                  {step.formulaLines.map((line, lineIdx) => (
                    <p key={lineIdx} className="whitespace-pre-wrap break-words">
                      {line}
                    </p>
                  ))}
                </div>
              ) : null}

              {step.rules && step.rules.length > 0 ? (
                <div className="mt-2">
                  <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-fg-subtle">
                    {RISK_WALKTHROUGH_COPY.RULE_TABLE_LABEL}
                  </p>
                  <table
                    data-testid="step-rules"
                    className="num w-full border-separate border-spacing-0 overflow-hidden rounded-md border-2 border-border font-mono text-[11px]"
                  >
                    <tbody>
                      {step.rules.map((row, rowIdx) => (
                        <tr
                          key={`${row.label}-${rowIdx}`}
                          data-matched={row.matched ? 'true' : undefined}
                          className={
                            row.matched
                              ? failed
                                ? 'bg-loss/18 font-bold text-loss'
                                : 'bg-accent/14 font-bold text-accent-text'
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
                  className="num mt-2 whitespace-pre-wrap break-words rounded-md border-2 border-border bg-surface px-3 py-2 font-mono text-xs text-fg"
                >
                  {step.formula}
                </p>
              ) : null}

              {step.hops && step.hops.length > 0 ? (
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] text-fg-muted">
                  <span className="font-bold uppercase tracking-wider text-fg-subtle">
                    {WALKTHROUGH_COPY.ROUTE_LABEL}
                  </span>
                  {step.hops.map((hop, hopIdx) => (
                    <span
                      key={`${hop.ammKey ?? hop.dexLabel}-${hopIdx}`}
                      className="inline-flex items-center gap-1 rounded border-2 border-border bg-surface px-1.5 py-0.5 font-mono font-semibold"
                    >
                      <span>{hop.inputSymbol ?? hop.inputMint.slice(0, 4)}</span>
                      <ArrowRight className="h-2.5 w-2.5 text-accent-text" aria-hidden="true" />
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
                  className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-accent-text"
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
