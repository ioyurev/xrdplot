import type {} from 'svg2pdf.js';
import { Diffractogram, PlotSettings, normalizePhaseLabels } from './models';

export interface ProjectSnapshotV1 {
  version: 1;
  settings: PlotSettings;
  diffractograms: Diffractogram[];
}

export function prepareCleanSvgClone(svgEl: SVGSVGElement): SVGSVGElement {
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const ignored = clone.querySelectorAll('[data-export-ignore="true"]');
  ignored.forEach((node) => node.remove());
  return clone;
}

export function exportSvgBlob(svgEl: SVGSVGElement): Blob {
  const clean = prepareCleanSvgClone(svgEl);
  const xml = new XMLSerializer().serializeToString(clean);
  return new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${xml}`], {
    type: 'image/svg+xml;charset=utf-8',
  });
}

export async function exportPngBlob(svgEl: SVGSVGElement, dpi: number): Promise<Blob> {
  const clean = prepareCleanSvgClone(svgEl);
  const width = Number(clean.getAttribute('width')) || 800;
  const height = Number(clean.getAttribute('height')) || 500;
  const scale = Math.max(1, dpi / 96);

  const svgBlob = exportSvgBlob(clean);
  const url = URL.createObjectURL(svgBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = (err) => reject(new Error(`Failed to load SVG into Image: ${String(err)}`));
      image.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('2D canvas context is not available');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, width, height);

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas.toBlob returned null'));
      }, 'image/png');
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

let cachedDejaVuFonts: { normal: string; italic: string } | null = null;

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(parts.join(''));
}

async function loadBuiltinDejaVuFonts(): Promise<{ normal: string; italic: string } | null> {
  if (cachedDejaVuFonts) return cachedDejaVuFonts;
  try {
    const [resNormal, resItalic] = await Promise.all([
      fetch('./fonts/DejaVuSans.ttf'),
      fetch('./fonts/DejaVuSans-Oblique.ttf'),
    ]);
    if (!resNormal.ok || !resItalic.ok) return null;
    const [bufNormal, bufItalic] = await Promise.all([
      resNormal.arrayBuffer(),
      resItalic.arrayBuffer(),
    ]);
    cachedDejaVuFonts = {
      normal: arrayBufferToBase64(bufNormal),
      italic: arrayBufferToBase64(bufItalic),
    };
    return cachedDejaVuFonts;
  } catch {
    return null;
  }
}

export async function exportPdfBlob(
  svgEl: SVGSVGElement,
  widthMm: number,
  customTtfBase64?: { fileName: string; fontName: string; base64: string } | null,
): Promise<Blob> {
  const clean = prepareCleanSvgClone(svgEl);
  const wPx = Number(clean.getAttribute('width')) || 800;
  const hPx = Number(clean.getAttribute('height')) || 500;
  const heightMm = widthMm * (hPx / wPx);

  const [{ jsPDF }] = await Promise.all([import('jspdf'), import('svg2pdf.js')]);
  const orientation = widthMm >= heightMm ? 'landscape' : 'portrait';
  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: [widthMm, heightMm],
  });

  if (customTtfBase64) {
    doc.addFileToVFS(customTtfBase64.fileName, customTtfBase64.base64);
    doc.addFont(customTtfBase64.fileName, customTtfBase64.fontName, 'normal');
    doc.setFont(customTtfBase64.fontName, 'normal');
    clean.style.fontFamily = customTtfBase64.fontName;
    clean.setAttribute('font-family', customTtfBase64.fontName);
  } else {
    const builtin = await loadBuiltinDejaVuFonts();
    if (builtin) {
      doc.addFileToVFS('DejaVuSans.ttf', builtin.normal);
      doc.addFont('DejaVuSans.ttf', 'DejaVu Sans', 'normal');
      doc.addFileToVFS('DejaVuSans-Oblique.ttf', builtin.italic);
      doc.addFont('DejaVuSans-Oblique.ttf', 'DejaVu Sans', 'italic');
      doc.setFont('DejaVu Sans', 'normal');
      clean.style.fontFamily = 'DejaVu Sans';
      clean.setAttribute('font-family', 'DejaVu Sans');
    }
  }

  await doc.svg(clean, { x: 0, y: 0, width: widthMm, height: heightMm });
  return doc.output('blob');
}

function pyStr(val: string): string {
  return JSON.stringify(val);
}

export function generatePythonScript(
  diffractograms: Diffractogram[],
  settings: PlotSettings,
): string {
  const lines: string[] = [
    'import matplotlib.pyplot as plt',
    'import xrdplot',
    '',
    'diffractograms = []',
  ];

  diffractograms.forEach((diff, idx) => {
    const varName = `diff_${idx + 1}`;
    const prettyEntries = diff.phases
      .filter((ph) => ph.labelSource === 'custom' && ph.prettyName)
      .map((ph) => `        ${pyStr(ph.phaseId)}: ${pyStr(ph.prettyName)},`);
    const isHpf =
      diff.sourceFileName.toLowerCase().endsWith('.hpf') ||
      diff.sourceFileName.toLowerCase().endsWith('.bak');
    const parserFn = isHpf ? 'xrdplot.parse_hpf' : 'xrdplot.parse_hsp_export';

    lines.push(`${varName} = ${parserFn}(`);
    lines.push(`    ${pyStr(diff.sourceFileName)},`);
    if (prettyEntries.length > 0) {
      lines.push('    pretty_names={');
      lines.push(...prettyEntries);
      lines.push('    },');
    }
    lines.push(`    title=${pyStr(diff.title)},`);
    lines.push(')');

    if (diff.inset) {
      const ins = diff.inset;
      lines.push(`${varName}.inset = xrdplot.InsetSettings(`);
      lines.push(`    xlim=(${ins.xlim[0]}, ${ins.xlim[1]}),`);
      lines.push(
        `    bounds=(${ins.bounds[0]}, ${ins.bounds[1]}, ${ins.bounds[2]}, ${ins.bounds[3]}),`,
      );
      lines.push(`    show_diff=${ins.showDiff ? 'True' : 'False'},`);
      lines.push(`    show_bragg=${ins.showBragg ? 'True' : 'False'},`);
      lines.push(')');
    }
    if (diff.legendFontSize !== null) {
      lines.push(`${varName}.legend_fontsize = ${diff.legendFontSize}`);
    }
    lines.push(`diffractograms.append(${varName})`, '');
  });

  const widthIn = Number((settings.figureWidthMm / 25.4).toFixed(2));
  const panelHeightIn = Number((settings.panelHeightMm / 25.4).toFixed(2));
  const yscaleExpr =
    settings.yScaleMode === 'div1000'
      ? 'lambda y: y / 1000'
      : settings.yScaleMode === 'sqrt'
        ? 'lambda y: y ** 0.5'
        : settings.yScaleMode === 'log10'
          ? 'lambda y: __import__("numpy").log10(__import__("numpy").maximum(y, 1e-6))'
          : 'None';

  const rwpPy = settings.showRwp === 'none' ? 'False' : pyStr(settings.showRwp);

  lines.push('fig = xrdplot.build_figure(');
  lines.push('    diffractograms=diffractograms,');
  lines.push('    settings=xrdplot.Settings(');
  lines.push(`        subtract_bkg=${settings.subtractBkg ? 'True' : 'False'},`);
  lines.push(`        normalize=${settings.normalize ? 'True' : 'False'},`);
  lines.push(`        show_diff=${settings.showDiff ? 'True' : 'False'},`);
  lines.push(`        show_bragg=${settings.showBragg ? 'True' : 'False'},`);
  lines.push(`        show_sigma_band=${settings.showSigmaBand ? 'True' : 'False'},`);
  lines.push(`        sigma_band_multiplier=${settings.sigmaBandMultiplier},`);
  lines.push(`        show_weight=${settings.showWeight ? 'True' : 'False'},`);
  lines.push(`        show_mole_percentage=${settings.showMolePercentage ? 'True' : 'False'},`);
  lines.push(`        show_rb=${settings.showRb ? 'True' : 'False'},`);
  lines.push(`        show_rwp=${rwpPy},`);
  lines.push(`        phase_ordering=${pyStr(settings.phaseOrdering)},`);
  lines.push('        legend_no_overlap=False,');
  lines.push(`        legend_alignment=${pyStr(settings.legendAlignment)},`);
  lines.push(`        legend_loc=${pyStr(settings.legendLoc)},`);
  lines.push(`        xlim=(${settings.xlim[0]}, ${settings.xlim[1]}),`);
  lines.push(`        ncols=${settings.ncols},`);
  lines.push(`        panel_size=(${widthIn / Math.max(1, settings.ncols)}, ${panelHeightIn}),`);
  lines.push(`        dpi=${settings.dpi},`);
  lines.push(`        yscale=${yscaleExpr},`);
  lines.push(`        xlabel=${pyStr(settings.xlabel)},`);
  lines.push(`        ylabel=${pyStr(settings.ylabel)},`);
  lines.push(`        marker_size=${settings.markerSize},`);
  lines.push(`        calc_linewidth=${settings.calcLineWidth},`);
  lines.push(`        panel_label_position=${pyStr(settings.panelLabelPosition)},`);
  lines.push('    ),');
  lines.push(')', '', 'plt.show()', '');

  return lines.join('\n');
}

export function serializeProjectJson(
  diffractograms: Diffractogram[],
  settings: PlotSettings,
): string {
  const payload: ProjectSnapshotV1 = {
    version: 1,
    settings,
    diffractograms,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseProjectJson(raw: string): ProjectSnapshotV1 {
  const parsed = JSON.parse(raw) as Partial<ProjectSnapshotV1>;
  if (
    !parsed ||
    parsed.version !== 1 ||
    !parsed.settings ||
    !Array.isArray(parsed.diffractograms)
  ) {
    throw new Error('Invalid xrdplot project JSON snapshot');
  }
  return {
    ...parsed,
    diffractograms: (parsed.diffractograms as Diffractogram[]).map(normalizePhaseLabels),
  } as ProjectSnapshotV1;
}

export function triggerDownload(blobOrText: Blob | string, fileName: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = typeof blobOrText === 'string' ? new Blob([blobOrText], { type: mime }) : blobOrText;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
