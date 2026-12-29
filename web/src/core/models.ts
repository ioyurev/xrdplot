export type UiLocale = 'ru' | 'en';
export type UnitSeparatorStyle = 'slash' | 'comma';
export type LayoutMode = 'single' | 'grid' | 'cascade';
export type XAxisScope = 'shared' | 'per-panel';
export type RwpPlacement = 'legend' | 'text' | 'none';
export type LegendAlignment = 'left' | 'center' | 'right';
export type PhaseOrderingMode = 'global' | 'weight';
export type PanelLabelPosition = 'inside' | 'outside';
export type CrystalSystem =
  | 'triclinic'
  | 'monoclinic'
  | 'orthorhombic'
  | 'tetragonal'
  | 'trigonal'
  | 'hexagonal'
  | 'cubic';

export interface ValueWithError {
  value: number;
  error: number | null;
}

export interface RefinementStats {
  Rwp: ValueWithError | null;
  Rp: ValueWithError | null;
  Rexp: ValueWithError | null;
  GOF: ValueWithError | null;
}

export interface PhaseParams {
  RBragg: ValueWithError | null;
  a: ValueWithError | null;
  b: ValueWithError | null;
  c: ValueWithError | null;
  alpha: ValueWithError | null;
  beta: ValueWithError | null;
  gamma: ValueWithError | null;
  Volume: ValueWithError | null;
  Weight_Percentage: ValueWithError | null;
  FormulaMass: ValueWithError | null;
  SpaceGroup: string | null;
  /** Эмпирическая химическая формула, извлечённая из исходного файла. */
  chemicalFormula?: string | null;
  /** Атомный состав элементарной ячейки (для определения Z). */
  cellFormulaCounts?: Record<string, number>;
  /** Автоматически определённое число формульных единиц Z в ячейке. */
  inferredZ?: number;
  /** Пользовательское переопределение Z (опционально). */
  customZ?: number | null;
}

export type LabelSource = 'formula' | 'custom';

export interface Phase {
  phaseId: string;
  angles: number[];
  prettyName: string;
  color: string;
  params: PhaseParams | null;
  labelSource: LabelSource;
}

export interface InsetSettings {
  xlim: [number, number];
  bounds: [number, number, number, number];
  showDiff: boolean;
  showBragg: boolean;
  showYTickLabels: boolean;
  showXTickLabels: boolean;
  showYTicks: boolean;
  showXTicks: boolean;
  ymaxOffset: number | null;
}

export interface PanelGridSpan {
  colSpan: number;
  rowSpan: number;
}

export type DiagnosticLevel = 'info' | 'warn' | 'error';

export interface ParseDiagnosticEntry {
  level: DiagnosticLevel;
  code: string;
  message: string;
}

export interface Diffractogram {
  id: string;
  sourceFileName: string;
  datasetIndex: number;
  availableDatasets: string[];
  x: number[];
  iObs: number[];
  iCalc: number[];
  iBkg: number[] | null;
  sigma: number[] | null;
  phases: Phase[];
  stats: RefinementStats | null;
  title: string;
  inset: InsetSettings | null;
  legendFontSize: number | null;
  legendOffset: [number, number] | null;
  ymaxOffset: number | null;
  xlimOverride: [number, number] | null;
  gridSpan: PanelGridSpan;
  diagnostics?: ParseDiagnosticEntry[];
}

export function normalizePhaseLabels(diff: Diffractogram): Diffractogram {
  return {
    ...diff,
    phases: diff.phases.map((phase) => ({
      ...phase,
      labelSource: phase.labelSource === 'custom' ? 'custom' : 'formula',
    })),
  };
}

export interface JournalWidthPreset {
  id: 'single-col' | 'one-half-col' | 'double-col' | 'custom';
  labelRu: string;
  labelEn: string;
  widthMm: number;
}

export const JOURNAL_WIDTH_PRESETS: readonly JournalWidthPreset[] = [
  { id: 'single-col', labelRu: '1 колонка (85 мм)', labelEn: '1 column (85 mm)', widthMm: 85 },
  { id: 'one-half-col', labelRu: '1.5 колонки (140 мм)', labelEn: '1.5 columns (140 mm)', widthMm: 140 },
  { id: 'double-col', labelRu: '2 колонки (180 мм)', labelEn: '2 columns (180 mm)', widthMm: 180 },
  { id: 'custom', labelRu: 'Произвольный', labelEn: 'Custom', widthMm: 220 },
];

