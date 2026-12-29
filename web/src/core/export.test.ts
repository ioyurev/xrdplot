import { describe, expect, it } from 'vitest';
import { generatePythonScript, parseProjectJson, serializeProjectJson } from './figureExport';
import { Diffractogram, createDefaultPlotSettings } from './models';
import {
  buildMarkdownReport,
  buildParameterTableDocxBlob,
  buildParameterTableHtml,
  buildParameterTableMarkdown,
} from './tableExport';

function sampleDiff(): Diffractogram {
  return {
    id: 'd1',
    sourceFileName: 'sample_01.hpf',
    datasetIndex: 0,
    availableDatasets: ['Sample A'],
    x: [20, 21, 22],
    iObs: [100, 300, 110],
    iCalc: [98, 295, 112],
    iBkg: [50, 50, 50],
    sigma: null,
    phases: [
      {
        phaseId: 'La2O3',
        angles: [26.1, 30.0],
        prettyName: 'La$_2$O$_3$',
        labelSource: 'formula',
        color: '#1f77b4',
        params: {
          RBragg: { value: 2.4, error: null },
          a: { value: 3.937, error: 0.001 },
          b: { value: 3.937, error: 0.001 },
          c: { value: 6.13, error: 0.002 },
          alpha: { value: 90, error: null },
          beta: { value: 90, error: null },
          gamma: { value: 120, error: null },
          Volume: { value: 82.3, error: 0.1 },
          Weight_Percentage: { value: 100, error: null },
          FormulaMass: { value: 325.81, error: null },
          SpaceGroup: 'P -3 m 1',
          chemicalFormula: 'La2O3',
          inferredZ: 1,
        },
      },
    ],
    stats: {
      Rwp: { value: 6.12, error: null },
      Rp: { value: 4.5, error: null },
      Rexp: { value: 3.1, error: null },
      GOF: { value: 3.89, error: null },
    },
    title: 'Sample A',
    inset: {
      xlim: [25, 32],
      bounds: [0.5, 0.45, 0.42, 0.42],
      showDiff: false,
      showBragg: true,
      showYTickLabels: false,
      showXTickLabels: false,
      showYTicks: false,
      showXTicks: true,
      ymaxOffset: null,
    },
    legendFontSize: null,
    legendOffset: null,
    ymaxOffset: null,
    xlimOverride: null,
    gridSpan: { colSpan: 1, rowSpan: 1 },
  };
}

describe('table and figure exports', () => {
  it('builds Quantity Calculus markdown and HTML tables without square brackets', () => {
    const settings = createDefaultPlotSettings('en');
    const diff = sampleDiff();
    const md = buildParameterTableMarkdown([diff], settings);
    expect(md).toContain('w / wt. %');
    expect(md).toContain('$P\\bar{3}m1$');
    expect(md).not.toContain('[');

    const report = buildMarkdownReport([diff], settings);
    expect(report).toContain('## Sample A');
    expect(report).toContain('Rwp = 6.12');

    const html = buildParameterTableHtml([diff], settings);
    expect(html).toContain('<table');
    expect(html).toContain('<sub>2</sub>');
  });

  it('builds a valid DOCX blob starting with ZIP PK signature', async () => {
    const settings = createDefaultPlotSettings('ru');
    const blob = await buildParameterTableDocxBlob([sampleDiff()], settings);
    expect(blob.size).toBeGreaterThan(500);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(bytes[0]).toBe(0x50); // 'P'
    expect(bytes[1]).toBe(0x4b); // 'K'
  });

  it('generates reproducible Python script and round-trips JSON snapshot', () => {
    const settings = createDefaultPlotSettings('en');
    const diff = sampleDiff();
    const py = generatePythonScript([diff], settings);
    expect(py).toContain('xrdplot.parse_hpf(');
    expect(py).toContain('xrdplot.InsetSettings(');
    expect(py).toContain('xrdplot.build_figure(');
    expect(py).not.toContain('pretty_names');

    const custom = sampleDiff();
    custom.phases[0].labelSource = 'custom';
    custom.phases[0].prettyName = 'My phase';
    expect(generatePythonScript([custom], settings)).toContain('"La2O3": "My phase"');

    const json = serializeProjectJson([diff], settings);
    const restored = parseProjectJson(json);
    expect(restored.diffractograms[0].title).toBe('Sample A');
    expect(restored.diffractograms[0].phases[0].labelSource).toBe('formula');
    expect(restored.settings.locale).toBe('en');
  });
});
