import {
  computeVolumeWithError,
  empiricalFormula,
  inferFormulaUnitsZ,
  parseCellFormulaCounts,
} from './crystallography';
import { parseHpfBuffer } from './hpfParser';
import {
  Diffractogram,
  ParseDiagnosticEntry,
  Phase,
  PhaseParams,
  RefinementStats,
  ValueWithError,
} from './models';

function decodeTextBuffer(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1251').decode(bytes);
  }
}

function toFloat(raw: string): number {
  const normalized = raw.trim().replace(',', '.');
  if (normalized === '') return Number.NaN;
  return Number(normalized);
}

function parseValueWithError(raw: string): ValueWithError | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'N/A') return null;
  const parts = trimmed.replace(/,/g, '.').split('+-');
  const val = Number.parseFloat(parts[0].trim());
  if (!Number.isFinite(val)) return null;
  if (parts.length > 1) {
    const err = Number.parseFloat(parts[1].trim());
    return { value: val, error: Number.isFinite(err) && err !== 0 ? err : null };
  }
  return { value: val, error: null };
}

function parseSection(lines: string[], name: string): string[] {
  const target = `[${name}]`;
  let inside = false;
  const result: string[] = [];
  for (const line of lines) {
    const s = line.trim();
    if (s.startsWith('[') && s.endsWith(']')) {
      if (s === target) {
        inside = true;
      } else if (inside) {
        break;
      }
    } else if (inside && s.length > 0) {
      result.push(line);
    }
  }
  return result;
}

function renormalizeWeights(phaseMap: Map<string, PhaseParams>): void {
  let total = 0;
  let hasWeights = false;
  for (const params of phaseMap.values()) {
    if (params.Weight_Percentage !== null) {
      hasWeights = true;
      total += params.Weight_Percentage.value;
    }
  }
  if (!hasWeights || total === 0 || Math.abs(total - 100) < 0.05) {
    return;
  }
  const scale = 100 / total;
  for (const [key, params] of phaseMap.entries()) {
    if (params.Weight_Percentage !== null) {
      const w = params.Weight_Percentage;
      phaseMap.set(key, {
        ...params,
        Weight_Percentage: {
          value: w.value * scale,
          error: w.error !== null ? w.error * scale : null,
        },
      });
    }
  }
}

