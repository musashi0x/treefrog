import { AlertTriangle } from 'lucide-react';
import { GUARD_TERMS } from '@/lib/copy';
import { exceedsSafeStrikeCap, type SafeStrikeCap } from '@/lib/safe-strike';
import { formatUsd } from '@/lib/trace-utils';

/** Shown in the pre-sign card when the chosen strike is larger than the Safe Strike cap. */
export function SafeStrikeWarning({
  strikeUsd,
  cap,
  symbol,
}: {
  strikeUsd: number;
  cap: SafeStrikeCap;
  symbol: string;
}) {
  if (!exceedsSafeStrikeCap(strikeUsd, cap)) return null;
  return (
    <div
      data-testid="above-safe-max-warning"
      role="alert"
      className="explosive-tag flex items-start gap-2 rounded-lg border-2 border-loss/60 bg-loss/12 px-3 py-2 text-[11px] font-medium text-loss"
    >
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>
        {cap.capUsd > 0
          ? `This size is above your ${GUARD_TERMS.MAX_SAFE_BUY} (${formatUsd(cap.capUsd)}). It is not a safe-sized strike.`
          : `No size stays within the 5% tolerance for ${symbol}. This is not a safe-sized strike.`}
      </span>
    </div>
  );
}
