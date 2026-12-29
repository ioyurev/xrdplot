import { unzlibSync } from 'fflate';
import {
  atomicWeightF32,
  computeVolumeWithError,
  empiricalFormula,
  inferFormulaUnitsZ,
  spaceGroupFromHspCode,
  triclinicVolume,
} from './crystallography';
import {
  Diffractogram,
  ParseDiagnosticEntry,
  Phase,
  PhaseParams,
  RefinementStats,
  ValueWithError,
} from './models';

const PEAK_STRIDE = 192;
const SCAN_HEADER_SIZE = 201;
const SCAN_POINT_SIZE = 66;
const TREF_SIZE = 68;
// Счётчик точек скана продублирован в четырёх полях заголовка TScanPoint.
const SCAN_POINT_COUNT_OFFSETS = [149, 153, 189, 197] as const;

const cp1251Decoder = new TextDecoder('windows-1251');

export class HpfFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HpfFormatError';
  }
}

interface PeakRecord {
  position: number;
  phaseId: number;
}

function readLStr(raw: Uint8Array, view: DataView, off: number): [string, number] {
  if (off < 0 || off + 4 > raw.length) {
    throw new HpfFormatError(`String header out of range at offset ${off}`);
  }
  const len = view.getUint32(off, true);
  if (len > 100_000 || off + 4 + len > raw.length) {
    throw new HpfFormatError(`Invalid string length ${len} at offset ${off}`);
  }
  const text = cp1251Decoder.decode(raw.subarray(off + 4, off + 4 + len));
  return [text, off + 4 + len];
}

function readTRef(raw: Uint8Array, view: DataView, off: number): [string, ValueWithError, number] {
  if (off < 0 || off + TREF_SIZE > raw.length) {
    throw new HpfFormatError(`TRefinable out of range at offset ${off}`);
  }
  const value = view.getFloat64(off + 5, true);
  const deviation = view.getFloat64(off + 13, true);
  const [label, end] = readLStr(raw, view, off + TREF_SIZE);
  const err = Number.isFinite(deviation) && deviation > 0 ? deviation : null;
  return [label, { value, error: err }, end];
}

/**
 * Возвращает число точек скана из заголовка TScanPoint.
 *
 * В обычном файле HighScore Plus все четыре поля `SCAN_POINT_COUNT_OFFSETS` равны
 * числу точек; в файле с незаполненной парой массивов скана поля 149 и 189 обнулены
 * при 153 = 197 = N. Берётся наибольший счётчик; значение вне границ потока —
 * повреждённый заголовок.
 */
function readScanPointCount(raw: Uint8Array, view: DataView, scanStart: number): number {
  const bodyStart = scanStart + SCAN_HEADER_SIZE;
  const capacity = Math.max(0, Math.floor((raw.length - bodyStart) / SCAN_POINT_SIZE));
  let count = 0;
  for (const offset of SCAN_POINT_COUNT_OFFSETS) {
    const value = view.getInt32(scanStart + offset, true);
    if (value < 0 || value > capacity) {
      throw new HpfFormatError(`Invalid scan point count ${value} at offset ${scanStart + offset}`);
    }
    if (value > count) {
      count = value;
    }
  }
  return count;
}

function encodeCp1251Ascii(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i += 1) {
    out[i] = str.charCodeAt(i) & 0xff;
  }
  return out;
}

function countMarkerHits(raw: Uint8Array, start: number, marker: string): number {
  const needle = encodeCp1251Ascii(marker);
  const nLen = needle.length;
  let hits = 0;
  for (let idx = Math.max(0, start); idx <= raw.length - nLen; idx += 1) {
    let matched = true;
    for (let k = 0; k < nLen; k += 1) {
      if (raw[idx + k] !== needle[k]) {
        matched = false;
        break;
      }
    }
    if (matched) {
      hits += 1;
      idx += Math.max(0, nLen - 1);
    }
  }
  return hits;
}

