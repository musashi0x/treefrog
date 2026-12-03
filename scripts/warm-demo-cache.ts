import { warmDemoWalletCache } from '../src/lib/demo-wallets';
import { getEnv } from '../src/lib/env';
import { runLivePortfolioScan } from '../src/lib/portfolio-scan';

async function main() {
  const env = getEnv(process.env);
  const summary = await warmDemoWalletCache({
    liveScanner: env.HELIUS_API_KEY
      ? (walletAddress) => runLivePortfolioScan(walletAddress, true)
      : undefined,
  });

  console.log('=== Exit Value Demo Cache Warmup ===');
  console.log(`Warmed at:        ${summary.warmedAt}`);
  console.log(`Redis configured: ${summary.redisConfigured}`);
  console.log(`Degraded cache:   ${summary.degradedCache}`);
  console.log('');

  for (const item of summary.results) {
    const status = item.cached
      ? 'CACHED'
      : item.degradedCache
        ? 'DEGRADED (Redis offline/unconfigured)'
        : 'FAILED';
    console.log(
      `- [${item.label}] (${item.walletAddress}) | source=${item.source} | status=${status} | paper=$${item.totalPaperValueUsd.toFixed(2)} | realExit=$${item.totalRealExitValueUsd.toFixed(2)} | pools=${item.poolCount}`,
    );
  }

  if (summary.results.length < 3) {
    console.error(`Expected at least 3 demo wallet presets, warmed ${summary.results.length}.`);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error('Demo cache warmup failed:', error);
  process.exit(1);
});