export function parseHspTxtBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  options?: { id?: string; title?: string; prettyNames?: Record<string, string> },
): Diffractogram {
  const text = decodeTextBuffer(buffer);
  const lines = text.split(/\r?\n/);

  // 1. Метаданные датасета
  let datasetName = '';
  for (const line of parseSection(lines, 'DATASET')) {
    const idx = line.indexOf(':');
    if (idx !== -1 && line.slice(0, idx).trim() === 'Name') {
      datasetName = line.slice(idx + 1).trim();
      break;
    }
  }

  // 2. Глобальная статистика уточнения
  const statsMap = new Map<string, ValueWithError>();
  for (const line of parseSection(lines, 'GLOBAL_PARAMETERS')) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const val = parseValueWithError(line.slice(idx + 1));
    if (val) statsMap.set(key, val);
  }
  const stats: RefinementStats | null =
    statsMap.size > 0
      ? {
          Rwp: statsMap.get('Rwp') ?? null,
          Rp: statsMap.get('Rp') ?? null,
          Rexp: statsMap.get('Rexp') ?? null,
          GOF: statsMap.get('GOF') ?? null,
        }
      : null;

  // 3. Фазы
  const phaseParamsMap = new Map<string, PhaseParams>();
  const phasesLines = parseSection(lines, 'PHASES');
  if (phasesLines.length > 0) {
    const headers = phasesLines[0].split('\t').map((h) => h.trim());
    for (let i = 1; i < phasesLines.length; i += 1) {
      const cols = phasesLines[i].split('\t');
      const row: Record<string, string> = {};
      headers.forEach((h, idx) => {
        row[h] = (cols[idx] ?? '').trim();
      });
      const name = row.Title ?? '';
      if (!name) continue;
      const rawFormula = row.Formula || row['Chemical Formula'] || '';
      const chemicalFormula = empiricalFormula(rawFormula);

      const counts = parseCellFormulaCounts(rawFormula);
      const zUnits = inferFormulaUnitsZ(counts);
      let formulaMass = parseValueWithError(row.FormulaMass ?? '');
      if (formulaMass && zUnits > 1) {
        formulaMass = {
          value: formulaMass.value / zUnits,
          error: formulaMass.error !== null ? formulaMass.error / zUnits : null,
        };
      }
      const sg = row.SpaceGroup && row.SpaceGroup !== 'N/A' ? row.SpaceGroup : null;

      let params: PhaseParams = {
        RBragg: parseValueWithError(row.RBragg ?? ''),
        a: parseValueWithError(row.a ?? ''),
        b: parseValueWithError(row.b ?? ''),
        c: parseValueWithError(row.c ?? ''),
        alpha: parseValueWithError(row.alpha ?? ''),
        beta: parseValueWithError(row.beta ?? ''),
        gamma: parseValueWithError(row.gamma ?? ''),
        Volume: parseValueWithError(row.Volume ?? ''),
        Weight_Percentage: parseValueWithError(row.Weight_Percentage ?? ''),
        FormulaMass: formulaMass,
        SpaceGroup: sg,
        chemicalFormula,
        cellFormulaCounts: Object.keys(counts).length > 0 ? counts : undefined,
        inferredZ: zUnits,
        customZ: null,
      };
      const refinedVol = computeVolumeWithError(params);
      if (refinedVol) {
        params = { ...params, Volume: refinedVol };
      }
      phaseParamsMap.set(name, params);
    }
  }
  renormalizeWeights(phaseParamsMap);

  // 4. Точки данных
  const dataLines = parseSection(lines, 'DATA_POINTS');
  const x: number[] = [];
  const iObs: number[] = [];
  const iCalc: number[] = [];
  const iBkg: number[] = [];
  const esd: number[] = [];
  let hasValidEsdColumn = false;
  let sawEsdColumn = false;

  if (dataLines.length > 1) {
    const headers = dataLines[0].split('\t').map((h) => h.trim());
    const pi = headers.indexOf('Position');
    const oi = headers.indexOf('Observed');
    const ci = headers.indexOf('Calculated');
    const bi = headers.indexOf('Background');
    const ei = headers.indexOf('ObservedESD');

    if (pi !== -1 && oi !== -1) {
      sawEsdColumn = ei !== -1;
      hasValidEsdColumn = sawEsdColumn;
      for (let i = 1; i < dataLines.length; i += 1) {
        const parts = dataLines[i].split('\t');
        if (parts.length <= Math.max(pi, oi)) continue;
        const pos = toFloat(parts[pi]);
        const obs = toFloat(parts[oi]);
        const calc = ci !== -1 && parts[ci] !== undefined ? toFloat(parts[ci]) : obs;
        const bkg = bi !== -1 && parts[bi] !== undefined ? toFloat(parts[bi]) : 0;
        if (!Number.isFinite(pos) || !Number.isFinite(obs) || !Number.isFinite(calc) || !Number.isFinite(bkg)) {
          continue;
        }
        x.push(pos);
        iObs.push(obs);
        iCalc.push(calc);
        iBkg.push(bkg);
        if (hasValidEsdColumn) {
          const eVal = parts[ei] !== undefined ? toFloat(parts[ei]) : Number.NaN;
          if (!Number.isFinite(eVal) || eVal < 0) {
            hasValidEsdColumn = false;
          } else {
            esd.push(eVal);
          }
        }
      }
    }
  }

  // 5. Пики Брэгга
  const peaksByPhase = new Map<string, number[]>();
  const peaksLines = parseSection(lines, 'PEAKS');
  if (peaksLines.length > 1) {
    const headers = peaksLines[0].split('\t').map((h) => h.trim());
    const pp = headers.indexOf('Position');
    const pa = headers.indexOf('Assignment');
    if (pp !== -1 && pa !== -1) {
      for (let i = 1; i < peaksLines.length; i += 1) {
        const parts = peaksLines[i].split('\t');
        if (parts.length <= Math.max(pp, pa)) continue;
        const pos = toFloat(parts[pp]);
        const assign = parts[pa].trim();
        if (!Number.isFinite(pos) || !assign) continue;
        const arr = peaksByPhase.get(assign) ?? [];
        arr.push(pos);
        peaksByPhase.set(assign, arr);
      }
    }
  }

  const phases: Phase[] = [];
  const diagnostics: ParseDiagnosticEntry[] = [];
  for (const [phaseId, angles] of peaksByPhase.entries()) {
    const prettyOverride = options?.prettyNames?.[phaseId];
    phases.push({
      phaseId,
      angles,
      prettyName: prettyOverride ?? phaseId,
      color: '',
      params: phaseParamsMap.get(phaseId) ?? null,
      labelSource: prettyOverride !== undefined ? 'custom' : 'formula',
    });
  }
  for (const [phaseId, params] of phaseParamsMap.entries()) {
    if (!peaksByPhase.has(phaseId)) {
      const prettyOverride = options?.prettyNames?.[phaseId];
      phases.push({
        phaseId,
        angles: [],
        prettyName: prettyOverride ?? phaseId,
        color: '',
        params,
        labelSource: prettyOverride !== undefined ? 'custom' : 'formula',
      });
    }
  }
  for (const phase of phases) {
    if (!phase.params?.chemicalFormula) {
      diagnostics.push({
        level: 'warn',
        code: 'TXT_NO_FORMULA',
        message: `Phase "${phase.phaseId}" has no usable chemical formula; using fallback label`,
      });
    }
  }

  if (sawEsdColumn && !hasValidEsdColumn) {
    diagnostics.push({
      level: 'warn',
      code: 'TXT_INCOMPLETE_ESD',
      message: 'ObservedESD column has missing or invalid values; dropped in favor of sqrt(I_obs)',
    });
  }
  if (x.length === 0) {
    diagnostics.push({
      level: 'warn',
      code: 'TXT_EMPTY_POINTS',
      message: 'No valid data points found in [DATA_POINTS]',
    });
  }
  const hasSigma = hasValidEsdColumn && esd.length === x.length;
  diagnostics.push({
    level: 'info',
    code: 'TXT_PARSED',
    message: `Text export parsed: points=${x.length}, phases=${phases.length}, Rwp=${stats?.Rwp ? stats.Rwp.value.toFixed(2) : 'N/A'}, sigma=${hasSigma ? 'ObservedESD' : 'Poisson'}`,
  });

  const baseTitle = options?.title ?? (datasetName || fileName.replace(/_XRD_Export\.txt$/i, '').replace(/\.[^.]+$/, ''));
  return {
    id: options?.id ?? `${fileName}-${Date.now()}`,
    sourceFileName: fileName,
    datasetIndex: 0,
    availableDatasets: [baseTitle],
    x,
    iObs,
    iCalc,
    iBkg,
    sigma: hasSigma ? esd : null,
    phases,
    stats,
    title: baseTitle,
    inset: null,
    legendFontSize: null,
    legendOffset: null,
    ymaxOffset: null,
    xlimOverride: null,
    gridSpan: { colSpan: 1, rowSpan: 1 },
    diagnostics,
  };
}

export function parseDiffractogramBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  options?: { id?: string; title?: string; prettyNames?: Record<string, string> },
): Diffractogram {
  const lower = fileName.toLowerCase();
  const bytes = new Uint8Array(buffer);
  const looksLikeZlib = bytes.length >= 2 && bytes[0] === 0x78;
  if (lower.endsWith('.hpf') || lower.endsWith('.bak') || looksLikeZlib) {
    return parseHpfBuffer(buffer, fileName, options);
  }
  return parseHspTxtBuffer(buffer, fileName, options);
}
