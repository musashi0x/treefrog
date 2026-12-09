import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ComponentType } from 'react';
import { WalletContext, type WalletContextState } from '@solana/wallet-adapter-react';
import { WalletModalContext } from '@solana/wallet-adapter-react-ui';
import {
  DEMO_MINT_ADDRESSES,
  getDemoDumpPressure,
  getDemoTokenGuardReport,
} from '@/lib/demo-wallets';
import { GUARD_TERMS, WALKTHROUGH_COPY } from '@/lib/copy';
import { clearGuardReportCache, loadGuardReport } from '@/lib/guard-report-cache';
import type { DumpPressureResponse, TokenGuardReportResponse } from '@/lib/types';
import { Toaster } from '@/components/ui/Toaster';

const routerReplace = mock(() => {});
const routerPush = mock(() => {});
const ORIGINAL_FETCH = globalThis.fetch;

let TokenReportClient: ComponentType<{
  mint: string;
  initialPositionUsd: number;
  dumpRetryDelayMs?: number;
}>;

beforeAll(async () => {
  const realNav = await import('next/navigation');
  mock.module('next/navigation', () => ({
    ...realNav,
    useRouter: () => ({
      replace: routerReplace,
      push: routerPush,
      back: () => {},
      forward: () => {},
      refresh: () => {},
      prefetch: () => {},
    }),
  }));
  ({ TokenReportClient } = await import('./TokenReportClient'));
});

afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
  routerReplace.mockClear();
  clearGuardReportCache();
});

afterAll(() => {
  mock.restore();
});

const WALLET_CONTEXT: WalletContextState = {
  autoConnect: false,
  wallets: [],
  wallet: null,
  publicKey: null,
  connecting: false,
  connected: false,
  disconnecting: false,
  select: () => {},
  connect: async () => {},
  disconnect: async () => {},
  sendTransaction: async () => 'sig',
  signTransaction: undefined,
  signAllTransactions: undefined,
  signMessage: undefined,
  signIn: undefined,
};

