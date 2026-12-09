import { describe, expect, it } from 'bun:test';
import { THEMES } from '@/lib/theme';
import { contrast, renderStyles } from '../../../test/color';

/*
 * Runs the real wallet-adapter stylesheet chain (library defaults, theme tokens,
 * our overrides) through happy-dom and checks that every wallet UI state stays
 * readable in every theme. `renderStyles` maps `:hover` / `:focus-visible` to the
 * `.__hover` / `.__focus` classes that the fixtures add to the element under test.
 */
const STYLESHEETS = [
  'node_modules/@solana/wallet-adapter-react-ui/styles.css',
  'src/app/styles/tokens.css',
  // The wallet picker is drawn on the scroll frame, whose paper colour is defined here.
  'src/app/styles/scroll-modal.css',
  'src/app/styles/wallet-adapter.css',
];

// WCAG 2.x AA: 4.5:1 for normal text, 3:1 for icons and other graphics.
const TEXT_MIN = 4.5;
const ICON_MIN = 3;

const FIXTURE = `
  <div class="wallet-adapter-modal-wrapper" id="wrapper">
    <button class="wallet-adapter-modal-button-close" id="close"><svg id="close-icon"></svg></button>
    <button class="wallet-adapter-modal-button-close __hover" id="close-hover"><svg id="close-hover-icon"></svg></button>
    <button class="wallet-adapter-modal-button-close __focus" id="close-focus"></button>
    <ul class="wallet-adapter-modal-list">
      <li><button class="wallet-adapter-button" id="wallet">Phantom</button></li>
      <li><button class="wallet-adapter-button __hover" id="wallet-hover">Phantom</button></li>
      <li><button class="wallet-adapter-button __focus" id="wallet-focus">Phantom</button></li>
    </ul>
  </div>
  <!-- Rendered outside the wrapper on purpose: happy-dom lets the wrapper's inherited
       !important color beat this button's own color, which browsers do not. -->
  <button class="wallet-adapter-modal-list-more" id="more">More options<svg id="more-icon"></svg></button>
  <button class="wallet-adapter-button wallet-adapter-button-trigger __hover" id="trigger-hover">Connect</button>
  <ul class="wallet-adapter-dropdown-list">
    <li class="wallet-adapter-dropdown-list-item __hover" id="dropdown-item-hover">Copy address</li>
  </ul>
`;

type Paint = { id: string; prop: 'color' | 'backgroundColor' | 'fill' | 'outlineColor' };

const CASES: Array<{ state: string; fg: Paint; bg: Paint; min: number }> = [
  { state: 'wallet option', fg: { id: 'wallet', prop: 'color' }, bg: { id: 'wallet', prop: 'backgroundColor' }, min: TEXT_MIN },
  { state: 'wallet option :hover', fg: { id: 'wallet-hover', prop: 'color' }, bg: { id: 'wallet-hover', prop: 'backgroundColor' }, min: TEXT_MIN },
  { state: '"More options" label', fg: { id: 'more', prop: 'color' }, bg: { id: 'wrapper', prop: 'backgroundColor' }, min: TEXT_MIN },
  { state: '"More options" arrow', fg: { id: 'more-icon', prop: 'fill' }, bg: { id: 'wrapper', prop: 'backgroundColor' }, min: ICON_MIN },
  { state: 'close icon', fg: { id: 'close-icon', prop: 'fill' }, bg: { id: 'close', prop: 'backgroundColor' }, min: ICON_MIN },
  { state: 'close icon :hover', fg: { id: 'close-hover-icon', prop: 'fill' }, bg: { id: 'close-hover', prop: 'backgroundColor' }, min: ICON_MIN },
  { state: 'wallet option focus ring', fg: { id: 'wallet-focus', prop: 'outlineColor' }, bg: { id: 'wrapper', prop: 'backgroundColor' }, min: ICON_MIN },
  { state: 'close button focus ring', fg: { id: 'close-focus', prop: 'outlineColor' }, bg: { id: 'wrapper', prop: 'backgroundColor' }, min: ICON_MIN },
  { state: 'connect button :hover', fg: { id: 'trigger-hover', prop: 'color' }, bg: { id: 'trigger-hover', prop: 'backgroundColor' }, min: TEXT_MIN },
  { state: 'dropdown item :hover', fg: { id: 'dropdown-item-hover', prop: 'color' }, bg: { id: 'dropdown-item-hover', prop: 'backgroundColor' }, min: TEXT_MIN },
];

function renderTheme(theme: string) {
  const { window, document } = renderStyles(STYLESHEETS, theme, FIXTURE);

  return ({ id, prop }: Paint): string => {
    const element = document.getElementById(id);
    if (!element) throw new Error(`Missing fixture element #${id}`);
    const computed = window.getComputedStyle(element);
    const value = computed[prop];
    return /^currentcolor$/i.test(value) ? computed.color : value;
  };
}

describe('wallet adapter UI contrast', () => {
  for (const { id: theme } of THEMES) {
    describe(`${theme} theme`, () => {
      const paint = renderTheme(theme);
      for (const { state, fg, bg, min } of CASES) {
        it(`keeps the ${state} readable`, () => {
          const fgColor = paint(fg);
          const bgColor = paint(bg);
          const ratio = contrast(fgColor, bgColor);
          expect({ fgColor, bgColor, ratio: Number(ratio.toFixed(2)), pass: ratio >= min }).toMatchObject({ pass: true });
        });
      }
    });
  }
});
