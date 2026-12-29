import {
  CrystalSystem,
  Phase,
  PhaseParams,
  UiLocale,
  ValueWithError,
  formatValueCompact,
} from './models';

// Стандартные атомные массы (IUPAC) для расчёта FormulaMass элементарной ячейки
const STANDARD_ATOMIC_WEIGHTS: Record<string, number> = {
  H: 1.00794, He: 4.002602, Li: 6.941, Be: 9.012182, B: 10.811, C: 12.0107,
  N: 14.0067, O: 15.9994, F: 18.9984032, Ne: 20.1797, Na: 22.98976928, Mg: 24.305,
  Al: 26.9815386, Si: 28.0855, P: 30.973762, S: 32.065, Cl: 35.453, Ar: 39.948,
  K: 39.0983, Ca: 40.078, Sc: 44.955912, Ti: 47.867, V: 50.9415, Cr: 51.9961,
  Mn: 54.938045, Fe: 55.845, Co: 58.933195, Ni: 58.6934, Cu: 63.546, Zn: 65.38,
  Ga: 69.723, Ge: 72.64, As: 74.9216, Se: 78.96, Br: 79.904, Kr: 83.798,
  Rb: 85.4678, Sr: 87.62, Y: 88.90585, Zr: 91.224, Nb: 92.90638, Mo: 95.96,
  Tc: 98.0, Ru: 101.07, Rh: 102.9055, Pd: 106.42, Ag: 107.8682, Cd: 112.411,
  In: 114.818, Sn: 118.71, Sb: 121.76, Te: 127.6, I: 126.90447, Xe: 131.293,
  Cs: 132.9054519, Ba: 137.327, La: 138.9055, Ce: 140.116, Pr: 140.90765, Nd: 144.242,
  Pm: 145.0, Sm: 150.36, Eu: 151.964, Gd: 157.25, Tb: 158.92535, Dy: 162.5,
  Ho: 164.93032, Er: 167.259, Tm: 168.93421, Yb: 173.054, Lu: 174.9668, Hf: 178.49,
  Ta: 180.94788, W: 183.84, Re: 186.207, Os: 190.23, Ir: 192.217, Pt: 195.084,
  Au: 196.966569, Hg: 200.59, Tl: 204.3833, Pb: 207.2, Bi: 208.9804, Po: 209.0,
  At: 210.0, Rn: 222.0, Fr: 223.0, Ra: 226.0, Ac: 227.0, Th: 232.03806,
  Pa: 231.03588, U: 238.02891, Np: 237.0, Pu: 244.0, Am: 243.0, Cm: 247.0,
  Bk: 247.0, Cf: 251.0,
};