function findLabelBySuffix(raw: Uint8Array, view: DataView, start: number, suffix: string): [number, number] {
  const needle = encodeCp1251Ascii(suffix);
  const nLen = needle.length;
  outer: for (let idx = Math.max(0, start); idx <= raw.length - nLen; idx += 1) {
    for (let k = 0; k < nLen; k += 1) {
      if (raw[idx + k] !== needle[k]) continue outer;
    }
    const end = idx + nLen;
    const minLpos = Math.max(0, Math.max(idx - 128, start));
    for (let lpos = idx - 4; lpos >= minLpos; lpos -= 1) {
      if (view.getUint32(lpos, true) === end - (lpos + 4)) {
        return [lpos, end];
      }
    }
  }
  throw new HpfFormatError(`Label ending with ${JSON.stringify(suffix)} not found after offset ${start}`);
}

function findRefinementStart(raw: Uint8Array, view: DataView, scanEnd: number): number {
  const needle = encodeCp1251Ascii('Zero Shift');
  const nLen = needle.length;
  const searchFrom = scanEnd + TREF_SIZE + 4;
  outer: for (let idx = Math.max(4, searchFrom); idx <= raw.length - nLen; idx += 1) {
    for (let k = 0; k < nLen; k += 1) {
      if (raw[idx + k] !== needle[k]) continue outer;
    }
    const lpos = idx - 4;
    const trefStart = lpos - TREF_SIZE;
    if (trefStart < scanEnd) continue;
    const strLen = view.getUint32(lpos, true);
    if (strLen < nLen || strLen > 64 || lpos + 4 + strLen > raw.length) continue;
    try {
      const [label1, , afterZeroShift] = readTRef(raw, view, trefStart);
      if (!label1.startsWith('Zero Shift')) continue;
      const [label2] = readTRef(raw, view, afterZeroShift);
      if (label2.startsWith('Specimen Displacement')) {
        return trefStart;
      }
    } catch {
      // Кандидат не образует пару глобальных параметров TRefinable
    }
  }
  throw new HpfFormatError(`Refinement global parameters not found after offset ${scanEnd}`);
}

function parseAtoms(
  raw: Uint8Array,
  view: DataView,
  off: number,
): [Record<string, number>, number] {
  const nAtoms = view.getInt32(off + 34, true);
  if (nAtoms < 0 || nAtoms > 10_000) {
    throw new HpfFormatError(`Invalid atom count ${nAtoms} at offset ${off + 34}`);
  }
  let p = off + 42;
  const counts: Record<string, number> = {};
  for (let idx = 0; idx < nAtoms; idx += 1) {
    for (let c = 0; c < 3; c += 1) {
      [, , p] = readTRef(raw, view, p);
    }
    p += 4;
    [, , p] = readTRef(raw, view, p); // Biso
    let sof: ValueWithError;
    [, sof, p] = readTRef(raw, view, p);
    [, p] = readLStr(raw, view, p); // site label
    let element: string;
    [element, p] = readLStr(raw, view, p);
    p += 8;
    let wyckoff: string;
    [wyckoff, p] = readLStr(raw, view, p);
    const digits = wyckoff.replace(/\D/g, '');
    const multiplicity = digits ? Number.parseInt(digits, 10) : 1;
    const elClean = element.trim();
    if (elClean) {
      counts[elClean] = (counts[elClean] ?? 0) + multiplicity * sof.value;
    }
    for (let b = 0; b < 6; b += 1) {
      [, , p] = readTRef(raw, view, p);
    }
    if (idx < nAtoms - 1) {
      p += 30;
    }
  }
  return [counts, p];
}

interface ParsedPhaseBlock {
  params: PhaseParams;
  scale: ValueWithError;
  zmv: number;
  uid: number;
  phaseTitle: string;
  rawFormula: string;
  nextOffset: number;
}

