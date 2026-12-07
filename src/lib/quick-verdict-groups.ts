import {
  GUARD_BUY_SIZE_PRESETS,
  type QuickVerdictResult,
  type QuickVerdictStatus,
  type SafeListGroups,
} from '@/lib/types';

/**
 * Client-safe helpers for Safe / Avoid discovery lists (no server imports).
 */

export const DEFAULT_SCAN_SIZE_USD = 1000;

/** Snap a USD buy size to the nearest buy preset (ties resolve to the lower preset). */
export function snapScanSize(usd: number): number {
  if (!Number.isFinite(usd) || usd <= 0) return DEFAULT_SCAN_SIZE_USD;
  let best: number = GUARD_BUY_SIZE_PRESETS[0];
  let bestDiff = Math.abs(usd - best);
  for (const preset of GUARD_BUY_SIZE_PRESETS) {
    const diff = Math.abs(usd - preset);
    if (diff < bestDiff) {
      best = preset;
      bestDiff = diff;
    }
  }
  return best;
}

/** Parse a `size` query param; invalid/missing → default scan size. */
export function parseScanSize(raw: string | null | undefined): number {
  if (raw === null || raw === undefined || raw.trim() === '') {
    return DEFAULT_SCAN_SIZE_USD;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_SCAN_SIZE_USD;
}

export type SafeListGroupKey = keyof SafeListGroups;

export function groupKeyForStatus(status: QuickVerdictStatus): SafeListGroupKey {
  switch (status) {
    case 'SAFE':
      return 'safe';
    case 'CAUTION':
      return 'caution';
    case 'HIGH_RISK':
    case 'TRAP_UNSELLABLE':
      return 'avoid';
    default:
      return 'unverified';
  }
}

function costOf(verdict: QuickVerdictResult): number {
  return typeof verdict.roundTripLossPct === 'number' &&
    Number.isFinite(verdict.roundTripLossPct)
    ? verdict.roundTripLossPct
    : 100;
}

/**
 * Group entries into safe / caution / avoid / unverified.
 * - safe & caution: lowest round-trip cost first
 * - avoid: TRAP_UNSELLABLE first, then highest round-trip cost
 * - unverified: input order preserved
 */
export function groupQuickVerdicts<T>(
  entries: readonly T[],
  getVerdict: (entry: T) => QuickVerdictResult,
): SafeListGroups<T> {
  const groups: SafeListGroups<T> = {
    safe: [],
    caution: [],
    avoid: [],
    unverified: [],
  };
  for (const entry of entries) {
    groups[groupKeyForStatus(getVerdict(entry).status)].push(entry);
  }

  const byCostAsc = (a: T, b: T) => costOf(getVerdict(a)) - costOf(getVerdict(b));
  groups.safe.sort(byCostAsc);
  groups.caution.sort(byCostAsc);
  groups.avoid.sort((a, b) => {
    const va = getVerdict(a);
    const vb = getVerdict(b);
    const trapA = va.status === 'TRAP_UNSELLABLE' ? 0 : 1;
    const trapB = vb.status === 'TRAP_UNSELLABLE' ? 0 : 1;
    if (trapA !== trapB) return trapA - trapB;
    return costOf(vb) - costOf(va);
  });
  return groups;
}