// 230 пространственных групп (International Tables for Crystallography)
export const SPACE_GROUP_SYMBOLS_230: readonly string[] = [
  'P 1', 'P -1', 'P 2', 'P 21', 'C 2', 'P m', 'P c', 'C m', 'C c', 'P 2/m',
  'P 21/m', 'C 2/m', 'P 2/c', 'P 21/c', 'C 2/c', 'P 2 2 2', 'P 2 2 21', 'P 21 21 2', 'P 21 21 21', 'C 2 2 21',
  'C 2 2 2', 'F 2 2 2', 'I 2 2 2', 'I 21 21 21', 'P m m 2', 'P m c 21', 'P c c 2', 'P m a 2', 'P c a 21', 'P n c 2',
  'P m n 21', 'P b a 2', 'P n a 21', 'P n n 2', 'C m m 2', 'C m c 21', 'C c c 2', 'A m m 2', 'A b m 2', 'A m a 2',
  'A b a 2', 'F m m 2', 'F d d 2', 'I m m 2', 'I b a 2', 'I m a 2', 'P m m m', 'P n n n', 'P c c m', 'P b a n',
  'P m m a', 'P n n a', 'P m n a', 'P c c a', 'P b a m', 'P c c n', 'P b c m', 'P n n m', 'P m m n', 'P b c n',
  'P b c a', 'P n m a', 'C m c m', 'C m c a', 'C m m m', 'C c c m', 'C m m a', 'C c c a', 'F m m m', 'F d d d',
  'I m m m', 'I b a m', 'I b c a', 'I m m a', 'P 4', 'P 41', 'P 42', 'P 43', 'I 4', 'I 41',
  'P -4', 'I -4', 'P 4/m', 'P 42/m', 'P 4/n', 'P 42/n', 'I 4/m', 'I 41/a', 'P 4 2 2', 'P 4 21 2',
  'P 41 2 2', 'P 41 21 2', 'P 42 2 2', 'P 42 21 2', 'P 43 2 2', 'P 43 21 2', 'I 4 2 2', 'I 41 2 2', 'P 4 m m', 'P 4 b m',
  'P 42 c m', 'P 42 n m', 'P 4 c c', 'P 4 n c', 'P 42 m c', 'P 42 b c', 'I 4 m m', 'I 4 c m', 'I 41 m d', 'I 41 c d',
  'P -4 2 m', 'P -4 2 c', 'P -4 21 m', 'P -4 21 c', 'P -4 m 2', 'P -4 c 2', 'P -4 b 2', 'P -4 n 2', 'I -4 m 2', 'I -4 c 2',
  'I -4 2 m', 'I -4 2 d', 'P 4/m m m', 'P 4/m c c', 'P 4/n b m', 'P 4/n n c', 'P 4/m b m', 'P 4/m n c', 'P 4/n m m', 'P 4/n c c',
  'P 42/m m c', 'P 42/m c m', 'P 42/n b c', 'P 42/n n m', 'P 42/m b c', 'P 42/m n m', 'P 42/n m c', 'P 42/n c m', 'I 4/m m m', 'I 4/m c m',
  'I 41/a m d', 'I 41/a c d', 'P 3', 'P 31', 'P 32', 'R 3', 'P -3', 'R -3', 'P 3 1 2', 'P 3 2 1',
  'P 31 1 2', 'P 31 2 1', 'P 32 1 2', 'P 32 2 1', 'R 3 2', 'P 3 m 1', 'P 3 1 m', 'P 3 c 1', 'P 3 1 c', 'R 3 m',
  'R 3 c', 'P -3 1 m', 'P -3 1 c', 'P -3 m 1', 'P -3 c 1', 'R -3 m', 'R -3 c', 'P 6', 'P 61', 'P 65',
  'P 62', 'P 64', 'P 63', 'P -6', 'P 6/m', 'P 63/m', 'P 6 2 2', 'P 61 2 2', 'P 65 2 2', 'P 62 2 2',
  'P 64 2 2', 'P 63 2 2', 'P 6 m m', 'P 6 c c', 'P 63 c m', 'P 63 m c', 'P -6 m 2', 'P -6 c 2', 'P -6 2 m', 'P -6 2 c',
  'P 6/m m m', 'P 6/m c c', 'P 63/m c m', 'P 63/m m c', 'P 2 3', 'F 2 3', 'I 2 3', 'P 21 3', 'I 21 3', 'P m -3',
  'P n -3', 'F m -3', 'F d -3', 'I m -3', 'P a -3', 'I a -3', 'P 4 3 2', 'P 42 3 2', 'F 4 3 2', 'F 41 3 2',
  'I 4 3 2', 'P 43 3 2', 'P 41 3 2', 'I 41 3 2', 'P -4 3 m', 'F -4 3 m', 'I -4 3 m', 'P -4 3 n', 'F -4 3 c', 'I -4 3 d',
  'P m -3 m', 'P n -3 n', 'P m -3 n', 'P n -3 m', 'F m -3 m', 'F m -3 c', 'F d -3 m', 'F d -3 c', 'I m -3 m', 'I a -3 d',
];

export function atomicWeightF32(symbol: string): number {
  const clean = symbol.trim();
  const mass = STANDARD_ATOMIC_WEIGHTS[clean];
  if (mass === undefined) {
    throw new Error(`Unknown element symbol: ${clean}`);
  }
  return Math.fround(mass);
}

export function spaceGroupFromHspCode(sgCode: number): string {
  const num = Math.trunc(sgCode / 100);
  if (num >= 1 && num <= 230) {
    return SPACE_GROUP_SYMBOLS_230[num - 1];
  }
  return 'N/A';
}

