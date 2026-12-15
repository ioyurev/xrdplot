import React, { useMemo, useRef, useState } from 'react';
import {
  DiagnosticLogEntry,
  DiagnosticLogModal,
} from './components/DiagnosticLogModal';
import { HelpModal } from './components/HelpModal';
import { XrdFigureSvg } from './components/XrdFigureSvg';
import { detectUnsymmetrizedP1Warning } from './core/crystallography';
import {
  exportPdfBlob,
  exportPngBlob,
  exportSvgBlob,
  generatePythonScript,
  parseProjectJson,
  serializeProjectJson,
  triggerDownload,
} from './core/figureExport';
import { parseRichTextRuns } from './core/mathText';
import {
  Diffractogram,
  InsetSettings,
  JOURNAL_WIDTH_PRESETS,
  LayoutMode,
  LegendAlignment,
  PanelLabelPosition,
  PhaseOrderingMode,
  PlotSettings,
  RwpPlacement,
  UiLocale,
  UnitSeparatorStyle,
  XAxisScope,
  YScaleMode,
  assignPhaseColors,
  createDefaultPlotSettings,
  defaultAxisLabels,
} from './core/models';
import {
  buildMarkdownReport,
  buildParameterTableDocxBlob,
  buildParameterTableHtml,
  buildTableRows,
  getTableHeaders,
} from './core/tableExport';
import { parseDiffractogramBuffer } from './core/txtParser';

type SidebarTab = 'files' | 'panel' | 'layout' | 'styles';

function RichHtmlSpan({ text }: { text: string }) {
  const runs = parseRichTextRuns(text);
  return (
    <>
      {runs.map((r, i) => {
        let content: React.ReactNode = r.text;
        if (r.italic) content = <em>{content}</em>;
        if (r.script === 'sub') content = <sub key={i}>{content}</sub>;
        else if (r.script === 'sup') content = <sup key={i}>{content}</sup>;
        else content = <React.Fragment key={i}>{content}</React.Fragment>;
        return content;
      })}
    </>
  );
}

