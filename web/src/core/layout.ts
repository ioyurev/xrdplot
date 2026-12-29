import {
  calculateMolePercentages,
  formatSpaceGroupLatex,
  phaseDisplayLabel,
} from './crystallography';
import {
  Diffractogram,
  InsetSettings,
  Phase,
  PlotSettings,
  YScaleMode,
  formatSigFigs,
  formatValueCompact,
} from './models';

export interface ProcessedProfile {
  x: number[];
  iObs: number[];
  iCalc: number[];
  iDiff: number[];
  sigma: number[];
  scaleFactor: number;
  gap: number;
  tickHeight: number;
  tickRowGap: number;
  sortedPhases: Phase[];
  sigmaBandDisabledByScale: boolean;
}

export interface PanelLayout {
  maxHeight: number;
  depthBelow: number;
  dataBaseline: number;
  braggTopStart: number;
  yMinAuto: number;
  yMaxAuto: number;
}

export interface GridPlacement {
  panelIndex: number;
  row: number;
  col: number;
  colSpan: number;
  rowSpan: number;
  isBottomRow: boolean;
  totalRows: number;
  totalCols: number;
}

export interface LegendEntry {
  text: string;
  color: string;
  isRwp: boolean;
}

export function applyYScaleValue(val: number, mode: YScaleMode): number {
  if (mode === 'div1000') return val / 1000;
  if (mode === 'sqrt') return Math.sqrt(Math.max(0, val));
  if (mode === 'log10') return Math.log10(Math.max(1e-6, val));
  return val;
}

export function buildGlobalPhaseOrder(diffractograms: Diffractogram[]): string[] {
  const order: string[] = [];
  const seen = new Set<string>();
  for (const d of diffractograms) {
    for (const ph of d.phases) {
      if (!seen.has(ph.phaseId)) {
        seen.add(ph.phaseId);
        order.push(ph.phaseId);
      }
    }
  }
  return order;
}

export function sortPhasesForPanel(
  phases: Phase[],
  mode: PlotSettings['phaseOrdering'],
  globalOrder: string[],
): Phase[] {
  const copy = [...phases];
  if (mode === 'weight') {
    copy.sort((a, b) => {
      const wa = a.params?.Weight_Percentage?.value ?? -1;
      const wb = b.params?.Weight_Percentage?.value ?? -1;
      return wb - wa;
    });
    return copy;
  }
  const indexMap = new Map<string, number>(globalOrder.map((id, idx) => [id, idx]));
  copy.sort(
    (a, b) => (indexMap.get(a.phaseId) ?? globalOrder.length) - (indexMap.get(b.phaseId) ?? globalOrder.length),
  );
  return copy;
}

export function processDiffractogram(
  diff: Diffractogram,
  settings: PlotSettings,
  globalPhaseOrder: string[],
): ProcessedProfile {
  const n = diff.x.length;
  const obs = [...diff.iObs];
  const calc = diff.iCalc.length === n ? [...diff.iCalc] : [...diff.iObs];
  const bkg = diff.iBkg && diff.iBkg.length === n ? diff.iBkg : null;

  // σ счётной статистики берётся из исходных отсчётов до вычитания фона и нормировки
  const rawSigma =
    diff.sigma && diff.sigma.length === n
      ? [...diff.sigma]
      : obs.map((v) => Math.sqrt(Math.max(v, 1.0)));

  if (settings.subtractBkg && bkg) {
    for (let i = 0; i < n; i += 1) {
      obs[i] -= bkg[i];
      calc[i] -= bkg[i];
    }
  }

  let scaleFactor = 1.0;
  if (n > 0) {
    let maxObs = -Infinity;
    for (const v of obs) {
      if (v > maxObs) maxObs = v;
    }
    if (settings.normalize && maxObs !== 0 && Number.isFinite(maxObs)) {
      scaleFactor = maxObs;
      for (let i = 0; i < n; i += 1) {
        obs[i] /= scaleFactor;
        calc[i] /= scaleFactor;
      }
    }
  }

  for (let i = 0; i < n; i += 1) {
    obs[i] = applyYScaleValue(obs[i], settings.yScaleMode);
    calc[i] = applyYScaleValue(calc[i], settings.yScaleMode);
  }

  const sigmaScale = settings.yScaleMode === 'div1000' ? scaleFactor * 1000 : scaleFactor;
  const sigma = rawSigma.map((s) => s / sigmaScale);
  const iDiff = obs.map((v, i) => v - calc[i]);

  let span = 1.0;
  if (n > 0) {
    let xMax = -Infinity;
    for (const xv of diff.x) {
      if (xv > xMax) xMax = xv;
    }
    const useMask = settings.gapByLastDegrees !== null && settings.gapByLastDegrees > 0;
    const threshold = useMask ? xMax - (settings.gapByLastDegrees ?? 0) : -Infinity;
    let lo = Infinity;
    let hi = -Infinity;
    let count = 0;
    for (let i = 0; i < n; i += 1) {
      if (!useMask || diff.x[i] >= threshold) {
        if (obs[i] < lo) lo = obs[i];
        if (obs[i] > hi) hi = obs[i];
        count += 1;
      }
    }
    if (count === 0) {
      lo = Math.min(...obs);
      hi = Math.max(...obs);
    }
    span = hi > lo ? hi - lo : 1.0;
  }

  const gap = 0.05 * span;
  const tickHeight = 0.04 * span;
  const tickRowGap = 0.2 * tickHeight;
  const sigmaBandDisabledByScale = settings.yScaleMode === 'sqrt' || settings.yScaleMode === 'log10';

  return {
    x: diff.x,
    iObs: obs,
    iCalc: calc,
    iDiff,
    sigma,
    scaleFactor,
    gap,
    tickHeight,
    tickRowGap,
    sortedPhases: sortPhasesForPanel(diff.phases, settings.phaseOrdering, globalPhaseOrder),
    sigmaBandDisabledByScale,
  };
}