export function crystalSystemByNumber(num: number): CrystalSystem {
  if (num <= 2) return 'triclinic';
  if (num <= 15) return 'monoclinic';
  if (num <= 74) return 'orthorhombic';
  if (num <= 142) return 'tetragonal';
  if (num <= 167) return 'trigonal';
  if (num <= 194) return 'hexagonal';
  return 'cubic';
}

function normalizeSgCompact(sg: string): string {
  return sg.replace(/\s+/g, '').replace(/_/g, '').toLowerCase();
}

export function getCrystalSystem(spaceGroup: string | null | undefined): CrystalSystem | null {
  if (!spaceGroup) return null;
  const trimmed = spaceGroup.trim();
  if (!trimmed || trimmed === 'N/A' || trimmed === 'None') return null;

  const target = normalizeSgCompact(trimmed);
  for (let i = 0; i < SPACE_GROUP_SYMBOLS_230.length; i += 1) {
    if (normalizeSgCompact(SPACE_GROUP_SYMBOLS_230[i]) === target) {
      return crystalSystemByNumber(i + 1);
    }
  }

  // Обработка альтернативных моноклинных/ромбических/гексагональных обозначений
  if (target === 'cmce') return 'orthorhombic';
  if (target === 'aem2') return 'orthorhombic';
  if (target.startsWith('r') && (target.includes('3') || target.includes('-3'))) return 'trigonal';
  if (target.includes('3') && !target.includes('4') && !target.includes('6')) {
    // В кубической системе 3 или -3 стоит во 2-й позиции после 2, 4, m, a, d, n
    if (/^[pfir](-?3)/.test(target)) return 'trigonal';
    return 'cubic';
  }
  if (/^[pfir]6/.test(target) || /^[pfir]-6/.test(target)) return 'hexagonal';
  if (/^[pfir]4/.test(target) || /^[pfir]-4/.test(target)) return 'tetragonal';
  if (/^[pabcirf]/.test(target)) {
    const body = target.slice(1);
    if (body === '1' || body === '-1') return 'triclinic';
    if (/^(2|21|m|c|a|b|n|2\/m|21\/m|2\/c|21\/c|2\/a|21\/a|2\/n|21\/n)$/.test(body)) {
      return 'monoclinic';
    }
    if (/^11/.test(body) || /^1.*1$/.test(body)) return 'monoclinic';
    return 'orthorhombic';
  }
  return 'triclinic';
}

export function triclinicVolume(
  a: number,
  b: number,
  c: number,
  alphaDeg: number,
  betaDeg: number,
  gammaDeg: number,
): number {
  const ca = Math.cos((alphaDeg * Math.PI) / 180);
  const cb = Math.cos((betaDeg * Math.PI) / 180);
  const cg = Math.cos((gammaDeg * Math.PI) / 180);
  const term = Math.max(0, 1 - ca * ca - cb * cb - cg * cg + 2 * ca * cb * cg);
  return a * b * c * Math.sqrt(term);
}

