import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import {
  calculateMolePercentages,
  formatCellParametersLines,
  formatSpaceGroupLatex,
} from './crystallography';
import { buildGlobalPhaseOrder, sortPhasesForPanel } from './layout';
import { parseRichTextRuns } from './mathText';
import {
  Diffractogram,
  PlotSettings,
  RefinementStats,
  formatSigFigs,
  formatValueCompact,
  formatValuePlusMinus,
} from './models';

export interface TableRowData {
  figCell: string;
  phaseCell: string;
  weightCell: string;
  moleCell: string;
  spaceGroupCell: string;
  cellParamLines: string[];
  statsCell: string;
}

function formatStatsSummary(stats: RefinementStats | null): string {
  if (!stats) return '';
  const vals: string[] = [];
  for (const item of [stats.Rwp, stats.Rp, stats.GOF]) {
    if (item !== null) {
      vals.push(formatSigFigs(item, 2));
    }
  }
  return vals.join(', ');
}

export function getTableHeaders(settings: PlotSettings): string[] {
  const isRu = settings.locale === 'ru';
  const slash = settings.unitSeparator === 'slash';
  const headers = [
    isRu ? 'Рис. №' : 'Fig. no',
    isRu ? 'Фаза' : 'Phase',
    isRu
      ? slash
        ? 'w / мас. %'
        : 'Содержание, мас. %'
      : slash
        ? 'w / wt. %'
        : 'Contents, weight %',
  ];
  if (settings.showMolePercentage) {
    headers.push(
      isRu
        ? slash
          ? 'x / мол. %'
          : 'Содержание, мол. %'
        : slash
          ? 'x / mol. %'
          : 'Contents, mol %',
    );
  }
  headers.push(
    isRu ? 'Пространственная группа' : 'Space Group',
    isRu ? 'Параметры ячейки' : 'Unit cell parameters',
    'Rwp, Rp, χ²',
  );
  return headers;
}

export function buildTableRows(
  diffractograms: Diffractogram[],
  settings: PlotSettings,
): TableRowData[] {
  const globalOrder = buildGlobalPhaseOrder(diffractograms);
  const rows: TableRowData[] = [];
  const figWord = settings.locale === 'ru' ? 'Рис.' : 'Fig.';

  diffractograms.forEach((diff, i) => {
    const sortedPhases = sortPhasesForPanel(diff.phases, settings.phaseOrdering, globalOrder);
    if (sortedPhases.length === 0) return;
    const letter = settings.panelLetters[i] ?? `${i + 1}`;
    const figNo = `${figWord} ${settings.tableFigPrefix}${letter}`;
    const statsStr = formatStatsSummary(diff.stats);
    const moleMap = settings.showMolePercentage
      ? calculateMolePercentages(sortedPhases)
      : new Map();
    const singlePhase = sortedPhases.length === 1;

    sortedPhases.forEach((phase, idx) => {
      const p = phase.params;
      const weightCell = singlePhase
        ? '100'
        : p?.Weight_Percentage
          ? formatValueCompact(p.Weight_Percentage)
          : '';
      const moleVal = moleMap.get(phase.phaseId);
      const moleCell = moleVal ? formatValueCompact(moleVal) : '';
      rows.push({
        figCell: idx === 0 ? figNo : '',
        phaseCell: phase.prettyName || phase.phaseId,
        weightCell,
        moleCell,
        spaceGroupCell: formatSpaceGroupLatex(p?.SpaceGroup),
        cellParamLines: formatCellParametersLines(p),
        statsCell: idx === 0 ? statsStr : '',
      });
    });
  });

  return rows;
}

