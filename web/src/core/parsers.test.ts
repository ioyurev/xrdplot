import { zlibSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  SPACE_GROUP_SYMBOLS_230,
  calculateMolePercentages,
  empiricalFormula,
  formatCellParametersLines,
  formatSpaceGroupLatex,
  formulaLabelWithSpaceGroup,
  formulaToMath,
  findDuplicateFormulas,
  inferFormulaUnitsZ,
  phaseDisplayLabel,
} from './crystallography';
import { HpfFormatError, parseHpfBuffer } from './hpfParser';
import { Phase, formatValueCompact } from './models';
import { parseDiffractogramBuffer, parseHspTxtBuffer } from './txtParser';

function pushU32(out: number[], val: number): void {
  const b = new ArrayBuffer(4);
  new DataView(b).setUint32(0, val, true);
  out.push(...new Uint8Array(b));
}

function pushI32(out: number[], val: number): void {
  const b = new ArrayBuffer(4);
  new DataView(b).setInt32(0, val, true);
  out.push(...new Uint8Array(b));
}

function pushF64(out: number[], val: number): void {
  const b = new ArrayBuffer(8);
  new DataView(b).setFloat64(0, val, true);
  out.push(...new Uint8Array(b));
}

function pushZeros(out: number[], count: number): void {
  for (let i = 0; i < count; i += 1) out.push(0);
}

function pushLStr(out: number[], text: string): void {
  pushU32(out, text.length);
  for (let i = 0; i < text.length; i += 1) {
    out.push(text.charCodeAt(i) & 0xff);
  }
}

function pushTRef(out: number[], label: string, value: number, err = 0): void {
  const buf = new Uint8Array(68);
  const dv = new DataView(buf.buffer);
  dv.setFloat64(5, value, true);
  dv.setFloat64(13, err, true);
  out.push(...buf);
  pushLStr(out, label);
}

function pushAtom(out: number[], element: string, wyckoff: string, sof = 1): void {
  pushTRef(out, 'X', 0);
  pushTRef(out, 'Y', 0);
  pushTRef(out, 'Z', 0);
  pushZeros(out, 4);
  pushTRef(out, 'Biso', 0.5);
  pushTRef(out, 'Sof', sof);
  pushLStr(out, `${element}1`);
  pushLStr(out, element);
  pushZeros(out, 8);
  pushLStr(out, wyckoff);
  for (let i = 0; i < 6; i += 1) pushTRef(out, `B${i}`, 0);
}

interface SyntheticHpfOptions {
  withRefinement: boolean;
  powdllProlog?: boolean;
  withBibliography?: boolean;
  esdMode?: 'absent' | 'zero' | 'positive';
  scanCountMode?: 'primary' | 'secondary' | 'all';
}

