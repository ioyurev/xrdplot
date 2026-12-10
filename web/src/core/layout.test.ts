import { describe, expect, it } from 'vitest';
import {
  buildGlobalPhaseOrder,
  calculatePanelLayout,
  computeGridPlacements,
  processDiffractogram,
} from './layout';
import { Diffractogram, createDefaultPlotSettings } from './models';
import { parseRichTextRuns } from './mathText';

function makeDiff(id: string, colSpan = 1, rowSpan = 1): Diffractogram {
  const x = [20, 25, 30, 35, 40];
  const iObs = [100, 120, 600, 130, 105];
  const iCalc = [100, 120, 580, 130, 105];
  return {
    id,
    sourceFileName: `${id}.hpf`,
    datasetIndex: 0,
    availableDatasets: [id],
    x,
    iObs,
    iCalc,
    iBkg: [50, 50, 50, 50, 50],
    sigma: [50, 50, 50, 50, 50],
    phases: [],
    stats: null,
    title: id,
    inset: null,
    legendFontSize: null,
    legendOffset: null,
    ymaxOffset: null,
    xlimOverride: null,
    gridSpan: { colSpan, rowSpan },
  };
}

describe('layout math & grid placement', () => {
  it('keeps ±3σ band clear of the profile data zone', () => {
    const diff = makeDiff('s1');
    const settings = createDefaultPlotSettings('en');
    settings.yScaleMode = 'none';
    settings.showSigmaBand = true;
    settings.sigmaBandMultiplier = 3.0;
    const processed = processDiffractogram(diff, settings, buildGlobalPhaseOrder([diff]));
    const layout = calculatePanelLayout(processed, {
      showDiff: true,
      showBragg: false,
      showSigmaBand: true,
      sigmaBandMultiplier: 3.0,
    });

    const bandTop = 3.0 * Math.max(...processed.sigma);
    const dataBottom = Math.min(...processed.iObs) + layout.dataBaseline;
    expect(dataBottom).toBeGreaterThanOrEqual(bandTop);
    expect(layout.depthBelow).toBeCloseTo(-bandTop, 6);
  });

  it('disables sigma band on nonlinear yscale', () => {
    const diff = makeDiff('s2');
    const settings = createDefaultPlotSettings('en');
    settings.yScaleMode = 'sqrt';
    settings.showSigmaBand = true;
    const processed = processDiffractogram(diff, settings, []);
    expect(processed.sigmaBandDisabledByScale).toBe(true);
  });

  it('places panels with colspan and centers incomplete grids', () => {
    const three = [makeDiff('a'), makeDiff('b'), makeDiff('c')];
    const even = computeGridPlacements(three, 2, 'grid');
    expect(even[2].col).toBe(1); // центрированная панель 2-го ряда в сетке шириной 4

    const spanned = computeGridPlacements(
      [makeDiff('top', 2, 1), makeDiff('left', 1, 1), makeDiff('right', 1, 1)],
      2,
      'grid',
    );
    expect(spanned[0].row).toBe(0);
    expect(spanned[0].colSpan).toBe(2);
    expect(spanned[1].row).toBe(1);
    expect(spanned[1].col).toBe(0);
    expect(spanned[2].row).toBe(1);
    expect(spanned[2].col).toBe(1);
  });

  it('parses chemical formulas and space groups into SVG runs', () => {
    const runs = parseRichTextRuns('Gd$_2$O$_3$: Yb$^{3+}$ ($Fm\\bar{3}m$)');
    expect(runs.some((r) => r.script === 'sub' && r.text === '2')).toBe(true);
    expect(runs.some((r) => r.script === 'sup' && r.text === '3+')).toBe(true);
    expect(runs.some((r) => r.text.includes('3\u0304'))).toBe(true);
  });

  it('does not hang on unclosed $ or * delimiters during live typing', () => {
    expect(parseRichTextRuns('$')).toEqual([{ text: '$', italic: false, script: 'normal' }]);
    expect(parseRichTextRuns('Gd$')).toEqual([
      { text: 'Gd', italic: false, script: 'normal' },
      { text: '$', italic: false, script: 'normal' },
    ]);
    expect(parseRichTextRuns('*a')).toEqual([
      { text: '*', italic: false, script: 'normal' },
      { text: 'a', italic: false, script: 'normal' },
    ]);
    expect(parseRichTextRuns('$\\text{La$').length).toBeGreaterThan(0);
    expect(parseRichTextRuns('$_$').length).toBeGreaterThan(0);
  });
});