export function calculatePanelLayout(
  profile: ProcessedProfile,
  options: {
    showDiff: boolean;
    showBragg: boolean;
    showSigmaBand: boolean;
    sigmaBandMultiplier: number;
    ymaxOffset?: number | null;
    forceBaseline?: number | null;
    maskIndices?: number[] | null;
  },
): PanelLayout {
  const n = profile.x.length;
  const indices = options.maskIndices ?? Array.from({ length: n }, (_, i) => i);
  const canDrawBand = options.showSigmaBand && !profile.sigmaBandDisabledByScale;

  let diffMin = 0;
  let diffMax = 0;
  let obsCalcMin = 0;
  let obsCalcMax = 1;
  let sigmaMax = 0;

  if (indices.length > 0) {
    diffMin = Infinity;
    diffMax = -Infinity;
    obsCalcMin = Infinity;
    obsCalcMax = -Infinity;
    for (const idx of indices) {
      const d = profile.iDiff[idx];
      if (d < diffMin) diffMin = d;
      if (d > diffMax) diffMax = d;
      const o = profile.iObs[idx];
      const c = profile.iCalc[idx];
      const lo = Math.min(o, c);
      const hi = Math.max(o, c);
      if (lo < obsCalcMin) obsCalcMin = lo;
      if (hi > obsCalcMax) obsCalcMax = hi;
      if (profile.sigma[idx] > sigmaMax) sigmaMax = profile.sigma[idx];
    }
  }
  if (!options.showDiff) {
    diffMin = 0;
    diffMax = 0;
  }

  let dataBaseline = 0;
  if (options.forceBaseline !== undefined && options.forceBaseline !== null) {
    dataBaseline = options.forceBaseline;
  } else if (options.showDiff) {
    const effectiveDiffMax = canDrawBand
      ? Math.max(diffMax, options.sigmaBandMultiplier * sigmaMax)
      : diffMax;
    dataBaseline = effectiveDiffMax + profile.gap - obsCalcMin;
  }

  const maxHeight = obsCalcMax + dataBaseline;
  let depthBelow = options.showDiff ? diffMin : obsCalcMin + dataBaseline;
  if (options.showDiff && canDrawBand) {
    depthBelow = Math.min(depthBelow, -options.sigmaBandMultiplier * sigmaMax);
  }

  let braggTopStart = 0;
  if (options.showBragg && profile.sortedPhases.length > 0) {
    braggTopStart = depthBelow - profile.gap;
    const np = profile.sortedPhases.length;
    depthBelow = braggTopStart - np * profile.tickHeight - (np - 1) * profile.tickRowGap;
  }

  const totalSpan = Math.max(1e-9, maxHeight - depthBelow);
  const margin = totalSpan * 0.05;
  const yMaxAuto = maxHeight + (options.ymaxOffset ?? margin);
  const yMinAuto = depthBelow - margin;

  return {
    maxHeight,
    depthBelow,
    dataBaseline,
    braggTopStart,
    yMinAuto,
    yMaxAuto,
  };
}