export function computeVolumeWithError(params: PhaseParams): ValueWithError | null {
  const { a, b, c, alpha, beta, gamma, Volume, SpaceGroup } = params;
  if (!a || !b || !c || !alpha || !beta || !gamma) {
    return Volume;
  }

  const system = getCrystalSystem(SpaceGroup) ?? 'triclinic';
  const nomA = a.value;
  const nomB = b.value;
  const nomC = c.value;
  const nomAl = alpha.value;
  const nomBe = beta.value;
  const nomGa = gamma.value;

  const evalVolume = (va: number, vb: number, vc: number, val: number, vbe: number, vga: number): number => {
    if (system === 'cubic') {
      return triclinicVolume(va, va, va, 90, 90, 90);
    }
    if (system === 'tetragonal') {
      return triclinicVolume(va, va, vc, 90, 90, 90);
    }
    if (system === 'hexagonal') {
      return triclinicVolume(va, va, vc, 90, 90, 120);
    }
    if (system === 'trigonal') {
      const isRhombohedral = Math.abs(nomA - nomC) <= 1e-4 * nomA && Math.abs(nomAl - 90) > 1e-2;
      return isRhombohedral
        ? triclinicVolume(va, va, va, val, val, val)
        : triclinicVolume(va, va, vc, 90, 90, 120);
    }
    if (system === 'orthorhombic') {
      return triclinicVolume(va, vb, vc, 90, 90, 90);
    }
    if (system === 'monoclinic') {
      if (Math.abs(nomGa - 90) > 1e-2) {
        return triclinicVolume(va, vb, vc, 90, 90, vga);
      }
      if (Math.abs(nomAl - 90) > 1e-2) {
        return triclinicVolume(va, vb, vc, val, 90, 90);
      }
      return triclinicVolume(va, vb, vc, 90, vbe, 90);
    }
    return triclinicVolume(va, vb, vc, val, vbe, vga);
  };

  // Численное распространение гауссовых ошибок (центральные конечные разности)
  const diffs: Array<[number, number, (delta: number) => number]> = [
    [a.error ?? 0, Math.max(1e-6, Math.abs(nomA) * 1e-6), (d) => evalVolume(nomA + d, nomB, nomC, nomAl, nomBe, nomGa)],
    [b.error ?? 0, Math.max(1e-6, Math.abs(nomB) * 1e-6), (d) => evalVolume(nomA, nomB + d, nomC, nomAl, nomBe, nomGa)],
    [c.error ?? 0, Math.max(1e-6, Math.abs(nomC) * 1e-6), (d) => evalVolume(nomA, nomB, nomC + d, nomAl, nomBe, nomGa)],
    [alpha.error ?? 0, 1e-5, (d) => evalVolume(nomA, nomB, nomC, nomAl + d, nomBe, nomGa)],
    [beta.error ?? 0, 1e-5, (d) => evalVolume(nomA, nomB, nomC, nomAl, nomBe + d, nomGa)],
    [gamma.error ?? 0, 1e-5, (d) => evalVolume(nomA, nomB, nomC, nomAl, nomBe, nomGa + d)],
  ];

  let varSum = 0;
  for (const [sigma, h, fn] of diffs) {
    if (sigma > 0) {
      const deriv = (fn(h) - fn(-h)) / (2 * h);
      varSum += (deriv * sigma) ** 2;
    }
  }
  const err = Math.sqrt(varSum);
  return {
    value: Volume ? Volume.value : evalVolume(nomA, nomB, nomC, nomAl, nomBe, nomGa),
    error: err > 0 ? err : null,
  };
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function inferFormulaUnitsZ(counts: Record<string, number>): number {
  const values = Object.values(counts);
  if (values.length === 0) return 1;
  const ints: number[] = [];
  for (const val of values) {
    const rounded = Math.round(val);
    if (rounded <= 0 || Math.abs(val - rounded) > 1e-2) {
      return 1;
    }
    ints.push(rounded);
  }
  return ints.reduce((acc, v) => gcd(acc, v));
}

export function parseCellFormulaCounts(formulaStr: string): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const term of parseFormulaTerms(formulaStr)) {
    counts[term.element] = term.count;
  }
  return counts;
}

export interface FormulaTerm {
  element: string;
  count: number;
}

const MAX_EMPIRICAL_MULTIPLIER = 8;
const RATIO_TOLERANCE = 0.02;
const DECIMAL_PLACES = 2;
const FORMULA_PREFIX_RE = /^\s*(?:chemical\s+formula|formula)\s*:?\s*/i;
const ELEMENT_TERM_RE = /([A-Z][a-z]?)\s*([0-9]+(?:[.,][0-9]+)?)?/g;

export function parseFormulaTerms(raw: string | null | undefined): FormulaTerm[] {
  if (!raw) return [];
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toUpperCase() === 'N/A') return [];
  const text = trimmed.replace(FORMULA_PREFIX_RE, '');
  const merged = new Map<string, number>();
  const order: string[] = [];
  const regex = new RegExp(ELEMENT_TERM_RE.source, 'g');
  let match: RegExpExecArray | null = regex.exec(text);
  while (match !== null) {
    const element = match[1];
    const coefficient = match[2] ? Number.parseFloat(match[2].replace(',', '.')) : 1;
    if (Number.isFinite(coefficient) && coefficient > 0) {
      if (!merged.has(element)) {
        order.push(element);
        merged.set(element, 0);
      }
      merged.set(element, (merged.get(element) ?? 0) + coefficient);
    }
    match = regex.exec(text);
  }
  return order.map((element) => ({ element, count: merged.get(element) ?? 0 }));
}

