'use client';

import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { VersionedTransaction } from '@solana/web3.js';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Link2,
  Loader2,
  RefreshCw,
  ScrollText,
  ShieldAlert,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { decodeBase64ToBytes } from '@/components/SmartSplitDrawer';
import { ShinobiBackdrop } from '@/components/ui/ShinobiBackdrop';
import { ThemeSwitcher } from '@/components/ui/ThemeSwitcher';
import { TreefrogLogo } from '@/components/ui/TreefrogLogo';
import { useToast } from '@/components/ui/Toaster';
import { BRAND_NAME } from '@/lib/copy';
import {
  ACTION_SPEC_VERSION,
  type ActionErrorResponse,
  type ActionGetResponse,
  type ActionPostResponse,
  type LinkedAction,
  buildActionGuardPath,
  buildBlinkPagePath,
  buildSolanaActionUri,
} from '@/lib/solana-actions';
import { buildTokenPath, isValidSolanaAddress } from '@/lib/wallet-url';

const emptySubscribe = () => () => {};

function resolveActionRequestUrl(
  href: string,
  paramValues: Record<string, string>,
): string {
  let resolved = href;
  for (const [key, value] of Object.entries(paramValues)) {
    const encoded = encodeURIComponent(value.trim());
    resolved = resolved.replaceAll(`{${key}}`, encoded);
  }
  if (typeof window !== 'undefined') {
    try {
      const parsed = new URL(resolved, window.location.origin);
      if (parsed.origin === window.location.origin) {
        return `${parsed.pathname}${parsed.search}`;
      }
    } catch {
      // Fall back to resolved string as-is
    }
  }
  return resolved;
}

export interface BlinkViewerClientProps {
  initialMint?: string;
  initialSizeUsd: number;
}