function parsePhaseBlock(raw: Uint8Array, view: DataView, start: number): ParsedPhaseBlock {
  const [lpos] = findLabelBySuffix(raw, view, start, ' Scale Factor');
  const [labelSf, scale, afterScale] = readTRef(raw, view, lpos - TREF_SIZE);
  const sfTitle = labelSf.slice(0, labelSf.length - ' Scale Factor'.length).trim();
  let p = afterScale + 4;

  const cell: ValueWithError[] = [];
  for (let i = 0; i < 6; i += 1) {
    let val: ValueWithError;
    [, val, p] = readTRef(raw, view, p);
    cell.push(val);
  }
  let counts: Record<string, number>;
  [counts, p] = parseAtoms(raw, view, p);
  const [, rEnd] = findLabelBySuffix(raw, view, p, ' Roughness');
  const rbraggVal = view.getFloat64(rEnd + 41, true);

  let title: string;
  let pt: number;
  [title, pt] = readLStr(raw, view, rEnd + 49);
  [, pt] = readLStr(raw, view, pt + 28);
  let rawFormula: string;
  [rawFormula, pt] = readLStr(raw, view, pt + 8);
  [, pt] = readLStr(raw, view, pt);
  for (let b = 0; b < 5; b += 1) {
    [, pt] = readLStr(raw, view, pt);
  }

  const uid = view.getInt32(pt + 77, true);
  const sgCode = view.getInt32(pt + 85, true);

  const [a, b, c, alpha, beta, gamma] = cell;
  const volVal = triclinicVolume(a.value, b.value, c.value, alpha.value, beta.value, gamma.value);

  let cellMass = 0;
  for (const [el, count] of Object.entries(counts)) {
    cellMass += count * atomicWeightF32(el);
  }
  const zUnits = inferFormulaUnitsZ(counts);
  const formulaUnitMass = zUnits > 0 ? cellMass / zUnits : cellMass;

  let params: PhaseParams = {
    RBragg: rbraggVal > 0 ? { value: rbraggVal, error: null } : null,
    a,
    b,
    c,
    alpha,
    beta,
    gamma,
    Volume: { value: volVal, error: null },
    Weight_Percentage: { value: 100, error: null },
    FormulaMass: formulaUnitMass > 0 ? { value: formulaUnitMass, error: null } : null,
    SpaceGroup: spaceGroupFromHspCode(sgCode),
    chemicalFormula: empiricalFormula(rawFormula),
    cellFormulaCounts: counts,
    inferredZ: zUnits,
    customZ: null,
  };
  const refinedVol = computeVolumeWithError(params);
  if (refinedVol) {
    params = { ...params, Volume: refinedVol };
  }

  return {
    params,
    scale,
    zmv: cellMass * volVal,
    uid,
    phaseTitle: sfTitle || title,
    rawFormula,
    nextOffset: pt + 89,
  };
}

function computeHillHowardWeights(
  scales: ValueWithError[],
  zmvList: number[],
): ValueWithError[] {
  const terms = scales.map((s, i) => s.value * zmvList[i]);
  const total = terms.reduce((acc, v) => acc + v, 0);
  if (total <= 0) {
    return scales.map(() => ({ value: 0, error: null }));
  }
  const multi = scales.length > 1;
  return scales.map((s, i) => {
    const w = (100 * terms[i]) / total;
    const err = multi && s.error !== null && s.value > 0 ? w * (s.error / s.value) : null;
    return { value: w, error: err };
  });
}

