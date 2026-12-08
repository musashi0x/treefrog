import { describe, expect, it } from 'bun:test';
import { render, screen } from '@testing-library/react';
import {
  GuardScanLoader,
  PoolCardSkeletonGrid,
  ScanningProgressBar,
  ShurikenSpinner,
} from './LoadingStates';
import { TreefrogLogo } from './TreefrogLogo';

describe('LoadingStates', () => {
  it('renders GuardScanLoader with 4 shinobi hand-seal audit stages, shuriken spinner, mint badge, buy size, and aria-busy', () => {
    render(
      <GuardScanLoader
        mint="EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
        buyUsd={1000}
      />,
    );

    const root = screen.getByTestId('guard-report-loading');
    expect(root.getAttribute('aria-busy')).toBe('true');
    expect(screen.getByTestId('guard-scan-banner')).toBeTruthy();
    expect(screen.getByText('Summoning Pre-Trade Audit')).toBeTruthy();
    expect(screen.getByText('EPjF…Dt1v')).toBeTruthy();
    expect(screen.getByText('$1,000')).toBeTruthy();
    expect(screen.getByText('Token & Pool')).toBeTruthy();
    expect(screen.getByText('Buy → Sell Quote')).toBeTruthy();
    expect(screen.getByText('Max Safe Buy')).toBeTruthy();
    expect(screen.getByText('LP Drain Check')).toBeTruthy();
    expect(screen.getAllByTestId('shuriken-spinner').length).toBeGreaterThan(0);
  });

  it('renders ShurikenSpinner statically in test environment (respecting reduced motion)', () => {
    render(<ShurikenSpinner />);
    const spinner = screen.getByTestId('shuriken-spinner');
    expect(spinner.getAttribute('aria-hidden')).toBe('true');
  });

  it('lays the progress bar over its card so that appearing never moves the content', () => {
    render(<ScanningProgressBar active={true} overlay label="Updating quote" />);
    const classes = screen.getByTestId('scanning-progress-bar').className.split(/\s+/);
    // An in-flow bar is a flex item of the toolbar: it squeezes the size buttons onto
    // extra rows and pushes the whole report down while a new size loads.
    expect(classes).toContain('absolute');
    expect(classes).not.toContain('relative');
  });

  it('toggles ScanningProgressBar visibility based on active prop', () => {
    const { rerender } = render(
      <ScanningProgressBar active={false} label="Updating quote" />,
    );
    expect(screen.queryByTestId('scanning-progress-bar')).toBeNull();

    rerender(<ScanningProgressBar active={true} label="Updating quote" />);
    const bar = screen.getByRole('progressbar', { name: 'Updating quote' });
    expect(bar).toBeTruthy();
    expect(bar.getAttribute('aria-busy')).toBe('true');
  });

  it('renders PoolCardSkeletonGrid with requested count', () => {
    render(<PoolCardSkeletonGrid count={6} />);
    const grid = screen.getByTestId('discovery-pools-skeleton');
    expect(grid.getAttribute('aria-busy')).toBe('true');
    expect(grid.children.length).toBe(6);
  });

  it('applies animation classes and variants for TreefrogLogo idle, scan, and mascot modes', () => {
    const { container, rerender } = render(<TreefrogLogo animate="idle" />);
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('data-animation-mode')).toBe('idle');
    expect(svg?.getAttribute('data-variant')).toBe('gamakichi');
    expect(container.querySelector('.treefrog-eye-blink')).toBeTruthy();
    expect(container.querySelector('.treefrog-body-hover-hop')).toBeTruthy();

    rerender(<TreefrogLogo animate="scan" variant="gamakichi" />);
    expect(container.querySelector('.treefrog-body-hop')).toBeTruthy();
    expect(container.querySelector('.treefrog-pupil-scan')).toBeTruthy();
    expect(container.querySelector('.treefrog-arc-wave')).toBeTruthy();
    expect(container.querySelector('.treefrog-shadow-pulse')).toBeTruthy();

    rerender(<TreefrogLogo animate="mascot" variant="gamabunta" />);
    const bossSvg = container.querySelector('svg');
    expect(bossSvg?.getAttribute('data-variant')).toBe('gamabunta');
    expect(container.querySelector('.treefrog-body-float')).toBeTruthy();
    expect(container.querySelector('.treefrog-arc-wave')).toBeTruthy();
  });
});