function buildSyntheticHpf(optsInput: boolean | SyntheticHpfOptions): ArrayBuffer {
  const opts: SyntheticHpfOptions =
    typeof optsInput === 'boolean' ? { withRefinement: optsInput } : optsInput;
  const {
    withRefinement,
    powdllProlog = false,
    withBibliography = false,
    esdMode = 'absent',
    scanCountMode = 'primary',
  } = opts;
  const out: number[] = [];
  pushU32(out, 6);
  for (const s of ['SampleDoc', 'sample.hpf', 'HighScore Plus', '3.0.5']) {
    pushLStr(out, s);
  }
  out.push(0); // no BMP
  pushZeros(out, 187);
  pushU32(out, 1);
  pushLStr(out, 'Init');
  pushZeros(out, 2);
  pushLStr(out, 'Dataset_A');

  // 2 peaks for UniqueID=1
  pushZeros(out, 10);
  pushU32(out, 2);
  for (const pos of [26.64, 50.14]) {
    const pk = new Uint8Array(192);
    const dv = new DataView(pk.buffer);
    dv.setFloat64(14, pos, true);
    dv.setInt32(164, 1, true);
    out.push(...pk);
  }

  // Scan header 201B + 3 points
  const hdr = new Uint8Array(201);
  const hdv = new DataView(hdr.buffer);
  hdv.setFloat64(4, 1.5406, true);
  const countOffsets: Record<string, number[]> = {
    primary: [189],
    secondary: [153, 197],
    all: [149, 153, 189, 197],
  };
  for (const offset of countOffsets[scanCountMode]) {
    hdv.setInt32(offset, 3, true);
  }
  out.push(...hdr);

  for (const [xi, oi, ci, bi] of [
    [20.0, 100.0, 98.0, 10.0],
    [20.02, 250.0, 245.0, 10.0],
    [20.04, 120.0, 118.0, 10.0],
  ]) {
    pushI32(out, 1);
    pushF64(out, bi);
    pushF64(out, ci);
    pushF64(out, 1.0);
    pushF64(out, 0.0);
    const f3 = esdMode === 'absent' ? 0 : 1;
    const eVal = esdMode === 'positive' ? Math.sqrt(oi) : 0.0;
    out.push(1, 1, 1, f3, 1, 0);
    pushF64(out, oi);
    pushF64(out, xi);
    pushF64(out, eVal);
  }

  if (withRefinement) {
    if (powdllProlog) {
      pushZeros(out, 60);
      pushLStr(out, 'Administrator');
      pushU32(out, 2);
      pushLStr(out, 'File created with PowDLL. Nikos Kourkoumelis (nkourkou@cc.uoi.gr)');
      pushLStr(out, 'Bruker AXS Config Program');
      pushZeros(out, 16);
      pushLStr(out, 'Theta/Theta D5000');
      pushZeros(out, 24);
      pushLStr(out, 'Author');
      pushLStr(out, 'E:\\data\\sample.raw');
      pushZeros(out, 200);
      pushTRef(out, 'Zero Shift [°2Theta]', -0.12, 0.001);
      pushTRef(out, 'Specimen Displacement [mm]', 0.0);
    } else {
      pushZeros(out, 112);
      pushLStr(out, 'Author');
      pushLStr(out, 'source.asc');
      pushZeros(out, 182);
      pushTRef(out, 'Zero Shift', 0.01, 0.001);
      pushTRef(out, 'Specimen Displacement', 0.0);
    }

    const postSd = new Uint8Array(170);
    const pdv = new DataView(postSd.buffer);
    pdv.setFloat64(12, 4.2, true);
    pdv.setFloat64(20, 5.8, true);
    pdv.setFloat64(28, 3.1, true);
    pdv.setFloat64(36, 3.5, true);
    out.push(...postSd);
    pushTRef(out, 'Profile Fit Shape 3 Right', 0);

    const phHdr = new Uint8Array(36);
    new DataView(phHdr.buffer).setInt32(32, 1, true);
    out.push(...phHdr);

    pushTRef(out, 'SiO2 Scale Factor', 0.002, 0.0001);
    pushZeros(out, 4);
    for (const [k, v, e] of [
      ['a', 4.913, 0.001],
      ['b', 4.913, 0.001],
      ['c', 5.405, 0.002],
      ['alpha', 90.0, 0.0],
      ['beta', 90.0, 0.0],
      ['gamma', 120.0, 0.0],
    ] as const) {
      pushTRef(out, k, v, e);
    }

    const atomHdr = new Uint8Array(42);
    new DataView(atomHdr.buffer).setInt32(34, 2, true);
    out.push(...atomHdr);
    pushAtom(out, 'Si', '3a', 1.0);
    pushZeros(out, 30);
    pushAtom(out, 'O', '6c', 1.0);

    pushTRef(out, 'SiO2 Roughness', 0);
    const tail = new Uint8Array(49);
    new DataView(tail.buffer).setFloat64(41, 2.45, true);
    out.push(...tail);
    pushLStr(out, 'SiO2');
    pushZeros(out, 28);
    pushLStr(out, 'Silicon oxide');
    pushZeros(out, 8);
    pushLStr(out, 'Si3 O6');
    pushLStr(out, 'SiO2');
    if (withBibliography) {
      pushLStr(out, 'Phase diagram of the La-Se system');
      pushLStr(out, 'Author A., Author B.');
      pushLStr(out, '');
      pushLStr(out, 'Inorganic Materials');
      pushLStr(out, 'INOMAF');
      const uidBlk = new Uint8Array(89);
      const udv = new DataView(uidBlk.buffer);
      udv.setInt32(77, 1, true);
      udv.setInt32(85, 22000, true);
      out.push(...uidBlk);
    } else {
      const uidBlk = new Uint8Array(109);
      const udv = new DataView(uidBlk.buffer);
      udv.setInt32(97, 1, true);
      udv.setInt32(105, 15400, true);
      out.push(...uidBlk);
    }
  }

  return zlibSync(new Uint8Array(out)).buffer as ArrayBuffer;
}