function renderReport(
  mint: string,
  buyUsd = 1000,
  overrides?: {
    report?: TokenGuardReportResponse;
    dumpPressure?:
      | DumpPressureResponse
      | ((sizeUsd: number, callIndex: number) => DumpPressureResponse);
    dumpRetryDelayMs?: number;
  },
) {
  const report = overrides?.report ?? getDemoTokenGuardReport(mint, buyUsd)!;
  const seenUrls: string[] = [];
  let dumpCallCount = 0;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    seenUrls.push(url);
    if (url.startsWith('/api/guard/dump-pressure')) {
      dumpCallCount += 1;
      const parsed = new URL(url, 'http://localhost');
      const sizeUsd = Number(parsed.searchParams.get('size') ?? buyUsd);
      const dpPayload =
        typeof overrides?.dumpPressure === 'function'
          ? overrides.dumpPressure(sizeUsd, dumpCallCount)
          : (overrides?.dumpPressure ?? getDemoDumpPressure(mint, sizeUsd)!);
      return new Response(JSON.stringify(dpPayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    let reqBuyUsd = buyUsd;
    if (init?.body && typeof init.body === 'string') {
      try {
        const body = JSON.parse(init.body) as { buyUsd?: number };
        if (typeof body.buyUsd === 'number') {
          reqBuyUsd = body.buyUsd;
        }
      } catch {
        // Ignore parse failures
      }
    }
    const reportPayload =
      overrides?.report && reqBuyUsd === buyUsd
        ? overrides.report
        : getDemoTokenGuardReport(mint, reqBuyUsd)!;
    return new Response(JSON.stringify(reportPayload), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as unknown as typeof fetch;

  render(
    <WalletContext.Provider value={WALLET_CONTEXT}>
      <WalletModalContext.Provider value={{ visible: false, setVisible: () => {} }}>
        <Toaster>
          <TokenReportClient
            mint={mint}
            initialPositionUsd={buyUsd}
            dumpRetryDelayMs={overrides?.dumpRetryDelayMs}
          />
        </Toaster>
      </WalletModalContext.Provider>
    </WalletContext.Provider>,
  );
  return { report, seenUrls, getDumpCallCount: () => dumpCallCount };
}

describe('TokenReportClient report loading', () => {
  it('shows a report that was prefetched a moment ago without asking the server again', async () => {
    const mint = DEMO_MINT_ADDRESSES.LIQFROG;
    globalThis.fetch = (async () =>
      Response.json(getDemoTokenGuardReport(mint, 1000))) as unknown as typeof fetch;
    await loadGuardReport({ mint, buyUsd: 1000 });

    const { seenUrls } = renderReport(mint);

    expect(screen.getByTestId('guard-hero-card')).toBeTruthy();
    await screen.findByTestId('walkthrough-trigger-round-trip-cost');
    expect(seenUrls.filter((url) => url === '/api/guard/report')).toEqual([]);
  });

  it('asks the server again when the visitor presses refresh, even with a fresh report kept', async () => {
    const mint = DEMO_MINT_ADDRESSES.LIQFROG;
    const { seenUrls } = renderReport(mint);
    await screen.findByTestId('guard-hero-card');
    const before = seenUrls.filter((url) => url === '/api/guard/report').length;

    fireEvent.click(screen.getByRole('button', { name: /refresh/i }));

    await waitFor(() =>
      expect(seenUrls.filter((url) => url === '/api/guard/report').length).toBe(before + 1),
    );
  });
});

describe('TokenReportClient calculation walkthrough', () => {
  it('opens the round-trip walkthrough focused on the clicked tile', async () => {
    renderReport(DEMO_MINT_ADDRESSES.LIQFROG);
    const trigger = await screen.findByTestId('walkthrough-trigger-round-trip-cost');
    fireEvent.click(trigger);

    const sheet = await screen.findByTestId('calc-walkthrough-sheet');
    expect(within(sheet).getByText(WALKTHROUGH_COPY.SHEET_TITLE)).toBeTruthy();
    await waitFor(() =>
      expect(
        within(sheet).getByTestId('walkthrough-step-loss-pct').getAttribute('data-focus'),
      ).toBe('true'),
    );
  }, 15_000);

  it('focuses the sell-back step from the Immediate Sell-Back tile', async () => {
    renderReport(DEMO_MINT_ADDRESSES.LIQFROG);
    fireEvent.click(await screen.findByTestId('walkthrough-trigger-sell-back'));
    const sheet = await screen.findByTestId('calc-walkthrough-sheet');
    await waitFor(() =>
      expect(
        within(sheet).getByTestId('walkthrough-step-sell-quote').getAttribute('data-focus'),
      ).toBe('true'),
    );
  }, 15_000);

  it('InfoTip inside a tile does not open the sheet, and Target Buy Size has no trigger', async () => {
    renderReport(DEMO_MINT_ADDRESSES.LIQFROG);
    await screen.findByTestId('walkthrough-trigger-round-trip-cost');
    const infoTips = screen.getAllByRole('button', {
      name: new RegExp(`About ${GUARD_TERMS.ROUND_TRIP_COST}`),
    });
    // One definition per term: the sell-back tile does not repeat the round-trip tooltip.
    expect(infoTips).toHaveLength(1);
    fireEvent.click(infoTips[0]);
    expect(screen.queryByTestId('calc-walkthrough-sheet')).toBeNull();
    expect(screen.queryByTestId('walkthrough-trigger-target-buy-size')).toBeNull();
    expect(screen.queryAllByTestId(/^walkthrough-trigger-/)).toHaveLength(4);
  }, 15_000);

  it('"How?" opens the Max Safe Buy walkthrough while badges still set the buy size', async () => {
    const { report } = renderReport(DEMO_MINT_ADDRESSES.LIQFROG);
    expect(report.maxSafeBuy.at5Pct.maxBuyUsd).toBeGreaterThan(0);
    const badge = await screen.findByTestId('max-safe-buy-5pct');
    fireEvent.click(badge);
    expect(routerReplace).toHaveBeenCalled();
    expect(screen.queryByTestId('calc-walkthrough-sheet')).toBeNull();

    fireEvent.click(screen.getByTestId('walkthrough-trigger-max-safe-buy'));
    const sheet = await screen.findByTestId('calc-walkthrough-sheet');
    expect(sheet.getAttribute('data-variant')).toBe('max-safe-buy');
    expect(within(sheet).getByTestId('msb-sample-table')).toBeTruthy();
  }, 15_000);

  it('a security signal card opens the risk walkthrough focused on that signal', async () => {
    const { report } = renderReport(DEMO_MINT_ADDRESSES.RUGPEPE);
    const firstFactor = report.riskAssessment!.factors[0];
    fireEvent.click(await screen.findByTestId(`risk-trigger-${firstFactor.id}`));
    const sheet = await screen.findByTestId('calc-walkthrough-sheet');
    expect(sheet.getAttribute('data-variant')).toBe('risk-score');
    await waitFor(() =>
      expect(
        within(sheet)
          .getByTestId(`walkthrough-step-risk-${firstFactor.id}`)
          .getAttribute('data-focus'),
      ).toBe('true'),
    );
  }, 15_000);

  it('the risk badge opens the walkthrough focused on the final score step', async () => {
    const { report } = renderReport(DEMO_MINT_ADDRESSES.RUGPEPE);
    fireEvent.click(await screen.findByTestId('risk-trigger-score'));
    const sheet = await screen.findByTestId('calc-walkthrough-sheet');
    const cap = await within(sheet).findByTestId('walkthrough-step-risk-score-cap');
    await waitFor(() => expect(cap.getAttribute('data-focus')).toBe('true'));
    expect(cap.textContent).toContain(`${report.riskAssessment!.score}/100`);
  }, 15_000);

  it('the 24h pool activity row opens the not-scored context step', async () => {
    renderReport(DEMO_MINT_ADDRESSES.RUGPEPE);
    fireEvent.click(await screen.findByTestId('risk-trigger-pool-activity'));
    const sheet = await screen.findByTestId('calc-walkthrough-sheet');
    const act = await within(sheet).findByTestId('walkthrough-step-risk-pool-activity');
    await waitFor(() => expect(act.getAttribute('data-focus')).toBe('true'));
    expect(within(act).getByTestId('step-not-scored')).toBeTruthy();
  }, 15_000);

  it('escalates a SAFE verdict when Top-5 dump pressure is >= 50%', async () => {
    const baseReport = getDemoTokenGuardReport(DEMO_MINT_ADDRESSES.LIQFROG, 1000)!;
    const drainDump = getDemoDumpPressure(DEMO_MINT_ADDRESSES.RUGPEPE, 2500)!;
    const heavyDump: DumpPressureResponse = {
      ...drainDump,
      mint: DEMO_MINT_ADDRESSES.LIQFROG,
      buyUsd: 1000,
    };

    renderReport(DEMO_MINT_ADDRESSES.LIQFROG, 1000, {
      report: baseReport,
      dumpPressure: heavyDump,
    });

    const badge = await screen.findByTestId('trap-verdict-badge');
    await waitFor(() => {
      expect(badge.getAttribute('data-escalated')).toBe('true');
      expect(badge.textContent).toContain('Tread Lightly');
    });
    expect(screen.getByTestId('verdict-reason-banner').textContent).toContain(
      'top 5 holders sell first',
    );
  }, 15_000);

  it('opens the dump-pressure walkthrough from HolderDumpPressurePanel', async () => {
    renderReport(DEMO_MINT_ADDRESSES.RUGPEPE, 2500);
    const trigger = await screen.findByTestId('dump-pressure-walkthrough');
    fireEvent.click(trigger);

    const sheet = await screen.findByTestId('calc-walkthrough-sheet');
    expect(sheet.getAttribute('data-variant')).toBe('dump-pressure');
    expect(within(sheet).getByText('Whale Ambush Pressure (Top 5)')).toBeTruthy();
    await waitFor(() => {
      expect(within(sheet).getByTestId('walkthrough-step-dump-cohort')).toBeTruthy();
      expect(within(sheet).getByTestId('walkthrough-step-dump-escalation')).toBeTruthy();
    });
  }, 15_000);

  it('refetches dump pressure when buy size changes', async () => {
    const { seenUrls } = renderReport(DEMO_MINT_ADDRESSES.LIQFROG, 1000);
    await screen.findByTestId('holder-dump-pressure-panel');

    expect(
      seenUrls.some((u) => u.includes('/api/guard/dump-pressure') && u.includes('size=1000')),
    ).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: '$5,000' }));
    await waitFor(() => {
      expect(
        seenUrls.some((u) => u.includes('/api/guard/dump-pressure') && u.includes('size=5000')),
      ).toBe(true);
    });
  }, 15_000);

  it('retries once on UPSTREAM_ERROR before settling to ready', async () => {
    const valid = getDemoDumpPressure(DEMO_MINT_ADDRESSES.RUGPEPE, 2500)!;
    const { getDumpCallCount } = renderReport(DEMO_MINT_ADDRESSES.RUGPEPE, 2500, {
      dumpRetryDelayMs: 10,
      dumpPressure: (_size, callIdx) =>
        callIdx === 1
          ? {
              mint: DEMO_MINT_ADDRESSES.RUGPEPE,
              buyUsd: 2500,
              available: false,
              unavailableReason: 'UPSTREAM_ERROR',
              unavailableMessage: 'Holder or quote data is temporarily unavailable.',
              scenarios: [],
              holders: [],
              scannedAt: new Date().toISOString(),
              dataSource: 'live',
              cacheHit: false,
            }
          : valid,
    });

    await screen.findByTestId('holder-dump-pressure-panel');
    expect(getDumpCallCount()).toBe(2);
  }, 15_000);

  it('keeps the last dump-pressure result on screen while a new size loads', async () => {
    renderReport(DEMO_MINT_ADDRESSES.LIQFROG, 1000);
    await screen.findByTestId('holder-dump-pressure-panel');

    // Hold the next dump-pressure answer back so the in-between state can be observed.
    const respond = globalThis.fetch;
    let requested = false;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/guard/dump-pressure') && url.includes('size=5000')) {
        requested = true;
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
      return respond(input, init);
    }) as typeof fetch;

    fireEvent.click(screen.getByRole('button', { name: '$5,000' }));
    await waitFor(() => expect(requested).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 40));

    // Swapping to the short loading card and back collapses the page by a few hundred
    // pixels for a moment, which reads as the whole report jumping.
    expect(screen.queryAllByTestId('dump-pressure-loading')).toHaveLength(0);
    expect(screen.queryAllByTestId('holder-dump-pressure-panel')).toHaveLength(1);
  }, 15_000);
});
