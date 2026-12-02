import { warmDemoWalletCache } from '../src/lib/demo-wallets';

async function main() {
  const summary = await warmDemoWalletCache();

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

  if (summary.results.length !== 3) {
    console.error(`Expected 3 demo wallet presets, warmed ${summary.results.length}.`);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error('Demo cache warmup failed:', error);
  process.exit(1);
});