describe('crystallography & models', () => {
  it('contains all 230 space groups', () => {
    expect(SPACE_GROUP_SYMBOLS_230).toHaveLength(230);
    expect(SPACE_GROUP_SYMBOLS_230[0]).toBe('P 1');
    expect(SPACE_GROUP_SYMBOLS_230[229]).toBe('I a -3 d');
  });

  it('formats large ESDs and axial space groups properly', () => {
    expect(formatValueCompact({ value: 330, error: 40 })).toBe('330(40)');
    expect(formatValueCompact({ value: 6.67, error: 0.96 })).toBe('7(1)');
    expect(formatSpaceGroupLatex('P 4 3 2')).toBe('$P432$');
    expect(formatSpaceGroupLatex('P 32 2 1')).toBe('$P3_{2}21$');
    expect(formatSpaceGroupLatex('I a -3')).toBe('$Ia\\bar{3}$');
  });

  it('computes Z and mole percentages consistently', () => {
    expect(inferFormulaUnitsZ({ La: 80, Se: 112, O: 8 })).toBe(8);
    const phases: Phase[] = [
      {
        phaseId: 'A',
        angles: [],
        prettyName: 'A',
        color: '#000',
        labelSource: 'formula',
        params: {
          RBragg: null,
          a: null,
          b: null,
          c: null,
          alpha: null,
          beta: null,
          gamma: null,
          Volume: null,
          Weight_Percentage: { value: 50, error: null },
          FormulaMass: { value: 100, error: null },
          SpaceGroup: 'P 1',
          inferredZ: 1,
        },
      },
      {
        phaseId: 'B',
        angles: [],
        prettyName: 'B',
        color: '#111',
        labelSource: 'formula',
        params: {
          RBragg: null,
          a: null,
          b: null,
          c: null,
          alpha: null,
          beta: null,
          gamma: null,
          Volume: null,
          Weight_Percentage: { value: 50, error: null },
          FormulaMass: { value: 100, error: null },
          SpaceGroup: 'P 1',
          inferredZ: 1,
        },
      },
    ];
    const moles = calculateMolePercentages(phases);
    expect(moles.get('A')?.value).toBeCloseTo(50, 6);
    expect(moles.get('B')?.value).toBeCloseTo(50, 6);
  });

  it('renders triclinic P1 with all 6 parameters', () => {    const lines = formatCellParametersLines({
      RBragg: null,
      a: { value: 4.11, error: 0.01 },
      b: { value: 4.12, error: 0.01 },
      c: { value: 7.19, error: 0.01 },
      alpha: { value: 90, error: 0.2 },
      beta: { value: 90, error: 0.3 },
      gamma: { value: 120, error: 0.1 },
      Volume: null,
      Weight_Percentage: null,
      FormulaMass: null,
      SpaceGroup: 'P 1',
    });
    expect(lines).toHaveLength(6);
  });
});