function formatFormulaCoefficient(value: number): string {
  const rounded = Math.round(value * 10 ** DECIMAL_PLACES) / 10 ** DECIMAL_PLACES;
  if (Math.abs(rounded - 1) < 1e-9) return '';
  if (Math.abs(rounded - Math.round(rounded)) < 1e-9) {
    return String(Math.round(rounded));
  }
  return rounded.toFixed(DECIMAL_PLACES).replace(/0+$/, '').replace(/\.$/, '');
}

function reducedFormulaTerms(terms: FormulaTerm[]): FormulaTerm[] {
  const minCount = Math.min(...terms.map((term) => term.count));
  const ratios = terms.map((term) => term.count / minCount);
  for (let multiplier = 1; multiplier <= MAX_EMPIRICAL_MULTIPLIER; multiplier += 1) {
    const scaled = ratios.map((ratio) => ratio * multiplier);
    const rounded = scaled.map((value) => Math.round(value));
    if (
      scaled.every(
        (value, index) =>
          rounded[index] >= 1 && Math.abs(value - rounded[index]) <= RATIO_TOLERANCE,
      )
    ) {
      return terms.map((term, index) => ({ element: term.element, count: rounded[index] }));
    }
  }
  return terms.map((term) => ({
    element: term.element,
    count: Math.round(term.count * 10 ** DECIMAL_PLACES) / 10 ** DECIMAL_PLACES,
  }));
}

export function empiricalFormula(raw: string | null | undefined): string | null {
  const terms = parseFormulaTerms(raw);
  if (terms.length === 0) return null;
  const result = reducedFormulaTerms(terms)
    .map((term) => `${term.element}${formatFormulaCoefficient(term.count)}`)
    .join('');
  return result || null;
}

export function formulaToMath(plain: string): string {
  const terms = parseFormulaTerms(plain);
  if (terms.length === 0) return plain;
  return terms
    .map((term) => {
      const coefficient = formatFormulaCoefficient(term.count);
      if (!coefficient) return term.element;
      if (coefficient.length === 1) return `${term.element}$_${coefficient}$`;
      return `${term.element}$_{${coefficient}}$`;
    })
    .join('');
}

export function phaseDisplayLabel(phase: Phase): string {
  if (phase.labelSource === 'custom') {
    return phase.prettyName || phase.phaseId;
  }
  const formula = phase.params?.chemicalFormula;
  if (formula) {
    return formulaToMath(formula);
  }
  return phase.prettyName || phase.phaseId;
}

export function findDuplicateFormulas(phases: Phase[]): Set<string> {
  const counts = new Map<string, number>();
  for (const phase of phases) {
    const formula = phase.params?.chemicalFormula;
    if (formula) {
      counts.set(formula, (counts.get(formula) ?? 0) + 1);
    }
  }
  return new Set([...counts.entries()].filter(([, count]) => count > 1).map(([formula]) => formula));
}

export function formulaLabelWithSpaceGroup(phase: Phase): string {
  const formula = phase.params?.chemicalFormula;
  if (!formula) return phaseDisplayLabel(phase);
  const sg = phase.params?.SpaceGroup;
  const suffix = sg && sg !== 'N/A' ? ` (${formatSpaceGroupLatex(sg)})` : '';
  return `${formulaToMath(formula)}${suffix}`;
}

export function effectiveFormulaMass(params: PhaseParams | null): ValueWithError | null {
  if (!params || !params.FormulaMass) return null;
  const inferred = params.inferredZ ?? 1;
  const targetZ = params.customZ && params.customZ > 0 ? params.customZ : inferred;
  if (targetZ === inferred || inferred <= 0) {
    return params.FormulaMass;
  }
  const ratio = inferred / targetZ;
  return {
    value: params.FormulaMass.value * ratio,
    error: params.FormulaMass.error !== null ? params.FormulaMass.error * ratio : null,
  };
}

