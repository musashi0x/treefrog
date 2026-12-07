import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ComponentType } from 'react';
import { WalletContext, type WalletContextState } from '@solana/wallet-adapter-react';
import { WalletModalContext } from '@solana/wallet-adapter-react-ui';
import { DEMO_MINT_ADDRESSES, getDemoTokenGuardReport } from '@/lib/demo-wallets';
import { Toaster } from '@/components/ui/Toaster';

const routerReplace = mock(() => {});
const routerPush = mock(() => {});
const ORIGINAL_FETCH = globalThis.fetch;

let TokenReportClient: ComponentType<{ mint: string; initialPositionUsd: number }>;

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

function renderReport(mint: string, buyUsd = 1000) {
  const report = getDemoTokenGuardReport(mint, buyUsd);
  globalThis.fetch = (async () =>
    new Response(JSON.stringify(report), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })) as unknown as typeof fetch;
  render(
    <WalletContext.Provider value={WALLET_CONTEXT}>
      <WalletModalContext.Provider value={{ visible: false, setVisible: () => {} }}>
        <Toaster>
          <TokenReportClient mint={mint} initialPositionUsd={buyUsd} />
        </Toaster>
      </WalletModalContext.Provider>
    </WalletContext.Provider>,
  );
  return report!;
}

describe('TokenReportClient calculation walkthrough', () => {
  it('opens the round-trip walkthrough focused on the clicked tile', async () => {
    renderReport(DEMO_MINT_ADDRESSES.LIQFROG);
    const trigger = await screen.findByTestId('walkthrough-trigger-round-trip-cost');
    fireEvent.click(trigger);

    const sheet = await screen.findByTestId('calc-walkthrough-sheet');
    expect(within(sheet).getByText('How we got this number')).toBeTruthy();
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
    const infoTips = screen.getAllByRole('button', { name: /About Round-Trip Cost/ });
    fireEvent.click(infoTips[0]);
    expect(screen.queryByTestId('calc-walkthrough-sheet')).toBeNull();
    expect(screen.queryByTestId('walkthrough-trigger-target-buy-size')).toBeNull();
    expect(screen.queryAllByTestId(/^walkthrough-trigger-/)).toHaveLength(4);
  }, 15_000);

  it('"How?" opens the Max Safe Buy walkthrough while badges still set the buy size', async () => {
    const report = renderReport(DEMO_MINT_ADDRESSES.LIQFROG);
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
    const report = renderReport(DEMO_MINT_ADDRESSES.RUGPEPE);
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
    const report = renderReport(DEMO_MINT_ADDRESSES.RUGPEPE);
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
});
