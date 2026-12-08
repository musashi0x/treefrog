import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Report-page headings carry at most one mark. Kanji is reserved for seals (the verdict
 * seal, the stamp on a scroll); it is never a second icon next to a real one, a corner
 * watermark on a data card, or a repeat of a number that is already printed.
 */
const REPORT_SURFACES = [
  'TokenReportClient.tsx',
  'SmartSplitDrawer.tsx',
  'ui/ExitCurveChart.tsx',
  'ui/WhatIfExitSlider.tsx',
  'ui/HolderDumpPressurePanel.tsx',
  'ui/DumpPressureWalkthrough.tsx',
  'ui/DrainRadarCharts.tsx',
  'ui/SwapRouteDiagram.tsx',
  'ui/TokenTracePanel.tsx',
  'ui/InfoTip.tsx',
];

const KANJI_CHIP = /<span\s+aria-hidden="true"\s+className="[^"]*"\s*>\s*[一-龯]{1,2}\s*<\/span>/g;

function read(file: string): string {
  return readFileSync(join(import.meta.dir, file), 'utf8');
}

describe('report page marks', () => {
  for (const file of REPORT_SURFACES) {
    it(`${file} has no decorative kanji chips or watermarks`, () => {
      expect(read(file).match(KANJI_CHIP) ?? []).toEqual([]);
    });
  }

  it('does not announce a section and then repeat its name on the card below', () => {
    const source = read('TokenReportClient.tsx');
    expect(source).not.toContain('HeadbandSectionDivider');
  });

  it('does not number walkthrough steps twice (digits and kanji numerals)', () => {
    expect(read('ui/DumpPressureWalkthrough.tsx')).not.toMatch(/[壱弐参肆]/);
  });

  it('names the split dialog once, not in two languages', () => {
    expect(read('SmartSplitDrawer.tsx')).not.toContain('Kage Bunshin');
  });

  it('draws no rivet dots on plates: next to labels they read as stray bullet characters', () => {
    const css = readFileSync(join(import.meta.dir, '../app/styles/manga.css'), 'utf8');
    expect(css).not.toMatch(/\.headband-plate::(before|after)/);
  });
});