export function parseHpfBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  options?: { id?: string; title?: string; prettyNames?: Record<string, string> },
): Diffractogram {
  let raw: Uint8Array;
  try {
    raw = unzlibSync(new Uint8Array(buffer));
  } catch (err) {
    throw new HpfFormatError(
      `File ${fileName} is not a valid zlib-compressed HPF stream: ${String(err)}`,
    );
  }

  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  if (raw.length < 256) {
    throw new HpfFormatError(`Decompressed HPF stream in ${fileName} is too short`);
  }
  const version = view.getUint32(0, true);
  if (version !== 6) {
    throw new HpfFormatError(`Unsupported HPF document version: ${version}`);
  }

  let off = 4;
  const docStrings: string[] = [];
  for (let i = 0; i < 4; i += 1) {
    let s: string;
    [s, off] = readLStr(raw, view, off);
    docStrings.push(s);
  }

  if (raw[off] !== 0) {
    const bmpSize = view.getUint32(off + 1, true);
    off += 5 + bmpSize;
  } else {
    off += 1;
  }

  const histCount = view.getUint32(off + 187, true);
  let pos = off + 191;
  for (let i = 0; i < histCount; i += 1) {
    [, pos] = readLStr(raw, view, pos);
  }
  const [datasetName, afterDsName] = readLStr(raw, view, pos + 2);

  // Пики TPeak (192 байта)
  const peakCount = view.getUint32(afterDsName + 10, true);
  const peaksStart = afterDsName + 14;
  const peaks: PeakRecord[] = [];
  for (let i = 0; i < peakCount; i += 1) {
    const base = peaksStart + i * PEAK_STRIDE;
    peaks.push({
      position: view.getFloat64(base + 14, true),
      phaseId: view.getInt32(base + 164, true),
    });
  }

  // Точки скана TScanPoint (201B header + 66B/point)
  const scanStart = peaksStart + peakCount * PEAK_STRIDE;
  const nPoints = readScanPointCount(raw, view, scanStart);
  const ptsOffset = scanStart + SCAN_HEADER_SIZE;

  const x: number[] = [];
  const iObs: number[] = [];
  const iCalc: number[] = [];
  const iBkg: number[] = [];
  const esd: number[] = [];
  let allEsd = true;
  let hasPositiveEsd = false;

  for (let k = 0; k < nPoints; k += 1) {
    const base = ptsOffset + k * SCAN_POINT_SIZE;
    const f0 = raw[base + 36];
    if (f0 === 0) continue;
    const bVal = view.getFloat64(base + 4, true);
    const cVal = view.getFloat64(base + 12, true);
    const f3 = raw[base + 39];
    const oVal = view.getFloat64(base + 42, true);
    const xVal = view.getFloat64(base + 50, true);
    const eVal = view.getFloat64(base + 58, true);

    x.push(xVal);
    iObs.push(oVal);
    iCalc.push(cVal);
    iBkg.push(bVal);
    esd.push(eVal);
    allEsd = allEsd && f3 !== 0 && Number.isFinite(eVal) && eVal >= 0;
    if (eVal > 0) hasPositiveEsd = true;
  }

  const scanEnd = ptsOffset + nPoints * SCAN_POINT_SIZE;
  const diagnostics: ParseDiagnosticEntry[] = [
    {
      level: 'info',
      code: 'HPF_HEADER',
      message: `HPF v${version} (${raw.length} B), dataset="${datasetName || docStrings[0] || fileName}", points=${x.length}/${nPoints}, peaks=${peakCount}`,
    },
  ];
  if (nPoints > 0 && x.length < nPoints) {
    diagnostics.push({
      level: 'info',
      code: 'HPF_FILTERED_POINTS',
      message: `Skipped ${nPoints - x.length} scan points with f0=0`,
    });
  }
  if (allEsd && !hasPositiveEsd && esd.length > 0) {
    diagnostics.push({
      level: 'info',
      code: 'HPF_ZERO_ESD',
      message: 'Scan points carry f3=1 with all ObservedESD=0; falling back to sqrt(I_obs) for sigma band',
    });
  }

  let stats: RefinementStats | null = null;
  const phases: Phase[] = [];

  try {
    let p = findRefinementStart(raw, view, scanEnd);
    [, , p] = readTRef(raw, view, p); // Zero Shift
    [, , p] = readTRef(raw, view, p); // Specimen Displacement

    const rpVal = view.getFloat64(p + 12, true);
    const rwpVal = view.getFloat64(p + 20, true);
    const rexpVal = view.getFloat64(p + 28, true);
    const gofVal = view.getFloat64(p + 36, true);
    if (rwpVal > 0 || rpVal > 0) {
      stats = {
        Rwp: { value: rwpVal, error: null },
        Rp: { value: rpVal, error: null },
        Rexp: { value: rexpVal, error: null },
        GOF: { value: gofVal, error: null },
      };
    }

    const [, srEnd] = findLabelBySuffix(raw, view, p, 'Profile Fit Shape 3 Right');
    const nPhases = view.getInt32(srEnd + 32, true);
    if (nPhases > 0 && nPhases <= 100) {
      const blocks: ParsedPhaseBlock[] = [];
      let cursor = srEnd;
      for (let i = 0; i < nPhases; i += 1) {
        const blk = parsePhaseBlock(raw, view, cursor);
        blocks.push(blk);
        cursor = blk.nextOffset;
      }
      const weights = computeHillHowardWeights(
        blocks.map((b) => b.scale),
        blocks.map((b) => b.zmv),
      );

      blocks.forEach((blk, idx) => {
        const phaseId = blk.phaseTitle || `Phase_${idx}`;
        const prettyOverride = options?.prettyNames?.[phaseId];
        const prettyName = prettyOverride ?? phaseId;
        const labelSource = prettyOverride !== undefined ? 'custom' : 'formula';
        const angles = peaks.filter((pk) => pk.phaseId === blk.uid).map((pk) => pk.position);
        if (blk.params.chemicalFormula === null || blk.params.chemicalFormula === undefined) {
          diagnostics.push({
            level: 'warn',
            code: 'HPF_NO_FORMULA',
            message: `Phase "${phaseId}" has no usable chemical formula${blk.rawFormula ? ` (raw="${blk.rawFormula}")` : ''}; using fallback label`,
          });
        }
        if (angles.length === 0 && peakCount > 0) {
          diagnostics.push({
            level: 'warn',
            code: 'HPF_UNMATCHED_PEAKS',
            message: `Phase "${phaseId}" (uid=${blk.uid}) matched 0 of ${peakCount} Bragg peaks`,
          });
        }
        if (blk.params.SpaceGroup === 'N/A') {
          diagnostics.push({
            level: 'warn',
            code: 'HPF_UNKNOWN_SG',
            message: `Phase "${phaseId}" has unresolved SpaceGroup ("N/A")`,
          });
        } else if (blk.params.SpaceGroup === 'P 1') {
          diagnostics.push({
            level: 'warn',
            code: 'HPF_TRICLINIC_P1',
            message: `Phase "${phaseId}" is stored as triclinic P 1 (unsymmetrized model)`,
          });
        }
        phases.push({
          phaseId,
          angles,
          prettyName,
          color: '',
          params: {
            ...blk.params,
            Weight_Percentage: weights[idx],
          },
          labelSource,
        });
      });
    }
    diagnostics.push({
      level: 'info',
      code: 'HPF_PARSED',
      message: `Refinement parsed: phases=${phases.length}, Rwp=${stats?.Rwp ? stats.Rwp.value.toFixed(2) : 'N/A'}, Rp=${stats?.Rp ? stats.Rp.value.toFixed(2) : 'N/A'}`,
    });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    const zeroHits = countMarkerHits(raw, scanEnd, 'Zero Shift');
    const profHits = countMarkerHits(raw, scanEnd, 'Profile Fit Shape 3 Right');
    const sfHits = countMarkerHits(raw, scanEnd, ' Scale Factor');
    const hasMarkers = zeroHits > 0 || profHits > 0 || sfHits > 0;
    diagnostics.push({
      level: hasMarkers ? 'warn' : 'info',
      code: hasMarkers ? 'HPF_REFINEMENT_FAILED' : 'HPF_RAW_SCAN',
      message: hasMarkers
        ? `Refinement block failed after scanEnd=${scanEnd} (raw=${raw.length}, markers ZeroShift=${zeroHits}, Shape3R=${profHits}, ScaleFactor=${sfHits}): ${errMsg}`
        : `Opened as raw scan without refinement block after scanEnd=${scanEnd}: ${errMsg}`,
    });
  }

  return {
    id: options?.id ?? `${fileName}-${Date.now()}`,
    sourceFileName: fileName,
    datasetIndex: 0,
    availableDatasets: [datasetName || docStrings[0] || fileName],
    x,
    iObs,
    iCalc,
    iBkg,
    sigma: allEsd && hasPositiveEsd && esd.length > 0 ? esd : null,
    phases,
    stats,
    title: options?.title ?? (datasetName || docStrings[0] || fileName),
    inset: null,
    legendFontSize: null,
    legendOffset: null,
    ymaxOffset: null,
    xlimOverride: null,
    gridSpan: { colSpan: 1, rowSpan: 1 },
    diagnostics,
  };
}
