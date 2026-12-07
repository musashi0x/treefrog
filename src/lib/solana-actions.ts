export const SOLANA_MAINNET_CHAIN_ID = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';
export const ACTION_SPEC_VERSION = '2.1.3';

export const ACTIONS_CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Action-Version, X-Blockchain-Ids',
  'Access-Control-Expose-Headers': 'X-Action-Version, X-Blockchain-Ids',
  'X-Action-Version': ACTION_SPEC_VERSION,
  'X-Blockchain-Ids': SOLANA_MAINNET_CHAIN_ID,
};

export interface ActionParameter {
  name: string;
  label?: string;
  required?: boolean;
  type?: 'text' | 'number';
}

export interface LinkedAction {
  type?: 'transaction' | 'post' | 'external-link';
  label: string;
  href: string;
  parameters?: ActionParameter[];
}

export interface ActionGetResponse {
  type: 'action';
  icon: string;
  title: string;
  description: string;
  label: string;
  disabled?: boolean;
  error?: { message: string };
  links?: {
    actions: LinkedAction[];
  };
}

export interface ActionPostResponse {
  type?: 'transaction' | 'post';
  transaction?: string;
  message?: string;
  links?: {
    next: {
      type: 'inline';
      action: ActionGetResponse;
    };
  };
}

export interface ActionErrorResponse {
  message: string;
}

export function buildActionGuardPath(mint?: string, sizeUsd?: number): string {
  if (!mint) {
    return '/api/actions/guard';
  }
  const params = new URLSearchParams({ mint: mint.trim() });
  if (sizeUsd !== undefined && Number.isFinite(sizeUsd) && sizeUsd >= 10) {
    params.set('size', String(Math.round(sizeUsd)));
  }
  return `/api/actions/guard?${params.toString()}`;
}

export const buildActionExitPath = buildActionGuardPath;

export function buildBlinkPagePath(mint?: string, sizeUsd?: number): string {
  if (!mint || !mint.trim()) {
    return '/blink';
  }
  const params = new URLSearchParams({ mint: mint.trim() });
  if (sizeUsd !== undefined && Number.isFinite(sizeUsd) && sizeUsd >= 10) {
    params.set('size', String(Math.round(sizeUsd)));
  }
  return `/blink?${params.toString()}`;
}

export function buildSolanaActionUri(
  origin: string,
  mint?: string,
  sizeUsd?: number,
): string {
  const cleanOrigin = origin.replace(/\/$/, '');
  return `solana-action:${cleanOrigin}${buildActionGuardPath(mint, sizeUsd)}`;
}

export function buildBlinkDialUrl(
  origin: string,
  mint: string,
  sizeUsd?: number,
): string {
  const actionUri = buildSolanaActionUri(origin, mint, sizeUsd);
  return `https://dial.to/?action=${encodeURIComponent(actionUri)}`;
}
