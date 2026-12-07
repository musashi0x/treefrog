'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';

export interface AddressProps {
  address: string;
  type?: 'account' | 'token' | 'tx';
  label?: string;
  showLink?: boolean;
  className?: string;
}

export function truncateAddress(address: string): string {
  if (address.length <= 10) return address;
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}

export function getSolscanUrl(
  address: string,
  type: 'account' | 'token' | 'tx' = 'account',
): string {
  return `https://solscan.io/${type}/${encodeURIComponent(address)}`;
}

export function Address({
  address,
  type = 'account',
  label,
  showLink = true,
  className = '',
}: AddressProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopy = async () => {
    try {
      await navigator.clipboard?.writeText(address);
    } catch {
      // Ignore clipboard permission errors in restricted contexts
    }
    setCopied(true);
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => setCopied(false), 1500);
  };

  const displayName = label ?? truncateAddress(address);

  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap font-mono text-xs text-fg-muted ${className}`}
    >
      <span className="whitespace-nowrap" title={address}>
        {truncateAddress(address)}
      </span>
      <button
        type="button"
        onClick={() => void handleCopy()}
        aria-label={`Copy ${displayName} address`}
        title={copied ? 'Copied' : `Copy ${address}`}
        className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-border/70 bg-surface-2/60 transition hover:border-accent/50 hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
          copied ? 'border-gain/50 bg-gain/10 text-gain' : 'text-fg-subtle hover:text-fg'
        }`}
      >
        {copied ? (
          <>
            <Check className="h-3 w-3" aria-hidden="true" />
            <span className="sr-only">Copied</span>
          </>
        ) : (
          <Copy className="h-3 w-3" aria-hidden="true" />
        )}
      </button>
      {showLink ? (
        <a
          href={getSolscanUrl(address, type)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`View ${displayName} on Solscan`}
          title="Open in Solscan"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-border/70 bg-surface-2/60 text-fg-subtle transition hover:border-accent/50 hover:bg-surface-2 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
      ) : null}
    </span>
  );
}
