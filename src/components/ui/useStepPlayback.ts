'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export interface StepPlaybackOptions {
  /** Delay between revealing each step (ms). */
  intervalMs?: number;
  /** Optional initial wait (ms) before the first automatic advance (e.g. while a scroll unrolls). */
  initialDelayMs?: number;
  /** Reveal all steps immediately (reduced motion / tests). */
  instant?: boolean;
  /** Changing this value restarts playback from the first step. */
  resetKey?: unknown;
}

export interface StepPlaybackState {
  /** Number of steps currently visible (1..count). */
  visibleCount: number;
  isPlaying: boolean;
  isComplete: boolean;
  showAll: () => void;
  replay: () => void;
}

interface ProgressState {
  /** Signature of the playback run this progress belongs to. */
  sig: string;
  count: number;
}

/**
 * Reveals `count` steps one at a time. Starts with the first step visible and
 * adds one every `intervalMs` until all are shown. Changing `count`,
 * `resetKey`, or calling `replay()` restarts from the first step.
 */
export function useStepPlayback(
  count: number,
  {
    intervalMs = 600,
    initialDelayMs = 0,
    instant = false,
    resetKey,
  }: StepPlaybackOptions = {},
): StepPlaybackState {
  const total = Math.max(0, count);
  const [runId, setRunId] = useState(0);
  const sig = `${total}|${intervalMs}|${initialDelayMs}|${String(resetKey)}|${runId}`;
  const [progress, setProgress] = useState<ProgressState>({ sig: '', count: 0 });
  const delayRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Progress from a previous run is ignored, so a new run starts at step 1.
  const visibleCount = instant
    ? total
    : progress.sig === sig
      ? Math.min(total, progress.count)
      : Math.min(1, total);
  const isComplete = visibleCount >= total;

  useEffect(() => {
    if (instant || total <= 1) return undefined;

    const startInterval = () => {
      const timer = setInterval(() => {
        setProgress((prev) => {
          const current = prev.sig === sig ? prev.count : 1;
          return { sig, count: Math.min(total, current + 1) };
        });
      }, intervalMs);
      timerRef.current = timer;
    };

    if (initialDelayMs > 0) {
      const delay = setTimeout(() => {
        delayRef.current = null;
        startInterval();
      }, initialDelayMs);
      delayRef.current = delay;
    } else {
      startInterval();
    }

    return () => {
      if (delayRef.current) {
        clearTimeout(delayRef.current);
        delayRef.current = null;
      }
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [sig, total, intervalMs, initialDelayMs, instant]);

  // Stop ticking once everything is visible.
  useEffect(() => {
    if (isComplete) {
      if (delayRef.current) {
        clearTimeout(delayRef.current);
        delayRef.current = null;
      }
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }
  }, [isComplete]);

  const showAll = useCallback(() => {
    if (delayRef.current) clearTimeout(delayRef.current);
    delayRef.current = null;
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    setProgress({ sig, count: total });
  }, [sig, total]);

  const replay = useCallback(() => setRunId((n) => n + 1), []);

  return {
    visibleCount,
    isPlaying: !isComplete,
    isComplete,
    showAll,
    replay,
  };
}