export const TAB10_COLORS: readonly string[] = [
  '#1f77b4',
  '#ff7f0e',
  '#2ca02c',
  '#d62728',
  '#9467bd',
  '#8c564b',
  '#e377c2',
  '#7f7f7f',
  '#bcbd22',
  '#17becf',
];

export type YScaleMode = 'none' | 'div1000' | 'sqrt' | 'log10';

export interface PlotSettings {
  locale: UiLocale;
  unitSeparator: UnitSeparatorStyle;
  layoutMode: LayoutMode;
  xAxisScope: XAxisScope;
  widthPreset: JournalWidthPreset['id'];
  figureWidthMm: number;
  panelHeightMm: number;
  fontFamily: string;
  baseFontSizePt: number;
  dpi: 150 | 300 | 600;
  subtractBkg: boolean;
  normalize: boolean;
  yScaleMode: YScaleMode;
  showBragg: boolean;
  showDiff: boolean;
  showSigmaBand: boolean;
  sigmaBandMultiplier: number;
  sigmaBandColor: string;
  sigmaBandAlpha: number;
  showRb: boolean;
  showRwp: RwpPlacement;
  showWeight: boolean;
  showMolePercentage: boolean;
  phaseOrdering: PhaseOrderingMode;
  legendTransparent: boolean;
  legendAlignment: LegendAlignment;
  legendNcols: number;
  legendLoc: string;
  legendFontSizePt: number | null;
  xlabel: string;
  ylabel: string;
  colorObs: string;
  colorCalc: string;
  colorDiff: string;
  xlim: [number, number];
  ncols: number;
  cascadeStepFactor: number;
  markerSize: number;
  calcLineWidth: number;
  showPanelLabels: boolean;
  panelLabelPosition: PanelLabelPosition;
  panelLetters: string;
  tableFigPrefix: string;
  gapByLastDegrees: number | null;
}

export function createDefaultPlotSettings(locale: UiLocale = 'ru'): PlotSettings {
  const isRu = locale === 'ru';
  const unitSeparator: UnitSeparatorStyle = isRu ? 'comma' : 'slash';
  const yScaleMode: YScaleMode = 'sqrt';
  const labels = defaultAxisLabels(locale, unitSeparator, yScaleMode, false);
  return {
    locale,
    unitSeparator,
    layoutMode: 'grid',
    xAxisScope: 'per-panel',
    widthPreset: 'double-col',
    figureWidthMm: 180,
    panelHeightMm: 78,
    fontFamily: "'DejaVu Sans', sans-serif",
    baseFontSizePt: 9.5,
    dpi: 300,
    subtractBkg: false,
    normalize: false,
    yScaleMode,
    showBragg: true,
    showDiff: true,
    showSigmaBand: false,
    sigmaBandMultiplier: 3.0,
    sigmaBandColor: '#7f7f7f',
    sigmaBandAlpha: 0.25,
    showRb: false,
    showRwp: 'legend',
    showWeight: true,
    showMolePercentage: false,
    phaseOrdering: 'global',
    legendTransparent: true,
    legendAlignment: 'left',
    legendNcols: 1,
    legendLoc: 'upper right',
    legendFontSizePt: null,
    xlabel: labels.xlabel,
    ylabel: labels.ylabel,
    colorObs: '#d62728',
    colorCalc: '#111111',
    colorDiff: '#666666',
    xlim: [10, 80],
    ncols: 2,
    cascadeStepFactor: 1.08,
    markerSize: 2.2,
    calcLineWidth: 1.35,
    showPanelLabels: false,
    panelLabelPosition: 'inside',
    panelLetters: 'abcdefghijklmnopqrstuvwxyz',
    tableFigPrefix: '1',
    gapByLastDegrees: null,
  };
}