export function calculateMolePercentages(phases: Phase[]): Map<string, ValueWithError> {
  const result = new Map<string, ValueWithError>();
  const targetPhases = phases.filter((ph) => ph.params?.Weight_Percentage !== null && ph.params?.Weight_Percentage !== undefined);
  if (targetPhases.length === 0) return result;

  const moles: Array<{ id: string; val: number; err: number }> = [];
  for (const ph of targetPhases) {
    const w = ph.params?.Weight_Percentage;
    const m = effectiveFormulaMass(ph.params);
    if (!w || !m || m.value <= 0) {
      return result;
    }
    const nVal = w.value / m.value;
    const relW = w.value > 0 && w.error ? w.error / w.value : 0;
    const relM = m.value > 0 && m.error ? m.error / m.value : 0;
    const nErr = nVal * Math.sqrt(relW * relW + relM * relM);
    moles.push({ id: ph.phaseId, val: nVal, err: nErr });
  }

  const total = moles.reduce((s, item) => s + item.val, 0);
  if (total <= 0) return result;

  for (const item of moles) {
    const frac = item.val / total;
    const pct = frac * 100;
    // Распространение ошибки f_i = n_i / sum(n_j)
    let df2 = 0;
    for (const other of moles) {
      const dfdn = other.id === item.id ? (total - item.val) / (total * total) : -item.val / (total * total);
      df2 += (dfdn * other.err) ** 2;
    }
    const errPct = Math.sqrt(df2) * 100;
    result.set(item.id, { value: pct, error: errPct > 0 ? errPct : null });
  }
  return result;
}

export function formatSpaceGroupLatex(sg: string | null | undefined): string {
  if (!sg) return 'N/A';
  let sgStr = sg.trim();
  if (!sgStr || sgStr === 'N/A' || sgStr === 'None') return 'N/A';
  if (sgStr.startsWith('$') && sgStr.endsWith('$')) return sgStr;

  for (const pattern of [
    /^([PABCIRFpabcirf])\s+1\s+(\S+)\s+1$/,
    /^([PABCIRFpabcirf])\s+1\s+1\s+(\S+)$/,
    /^([PABCIRFpabcirf])\s+(\S+)\s+1\s+1$/,
  ]) {
    const m = sgStr.match(pattern);
    if (m) {
      sgStr = `${m[1].toUpperCase()} ${m[2]}`;
      break;
    }
  }

  let canonical: string;
  if (sgStr.includes(' ')) {
    const tokens = sgStr.split(/\s+/);
    if (tokens.length > 0) {
      tokens[0] = tokens[0].toUpperCase();
    }
    canonical = tokens
      .map((tok) =>
        tok
          .replace(/([2346])_([1-5])/g, '$1_{$2}')
          .replace(/(?<![0-9_])(21|3[12]|4[123]|6[1-5])(?![0-9])/g, (m) => `${m[0]}_{${m[1]}}`),
      )
      .join('');
  } else {
    canonical = sgStr
      .replace(/([2346])_([1-5])/g, '$1_{$2}')
      .replace(/(21|3[12]|4[123]|6[1-5])(?=\/)/g, (m) => `${m[0]}_{${m[1]}}`)
      .replace(/^([PABCIRF])(21|3[12]|4[123]|6[1-5])$/, (_, p1: string, p2: string) => `${p1}${p2[0]}_{${p2[1]}}`);
  }

  const res = canonical.replace(/-(\d)/g, '\\bar{$1}');
  return `$${res}$`;
}

