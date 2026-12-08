import type { ActionGetResponse } from './solana-actions';
import { generateTokenGuardReport } from './token-report';
import { USDC_MINT } from './types';

type BlinkLinkedAction = NonNullable<ActionGetResponse['links']>['actions'][number];

export function formatCompactUsd(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '$0';
  if (amount >= 1) {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 0,
    }).format(amount);
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(amount);
}

/** Builds the Safe Entry Check Blink card (GET /api/actions/guard) for one token. */
export async function buildGuardBlinkPayload(
  origin: string,
  mint: string,
  sizeUsd: number,
): Promise<ActionGetResponse> {
  const icon = `${origin}/api/og?mint=${encodeURIComponent(mint)}&size=${sizeUsd}`;

  if (mint === USDC_MINT) {
    return {
      type: 'action',
      icon,
      title: `USDC: 0.0% Round-Trip Cost (${formatCompactUsd(sizeUsd)})`,
      description:
        'USDC is already the $1.00 quote asset with zero round-trip slippage.',
      label: 'Already USDC',
      disabled: true,
    };
  }

  const report = await generateTokenGuardReport({
    mint,
    buyUsd: sizeUsd,
  });

  const { token, quote, maxSafeBuy, verdict, verdictLabel, verdictReasons, smartSplitEntry, primaryPool } =
    report;

  if (verdict === 'TRAP_UNSELLABLE' || smartSplitEntry.blocked) {
    const reason =
      verdictReasons[0] ??
      'Token is unsellable / trapped with $0 executable exit.';
    return {
      type: 'action',
      icon,
      title: `${token.symbol}: TRAP_UNSELLABLE ($0 Executable Exit)`,
      description: `WARNING: ${reason} Simulated ${formatCompactUsd(sizeUsd)} buy has 100% Round-Trip Cost ($0 recoverable).`,
      label: 'Blocked — Unsellable Trap',
      disabled: true,
      error: {
        message: `${token.symbol} is unsellable / trapped ($0 executable exit). One-click buy is blocked.`,
      },
    };
  }

  const drainNote = primaryPool?.isDrained
    ? ' · Drain Radar: ACTIVE LP DRAIN'
    : primaryPool
      ? ` · Pool Reserve ${formatCompactUsd(primaryPool.reserveInUsd)}`
      : '';
  const costSummary = `${token.symbol}: ${quote.roundTripLossPct.toFixed(1)}% Round-Trip Cost`;
  const description = `${verdictLabel} on ${formatCompactUsd(sizeUsd)} buy (Entry ${quote.entryImpactPct.toFixed(1)}% + Exit ${quote.exitImpactPct.toFixed(1)}%)${drainNote}`;
  const guardHref = `${origin}/api/actions/guard?mint=${encodeURIComponent(mint)}`;

  const customBuy = (label: string): BlinkLinkedAction => ({
    type: 'transaction',
    label,
    href: `${guardHref}&usd={usd}&asset=USDC`,
    parameters: [
      {
        name: 'usd',
        label: 'Buy size in USDC ($10 - $100,000)',
        required: true,
        type: 'number',
      },
    ],
  });

  // No sampled size stays within the 5% tolerance: there is no "safe max" to offer,
  // so the card must not present any preset amount as safe.
  const safeMaxUsd = Math.floor(maxSafeBuy.recommendedMaxBuyUsd);
  if (safeMaxUsd < 10) {
    return {
      type: 'action',
      icon,
      title: `${costSummary} · No Safe Buy Size`,
      description: `${description} · Every sampled size loses more than 5% on a round trip.`,
      label: 'No Safe Buy Size',
      links: { actions: [customBuy('Custom Buy ($) · above Max Safe Buy')] },
    };
  }

  const split4TrancheUsd = Math.max(
    10,
    Math.round(smartSplitEntry.options[1]?.trancheBuyUsd || sizeUsd / 4),
  );
  const safeMaxLabel = `Buy Safe Max (${formatCompactUsd(safeMaxUsd)})`;

  return {
    type: 'action',
    icon,
    title: `${costSummary} · Max Safe Buy ${formatCompactUsd(maxSafeBuy.recommendedMaxBuyUsd)}`,
    description,
    label: safeMaxLabel,
    links: {
      actions: [
        {
          type: 'transaction',
          label: safeMaxLabel,
          href: `${guardHref}&usd=${safeMaxUsd}&asset=USDC`,
        },
        {
          type: 'transaction',
          label: `Split Entry (4x · ${formatCompactUsd(split4TrancheUsd)}/tranche)`,
          href: `${guardHref}&usd=${split4TrancheUsd}&splits=4&asset=USDC`,
        },
        customBuy('Custom Safe Buy ($)'),
      ],
    },
  };
}