export const App: React.FC = () => {
  const [settings, setSettings] = useState<PlotSettings>(() => createDefaultPlotSettings('ru'));
  const [diffractograms, setDiffractograms] = useState<Diffractogram[]>([]);
  const [selectedPanelIdx, setSelectedPanelIdx] = useState<number>(0);
  const [activeTab, setActiveTab] = useState<SidebarTab>('files');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [panelLabelsManual, setPanelLabelsManual] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [diagnosticLog, setDiagnosticLog] = useState<DiagnosticLogEntry[]>([]);
  const [pdfFont, setPdfFont] = useState<{
    fileName: string;
    fontName: string;
    base64: string;
  } | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const ttfInputRef = useRef<HTMLInputElement | null>(null);

  const isRu = settings.locale === 'ru';
  const safeSelectedIdx = Math.min(selectedPanelIdx, Math.max(0, diffractograms.length - 1));
  const selectedDiff = diffractograms[safeSelectedIdx] ?? null;

  const updateSettings = (patch: Partial<PlotSettings>): void => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleLocaleSwitch = (nextLocale: UiLocale): void => {
    const nextSep: UnitSeparatorStyle = nextLocale === 'ru' ? 'comma' : 'slash';
    const labels = defaultAxisLabels(
      nextLocale,
      nextSep,
      settings.yScaleMode,
      settings.normalize,
    );
    updateSettings({
      locale: nextLocale,
      unitSeparator: nextSep,
      xlabel: labels.xlabel,
      ylabel: labels.ylabel,
    });
  };

  const handleUnitSepSwitch = (nextSep: UnitSeparatorStyle): void => {
    const labels = defaultAxisLabels(
      settings.locale,
      nextSep,
      settings.yScaleMode,
      settings.normalize,
    );
    updateSettings({
      unitSeparator: nextSep,
      xlabel: labels.xlabel,
      ylabel: labels.ylabel,
    });
  };

  const handleFiles = async (fileList: FileList | null): Promise<void> => {
    if (!fileList || fileList.length === 0) return;
    setErrorMessage('');
    const loaded: Diffractogram[] = [];
    const newLogEntries: DiagnosticLogEntry[] = [];
    let restoredSnapshot = false;

    const pushLog = (
      fileName: string,
      level: DiagnosticLogEntry['level'],
      code: string,
      message: string,
    ): void => {
      newLogEntries.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        timestamp: new Date().toISOString(),
        fileName,
        level,
        code,
        message,
      });
    };

    for (const file of Array.from(fileList)) {
      try {
        if (file.name.toLowerCase().endsWith('.json')) {
          const text = await file.text();
          const snap = parseProjectJson(text);
          setSettings(snap.settings);
          setDiffractograms(snap.diffractograms);
          setSelectedPanelIdx(0);
          setStatusMessage(
            isRu ? `Загружен проект: ${file.name}` : `Loaded project: ${file.name}`,
          );
          pushLog(
            file.name,
            'info',
            'PROJECT_LOADED',
            `Restored snapshot with ${snap.diffractograms.length} panel(s)`,
          );
          restoredSnapshot = true;
          break;
        }
        const buf = await file.arrayBuffer();
        const parsed = parseDiffractogramBuffer(buf, file.name, {
          id: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        });
        if (parsed.diagnostics && parsed.diagnostics.length > 0) {
          for (const dEntry of parsed.diagnostics) {
            pushLog(file.name, dEntry.level, dEntry.code, dEntry.message);
          }
        } else {
          pushLog(
            file.name,
            'info',
            'FILE_LOADED',
            `Loaded ${parsed.x.length} points, ${parsed.phases.length} phase(s)`,
          );
        }
        loaded.push(parsed);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setErrorMessage(`${file.name}: ${msg}`);
        pushLog(file.name, 'error', 'FILE_LOAD_ERROR', `${msg} (size=${file.size} B)`);
      }
    }

    if (newLogEntries.length > 0) {
      setDiagnosticLog((prev) => [...prev, ...newLogEntries]);
    }

    if (!restoredSnapshot && loaded.length > 0) {
      const nextCount = diffractograms.length + loaded.length;
      setDiffractograms((prev) => {
        const merged = [...prev, ...loaded];
        assignPhaseColors(merged);
        return merged;
      });
      const patch: Partial<PlotSettings> = {};
      if (!panelLabelsManual) {
        patch.showPanelLabels = nextCount > 1 && settings.layoutMode !== 'single';
      }
      if (diffractograms.length === 0) {
        const xs = loaded.flatMap((d) => (d.x.length > 0 ? [d.x[0], d.x[d.x.length - 1]] : []));
        if (xs.length >= 2) {
          patch.xlim = [Math.floor(Math.min(...xs)), Math.ceil(Math.max(...xs))];
        }
      }
      if (Object.keys(patch).length > 0) {
        updateSettings(patch);
      }
      const warnCount = newLogEntries.filter((e) => e.level === 'warn').length;
      const baseMsg = isRu
        ? `Загружено файлов: ${loaded.length}`
        : `Loaded files: ${loaded.length}`;
      const warnSuffix =
        warnCount > 0
          ? isRu
            ? ` (предупреждений в логе: ${warnCount})`
            : ` (log warnings: ${warnCount})`
          : '';
      setStatusMessage(`${baseMsg}${warnSuffix}`);
    }
  };

  const handleTtfFontUpload = async (fileList: FileList | null): Promise<void> => {
    const file = fileList?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    const base64 = btoa(binary);
    const fontName = file.name.replace(/\.ttf$/i, '') || 'CustomUnicodeFont';
    setPdfFont({ fileName: file.name, fontName, base64 });
    updateSettings({ fontFamily: `${fontName}, sans-serif` });
    setStatusMessage(
      isRu ? `TTF-шрифт для PDF подключён: ${file.name}` : `PDF TTF font loaded: ${file.name}`,
    );
  };

  const updatePanel = (idx: number, updater: (d: Diffractogram) => Diffractogram): void => {
    setDiffractograms((prev) => prev.map((d, i) => (i === idx ? updater(d) : d)));
  };

  const movePanel = (idx: number, dir: -1 | 1): void => {
    const target = idx + dir;
    if (target < 0 || target >= diffractograms.length) return;
    setDiffractograms((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
    setSelectedPanelIdx(target);
  };

  const removePanel = (idx: number): void => {
    const nextCount = Math.max(0, diffractograms.length - 1);
    setDiffractograms((prev) => prev.filter((_, i) => i !== idx));
    setSelectedPanelIdx((prev) => Math.max(0, prev > idx ? prev - 1 : prev));
    if (!panelLabelsManual) {
      updateSettings({
        showPanelLabels: nextCount > 1 && settings.layoutMode !== 'single',
      });
    }
  };

  const handleResetAll = (): void => {
    setDiffractograms([]);
    setSettings(createDefaultPlotSettings(settings.locale));
    setSelectedPanelIdx(0);
    setPanelLabelsManual(false);
    setDiagnosticLog([]);
    setPdfFont(null);
    setStatusMessage('');
    setErrorMessage('');
  };

  const handleExportSvg = (): void => {
    if (!svgRef.current) return;
    triggerDownload(exportSvgBlob(svgRef.current), 'xrd_figure.svg');
  };

  const handleExportPng = async (): Promise<void> => {
    if (!svgRef.current) return;
    const blob = await exportPngBlob(svgRef.current, settings.dpi);
    triggerDownload(blob, `xrd_figure_${settings.dpi}dpi.png`);
  };

  const handleExportPdf = async (): Promise<void> => {
    if (!svgRef.current) return;
    try {
      const blob = await exportPdfBlob(svgRef.current, settings.figureWidthMm, pdfFont);
      triggerDownload(blob, 'xrd_figure.pdf');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
    }
  };

  const handleExportDocx = async (): Promise<void> => {
    const blob = await buildParameterTableDocxBlob(diffractograms, settings);
    triggerDownload(blob, 'xrdplot_parameters.docx');
  };

  const handleCopyTableHtml = async (): Promise<void> => {
    const html = buildParameterTableHtml(diffractograms, settings);
    const md = buildMarkdownReport(diffractograms, settings);
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/html': new Blob([html], { type: 'text/html' }),
            'text/plain': new Blob([md], { type: 'text/plain' }),
          }),
        ]);
      } else {
        await navigator.clipboard.writeText(md);
      }
      setStatusMessage(
        isRu ? 'Таблица скопирована (HTML для Word + Markdown)' : 'Table copied (Word HTML + Markdown)',
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCopyDiagnosticLog = async (text: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setStatusMessage(
        isRu ? 'Диагностический лог скопирован в буфер обмена' : 'Diagnostic log copied to clipboard',
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDownloadDiagnosticLog = (text: string): void => {
    triggerDownload(text, 'xrdplot_diagnostic_log.txt');
  };

  const warnErrorCount = useMemo(
    () => diagnosticLog.filter((e) => e.level !== 'info').length,
    [diagnosticLog],
  );

  const tableHeaders = useMemo(() => getTableHeaders(settings), [settings]);
  const tableRows = useMemo(
    () => buildTableRows(diffractograms, settings),
    [diffractograms, settings],
  );

  return (
    <div
      className={`app-shell ${isDraggingFile ? 'drag-active' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={() => setIsDraggingFile(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingFile(false);
        void handleFiles(e.dataTransfer.files);
      }}
    >
      <header className="topbar">
        <div className="brand">
          <strong>xrdplot</strong>
          <span className="badge">HPF / Rietveld Studio</span>
        </div>
        <div className="toolbar-actions">
          <button type="button" className="btn primary" onClick={() => fileInputRef.current?.click()}>
            {isRu ? '+ Загрузить .HPF / .TXT' : '+ Load .HPF / .TXT'}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".hpf,.HPF,.bak,.BAK,.txt,.json"
            hidden
            onChange={(e) => {
              void handleFiles(e.target.files);
              e.target.value = '';
            }}
          />

          <div className="btn-group">
            <button
              type="button"
              className={`btn ${settings.locale === 'ru' ? 'active' : ''}`}
              onClick={() => handleLocaleSwitch('ru')}
            >
              RU
            </button>
            <button
              type="button"
              className={`btn ${settings.locale === 'en' ? 'active' : ''}`}
              onClick={() => handleLocaleSwitch('en')}
            >
              EN
            </button>
          </div>

          <button type="button" className="btn" disabled={diffractograms.length === 0} onClick={handleExportSvg}>
            SVG
          </button>
          <button
            type="button"
            className="btn"
            disabled={diffractograms.length === 0}
            onClick={() => void handleExportPng()}
          >
            PNG ({settings.dpi} dpi)
          </button>
          <button
            type="button"
            className="btn"
            disabled={diffractograms.length === 0}
            onClick={() => void handleExportPdf()}
          >
            PDF
          </button>
          <button
            type="button"
            className="btn"
            disabled={diffractograms.length === 0}
            onClick={() => triggerDownload(buildMarkdownReport(diffractograms, settings), 'xrdplot_report.md')}
          >
            Report .MD
          </button>
          <button
            type="button"
            className="btn"
            disabled={diffractograms.length === 0}
            onClick={() => void handleExportDocx()}
          >
            Table .DOCX
          </button>
          <button
            type="button"
            className="btn"
            disabled={diffractograms.length === 0}
            onClick={() =>
              triggerDownload(generatePythonScript(diffractograms, settings), 'plot_xrd.py')
            }
          >
            Script .PY
          </button>
          <button
            type="button"
            className="btn"
            disabled={diffractograms.length === 0}
            onClick={() =>
              triggerDownload(serializeProjectJson(diffractograms, settings), 'xrdplot_project.json', 'application/json')
            }
          >
            JSON
          </button>
          <button
            type="button"
            className={`btn ${warnErrorCount > 0 ? 'warn-btn' : ''}`}
            onClick={() => setLogOpen(true)}
          >
            {isRu ? 'Лог' : 'Log'}
            {warnErrorCount > 0 ? ` (${warnErrorCount})` : ''}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => setHelpOpen(true)}
          >
            {isRu ? '? Справка' : '? Help'}
          </button>
          <button
            type="button"
            className="btn danger"
            onClick={handleResetAll}
          >
            {isRu ? 'Сбросить всё' : 'Reset all'}
          </button>
        </div>
      </header>

      {(statusMessage || errorMessage) && (
        <div className={`status-banner ${errorMessage ? 'error' : 'info'}`}>
          <span>{errorMessage || statusMessage}</span>
          <div className="status-banner-actions">
            {diagnosticLog.length > 0 && (
              <button
                type="button"
                className="link-btn"
                onClick={() => setLogOpen(true)}
              >
                {isRu ? 'Открыть лог' : 'Open log'}
              </button>
            )}
            <button
              type="button"
              className="close-btn"
              onClick={() => {
                setStatusMessage('');
                setErrorMessage('');
              }}
            >
              ×
            </button>
          </div>
        </div>
      )}

      <div className="workspace">
        <aside className="sidebar">
          <div className="tabs">
            {([
              ['files', isRu ? 'Файлы' : 'Files'],
              ['panel', isRu ? 'Панель' : 'Panel'],
              ['layout', isRu ? 'Макет' : 'Layout'],
              ['styles', isRu ? 'Стили' : 'Styles'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`tab-btn ${activeTab === id ? 'active' : ''}`}
                onClick={() => setActiveTab(id)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="sidebar-body">
            {activeTab === 'files' && (
              <div className="panel-list">
                <p className="hint">
                  {isRu
                    ? 'Перетащите .HPF (HighScore Plus), *_XRD_Export.txt или .json проекта в окно.'
                    : 'Drop .HPF (HighScore Plus), *_XRD_Export.txt, or project .json files.'}
                </p>
                {diffractograms.map((d, idx) => (
                  <div
                    key={d.id}
                    className={`file-card ${idx === safeSelectedIdx ? 'selected' : ''}`}
                    onClick={() => setSelectedPanelIdx(idx)}
                  >
                    <div className="file-card-head">
                      <strong>
                        ({settings.panelLetters[idx] ?? idx + 1}) {d.title}
                      </strong>
                      <div className="mini-actions">
                        <button type="button" onClick={(e) => { e.stopPropagation(); movePanel(idx, -1); }}>
                          ↑
                        </button>
                        <button type="button" onClick={(e) => { e.stopPropagation(); movePanel(idx, 1); }}>
                          ↓
                        </button>
                        <button type="button" onClick={(e) => { e.stopPropagation(); removePanel(idx); }}>
                          ✕
                        </button>
                      </div>
                    </div>
                    <small>
                      {d.sourceFileName} • {d.x.length} pts • {d.phases.length}{' '}
                      {isRu ? 'фаз' : 'phases'}
                    </small>
                  </div>
                ))}
              </div>
            )}

            {activeTab === 'panel' && selectedDiff && (
              <div className="form-stack">
                <label>
                  <span>{isRu ? 'Заголовок панели' : 'Panel title'}</span>
                  <input
                    type="text"
                    value={selectedDiff.title}
                    onChange={(e) =>
                      updatePanel(safeSelectedIdx, (d) => ({ ...d, title: e.target.value }))
                    }
                  />
                </label>

                {settings.xAxisScope === 'per-panel' && (
                  <div className="row-2">
                    <label>
                      <span>2θ min</span>
                      <input
                        type="number"
                        step="0.5"
                        value={
                          selectedDiff.xlimOverride?.[0] ??
                          (selectedDiff.x[0] ?? settings.xlim[0])
                        }
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          const curMax =
                            selectedDiff.xlimOverride?.[1] ??
                            (selectedDiff.x[selectedDiff.x.length - 1] ?? settings.xlim[1]);
                          updatePanel(safeSelectedIdx, (d) => ({
                            ...d,
                            xlimOverride: [v, curMax],
                          }));
                        }}
                      />
                    </label>
                    <label>
                      <span>2θ max</span>
                      <input
                        type="number"
                        step="0.5"
                        value={
                          selectedDiff.xlimOverride?.[1] ??
                          (selectedDiff.x[selectedDiff.x.length - 1] ?? settings.xlim[1])
                        }
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          const curMin =
                            selectedDiff.xlimOverride?.[0] ??
                            (selectedDiff.x[0] ?? settings.xlim[0]);
                          updatePanel(safeSelectedIdx, (d) => ({
                            ...d,
                            xlimOverride: [curMin, v],
                          }));
                        }}
                      />
                    </label>
                  </div>
                )}

                {settings.layoutMode === 'grid' && (
                  <div className="row-2">
                    <label>
                      <span>colSpan</span>
                      <input
                        type="number"
                        min={1}
                        max={Math.max(1, settings.ncols)}
                        value={selectedDiff.gridSpan.colSpan}
                        onChange={(e) =>
                          updatePanel(safeSelectedIdx, (d) => ({
                            ...d,
                            gridSpan: { ...d.gridSpan, colSpan: Math.max(1, Number(e.target.value)) },
                          }))
                        }
                      />
                    </label>
                    <label>
                      <span>rowSpan</span>
                      <input
                        type="number"
                        min={1}
                        max={4}
                        value={selectedDiff.gridSpan.rowSpan}
                        onChange={(e) =>
                          updatePanel(safeSelectedIdx, (d) => ({
                            ...d,
                            gridSpan: { ...d.gridSpan, rowSpan: Math.max(1, Number(e.target.value)) },
                          }))
                        }
                      />
                    </label>
                  </div>
                )}

                {selectedDiff.legendOffset && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() =>
                      updatePanel(safeSelectedIdx, (d) => ({ ...d, legendOffset: null }))
                    }
                  >
                    {isRu ? 'Сбросить сдвиг легенды' : 'Reset legend position'}
                  </button>
                )}

                <hr />
                <div className="section-head">
                  <strong>{isRu ? 'Врезка (Inset)' : 'Inset zoom'}</strong>
                  <input
                    type="checkbox"
                    checked={selectedDiff.inset !== null}
                    onChange={(e) => {
                      const nextInset: InsetSettings | null = e.target.checked
                        ? {
                            xlim: [
                              Math.round((settings.xlim[0] + settings.xlim[1]) * 0.4),
                              Math.round((settings.xlim[0] + settings.xlim[1]) * 0.55),
                            ],
                            bounds: [0.48, 0.45, 0.46, 0.45],
                            showDiff: false,
                            showBragg: true,
                            showYTickLabels: false,
                            showXTickLabels: true,
                            showYTicks: false,
                            showXTicks: true,
                            ymaxOffset: null,
                          }
                        : null;
                      updatePanel(safeSelectedIdx, (d) => ({ ...d, inset: nextInset }));
                    }}
                  />
                </div>

                {selectedDiff.inset && (
                  <div className="inset-box">
                    <div className="row-2">
                      <label>
                        <span>Inset 2θ min</span>
                        <input
                          type="number"
                          step="0.5"
                          value={selectedDiff.inset.xlim[0]}
                          onChange={(e) =>
                            updatePanel(safeSelectedIdx, (d) =>
                              d.inset
                                ? { ...d, inset: { ...d.inset, xlim: [Number(e.target.value), d.inset.xlim[1]] } }
                                : d,
                            )
                          }
                        />
                      </label>
                      <label>
                        <span>Inset 2θ max</span>
                        <input
                          type="number"
                          step="0.5"
                          value={selectedDiff.inset.xlim[1]}
                          onChange={(e) =>
                            updatePanel(safeSelectedIdx, (d) =>
                              d.inset
                                ? { ...d, inset: { ...d.inset, xlim: [d.inset.xlim[0], Number(e.target.value)] } }
                                : d,
                            )
                          }
                        />
                      </label>
                    </div>
                    <small className="hint">
                      {isRu
                        ? 'Рамку врезки можно двигать и растягивать мышью прямо на графике.'
                        : 'Drag and resize the inset box directly on the SVG canvas.'}
                    </small>
                    <label className="check-row">
                      <input
                        type="checkbox"
                        checked={selectedDiff.inset.showBragg}
                        onChange={(e) =>
                          updatePanel(safeSelectedIdx, (d) =>
                            d.inset ? { ...d, inset: { ...d.inset, showBragg: e.target.checked } } : d,
                          )
                        }
                      />
                      <span>{isRu ? 'Штрихи Брэгга на врезке' : 'Show Bragg on inset'}</span>
                    </label>
                    <label className="check-row">
                      <input
                        type="checkbox"
                        checked={selectedDiff.inset.showDiff}
                        onChange={(e) =>
                          updatePanel(safeSelectedIdx, (d) =>
                            d.inset ? { ...d, inset: { ...d.inset, showDiff: e.target.checked } } : d,
                          )
                        }
                      />
                      <span>{isRu ? 'Разностная кривая на врезке' : 'Show diff on inset'}</span>
                    </label>
                  </div>
                )}

                <hr />
                <strong>{isRu ? 'Фазы образца' : 'Phases'}</strong>
                <p className="hint math-hint">
                  {isRu ? 'Матрежим: ' : 'Math syntax: '}
                  <code>Gd$_2$O$_3$: Yb$^{'{3+}'}$</code>{' '}
                  <button type="button" className="link-btn" onClick={() => setHelpOpen(true)}>
                    {isRu ? 'Справка' : 'Syntax help'}
                  </button>
                </p>
                {selectedDiff.phases.map((ph, phIdx) => {
                  const p1Warn = detectUnsymmetrizedP1Warning(ph.params, settings.locale);
                  return (
                    <div key={`${ph.phaseId}-${phIdx}`} className="phase-card">
                      <div className="phase-card-row">
                        <input
                          type="color"
                          value={ph.color || '#1f77b4'}
                          onChange={(e) =>
                            updatePanel(safeSelectedIdx, (d) => ({
                              ...d,
                              phases: d.phases.map((item, k) =>
                                k === phIdx ? { ...item, color: e.target.value } : item,
                              ),
                            }))
                          }
                        />
                        <input
                          type="text"
                          value={ph.prettyName}
                          placeholder={ph.phaseId}
                          onChange={(e) =>
                            updatePanel(safeSelectedIdx, (d) => ({
                              ...d,
                              phases: d.phases.map((item, k) =>
                                k === phIdx ? { ...item, prettyName: e.target.value } : item,
                              ),
                            }))
                          }
                        />
                      </div>
                      {ph.params && (
                        <div className="phase-meta">
                          <span>SG: {ph.params.SpaceGroup ?? 'N/A'}</span>
                        </div>
                      )}
                      {p1Warn && <div className="warn-note">{p1Warn}</div>}
                    </div>
                  );
                })}
              </div>
            )}

            {activeTab === 'layout' && (
              <div className="form-stack">
                <label>
                  <span>{isRu ? 'Режим компоновки' : 'Layout mode'}</span>
                  <select
                    value={settings.layoutMode}
                    onChange={(e) => {
                      const nextMode = e.target.value as LayoutMode;
                      const patch: Partial<PlotSettings> = { layoutMode: nextMode };
                      if (!panelLabelsManual) {
                        patch.showPanelLabels = diffractograms.length > 1 && nextMode !== 'single';
                      }
                      updateSettings(patch);
                    }}
                  >
                    <option value="single">{isRu ? 'Одиночный (1×1)' : 'Single (1×1)'}</option>
                    <option value="grid">{isRu ? 'Сетка панелей (R×C)' : 'Multi-panel grid'}</option>
                    <option value="cascade">{isRu ? 'Каскад (водопад)' : 'Cascade (waterfall)'}</option>
                  </select>
                </label>

                {settings.layoutMode === 'grid' && (
                  <label>
                    <span>{isRu ? 'Число колонок (ncols)' : 'Columns (ncols)'}</span>
                    <input
                      type="number"
                      min={1}
                      max={6}
                      value={settings.ncols}
                      onChange={(e) =>
                        updateSettings({ ncols: Math.max(1, Number(e.target.value) || 1) })
                      }
                    />
                  </label>
                )}

                {settings.layoutMode === 'cascade' && (
                  <label>
                    <span>{isRu ? 'Шаг сдвига каскада' : 'Cascade step factor'}</span>
                    <input
                      type="number"
                      step="0.1"
                      min={0.3}
                      max={3}
                      value={settings.cascadeStepFactor}
                      onChange={(e) =>
                        updateSettings({ cascadeStepFactor: Number(e.target.value) || 1.0 })
                      }
                    />
                  </label>
                )}

                <label>
                  <span>{isRu ? 'Ось 2θ между панелями' : '2θ axis scope'}</span>
                  <select
                    value={settings.xAxisScope}
                    onChange={(e) => updateSettings({ xAxisScope: e.target.value as XAxisScope })}
                  >
                    <option value="shared">{isRu ? 'Общая ось 2θ' : 'Shared 2θ axis'}</option>
                    <option value="per-panel">{isRu ? 'Индивидуальная на панель' : 'Per-panel 2θ'}</option>
                  </select>
                </label>

                <div className="row-2">
                  <label>
                    <span>2θ min</span>
                    <input
                      type="number"
                      step="1"
                      value={settings.xlim[0]}
                      onChange={(e) =>
                        updateSettings({ xlim: [Number(e.target.value), settings.xlim[1]] })
                      }
                    />
                  </label>
                  <label>
                    <span>2θ max</span>
                    <input
                      type="number"
                      step="1"
                      value={settings.xlim[1]}
                      onChange={(e) =>
                        updateSettings({ xlim: [settings.xlim[0], Number(e.target.value)] })
                      }
                    />
                  </label>
                </div>

                <label>
                  <span>{isRu ? 'Журнальный пресет ширины' : 'Journal column width'}</span>
                  <select
                    value={settings.widthPreset}
                    onChange={(e) => {
                      const id = e.target.value as PlotSettings['widthPreset'];
                      const preset = JOURNAL_WIDTH_PRESETS.find((p) => p.id === id);
                      updateSettings({
                        widthPreset: id,
                        figureWidthMm: preset ? preset.widthMm : settings.figureWidthMm,
                      });
                    }}
                  >
                    {JOURNAL_WIDTH_PRESETS.map((pr) => (
                      <option key={pr.id} value={pr.id}>
                        {isRu ? pr.labelRu : pr.labelEn}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="row-2">
                  <label>
                    <span>{isRu ? 'Ширина, мм' : 'Width, mm'}</span>
                    <input
                      type="number"
                      min={60}
                      max={400}
                      value={settings.figureWidthMm}
                      onChange={(e) =>
                        updateSettings({
                          widthPreset: 'custom',
                          figureWidthMm: Math.max(60, Number(e.target.value) || 180),
                        })
                      }
                    />
                  </label>
                  <label>
                    <span>{isRu ? 'Высота панели, мм' : 'Panel height, mm'}</span>
                    <input
                      type="number"
                      min={40}
                      max={250}
                      value={settings.panelHeightMm}
                      onChange={(e) =>
                        updateSettings({ panelHeightMm: Math.max(40, Number(e.target.value) || 78) })
                      }
                    />
                  </label>
                </div>

                <label>
                  <span>{isRu ? 'Шкала интенсивности (Y)' : 'Intensity Y scale'}</span>
                  <select
                    value={settings.yScaleMode}
                    onChange={(e) => {
                      const mode = e.target.value as YScaleMode;
                      const labels = defaultAxisLabels(
                        settings.locale,
                        settings.unitSeparator,
                        mode,
                        settings.normalize,
                      );
                      updateSettings({ yScaleMode: mode, ylabel: labels.ylabel });
                    }}
                  >
                    <option value="none">{isRu ? 'Линейная (имп.)' : 'Linear (counts)'}</option>
                    <option value="div1000">÷ 1000 (×10³)</option>
                    <option value="sqrt">√I</option>
                    <option value="log10">log₁₀(I)</option>
                  </select>
                </label>

                <label>
                  <span>{isRu ? 'Стиль разделителя единиц' : 'Unit separator style'}</span>
                  <select
                    value={settings.unitSeparator}
                    onChange={(e) => handleUnitSepSwitch(e.target.value as UnitSeparatorStyle)}
                  >
                    <option value="slash">{isRu ? 'Quantity Calculus (I / имп.)' : 'Quantity Calculus (I / counts)'}</option>
                    <option value="comma">{isRu ? 'Через запятую (I, имп.)' : 'Comma style (I, counts)'}</option>
                  </select>
                </label>

                <label>
                  <span>{isRu ? 'Подпись оси X' : 'X-axis label'}</span>
                  <input
                    type="text"
                    value={settings.xlabel}
                    onChange={(e) => updateSettings({ xlabel: e.target.value })}
                  />
                </label>
                <label>
                  <span>{isRu ? 'Подпись оси Y' : 'Y-axis label'}</span>
                  <input
                    type="text"
                    value={settings.ylabel}
                    onChange={(e) => updateSettings({ ylabel: e.target.value })}
                  />
                </label>
                <p className="hint math-hint">
                  {isRu ? 'Индексы: ' : 'Indices: '}
                  <code>$I^{'{1/2}'}$, имп.$^{'{1/2}'}$</code>{' '}
                  <button type="button" className="link-btn" onClick={() => setHelpOpen(true)}>
                    {isRu ? 'Справка' : 'Syntax help'}
                  </button>
                </p>
              </div>
            )}

            {activeTab === 'styles' && (
              <div className="form-stack">
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={settings.showDiff}
                    onChange={(e) => updateSettings({ showDiff: e.target.checked })}
                  />
                  <span>{isRu ? 'Разностная кривая (Iobs - Icalc)' : 'Difference curve'}</span>
                </label>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={settings.showSigmaBand}
                    onChange={(e) => updateSettings({ showSigmaBand: e.target.checked })}
                  />
                  <span>{isRu ? 'Полоса счётной статистики ±3σ' : 'Counting statistics ±3σ band'}</span>
                </label>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={settings.showBragg}
                    onChange={(e) => updateSettings({ showBragg: e.target.checked })}
                  />
                  <span>{isRu ? 'Штрихи Брэгга и легенда фаз' : 'Bragg ticks & phase legend'}</span>
                </label>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={settings.showWeight}
                    onChange={(e) => updateSettings({ showWeight: e.target.checked })}
                  />
                  <span>{isRu ? 'Массовые доли фаз' : 'Weight percentages'}</span>
                </label>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={settings.showMolePercentage}
                    onChange={(e) => updateSettings({ showMolePercentage: e.target.checked })}
                  />
                  <span>{isRu ? 'Мольные доли фаз (с учётом Z)' : 'Mole percentages (using Z)'}</span>
                </label>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={settings.showRb}
                    onChange={(e) => updateSettings({ showRb: e.target.checked })}
                  />
                  <span>R_B (Bragg)</span>
                </label>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={settings.normalize}
                    onChange={(e) => {
                      const norm = e.target.checked;
                      const labels = defaultAxisLabels(
                        settings.locale,
                        settings.unitSeparator,
                        settings.yScaleMode,
                        norm,
                      );
                      updateSettings({ normalize: norm, ylabel: labels.ylabel });
                    }}
                  />
                  <span>{isRu ? 'Нормировка на максимум' : 'Normalize to max'}</span>
                </label>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={settings.subtractBkg}
                    onChange={(e) => updateSettings({ subtractBkg: e.target.checked })}
                  />
                  <span>{isRu ? 'Вычитать фон' : 'Subtract background'}</span>
                </label>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={settings.showPanelLabels}
                    onChange={(e) => {
                      setPanelLabelsManual(true);
                      updateSettings({ showPanelLabels: e.target.checked });
                    }}
                  />
                  <span>{isRu ? 'Нумерация панелей (a), (b)...' : 'Panel labels (a), (b)...'}</span>
                </label>

                <div className="row-2">
                  <label>
                    <span>Rwp</span>
                    <select
                      value={settings.showRwp}
                      onChange={(e) => updateSettings({ showRwp: e.target.value as RwpPlacement })}
                    >
                      <option value="legend">{isRu ? 'В легенде' : 'In legend'}</option>
                      <option value="text">{isRu ? 'Под заголовком' : 'In label'}</option>
                      <option value="none">{isRu ? 'Скрыть' : 'Hide'}</option>
                    </select>
                  </label>
                  <label>
                    <span>{isRu ? 'Сортировка фаз' : 'Phase order'}</span>
                    <select
                      value={settings.phaseOrdering}
                      onChange={(e) =>
                        updateSettings({ phaseOrdering: e.target.value as PhaseOrderingMode })
                      }
                    >
                      <option value="global">{isRu ? 'Глобальная' : 'Global'}</option>
                      <option value="weight">{isRu ? 'По мас.%' : 'By weight'}</option>
                    </select>
                  </label>
                </div>

                <div className="row-2">
                  <label>
                    <span>{isRu ? 'Метки (a),(b)' : 'Panel labels'}</span>
                    <select
                      value={settings.panelLabelPosition}
                      onChange={(e) =>
                        updateSettings({
                          panelLabelPosition: e.target.value as PanelLabelPosition,
                        })
                      }
                    >
                      <option value="inside">{isRu ? 'Внутри' : 'Inside'}</option>
                      <option value="outside">{isRu ? 'Снаружи' : 'Outside'}</option>
                    </select>
                  </label>
                  <label>
                    <span>{isRu ? 'Угол легенды' : 'Legend corner'}</span>
                    <select
                      value={settings.legendLoc}
                      onChange={(e) => updateSettings({ legendLoc: e.target.value })}
                    >
                      <option value="upper right">upper right</option>
                      <option value="upper left">upper left</option>
                    </select>
                  </label>
                </div>

                <div className="row-2">
                  <label>
                    <span>{isRu ? 'Шрифт, pt' : 'Font size, pt'}</span>
                    <input
                      type="number"
                      step="0.5"
                      min={6}
                      max={18}
                      value={settings.baseFontSizePt}
                      onChange={(e) =>
                        updateSettings({ baseFontSizePt: Math.max(6, Number(e.target.value) || 9.5) })
                      }
                    />
                  </label>
                  <label>
                    <span>PNG DPI</span>
                    <select
                      value={settings.dpi}
                      onChange={(e) =>
                        updateSettings({ dpi: Number(e.target.value) as 150 | 300 | 600 })
                      }
                    >
                      <option value={150}>150</option>
                      <option value={300}>300</option>
                      <option value={600}>600</option>
                    </select>
                  </label>
                </div>

                <div className="row-2">
                  <label>
                    <span>{isRu ? 'Выравнивание' : 'Alignment'}</span>
                    <select
                      value={settings.legendAlignment}
                      onChange={(e) =>
                        updateSettings({ legendAlignment: e.target.value as LegendAlignment })
                      }
                    >
                      <option value="left">left</option>
                      <option value="right">right</option>
                    </select>
                  </label>
                  <label>
                    <span>{isRu ? 'Размер маркера' : 'Marker size'}</span>
                    <input
                      type="number"
                      step="0.5"
                      min={0.5}
                      max={10}
                      value={settings.markerSize}
                      onChange={(e) => updateSettings({ markerSize: Number(e.target.value) || 2.2 })}
                    />
                  </label>
                </div>

                <div className="row-3">
                  <label>
                    <span>Obs</span>
                    <input
                      type="color"
                      value={settings.colorObs}
                      onChange={(e) => updateSettings({ colorObs: e.target.value })}
                    />
                  </label>
                  <label>
                    <span>Calc</span>
                    <input
                      type="color"
                      value={settings.colorCalc}
                      onChange={(e) => updateSettings({ colorCalc: e.target.value })}
                    />
                  </label>
                  <label>
                    <span>Diff</span>
                    <input
                      type="color"
                      value={settings.colorDiff}
                      onChange={(e) => updateSettings({ colorDiff: e.target.value })}
                    />
                  </label>
                </div>

                <button
                  type="button"
                  className="btn"
                  onClick={() => ttfInputRef.current?.click()}
                >
                  {pdfFont
                    ? `TTF: ${pdfFont.fileName}`
                    : isRu
                      ? 'Загрузить TTF-шрифт для PDF'
                      : 'Load TTF font for PDF'}
                </button>
                <input
                  ref={ttfInputRef}
                  type="file"
                  accept=".ttf"
                  hidden
                  onChange={(e) => {
                    void handleTtfFontUpload(e.target.files);
                    e.target.value = '';
                  }}
                />
              </div>
            )}
          </div>
        </aside>

        <main className="canvas-area">
          <div className="paper-card">
            <XrdFigureSvg
              diffractograms={diffractograms}
              settings={settings}
              svgRef={svgRef}
              selectedPanelIndex={safeSelectedIdx}
              onSelectPanel={setSelectedPanelIdx}
              onUpdateInset={(idx, nextInset) =>
                updatePanel(idx, (d) => ({ ...d, inset: nextInset }))
              }
              onUpdateLegendOffset={(idx, offset) =>
                updatePanel(idx, (d) => ({ ...d, legendOffset: offset }))
              }
            />
          </div>

          {tableRows.length > 0 && (
            <section className="table-card">
              <div className="table-card-head">
                <strong>
                  {isRu ? 'Кристаллографическая таблица параметров' : 'Rietveld Parameter Table'}
                </strong>
                <button type="button" className="btn" onClick={() => void handleCopyTableHtml()}>
                  {isRu ? 'Копировать таблицу (Word)' : 'Copy Table (Word)'}
                </button>
              </div>
              <div className="table-scroll">
                <table className="param-table">
                  <thead>
                    <tr>
                      {tableHeaders.map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {tableRows.map((row, rIdx) => (
                      <tr key={rIdx}>
                        <td>{row.figCell}</td>
                        <td>
                          <RichHtmlSpan text={row.phaseCell} />
                        </td>
                        <td>{row.weightCell}</td>
                        {settings.showMolePercentage && <td>{row.moleCell}</td>}
                        <td>
                          <RichHtmlSpan text={row.spaceGroupCell} />
                        </td>
                        <td>
                          {row.cellParamLines.map((ln, lIdx) => (
                            <div key={lIdx}>
                              <RichHtmlSpan text={ln} />
                            </div>
                          ))}
                        </td>
                        <td>{row.statsCell}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </main>
      </div>

      <HelpModal
        open={helpOpen}
        locale={settings.locale}
        onClose={() => setHelpOpen(false)}
      />
      <DiagnosticLogModal
        open={logOpen}
        locale={settings.locale}
        entries={diagnosticLog}
        onClose={() => setLogOpen(false)}
        onClear={() => setDiagnosticLog([])}
        onCopyText={(text) => void handleCopyDiagnosticLog(text)}
        onDownloadText={handleDownloadDiagnosticLog}
      />
    </div>
  );
};

export default App;