export function calculateInsetYBounds(
  profile: ProcessedProfile,
  inset: InsetSettings,
  mainBaseline: number,
  showSigmaBand: boolean,
  sigmaBandMultiplier: number,
): [number, number] {
  const [xMin, xMax] = inset.xlim;
  const mask: number[] = [];
  for (let i = 0; i < profile.x.length; i += 1) {
    if (profile.x[i] >= xMin && profile.x[i] <= xMax) {
      mask.push(i);
    }
  }
  if (mask.length === 0) {
    const fallback = calculatePanelLayout(profile, {
      showDiff: inset.showDiff,
      showBragg: inset.showBragg,
      showSigmaBand,
      sigmaBandMultiplier,
      ymaxOffset: inset.ymaxOffset,
      forceBaseline: mainBaseline,
    });
    return [fallback.yMinAuto, fallback.yMaxAuto];
  }

  let ymin = Infinity;
  let ymax = -Infinity;
  for (const idx of mask) {
    const ov = profile.iObs[idx] + mainBaseline;
    const cv = profile.iCalc[idx] + mainBaseline;
    if (ov < ymin) ymin = ov;
    if (cv < ymin) ymin = cv;
    if (ov > ymax) ymax = ov;
    if (cv > ymax) ymax = cv;
    if (inset.showDiff) {
      const dv = profile.iDiff[idx];
      if (dv < ymin) ymin = dv;
      if (dv > ymax) ymax = dv;
    }
  }
  const span = ymax > ymin ? ymax - ymin : 1.0;
  const margin = span * 0.05;
  const yTop = ymax + (inset.ymaxOffset ?? margin);
  let yBottom = ymin;
  if (inset.showBragg && profile.sortedPhases.length > 0) {
    const np = profile.sortedPhases.length;
    const braggTop = ymin - profile.gap;
    yBottom = braggTop - np * profile.tickHeight - (np - 1) * profile.tickRowGap;
  }
  return [yBottom - margin, yTop];
}

export function computeGridPlacements(
  diffractograms: Diffractogram[],
  ncolsInput: number,
  layoutMode: PlotSettings['layoutMode'],
): GridPlacement[] {
  const n = diffractograms.length;
  if (n === 0) return [];
  if (layoutMode === 'single' || n === 1) {
    return [
      {
        panelIndex: 0,
        row: 0,
        col: 0,
        colSpan: 1,
        rowSpan: 1,
        isBottomRow: true,
        totalRows: 1,
        totalCols: 1,
      },
    ];
  }

  const ncols = Math.max(1, ncolsInput);
  const hasCustomSpan = diffractograms.some(
    (d) => d.gridSpan.colSpan > 1 || d.gridSpan.rowSpan > 1,
  );

  // Простая равномерная сетка с центрированием неполного последнего ряда (x2 сетка как в xrdplot)
  if (!hasCustomSpan) {
    const nrows = Math.ceil(n / ncols);
    const lastK = n % ncols || ncols;
    const totalCols = ncols * 2;
    const placements: GridPlacement[] = [];
    for (let idx = 0; idx < n; idx += 1) {
      const row = Math.floor(idx / ncols);
      const colIdx = idx % ncols;
      const isLastRow = row === nrows - 1;
      const startCol =
        !isLastRow || lastK === ncols ? colIdx * 2 : (ncols - lastK) + colIdx * 2;
      placements.push({
        panelIndex: idx,
        row,
        col: startCol,
        colSpan: 2,
        rowSpan: 1,
        isBottomRow: isLastRow || (lastK < ncols && row === nrows - 2 && startCol >= lastK * 2),
        totalRows: nrows,
        totalCols,
      });
    }
    return placements;
  }

  // Гибкая сетка с colspan / rowspan
  const occupied: boolean[][] = [];
  const ensureRow = (r: number) => {
    while (occupied.length <= r) {
      occupied.push(Array(ncols).fill(false));
    }
  };
  const canPlace = (r: number, c: number, cs: number, rs: number): boolean => {
    if (c + cs > ncols) return false;
    for (let dr = 0; dr < rs; dr += 1) {
      ensureRow(r + dr);
      for (let dc = 0; dc < cs; dc += 1) {
        if (occupied[r + dr][c + dc]) return false;
      }
    }
    return true;
  };
  const markPlace = (r: number, c: number, cs: number, rs: number): void => {
    for (let dr = 0; dr < rs; dr += 1) {
      ensureRow(r + dr);
      for (let dc = 0; dc < cs; dc += 1) {
        occupied[r + dr][c + dc] = true;
      }
    }
  };

  const placements: GridPlacement[] = [];
  for (let idx = 0; idx < n; idx += 1) {
    const cs = Math.max(1, Math.min(ncols, diffractograms[idx].gridSpan.colSpan));
    const rs = Math.max(1, diffractograms[idx].gridSpan.rowSpan);
    let placed = false;
    let r = 0;
    while (!placed) {
      ensureRow(r);
      for (let c = 0; c <= ncols - cs; c += 1) {
        if (canPlace(r, c, cs, rs)) {
          markPlace(r, c, cs, rs);
          placements.push({
            panelIndex: idx,
            row: r,
            col: c,
            colSpan: cs,
            rowSpan: rs,
            isBottomRow: false,
            totalRows: 1,
            totalCols: ncols,
          });
          placed = true;
          break;
        }
      }
      r += 1;
    }
  }

  const totalRows = Math.max(1, occupied.length);
  for (const p of placements) {
    p.totalRows = totalRows;
    p.isBottomRow = p.row + p.rowSpan === totalRows;
  }
  return placements;
}