export function defaultAxisLabels(
  locale: UiLocale,
  sep: UnitSeparatorStyle,
  yScaleMode: YScaleMode,
  normalize: boolean,
): { xlabel: string; ylabel: string } {
  const isRu = locale === 'ru';
  const xlabel =
    sep === 'slash'
      ? isRu
        ? '2θ / °'
        : '2θ / °'
      : isRu
        ? '2θ, град.'
        : '2θ, deg.';

  if (normalize) {
    return {
      xlabel,
      ylabel:
        sep === 'slash'
          ? isRu
            ? '$I_{\\text{отн.}}$ / усл. ед.'
            : '$I_{\\text{rel}}$ / a.u.'
          : isRu
            ? '$I_{\\text{отн.}}$, усл. ед.'
            : '$I_{\\text{rel}}$, a.u.',
    };
  }
  if (yScaleMode === 'div1000') {
    return {
      xlabel,
      ylabel:
        sep === 'slash'
          ? isRu
            ? '$I$ / 10$^3$ имп.'
            : '$I$ / 10$^3$ counts'
          : isRu
            ? '$I$ ×10$^3$, имп.'
            : '$I$ ×10$^3$, counts',
    };
  }
  if (yScaleMode === 'sqrt') {
    return {
      xlabel,
      ylabel:
        sep === 'slash'
          ? isRu
            ? '$I^{1/2}$ / имп.$^{1/2}$'
            : '$I^{1/2}$ / counts$^{1/2}$'
          : isRu
            ? '$I^{1/2}$, имп.$^{1/2}$'
            : '$I^{1/2}$, counts$^{1/2}$',
    };
  }
  if (yScaleMode === 'log10') {
    return {
      xlabel,
      ylabel: isRu ? 'lg($I$ / имп.)' : 'log$_{10}$($I$ / counts)',
    };
  }
  return {
    xlabel,
    ylabel:
      sep === 'slash'
        ? isRu
          ? '$I$ / имп.'
          : '$I$ / counts'
        : isRu
          ? '$I$, имп.'
          : '$I$, counts',
  };
}

export function formatValuePlusMinus(v: ValueWithError): string {
  if (v.error === null || v.error === 0) {
    return Number.isInteger(v.value) ? `${Math.trunc(v.value)}` : `${v.value}`;
  }
  const sig = -Math.floor(Math.log10(Math.abs(v.error)));
  const factor = 10 ** sig;
  const rErr = Math.round(v.error * factor) / factor;
  const rVal = Math.round(v.value * factor) / factor;
  if (sig <= 0) {
    return `${Math.round(rVal)} ± ${Math.round(rErr)}`;
  }
  return `${rVal.toFixed(sig)} ± ${rErr.toFixed(sig)}`;
}

export function formatValueCompact(v: ValueWithError): string {
  if (v.error === null || v.error === 0) {
    return Number.isInteger(v.value) ? `${Math.trunc(v.value)}` : `${v.value}`;
  }
  try {
    let sig = -Math.floor(Math.log10(Math.abs(v.error)));
    let rErr = Math.round(v.error * 10 ** sig) / 10 ** sig;
    if (rErr > 0) {
      const newSig = -Math.floor(Math.log10(Math.abs(rErr)));
      if (newSig < sig) {
        sig = newSig;
        rErr = Math.round(v.error * 10 ** sig) / 10 ** sig;
      }
    }
    const rVal = Math.round(v.value * 10 ** sig) / 10 ** sig;
    if (sig <= 0) {
      return `${Math.round(rVal)}(${Math.round(rErr)})`;
    }
    const valStr = rVal.toFixed(sig);
    const errDigit = Math.round(rErr * 10 ** sig);
    return `${valStr}(${errDigit})`;
  } catch {
    return `${v.value}`;
  }
}

export function formatSigFigs(v: ValueWithError, n = 2): string {
  if (v.value === 0) return '0';
  const mag = Math.floor(Math.log10(Math.abs(v.value)));
  const decimals = n - 1 - mag;
  if (decimals <= 0) {
    const factor = 10 ** decimals;
    return `${Math.round(v.value * factor) / factor}`;
  }
  return v.value.toFixed(decimals);
}

export function assignPhaseColors(diffractograms: Diffractogram[]): void {
  const registry = new Map<string, string>();
  for (const diff of diffractograms) {
    for (const phase of diff.phases) {
      if (!phase.color) {
        if (!registry.has(phase.phaseId)) {
          registry.set(phase.phaseId, TAB10_COLORS[registry.size % TAB10_COLORS.length]);
        }
        phase.color = registry.get(phase.phaseId) ?? TAB10_COLORS[0];
      } else {
        registry.set(phase.phaseId, phase.color);
      }
    }
  }
}