export function BlinkViewerClient({
  initialMint,
  initialSizeUsd,
}: BlinkViewerClientProps) {
  const router = useRouter();
  const { connection } = useConnection();
  const { publicKey, connected, connecting, sendTransaction } = useWallet();
  const { toast } = useToast();

  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const [mint, setMint] = useState<string | undefined>(initialMint);
  const [sizeUsd] = useState<number>(initialSizeUsd);
  const [refreshNonce, setRefreshNonce] = useState<number>(0);
  const [action, setAction] = useState<ActionGetResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [paramInputs, setParamInputs] = useState<Record<string, string>>({});
  const [activeActionHref, setActiveActionHref] = useState<string | null>(null);
  const [execError, setExecError] = useState<string | null>(null);
  const [execSuccess, setExecSuccess] = useState<{
    message: string;
    signature?: string;
  } | null>(null);
  const [copiedTarget, setCopiedTarget] = useState<'page' | 'uri' | null>(null);

  const actionPath = useMemo(
    () => buildActionGuardPath(mint, sizeUsd),
    [mint, sizeUsd],
  );

  const triggerRefresh = useCallback(() => {
    setIsLoading(true);
    setLoadError(null);
    setExecError(null);
    setRefreshNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function load() {
      try {
        const res = await fetch(buildActionGuardPath(mint, sizeUsd), {
          headers: { Accept: 'application/json' },
          cache: 'no-store',
          signal: controller.signal,
        });
        const data = (await res.json()) as
          | ActionGetResponse
          | ActionErrorResponse;
        if (cancelled) return;
        if (!res.ok) {
          const message =
            'message' in data && typeof data.message === 'string'
              ? data.message
              : `Unable to load Shinobi Summoning Scroll (${res.status}).`;
          setLoadError(message);
          setAction(null);
          return;
        }
        setAction(data as ActionGetResponse);
        setLoadError(null);
      } catch (err) {
        if (cancelled || controller.signal.aborted) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Network error loading Shinobi Summoning Scroll.',
        );
        setAction(null);
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [mint, sizeUsd, refreshNonce]);

  const origin =
    mounted && typeof window !== 'undefined' ? window.location.origin : '';
  const blinkPageUrl = `${origin}${buildBlinkPagePath(mint, sizeUsd)}`;
  const solanaActionUri = buildSolanaActionUri(
    origin || 'https://treefrog.app',
    mint,
    sizeUsd,
  );
  const reportPath = mint ? buildTokenPath(mint, sizeUsd) : '/';

  const handleCopy = async (target: 'page' | 'uri', value: string) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      }
      setCopiedTarget(target);
      setTimeout(() => setCopiedTarget(null), 1800);
      toast({
        variant: 'success',
        title:
          target === 'uri'
            ? 'Summoning Action URI copied'
            : 'Summoning Scroll link copied',
        description:
          target === 'uri'
            ? 'Paste into any Solana Actions-compatible wallet or client.'
            : 'Shareable Shinobi Summoning Scroll URL copied to clipboard.',
      });
    } catch {
      toast({
        variant: 'error',
        title: 'Could not copy link',
        description: 'Clipboard permission denied.',
      });
    }
  };

  const executeLinkedAction = async (
    linked: LinkedAction,
    submittedParams: Record<string, string> = {},
  ) => {
    setExecError(null);
    setExecSuccess(null);

    // Validate required parameters
    if (linked.parameters?.length) {
      for (const param of linked.parameters) {
        const val = (submittedParams[param.name] ?? '').trim();
        if (param.required && !val) {
          setExecError(`Please enter ${param.label ?? param.name}.`);
          return;
        }
      }
    }

    // Handle action-chaining mint check even without a connected wallet
    if (linked.type === 'post' && linked.href.includes('mode=check')) {
      const candidateMint = (submittedParams.mint ?? '').trim();
      if (!isValidSolanaAddress(candidateMint)) {
        setExecError('Please paste a valid Solana token mint address.');
        return;
      }
      setIsLoading(true);
      setLoadError(null);
      setMint(candidateMint);
      router.replace(buildBlinkPagePath(candidateMint, sizeUsd));
      return;
    }

    if (!connected || !publicKey) {
      const msg = 'Connect a Solana wallet to sign and execute this Blink.';
      setExecError(msg);
      toast({
        variant: 'error',
        title: 'Wallet not connected',
        description: msg,
      });
      return;
    }

    setActiveActionHref(linked.href);
    try {
      const requestUrl = resolveActionRequestUrl(linked.href, submittedParams);
      const dataPayload: Record<string, string> = {};
      for (const [k, v] of Object.entries(submittedParams)) {
        if (v.trim()) dataPayload[k] = v.trim();
      }

      const res = await fetch(requestUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          account: publicKey.toBase58(),
          ...(Object.keys(dataPayload).length > 0 ? { data: dataPayload } : {}),
        }),
      });

      const payload = (await res.json()) as ActionPostResponse &
        ActionErrorResponse;
      if (!res.ok) {
        const msg =
          typeof payload.message === 'string' && payload.message
            ? payload.message
            : `Action failed (${res.status}).`;
        setExecError(msg);
        toast({
          variant: 'error',
          title: 'Summoning action sealed',
          description: msg,
        });
        return;
      }

      if (payload.links?.next?.type === 'inline' && payload.links.next.action) {
        setAction(payload.links.next.action);
        setExecSuccess({
          message: payload.message ?? 'Loaded next Summoning Scroll action.',
        });
        return;
      }

      if (payload.transaction) {
        const txBytes = decodeBase64ToBytes(payload.transaction);
        const transaction = VersionedTransaction.deserialize(txBytes);
        const signature = await sendTransaction(transaction, connection);
        const message =
          payload.message ?? `Submitted ${linked.label} transaction.`;
        setExecSuccess({ message, signature });
        toast({
          variant: 'success',
          title: 'Summoning Scroll transaction submitted',
          description: message,
          link: {
            label: 'View on Solscan',
            href: `https://solscan.io/tx/${signature}`,
          },
        });
        return;
      }

      if (payload.message) {
        setExecSuccess({ message: payload.message });
      }
    } catch (err) {
      const rawMessage =
        err instanceof Error ? err.message : 'Transaction signing failed.';
      const isRejected = /reject|cancel|declined|denied/i.test(rawMessage);
      const msg = isRejected
        ? 'Wallet signature was rejected. No transaction was sent.'
        : rawMessage;
      setExecError(msg);
      toast({
        variant: 'error',
        title: isRejected ? 'Signature rejected' : 'Summoning execution failed',
        description: msg,
      });
    } finally {
      setActiveActionHref(null);
    }
  };

  const handleParamFormSubmit = (
    e: FormEvent<HTMLFormElement>,
    linked: LinkedAction,
  ) => {
    e.preventDefault();
    const values: Record<string, string> = {};
    for (const param of linked.parameters ?? []) {
      const key = `${linked.href}::${param.name}`;
      values[param.name] = paramInputs[key] ?? '';
    }
    void executeLinkedAction(linked, values);
  };

  const linkedActions = action?.links?.actions ?? [];
  const quickActions = linkedActions.filter((a) => !a.parameters?.length);
  const parameterizedActions = linkedActions.filter((a) =>
    Boolean(a.parameters?.length),
  );
  const isDisabledCard = Boolean(action?.disabled);

  return (
    <div className="relative flex min-h-screen w-full flex-col overflow-x-clip bg-bg text-fg">
      <ShinobiBackdrop />
      {/* Metallic Headband Top Bar */}
      <header className="headband-plate sticky top-0 z-40 w-full border-b-2 border-border bg-bg/92 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href={reportPath}
              aria-label={mint ? 'Back to Guard Report' : 'Back to Discovery'}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border-2 border-border bg-surface px-3 text-xs font-bold text-fg-muted transition hover:border-accent hover:bg-surface-2 hover:text-fg"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{mint ? 'Back to Scroll' : 'Mission Board'}</span>
            </Link>
            <Link href="/" className="hidden items-center gap-2 sm:flex">
              <div className="manga-panel flex h-8 w-8 items-center justify-center rounded-xl border-2 border-accent/60 bg-accent/15">
                <TreefrogLogo
                  variant="gamakichi"
                  className="h-5 w-5"
                  animate="none"
                />
              </div>
              <span className="font-display text-sm font-bold tracking-normal text-fg">
                {BRAND_NAME}
              </span>
            </Link>
          </div>

          <div className="flex items-center gap-2">
            <ThemeSwitcher />
            <div data-testid="blink-wallet-slot">
              {mounted ? (
                <WalletMultiButton
                  className={
                    !connected && !connecting
                      ? 'wallet-adapter-icon-only'
                      : undefined
                  }
                >
                  {!connected && !connecting ? (
                    <>
                      <Wallet className="h-4 w-4" aria-hidden="true" />
                      <span className="sr-only">Connect Wallet</span>
                    </>
                  ) : undefined}
                </WalletMultiButton>
              ) : (
                <button
                  type="button"
                  disabled
                  aria-label="Connect Wallet"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border-2 border-border bg-surface-2 text-fg-muted opacity-90"
                >
                  <Wallet className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-4 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="hanko-stamp inline-flex items-center gap-1.5 rounded-md border-2 border-accent/70 bg-accent/15 px-3 py-1 font-sans text-[11px] font-bold uppercase tracking-wider text-accent-text">
            <ScrollText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              Shinobi Summoning Scroll · v{ACTION_SPEC_VERSION}
            </span>
          </div>
          <button
            type="button"
            disabled={isLoading}
            onClick={triggerRefresh}
            aria-label="Refresh Blink card"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border-2 border-border bg-surface px-2.5 text-xs font-bold text-fg-muted transition hover:border-accent hover:text-accent-text disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
        </div>

        {/* Shareable Shinobi Summoning Scroll Card */}
        <section
          aria-label="Solana Action Blink Card"
          data-testid="safe-entry-blink-card"
          className={`manga-panel shinobi-scroll-card manga-halftone relative overflow-hidden rounded-2xl border-2 border-border bg-surface ${
            isDisabledCard ? 'manga-speedlines' : ''
          }`}
        >
          {isLoading ? (
            <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
              <Loader2
                className="h-7 w-7 animate-spin text-accent-text"
                aria-hidden="true"
              />
              <p className="font-display text-sm font-bold text-fg">
                Unsealing Shinobi Summoning Scroll…
              </p>
              <p className="font-mono text-xs text-fg-subtle">{actionPath}</p>
            </div>
          ) : loadError || !action ? (
            <div
              role="alert"
              data-testid="blink-load-error"
              className="flex flex-col items-center gap-3 px-6 py-12 text-center"
            >
              <AlertCircle className="h-7 w-7 text-loss" aria-hidden="true" />
              <h1 className="font-display text-base font-bold text-fg">
                Unable to unseal Summoning Scroll
              </h1>
              <p className="max-w-md text-xs text-fg-muted">
                {loadError ??
                  'The Solana Action endpoint returned an empty response.'}
              </p>
              <button
                type="button"
                onClick={triggerRefresh}
                className="kunai-cta-btn inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 font-display text-xs font-bold text-accent-fg"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry Summon
              </button>
            </div>
          ) : (
            <>
              {/* Summoning Scroll Hero Image with Hanko Seal Badge */}
              <div className="relative aspect-[1200/630] w-full overflow-hidden border-b-2 border-border bg-bg">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={action.icon}
                  alt={action.title}
                  className="h-full w-full object-cover"
                />
                <span
                  aria-hidden="true"
                  className={`hanko-stamp absolute top-3 right-3 rounded border-2 px-2 py-0.5 font-display text-[10px] font-bold uppercase tracking-wider backdrop-blur-sm ${
                    isDisabledCard
                      ? 'explosive-tag border-loss/80 bg-loss/25 text-loss'
                      : 'border-accent/80 bg-bg/85 text-accent-text'
                  }`}
                >
                  {isDisabledCard ? 'Sealed' : 'Summon'}
                </span>
              </div>

              <div className="relative z-10 flex flex-col gap-4 p-5 sm:p-6">
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-2 font-mono text-[11px] font-semibold text-fg-subtle">
                    <span>
                      {origin ? new URL(origin).host : 'treefrog.app'}
                    </span>
                    <span>·</span>
                    <span>Solana Mainnet</span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1 text-accent-text">
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                      Blink Action
                    </span>
                  </div>
                  <h1
                    data-testid="blink-card-title"
                    className="font-display text-lg font-bold tracking-normal text-fg sm:text-xl"
                  >
                    {action.title}
                  </h1>
                  <p className="text-xs leading-relaxed text-fg-muted sm:text-sm">
                    {action.description}
                  </p>
                </div>

                {/* Disabled / Genjutsu Trap Warning */}
                {isDisabledCard || action.error?.message ? (
                  <div
                    role="alert"
                    data-testid="blink-disabled-alert"
                    className="explosive-tag flex items-start gap-2.5 rounded-xl border-2 border-loss/75 bg-loss/14 px-4 py-3 text-xs text-loss"
                  >
                    <ShieldAlert
                      className="mt-0.5 h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <div className="flex flex-col items-start gap-1">
                      <span className="hanko-stamp shinobi-seal-badge inline-flex items-center rounded-sm border border-loss/75 bg-loss/20 px-2 py-0.5 font-display text-[10px] font-bold uppercase tracking-wider text-loss">
                        {action.label}
                      </span>
                      {action.error?.message ? (
                        <span className="text-loss/95">
                          {action.error.message}
                        </span>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {/* Quick Kunai Action Buttons */}
                {!isDisabledCard && quickActions.length > 0 ? (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {quickActions.map((linked, index) => {
                      const isBusy = activeActionHref === linked.href;
                      return (
                        <button
                          key={linked.href}
                          type="button"
                          disabled={Boolean(activeActionHref)}
                          onClick={() => void executeLinkedAction(linked)}
                          data-testid={`blink-action-btn-${index}`}
                          className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 py-2.5 font-display text-xs font-bold tracking-wide transition disabled:opacity-60 ${
                            index === 0
                              ? 'kunai-cta-btn bg-accent text-accent-fg hover:brightness-110'
                              : 'border-2 border-border bg-surface-2 text-fg hover:border-accent hover:text-accent-text'
                          }`}
                        >
                          {isBusy ? (
                            <Loader2
                              className="h-3.5 w-3.5 animate-spin"
                              aria-hidden="true"
                            />
                          ) : null}
                          <span>{linked.label}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : null}

                {/* Parameterized Action Forms */}
                {!isDisabledCard && parameterizedActions.length > 0 ? (
                  <div className="flex flex-col gap-2.5">
                    {parameterizedActions.map((linked) => {
                      const isBusy = activeActionHref === linked.href;
                      return (
                        <form
                          key={linked.href}
                          onSubmit={(e) => handleParamFormSubmit(e, linked)}
                          className="flex flex-col gap-2 sm:flex-row"
                        >
                          {(linked.parameters ?? []).map((param) => {
                            const key = `${linked.href}::${param.name}`;
                            return (
                              <input
                                key={key}
                                type={
                                  param.type === 'number' ? 'number' : 'text'
                                }
                                min={param.type === 'number' ? 10 : undefined}
                                max={
                                  param.type === 'number'
                                    ? 1_000_000
                                    : undefined
                                }
                                required={param.required}
                                value={paramInputs[key] ?? ''}
                                onChange={(e) =>
                                  setParamInputs((prev) => ({
                                    ...prev,
                                    [key]: e.target.value,
                                  }))
                                }
                                placeholder={param.label ?? param.name}
                                aria-label={param.label ?? param.name}
                                className="h-10 min-w-0 flex-1 rounded-xl border-2 border-border bg-bg px-3 font-mono text-xs text-fg placeholder-fg-subtle focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                              />
                            );
                          })}
                          <button
                            type="submit"
                            disabled={Boolean(activeActionHref)}
                            className="kunai-cta-btn inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border-2 border-accent/65 bg-accent/18 px-4 font-display text-xs font-bold text-accent-text transition hover:bg-accent/28 disabled:opacity-60"
                          >
                            {isBusy ? (
                              <Loader2
                                className="h-3.5 w-3.5 animate-spin"
                                aria-hidden="true"
                              />
                            ) : null}
                            <span>{linked.label}</span>
                          </button>
                        </form>
                      );
                    })}
                  </div>
                ) : null}

                {/* Execution Error Banner */}
                {execError ? (
                  <div
                    role="alert"
                    data-testid="blink-exec-error"
                    className="explosive-tag flex items-start gap-2 rounded-xl border-2 border-warn/65 bg-warn/12 px-3.5 py-2.5 text-xs font-medium text-warn"
                  >
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{execError}</span>
                  </div>
                ) : null}

                {/* Execution Success Banner */}
                {execSuccess ? (
                  <div
                    role="status"
                    data-testid="blink-exec-success"
                    className="summoning-poof flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-gain/65 bg-gain/12 px-3.5 py-2.5 text-xs font-semibold text-gain"
                  >
                    <div className="flex items-center gap-2">
                      <CheckCircle2
                        className="h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{execSuccess.message}</span>
                    </div>
                    {execSuccess.signature ? (
                      <a
                        href={`https://solscan.io/tx/${execSuccess.signature}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-bold underline underline-offset-2"
                      >
                        <span>Solscan</span>
                        <ArrowUpRight
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                      </a>
                    ) : null}
                  </div>
                ) : null}

                {/* Share & Action URI Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-border/70 pt-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopy('uri', solanaActionUri)}
                      data-testid="copy-solana-action-uri"
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border-2 border-border bg-bg px-2.5 text-[11px] font-bold text-fg-muted transition hover:border-accent hover:text-accent-text"
                    >
                      {copiedTarget === 'uri' ? (
                        <Check
                          className="h-3.5 w-3.5 text-gain"
                          aria-hidden="true"
                        />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {copiedTarget === 'uri'
                          ? 'Copied URI'
                          : 'Copy Summoning URI'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleCopy('page', blinkPageUrl)}
                      data-testid="copy-blink-page-link"
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border-2 border-border bg-bg px-2.5 text-[11px] font-bold text-fg-muted transition hover:border-accent hover:text-accent-text"
                    >
                      {copiedTarget === 'page' ? (
                        <Check
                          className="h-3.5 w-3.5 text-gain"
                          aria-hidden="true"
                        />
                      ) : (
                        <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {copiedTarget === 'page'
                          ? 'Copied Link'
                          : 'Copy Scroll Link'}
                      </span>
                    </button>
                  </div>

                  <a
                    href={actionPath}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-8 items-center gap-1 rounded-lg px-2 font-mono text-[11px] font-semibold text-fg-subtle transition hover:text-accent-text"
                  >
                    <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Action JSON</span>
                  </a>
                </div>
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
