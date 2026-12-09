import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { render, screen, waitFor } from '@testing-library/react';
import { type ComponentType, type ReactNode } from 'react';
import {
  BaseWalletAdapter,
  WalletReadyState,
  type WalletName,
} from '@solana/wallet-adapter-base';
import { useWallet } from '@solana/wallet-adapter-react';
import { Keypair, type PublicKey } from '@solana/web3.js';

const REMEMBERED_WALLET_KEY = 'walletName';
const WALLET_ADDRESS = Keypair.generate().publicKey;

let silentReconnects = 0;

/** Stands in for an installed browser wallet that already trusts this site. */
class InstalledWalletAdapter extends BaseWalletAdapter {
  name = 'Phantom' as WalletName<'Phantom'>;
  url = 'https://example.test';
  icon = 'data:image/svg+xml;base64,';
  readyState = WalletReadyState.Installed;
  supportedTransactionVersions = null;
  connecting = false;
  publicKey: PublicKey | null = null;

  async autoConnect(): Promise<void> {
    silentReconnects += 1;
    await this.connect();
  }

  async connect(): Promise<void> {
    this.publicKey = WALLET_ADDRESS;
    this.emit('connect', WALLET_ADDRESS);
  }

  async disconnect(): Promise<void> {
    this.publicKey = null;
    this.emit('disconnect');
  }

  async sendTransaction(): Promise<string> {
    throw new Error('not used in this test');
  }
}

let WalletProviders: ComponentType<{ children: ReactNode }>;

beforeAll(async () => {
  mock.module('@solana/wallet-adapter-wallets', () => ({
    PhantomWalletAdapter: InstalledWalletAdapter,
    SolflareWalletAdapter: class extends InstalledWalletAdapter {
      name = 'Solflare' as WalletName<'Phantom'>;
    },
  }));
  ({ WalletProviders } = await import('./WalletProviders'));
});

afterEach(() => {
  window.localStorage.removeItem(REMEMBERED_WALLET_KEY);
  silentReconnects = 0;
});

function WalletStatus() {
  const { connected, publicKey } = useWallet();
  return (
    <p data-testid="wallet-status">
      {connected && publicKey ? publicKey.toBase58() : 'disconnected'}
    </p>
  );
}

describe('WalletProviders', () => {
  it('reconnects the wallet the visitor connected before, after a page reload', async () => {
    window.localStorage.setItem(REMEMBERED_WALLET_KEY, JSON.stringify('Phantom'));

    render(
      <WalletProviders>
        <WalletStatus />
      </WalletProviders>,
    );

    await waitFor(() =>
      expect(screen.getByTestId('wallet-status').textContent).toBe(
        WALLET_ADDRESS.toBase58(),
      ),
    );
    expect(silentReconnects).toBe(1);
  });

  it('does not reach for a wallet when the visitor never connected one', async () => {
    render(
      <WalletProviders>
        <WalletStatus />
      </WalletProviders>,
    );

    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(screen.getByTestId('wallet-status').textContent).toBe('disconnected');
    expect(silentReconnects).toBe(0);
  });
});