export function formatCellParametersLines(p: PhaseParams | null): string[] {
  if (!p) return [];
  const system = getCrystalSystem(p.SpaceGroup);
  const lines: string[] = [];
  const isClose = (u: number, v: number, absTol: number) => Math.abs(u - v) <= absTol;

  if (system === 'cubic') {
    if (p.a) lines.push(`*a* = ${formatValueCompact(p.a)} Å`);
  } else if (system === 'tetragonal' || system === 'hexagonal') {
    if (p.a) lines.push(`*a* = ${formatValueCompact(p.a)} Å`);
    if (p.c) lines.push(`*c* = ${formatValueCompact(p.c)} Å`);
  } else if (system === 'trigonal') {
    const isRhombohedral =
      p.a !== null &&
      p.c !== null &&
      p.alpha !== null &&
      Math.abs(p.a.value - p.c.value) <= 1e-4 * p.a.value &&
      !isClose(p.alpha.value, 90, 1e-2);
    if (p.a) lines.push(`*a* = ${formatValueCompact(p.a)} Å`);
    if (isRhombohedral && p.alpha) {
      lines.push(`*α* = ${formatValueCompact(p.alpha)}°`);
    } else if (p.c) {
      lines.push(`*c* = ${formatValueCompact(p.c)} Å`);
    }
  } else if (system === 'orthorhombic') {
    if (p.a) lines.push(`*a* = ${formatValueCompact(p.a)} Å`);
    if (p.b) lines.push(`*b* = ${formatValueCompact(p.b)} Å`);
    if (p.c) lines.push(`*c* = ${formatValueCompact(p.c)} Å`);
  } else if (system === 'monoclinic') {
    if (p.a) lines.push(`*a* = ${formatValueCompact(p.a)} Å`);
    if (p.b) lines.push(`*b* = ${formatValueCompact(p.b)} Å`);
    if (p.c) lines.push(`*c* = ${formatValueCompact(p.c)} Å`);
    if (p.gamma && !isClose(p.gamma.value, 90, 1e-2)) {
      lines.push(`*γ* = ${formatValueCompact(p.gamma)}°`);
    } else if (p.alpha && !isClose(p.alpha.value, 90, 1e-2)) {
      lines.push(`*α* = ${formatValueCompact(p.alpha)}°`);
    } else if (p.beta) {
      lines.push(`*β* = ${formatValueCompact(p.beta)}°`);
    }
  } else if (system === 'triclinic') {
    if (p.a) lines.push(`*a* = ${formatValueCompact(p.a)} Å`);
    if (p.b) lines.push(`*b* = ${formatValueCompact(p.b)} Å`);
    if (p.c) lines.push(`*c* = ${formatValueCompact(p.c)} Å`);
    if (p.alpha) lines.push(`*α* = ${formatValueCompact(p.alpha)}°`);
    if (p.beta) lines.push(`*β* = ${formatValueCompact(p.beta)}°`);
    if (p.gamma) lines.push(`*γ* = ${formatValueCompact(p.gamma)}°`);
  } else {
    if (p.a) lines.push(`*a* = ${formatValueCompact(p.a)} Å`);
    if (p.b && (!p.a || !isClose(p.b.value, p.a.value, 1e-5))) {
      lines.push(`*b* = ${formatValueCompact(p.b)} Å`);
    }
    if (p.c && (!p.a || !isClose(p.c.value, p.a.value, 1e-5))) {
      lines.push(`*c* = ${formatValueCompact(p.c)} Å`);
    }
    for (const [label, param] of [
      ['*α*', p.alpha],
      ['*β*', p.beta],
      ['*γ*', p.gamma],
    ] as const) {
      if (param && ((param.error && param.error > 0) || !isClose(param.value, 90, 1e-2))) {
        lines.push(`${label} = ${formatValueCompact(param)}°`);
      }
    }
  }

  if (p.Volume) {
    lines.push(`*V* = ${formatValueCompact(p.Volume)} Å³`);
  }
  return lines;
}

export function detectUnsymmetrizedP1Warning(params: PhaseParams | null, locale: UiLocale): string | null {
  if (!params || !params.SpaceGroup) return null;
  if (normalizeSgCompact(params.SpaceGroup) !== 'p1') return null;

  const angleErrors = [params.alpha?.error ?? 0, params.beta?.error ?? 0, params.gamma?.error ?? 0];
  const hasLargeAngleError = angleErrors.some((e) => e > 5.0);
  const nearRightOrHex =
    params.alpha !== null &&
    params.beta !== null &&
    params.gamma !== null &&
    Math.abs(params.alpha.value - 90) < 0.5 &&
    Math.abs(params.beta.value - 90) < 0.5 &&
    (Math.abs(params.gamma.value - 90) < 0.5 || Math.abs(params.gamma.value - 120) < 0.5);

  if (!hasLargeAngleError && !nearRightOrHex) return null;

  return locale === 'ru'
    ? 'В файле указана триклинная группа P1 (несимметризованная модель): при публикации проверьте истинную пространственную группу и погрешности углов.'
    : 'File stores triclinic P1 (unsymmetrized structure model): verify the true space group and angle ESDs before publication.';
}
