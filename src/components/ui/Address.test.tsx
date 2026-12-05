import { describe, expect, it, mock } from 'bun:test';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Address, getSolscanUrl, truncateAddress } from './Address';
import { CountUp } from './CountUp';

describe('Address', () => {
  const sampleMint = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

  it('truncates address to 4…4 and builds Solscan links', () => {
    expect(truncateAddress(sampleMint)).toBe('EPjF…Dt1v');
    expect(getSolscanUrl(sampleMint, 'token')).toBe(
      `https://solscan.io/token/${sampleMint}`,
    );
    expect(getSolscanUrl(sampleMint, 'account')).toBe(
      `https://solscan.io/account/${sampleMint}`,
    );
    expect(getSolscanUrl(sampleMint, 'tx')).toBe(
      `https://solscan.io/tx/${sampleMint}`,
    );
  });

  it('copies full address to clipboard, shows Copied confirmation, and renders Solscan link', async () => {
    const writeText = mock(async () => {});
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    render(<Address address={sampleMint} type="token" label="USDC" />);

    const truncated = screen.getByText('EPjF…Dt1v');
    expect(truncated).toBeTruthy();
    expect(truncated.className).toContain('whitespace-nowrap');
    expect(truncated.parentElement?.className).toContain('whitespace-nowrap');

    const copyBtn = screen.getByRole('button', {
      name: 'Copy USDC address',
    });
    fireEvent.click(copyBtn);

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(sampleMint);
      expect(screen.getByText('Copied')).toBeTruthy();
    });

    const link = screen.getByRole('link', {
      name: 'View USDC on Solscan',
    }) as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe(
      `https://solscan.io/token/${sampleMint}`,
    );
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });
});

describe('CountUp', () => {
  it('renders final formatted value immediately in test environment', () => {
    render(<CountUp value={12400} format={(n) => `$${Math.round(n)}`} />);
    expect(screen.getByText('$12400')).toBeTruthy();
  });
});
