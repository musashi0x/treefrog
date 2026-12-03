import { PublicKey } from '@solana/web3.js';
import { getEnv } from '../src/lib/env';
import { runLivePortfolioScan } from '../src/lib/portfolio-scan';

interface PoolCandidate {
  poolAddress: string;
  name: string;
  dex: string;
  reserveUsd: number;
  volume24hUsd: number;
  baseMint: string;
  removeCount: number;
  removeUsd: number;
}

async function cgGet<T>(path: string, apiKey: string, baseUrl: string): Promise<T | null> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (baseUrl.includes('pro-api')) {
    headers['x-cg-pro-api-key'] = apiKey;
  } else {
    headers['x-cg-demo-api-key'] = apiKey;
  }
  const response = await fetch(`${baseUrl}${path}`, {
    headers,
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) return null;
  return (await response.json()) as T;
}

async function heliusRpc<T>(rpcUrl: string, method: string, params: unknown[]): Promise<T | null> {
  const response = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 'discover', method, params }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) return null;
  const payload = (await response.json()) as { result?: T };
  return payload.result ?? null;
}

async function main() {
  const env = getEnv(process.env);
  if (!env.HELIUS_API_KEY || !env.COINGECKO_API_KEY) {
    console.error('HELIUS_API_KEY and COINGECKO_API_KEY are required in .env to discover live wallets.');
    process.exit(1);
  }

  const cgBaseUrl = (process.env.COINGECKO_API_BASE_URL || 'https://pro-api.coingecko.com/api/v3').replace(/\/$/, '');
  const heliusRpcUrl = `https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(env.HELIUS_API_KEY)}`;

  type PoolListPayload = {
    data?: Array<{
      attributes?: {
        address?: string;
        name?: string;
        reserve_in_usd?: string | number;
        volume_usd?: { h24?: string | number };
      };
      relationships?: {
        dex?: { data?: { id?: string } };
        base_token?: { data?: { id?: string } };
      };
    }>;
  };

  type LiquidityEventsPayload = {
    data?: Array<{
      attributes?: {
        kind?: string;
        type?: string;
        volume_in_usd?: string | number;
        amount_usd?: string | number;
      };
    }>;
  };

  const [pumpswap, meteora, trending] = await Promise.all([
    cgGet<PoolListPayload>('/onchain/networks/solana/dexes/pumpswap/pools?page=1', env.COINGECKO_API_KEY, cgBaseUrl),
    cgGet<PoolListPayload>('/onchain/networks/solana/dexes/meteora-damm-v2/pools?page=1', env.COINGECKO_API_KEY, cgBaseUrl),
    cgGet<PoolListPayload>('/onchain/networks/solana/trending_pools?page=1', env.COINGECKO_API_KEY, cgBaseUrl),
  ]);

  const seenPools = new Set<string>();
  const pools: PoolCandidate[] = [];
  for (const src of [pumpswap, meteora, trending]) {
    for (const item of src?.data ?? []) {
      const poolAddress = item.attributes?.address?.trim();
      const baseMint = (item.relationships?.base_token?.data?.id ?? '').replace(/^solana_/, '').trim();
      const dex = item.relationships?.dex?.data?.id?.trim() ?? 'unknown';
      if (!poolAddress || !baseMint || seenPools.has(poolAddress)) continue;
      seenPools.add(poolAddress);
      pools.push({
        poolAddress,
        name: item.attributes?.name ?? poolAddress.slice(0, 6),
        dex,
        reserveUsd: Number(item.attributes?.reserve_in_usd ?? 0) || 0,
        volume24hUsd: Number(item.attributes?.volume_usd?.h24 ?? 0) || 0,
        baseMint,
        removeCount: 0,
        removeUsd: 0,
      });
    }
  }

  for (const pool of pools.filter((p) => p.dex.includes('pump') || p.dex.includes('meteora')).slice(0, 12)) {
    const ev = await cgGet<LiquidityEventsPayload>(
      `/onchain/networks/solana/pools/${encodeURIComponent(pool.poolAddress)}/liquidity_events`,
      env.COINGECKO_API_KEY,
      cgBaseUrl,
    );
    for (const item of ev?.data ?? []) {
      const kind = String(item.attributes?.kind ?? item.attributes?.type ?? '').toLowerCase();
      const usd = Number(item.attributes?.volume_in_usd ?? item.attributes?.amount_usd ?? 0) || 0;
      if (kind.includes('remove') || kind.includes('withdraw')) {
        pool.removeCount += 1;
        pool.removeUsd += usd;
      }
    }
  }

  const targetPools = [
    ...pools.filter((p) => p.removeCount > 0).sort((a, b) => b.removeUsd - a.removeUsd).slice(0, 3),
    ...pools.filter((p) => p.reserveUsd >= 15_000 && p.reserveUsd <= 150_000).slice(0, 3),
  ];

  const candidateWallets = new Set<string>();
  for (const pool of targetPools) {
    const largest = await heliusRpc<{ value?: Array<{ address: string }> }>(
      heliusRpcUrl,
      'getTokenLargestAccounts',
      [pool.baseMint],
    );
    for (const acc of (largest?.value ?? []).slice(1, 6)) {
      const info = await heliusRpc<{
        value?: { data?: { parsed?: { info?: { owner?: string } } } };
      }>(heliusRpcUrl, 'getAccountInfo', [acc.address, { encoding: 'jsonParsed' }]);
      const owner = info?.value?.data?.parsed?.info?.owner?.trim();
      if (!owner) continue;
      try {
        if (!PublicKey.isOnCurve(new PublicKey(owner).toBytes())) continue;
      } catch {
        continue;
      }
      candidateWallets.add(owner);
      if (candidateWallets.size >= 8) break;
    }
    if (candidateWallets.size >= 8) break;
  }

  console.log(`=== Live Solana Exit-Value Wallet Discovery (${candidateWallets.size} candidates) ===`);
  for (const wallet of candidateWallets) {
    const started = Date.now();
    try {
      const scan = await runLivePortfolioScan(wallet, true);
      const elapsedMs = Date.now() - started;
      const trapped = scan.tokens.filter((t) => t.status === 'ILLIQUID_TRAPPED').length;
      const drained = scan.tokens.filter((t) => t.primaryPool?.isDrained).length;
      console.log(
        `${wallet} | ${elapsedMs}ms | tokens=${scan.analyzedTokenCount}/${scan.totalFungibleTokensFound} | paper=$${scan.totalPaperValueUsd.toFixed(2)} | real=$${scan.totalRealExitValueUsd.toFixed(2)} | haircut=${scan.liquidityHaircutPct.toFixed(1)}% | trapped=${trapped} | drained=${drained}`,
      );
    } catch (error) {
      console.log(
        `${wallet} | ERR: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}

main().catch((error) => {
  console.error('Live wallet discovery failed:', error);
  process.exit(1);
});