describe('HPF and TXT parsers', () => {
  it('parses original chemical formula strings and formats subscripts', () => {
    expect(empiricalFormula('Nd2.667 Se4')).toBe('Nd2Se3');
    expect(empiricalFormula('La80 Se112 O8')).toBe('La10Se14O');
    expect(empiricalFormula('Fe0.95 O1')).toBe('Fe0.95O');
    expect(formulaToMath('Nd2Se3')).toBe('Nd$_2$Se$_3$');
    expect(formulaToMath('Fe0.95O')).toBe('Fe$_{0.95}$O');
  });

  it('detects duplicate formulas and suggests formula with space group', () => {
    const base = { a: null, b: null, c: null, alpha: null, beta: null, gamma: null, Volume: null, Weight_Percentage: null, FormulaMass: null };
    const phases: Phase[] = [
      { phaseId: 'A', angles: [], prettyName: 'A', color: '#000', labelSource: 'formula', params: { ...base, RBragg: null, SpaceGroup: 'P 21/c', chemicalFormula: 'Nd2Se3' } },
      { phaseId: 'B', angles: [], prettyName: 'B', color: '#111', labelSource: 'formula', params: { ...base, RBragg: null, SpaceGroup: 'Pnma', chemicalFormula: 'Nd2Se3' } },
    ];
    expect(findDuplicateFormulas(phases).has('Nd2Se3')).toBe(true);
    expect(formulaLabelWithSpaceGroup(phases[0])).toBe('Nd$_2$Se$_3$ ($P2_{1}/c$)');
  });

  it('parses synthetic HPF with full refinement', () => {
    const buf = buildSyntheticHpf(true);
    const diff = parseDiffractogramBuffer(buf, 'sample.hpf');
    expect(diff.x).toEqual([20.0, 20.02, 20.04]);
    expect(diff.stats?.Rwp?.value).toBeCloseTo(5.8, 6);
    expect(diff.phases).toHaveLength(1);
    expect(diff.phases[0].phaseId).toBe('SiO2');
    expect(diff.phases[0].params?.chemicalFormula).toBe('SiO2');
    expect(diff.phases[0].labelSource).toBe('formula');
    expect(phaseDisplayLabel(diff.phases[0])).toBe('SiO$_2$');
    expect(diff.phases[0].angles).toEqual([26.64, 50.14]);
    expect(diff.phases[0].params?.SpaceGroup).toBe('P 32 2 1');
    expect(diff.phases[0].params?.inferredZ).toBe(3);
    expect(diff.phases[0].params?.FormulaMass?.value).toBeCloseTo(60.084, 2);
  });

  it('parses raw HPF scan without refinement', () => {
    const buf = buildSyntheticHpf(false);
    const diff = parseHpfBuffer(buf, 'raw.hpf');
    expect(diff.x).toHaveLength(3);
    expect(diff.phases).toHaveLength(0);
    expect(diff.stats).toBeNull();
  });

  it('parses raw HPF scan whose primary scan-count fields are zeroed', () => {
    const buf = buildSyntheticHpf({ withRefinement: false, scanCountMode: 'secondary' });
    const diff = parseHpfBuffer(buf, 'secondary_counts.hpf');
    expect(diff.x).toEqual([20.0, 20.02, 20.04]);
    expect(diff.iObs).toEqual([100.0, 250.0, 120.0]);
    expect(diff.phases).toHaveLength(0);
  });

  it('throws HpfFormatError on invalid bytes', () => {
    const bad = new TextEncoder().encode('invalid').buffer;
    expect(() => parseHpfBuffer(bad, 'bad.hpf')).toThrow(HpfFormatError);
  });

  it('parses PowDLL-like prolog and bibliography metadata in HPF', () => {
    const buf = buildSyntheticHpf({
      withRefinement: true,
      powdllProlog: true,
      withBibliography: true,
      esdMode: 'zero',
    });
    const diff = parseHpfBuffer(buf, 'powdll.hpf');
    expect(diff.stats?.Rwp?.value).toBeCloseTo(5.8, 6);
    expect(diff.phases).toHaveLength(1);
    expect(diff.phases[0].angles).toEqual([26.64, 50.14]);
    expect(diff.phases[0].params?.SpaceGroup).toBe('I -4 3 d');
    expect(diff.sigma).toBeNull();
  });

  it('preserves positive ESD array when f3 flag is set', () => {
    const buf = buildSyntheticHpf({
      withRefinement: false,
      esdMode: 'positive',
    });
    const diff = parseHpfBuffer(buf, 'with_esd.hpf');
    expect(diff.sigma).not.toBeNull();
    expect(diff.sigma).toHaveLength(3);
    expect(diff.sigma?.[0]).toBeCloseTo(10.0, 6);
  });

  it('parses HSP export txt with ObservedESD and Z normalization', () => {
    const txt = [
      '[GLOBAL_PARAMETERS]',
      'Rwp: 5.77 +- 0.10',
      '',
      '[PHASES]',
      'Title\tFormula\tSpaceGroup\tWeight_Percentage\tFormulaMass\ta\tb\tc\talpha\tbeta\tgamma\tVolume',
      'SiO2\tSi3.00 O6.00\tP 32 2 1\t100.0\t180.25\t4.913 +- 0.001\t4.913 +- 0.001\t5.405 +- 0.002\t90\t90\t120\t113.0',
      '',
      '[DATA_POINTS]',
      'Position\tObserved\tCalculated\tBackground\tObservedESD',
      '20.0\t100\t98\t10\t10.0',
      '20.02\t121\t120\t10\t11.0',
      '',
      '[PEAKS]',
      'Position\tAssignment',
      '26.64\tSiO2',
    ].join('\n');
    const buf = new TextEncoder().encode(txt).buffer;
    const diff = parseHspTxtBuffer(buf, 'sample_XRD_Export.txt');
    expect(diff.sigma).toEqual([10.0, 11.0]);
    expect(diff.phases[0].params?.inferredZ).toBe(3);
    expect(diff.phases[0].params?.chemicalFormula).toBe('SiO2');
    expect(phaseDisplayLabel(diff.phases[0])).toBe('SiO$_2$');
    expect(diff.phases[0].params?.FormulaMass?.value).toBeCloseTo(180.25 / 3, 5);
    expect(diff.diagnostics?.some((d) => d.code === 'TXT_PARSED')).toBe(true);
  });

  it('uses explicit prettyNames as custom label and keeps formula default', () => {
    const buf = buildSyntheticHpf(true);
    const diff = parseDiffractogramBuffer(buf, 'sample.hpf', { prettyNames: { SiO2: 'Quartz' } });
    expect(diff.phases[0].labelSource).toBe('custom');
    expect(phaseDisplayLabel(diff.phases[0])).toBe('Quartz');
    expect(diff.phases[0].params?.chemicalFormula).toBe('SiO2');
  });

  it('records diagnostics on HPF zero ESD and broken refinement block', () => {
    const zeroEsdBuf = buildSyntheticHpf({
      withRefinement: true,
      powdllProlog: true,
      withBibliography: true,
      esdMode: 'zero',
    });
    const okDiff = parseHpfBuffer(zeroEsdBuf, 'ok.hpf');
    expect(okDiff.diagnostics?.some((d) => d.code === 'HPF_ZERO_ESD')).toBe(true);
    expect(okDiff.diagnostics?.some((d) => d.code === 'HPF_PARSED')).toBe(true);

    // Сценарий повреждённого блока уточнения: есть Zero Shift и Specimen Displacement, но отсутствует Profile Fit Shape 3 Right
    const out: number[] = [];
    pushU32(out, 6);
    for (const s of ['Doc', 'broken.hpf', 'HighScore Plus', '3.0.5']) pushLStr(out, s);
    out.push(0);
    pushZeros(out, 187);
    pushU32(out, 1);
    pushLStr(out, 'Init');
    pushZeros(out, 2);
    pushLStr(out, 'BrokenDs');
    pushZeros(out, 10);
    pushU32(out, 0);
    const hdr = new Uint8Array(201);
    new DataView(hdr.buffer).setInt32(189, 1, true);
    out.push(...hdr);
    pushI32(out, 1);
    pushF64(out, 10);
    pushF64(out, 98);
    pushF64(out, 1);
    pushF64(out, 0);
    out.push(1, 1, 1, 0, 1, 0);
    pushF64(out, 100);
    pushF64(out, 20);
    pushF64(out, 0);
    pushZeros(out, 100);
    pushTRef(out, 'Zero Shift', 0);
    pushTRef(out, 'Specimen Displacement', 0);
    pushZeros(out, 170);
    const brokenBuf = zlibSync(new Uint8Array(out)).buffer as ArrayBuffer;

    const brokenDiff = parseHpfBuffer(brokenBuf, 'broken_ref.hpf');
    expect(brokenDiff.phases).toHaveLength(0);
    const failEntry = brokenDiff.diagnostics?.find((d) => d.code === 'HPF_REFINEMENT_FAILED');
    expect(failEntry?.level).toBe('warn');
    expect(failEntry?.message).toContain('Profile Fit Shape 3 Right');
  });

  it('records TXT_INCOMPLETE_ESD warning when ObservedESD has N/A', () => {
    const txt = [
      '[DATA_POINTS]',
      'Position\tObserved\tCalculated\tBackground\tObservedESD',
      '20.0\t100\t98\t10\t10.0',
      '20.02\t121\t120\t10\tN/A',
    ].join('\n');
    const diff = parseHspTxtBuffer(new TextEncoder().encode(txt).buffer, 'bad_esd.txt');
    expect(diff.sigma).toBeNull();
    const warn = diff.diagnostics?.find((d) => d.code === 'TXT_INCOMPLETE_ESD');
    expect(warn?.level).toBe('warn');
  });
});