export function buildParameterTableMarkdown(
  diffractograms: Diffractogram[],
  settings: PlotSettings,
): string {
  const headers = getTableHeaders(settings);
  const rows = buildTableRows(diffractograms, settings);
  const lines = [
    `| ${headers.join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
  ];
  for (const r of rows) {
    const cells = [r.figCell, r.phaseCell, r.weightCell];
    if (settings.showMolePercentage) cells.push(r.moleCell);
    cells.push(r.spaceGroupCell, r.cellParamLines.join('<br>'), r.statsCell);
    lines.push(`| ${cells.join(' | ')} |`);
  }
  return lines.join('\n');
}

export function buildMarkdownReport(
  diffractograms: Diffractogram[],
  settings: PlotSettings,
): string {
  const isRu = settings.locale === 'ru';
  const globalOrder = buildGlobalPhaseOrder(diffractograms);
  const sections: string[] = [];

  for (const diff of diffractograms) {
    const lines: string[] = [`## ${diff.title || 'Diffractogram'}`, ''];
    if (diff.stats) {
      lines.push(isRu ? '**Статистика уточнения**' : '**Refinement statistics**', '');
      for (const [nm, val] of [
        ['Rexp', diff.stats.Rexp],
        ['Rp', diff.stats.Rp],
        ['Rwp', diff.stats.Rwp],
        ['GOF', diff.stats.GOF],
      ] as const) {
        lines.push(`- ${nm} = ${val ? formatValuePlusMinus(val) : '—'}`);
      }
      lines.push('');
    }
    const sorted = sortPhasesForPanel(diff.phases, settings.phaseOrdering, globalOrder);
    if (sorted.length > 0) {
      const moleMap = settings.showMolePercentage
        ? calculateMolePercentages(sorted)
        : new Map();
      lines.push(isRu ? '**Фазы**' : '**Phases**', '');
      for (const ph of sorted) {
        const plain = (ph.prettyName || ph.phaseId).replace(/[$_^\\{}]/g, '');
        const p = ph.params;
        const parts: string[] = [];
        if (p?.Weight_Percentage && settings.showWeight) {
          const wStr = formatValueCompact(p.Weight_Percentage);
          const mVal = moleMap.get(ph.phaseId);
          if (mVal) {
            parts.push(`${wStr} ${isRu ? 'мас.%' : 'wt.%'}`);
            parts.push(`${formatValueCompact(mVal)} ${isRu ? 'мол.%' : 'mol.%'}`);
          } else {
            parts.push(`${wStr}%`);
          }
        }
        const suffix = parts.length > 0 ? ` — ${parts.join(', ')}` : '';
        lines.push(`### ${plain}${suffix}`);
        if (p) {
          if (p.RBragg) lines.push(`- RB = ${formatSigFigs(p.RBragg, 2)}%`);
          if (p.SpaceGroup) lines.push(`- SpaceGroup = ${p.SpaceGroup}`);
          if (p.a) lines.push(`- a = ${formatValuePlusMinus(p.a)} Å`);
          if (p.b) lines.push(`- b = ${formatValuePlusMinus(p.b)} Å`);
          if (p.c) lines.push(`- c = ${formatValuePlusMinus(p.c)} Å`);
          if (p.Volume) lines.push(`- V = ${formatValuePlusMinus(p.Volume)} Å³`);
        }
        lines.push('');
      }
    }
    sections.push(lines.join('\n'));
  }

  sections.push(buildParameterTableMarkdown(diffractograms, settings));
  return `${sections.join('\n\n')}\n`;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function richTextToHtml(input: string): string {
  const runs = parseRichTextRuns(input);
  return runs
    .map((r) => {
      let chunk = escapeHtml(r.text);
      if (r.italic) chunk = `<i>${chunk}</i>`;
      if (r.script === 'sub') chunk = `<sub>${chunk}</sub>`;
      if (r.script === 'sup') chunk = `<sup>${chunk}</sup>`;
      return chunk;
    })
    .join('');
}

export function buildParameterTableHtml(
  diffractograms: Diffractogram[],
  settings: PlotSettings,
): string {
  const headers = getTableHeaders(settings);
  const rows = buildTableRows(diffractograms, settings);
  const borderCss = 'border: 1px solid #333; padding: 4px 8px; vertical-align: top;';
  const ths = headers.map((h) => `<th style="${borderCss} text-align:left;">${escapeHtml(h)}</th>`).join('');
  const trs = rows
    .map((r) => {
      const cells = [
        escapeHtml(r.figCell),
        richTextToHtml(r.phaseCell),
        escapeHtml(r.weightCell),
      ];
      if (settings.showMolePercentage) cells.push(escapeHtml(r.moleCell));
      cells.push(
        richTextToHtml(r.spaceGroupCell),
        r.cellParamLines.map((ln) => richTextToHtml(ln)).join('<br>'),
        escapeHtml(r.statsCell),
      );
      return `<tr>${cells.map((c) => `<td style="${borderCss}">${c}</td>`).join('')}</tr>`;
    })
    .join('');
  return `<table style="border-collapse: collapse; font-family: sans-serif; font-size: 10pt;"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`;
}

function richTextToDocxRuns(input: string, bold = false): TextRun[] {
  const runs = parseRichTextRuns(input);
  if (runs.length === 0) {
    return [new TextRun({ text: '', bold })];
  }
  return runs.map(
    (r) =>
      new TextRun({
        text: r.text,
        bold,
        italics: r.italic,
        subScript: r.script === 'sub',
        superScript: r.script === 'sup',
      }),
  );
}

function linesToDocxParagraph(lines: string[]): Paragraph {
  const runs: TextRun[] = [];
  lines.forEach((line, idx) => {
    if (idx > 0) {
      runs.push(new TextRun({ text: '', break: 1 }));
    }
    runs.push(...richTextToDocxRuns(line));
  });
  if (runs.length === 0) {
    runs.push(new TextRun({ text: '' }));
  }
  return new Paragraph({ children: runs });
}

export async function buildParameterTableDocxBlob(
  diffractograms: Diffractogram[],
  settings: PlotSettings,
): Promise<Blob> {
  const headers = getTableHeaders(settings);
  const rows = buildTableRows(diffractograms, settings);
  const borderSpec = { style: BorderStyle.SINGLE, size: 4, color: '000000' };

  const headerRow = new TableRow({
    tableHeader: true,
    children: headers.map(
      (h) =>
        new TableCell({
          width: { size: 0, type: WidthType.AUTO },
          children: [new Paragraph({ children: richTextToDocxRuns(h, false) })],
        }),
    ),
  });

  const dataRows = rows.map((r) => {
    const cellParas: Paragraph[] = [
      new Paragraph({ text: r.figCell }),
      new Paragraph({ children: richTextToDocxRuns(r.phaseCell) }),
      new Paragraph({ text: r.weightCell }),
    ];
    if (settings.showMolePercentage) {
      cellParas.push(new Paragraph({ text: r.moleCell }));
    }
    cellParas.push(
      new Paragraph({ children: richTextToDocxRuns(r.spaceGroupCell) }),
      linesToDocxParagraph(r.cellParamLines),
      new Paragraph({ text: r.statsCell }),
    );
    return new TableRow({
      children: cellParas.map(
        (para) =>
          new TableCell({
            width: { size: 0, type: WidthType.AUTO },
            children: [para],
          }),
      ),
    });
  });

  const table = new Table({
    width: { size: 0, type: WidthType.AUTO },
    alignment: AlignmentType.CENTER,
    borders: {
      top: borderSpec,
      bottom: borderSpec,
      left: borderSpec,
      right: borderSpec,
      insideHorizontal: borderSpec,
      insideVertical: borderSpec,
    },
    rows: [headerRow, ...dataRows],
  });

  const doc = new Document({
    sections: [{ children: [table] }],
  });
  return Packer.toBlob(doc);
}