export function resolveXLimForPanel(
  diffractograms: Diffractogram[],
  panelIndex: number,
  settings: PlotSettings,
): [number, number] {
  if (settings.xAxisScope === 'per-panel') {
    const diff = diffractograms[panelIndex];
    if (diff?.xlimOverride) {
      return diff.xlimOverride;
    }
    if (diff && diff.x.length > 0) {
      return [diff.x[0], diff.x[diff.x.length - 1]];
    }
  }
  return settings.xlim;
}

export function buildLegendEntries(
  diff: Diffractogram,
  sortedPhases: Phase[],
  settings: PlotSettings,
): LegendEntry[] {
  const entries: LegendEntry[] = [];
  const singlePhase = sortedPhases.length === 1;
  const moleMap = settings.showMolePercentage ? calculateMolePercentages(sortedPhases) : new Map();
  const unitPct = settings.locale === 'ru' ? 'мас.%' : 'wt.%';
  const unitMol = settings.locale === 'ru' ? 'мол.%' : 'mol.%';

  for (const phase of sortedPhases) {
    let label = phaseDisplayLabel(phase);
    const p = phase.params;
    const parts: string[] = [];
    if (settings.showWeight && p?.Weight_Percentage) {
      const wStr = singlePhase ? '100' : formatValueCompact(p.Weight_Percentage);
      if (settings.showMolePercentage && moleMap.has(phase.phaseId)) {
        const mVal = moleMap.get(phase.phaseId);
        parts.push(`${wStr} ${unitPct}`);
        if (mVal) parts.push(`${formatValueCompact(mVal)} ${unitMol}`);
      } else {
        parts.push(`${wStr}%`);
      }
    } else if (settings.showMolePercentage && moleMap.has(phase.phaseId)) {
      const mVal = moleMap.get(phase.phaseId);
      if (mVal) parts.push(`${formatValueCompact(mVal)} ${unitMol}`);
    }
    if (parts.length > 0) {
      label = `${label} — ${parts.join(', ')}`;
    }
    if (settings.showRb && p?.RBragg) {
      label = `${label} ($R_B=${formatSigFigs(p.RBragg, 2)}\\%$)`;
    }
    entries.push({ text: label, color: phase.color || '#1f77b4', isRwp: false });
  }

  if (settings.showRwp === 'legend' && diff.stats?.Rwp && diff.stats.Rwp.value > 0) {
    entries.push({
      text: `$R_{wp}=${formatSigFigs(diff.stats.Rwp, 2)}\\%$`,
      color: '#111111',
      isRwp: true,
    });
  }
  return entries;
}

export function formatSpaceGroupDisplay(sg: string | null | undefined): string {
  return formatSpaceGroupLatex(sg);
}
