import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  DiagnosticLogEntry,
  DiagnosticLogModal,
} from './components/DiagnosticLogModal';
import { HelpModal } from './components/HelpModal';
import { NumberField } from './components/NumberField';
import { XrdFigureSvg } from './components/XrdFigureSvg';
import {
  detectUnsymmetrizedP1Warning,
  findDuplicateFormulas,
  formulaLabelWithSpaceGroup,
  phaseDisplayLabel,
} from './core/crystallography';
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
import { loadDraft, saveDraft } from './core/persistence';
import {
  buildMarkdownReport,
  buildParameterTableDocxBlob,
  buildParameterTableHtml,
  buildTableRows,
  getTableHeaders,
} from './core/tableExport';
import { parseDiffractogramBuffer } from './core/txtParser';
import { describeLoadFailure } from './core/userMessages';

type SidebarTab = 'files' | 'panel' | 'layout' | 'styles';

interface UndoAction {
  label: string;
  run: () => void;
}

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
  const [undoAction, setUndoAction] = useState<UndoAction | null>(null);
  const [panelLabelsManual, setPanelLabelsManual] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [diagnosticLog, setDiagnosticLog] = useState<DiagnosticLogEntry[]>([]);
  const [lastClearedLog, setLastClearedLog] = useState<DiagnosticLogEntry[] | null>(null);
  const [pdfFont, setPdfFont] = useState<{
    fileName: string;
    fontName: string;
    base64: string;
  } | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [draftSaveFailed, setDraftSaveFailed] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const ttfInputRef = useRef<HTMLInputElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const dragDepthRef = useRef(0);

  const isRu = settings.locale === 'ru';
  const safeSelectedIdx = Math.min(selectedPanelIdx, Math.max(0, diffractograms.length - 1));
  const selectedDiff = diffractograms[safeSelectedIdx] ?? null;
  const duplicateFormulas = selectedDiff ? findDuplicateFormulas(selectedDiff.phases) : new Set<string>();

  // Восстановление черновика предыдущей сессии.
  useEffect(() => {
    const draft = loadDraft();
    if (!draft) return;
    setSettings(draft.settings);
    setDiffractograms(draft.diffractograms);
    setPanelLabelsManual(draft.panelLabelsManual);
    if (draft.diffractograms.length > 0) {
      setStatusMessage(
        draft.settings.locale === 'ru'
          ? `Восстановлен черновик предыдущей сессии: панелей — ${draft.diffractograms.length}.`
          : `Restored the draft from the previous session: ${draft.diffractograms.length} panel(s).`,
      );
    }
  }, []);

  // Автосохранение черновика; при переполнении хранилища сохраняются хотя бы настройки.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const fullSaved = saveDraft({
        version: 1,
        settings,
        diffractograms,
        panelLabelsManual,
      });
      if (fullSaved) {
        setDraftSaveFailed(false);
        return;
      }
      const settingsSaved = saveDraft({
        version: 1,
        settings,
        diffractograms: [],
        panelLabelsManual,
      });
      setDraftSaveFailed(true);
      if (!settingsSaved) return;
    }, 500);
    return () => window.clearTimeout(timer);
  }, [settings, diffractograms, panelLabelsManual]);

  useEffect(() => {
    if (!draftSaveFailed && !isLoading) return;
    const handler = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [draftSaveFailed, isLoading]);

  useEffect(() => {
    document.documentElement.lang = settings.locale === 'ru' ? 'ru' : 'en';
    document.title =
      settings.locale === 'ru'
        ? 'xrdplot — Публикационная графика XRD и Ритвельда'
        : 'xrdplot — Publication-grade XRD and Rietveld graphics';
  }, [settings.locale]);

  useEffect(() => {
    if (!exportMenuOpen && !moreMenuOpen) return;
    const handlePointerDown = (event: MouseEvent): void => {
      if (
        toolbarRef.current &&
        event.target instanceof Node &&
        toolbarRef.current.contains(event.target)
      ) {
        return;
      }
      setExportMenuOpen(false);
      setMoreMenuOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setExportMenuOpen(false);
        setMoreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [exportMenuOpen, moreMenuOpen]);

  const updateSettings = (patch: Partial<PlotSettings>): void => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleLocaleSwitch = (nextLocale: UiLocale): void => {
    if (nextLocale === settings.locale) return;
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

  const openFileDialog = (): void => {
    if (!isLoading) fileInputRef.current?.click();
  };

  const handleFiles = async (fileList: FileList | File[] | null): Promise<void> => {
    if (!fileList || fileList.length === 0 || isLoading) return;
    // Снимок FileList до первого await: onChange сразу сбрасывает input.value,
    // что очищает живой FileList до отложенного чтения.
    const files = Array.from(fileList);
    setIsLoading(true);
    setErrorMessage('');
    setStatusMessage(isRu ? 'Чтение файлов…' : 'Reading files…');
    setUndoAction(null);
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, 0);
    });

    const loaded: Diffractogram[] = [];
    const newLogEntries: DiagnosticLogEntry[] = [];
    const failureMessages: string[] = [];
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

    for (const file of files) {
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
        const technical = err instanceof Error ? err.message : String(err);
        failureMessages.push(describeLoadFailure(file.name, err, settings.locale));
        pushLog(file.name, 'error', 'FILE_LOAD_ERROR', `${technical} (size=${file.size} B)`);
      }
    }

    if (newLogEntries.length > 0) {
      setDiagnosticLog((prev) => [...prev, ...newLogEntries]);
      setLastClearedLog(null);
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
    }

    const warnCount = newLogEntries.filter((e) => e.level === 'warn').length;
    if (failureMessages.length > 0) {
      const summary =
        failureMessages.length === 1
          ? failureMessages[0]
          : isRu
            ? `Не удалось загрузить файлов: ${failureMessages.length} из ${files.length}. Подробности — в журнале загрузки.`
            : `Could not load ${failureMessages.length} of ${files.length} file(s). See the loading log for details.`;
      setErrorMessage(
        loaded.length > 0
          ? isRu
            ? `${summary} Загружено файлов: ${loaded.length}.`
            : `${summary} Loaded: ${loaded.length}.`
          : summary,
      );
      setStatusMessage('');
    } else if (!restoredSnapshot && loaded.length > 0) {
      const baseMsg = isRu
        ? `Загружено файлов: ${loaded.length}`
        : `Loaded files: ${loaded.length}`;
      const warnSuffix =
        warnCount > 0
          ? isRu
            ? ` (предупреждений в журнале: ${warnCount})`
            : ` (log warnings: ${warnCount})`
          : '';
      setStatusMessage(`${baseMsg}${warnSuffix}`);
    } else if (!restoredSnapshot) {
      setStatusMessage('');
    }

    setIsLoading(false);
  };

  const handleTtfFontUpload = async (fileList: FileList | null): Promise<void> => {
    const file = fileList?.[0];
    if (!file) return;
    try {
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
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      setErrorMessage(
        isRu
          ? `Не удалось прочитать TTF-шрифт «${file.name}»: ${detail}. Выберите другой файл .ttf.`
          : `Could not read the TTF font “${file.name}”: ${detail}. Choose another .ttf file.`,
      );
    }
  };

  const updatePanel = (idx: number, updater: (d: Diffractogram) => Diffractogram): void => {
    setDiffractograms((prev) => prev.map((d, i) => (i === idx ? updater(d) : d)));
  };

  const updateInset = (patch: Partial<InsetSettings>): void => {
    updatePanel(safeSelectedIdx, (d) =>
      d.inset ? { ...d, inset: { ...d.inset, ...patch } } : d,
    );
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
    const previous = diffractograms;
    const previousSelected = selectedPanelIdx;
    const nextCount = Math.max(0, diffractograms.length - 1);
    setDiffractograms((prev) => prev.filter((_, i) => i !== idx));
    setSelectedPanelIdx((prev) => Math.max(0, prev > idx ? prev - 1 : prev));
    if (!panelLabelsManual) {
      updateSettings({
        showPanelLabels: nextCount > 1 && settings.layoutMode !== 'single',
      });
    }
    setUndoAction({
      label: isRu ? 'Отменить' : 'Undo',
      run: () => {
        setDiffractograms(previous);
        setSelectedPanelIdx(previousSelected);
      },
    });
    setStatusMessage(
      isRu ? `Панель «${previous[idx]?.title ?? ''}» удалена.` : `Panel removed.`,
    );
    setErrorMessage('');
  };

  const handleClearFiles = (): void => {
    const previous = diffractograms;
    const previousSelected = selectedPanelIdx;
    setDiffractograms([]);
    setSelectedPanelIdx(0);
    setActiveTab('files');
    setUndoAction({
      label: isRu ? 'Отменить' : 'Undo',
      run: () => {
        setDiffractograms(previous);
        setSelectedPanelIdx(previousSelected);
      },
    });
    setStatusMessage(
      isRu
        ? `Файлы очищены (панелей: ${previous.length}).`
        : `Files cleared (${previous.length} panel(s)).`,
    );
    setErrorMessage('');
  };

  const handleResetStyles = (): void => {
    const previousSettings = settings;
    const previousManual = panelLabelsManual;
    setSettings(createDefaultPlotSettings(settings.locale));
    setPanelLabelsManual(false);
    setUndoAction({
      label: isRu ? 'Отменить' : 'Undo',
      run: () => {
        setSettings(previousSettings);
        setPanelLabelsManual(previousManual);
      },
    });
    setStatusMessage(
      isRu ? 'Оформление сброшено к значениям по умолчанию.' : 'Styles reset to defaults.',
    );
    setErrorMessage('');
  };

  const handleExportSvg = (): void => {
    if (!svgRef.current) return;
    triggerDownload(exportSvgBlob(svgRef.current), 'xrd_figure.svg');
  };

  const handleExportPng = async (): Promise<void> => {
    if (!svgRef.current) return;
    try {
      const blob = await exportPngBlob(svgRef.current, settings.dpi);
      triggerDownload(blob, `xrd_figure_${settings.dpi}dpi.png`);
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      setErrorMessage(
        isRu
          ? `Не удалось сохранить PNG: ${detail}. Попробуйте SVG или меньший DPI.`
          : `Could not save PNG: ${detail}. Try SVG or a lower DPI.`,
      );
    }
  };

  const handleExportPdf = async (): Promise<void> => {
    if (!svgRef.current) return;
    try {
      const blob = await exportPdfBlob(svgRef.current, settings.figureWidthMm, pdfFont);
      triggerDownload(blob, 'xrd_figure.pdf');
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      setErrorMessage(
        isRu
          ? `Не удалось сохранить PDF: ${detail}. Попробуйте SVG или PNG.`
          : `Could not save PDF: ${detail}. Try SVG or PNG.`,
      );
    }
  };

  const handleExportDocx = async (): Promise<void> => {
    try {
      const blob = await buildParameterTableDocxBlob(diffractograms, settings);
      triggerDownload(blob, 'xrdplot_parameters.docx');
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      setErrorMessage(
        isRu ? `Не удалось собрать таблицу Word: ${detail}.` : `Could not build the Word table: ${detail}.`,
      );
    }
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
        isRu
          ? 'Таблица скопирована: HTML для Word и Markdown в буфере обмена.'
          : 'Table copied: Word HTML and Markdown are on the clipboard.',
      );
      setErrorMessage('');
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      setErrorMessage(
        isRu
          ? `Не удалось скопировать таблицу: ${detail}. Скачайте таблицу Word (.docx).`
          : `Could not copy the table: ${detail}. Download the Word table (.docx) instead.`,
      );
    }
  };

  const handleCopyDiagnosticLog = async (text: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setStatusMessage(
        isRu
          ? 'Журнал загрузки скопирован в буфер обмена.'
          : 'Loading log copied to the clipboard.',
      );
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      setErrorMessage(
        isRu
          ? `Не удалось скопировать журнал: ${detail}. Скачайте журнал файлом .txt.`
          : `Could not copy the log: ${detail}. Download the .txt log instead.`,
      );
    }
  };

  const handleDownloadDiagnosticLog = (text: string): void => {
    triggerDownload(text, 'xrdplot_diagnostic_log.txt');
  };

  const handleClearLog = (): void => {
    setLastClearedLog(diagnosticLog);
    setDiagnosticLog([]);
    setStatusMessage(isRu ? 'Журнал очищен.' : 'Log cleared.');
  };

  const handleRestoreLog = (): void => {
    if (!lastClearedLog) return;
    setDiagnosticLog((prev) => [...prev, ...lastClearedLog]);
    setLastClearedLog(null);
    setStatusMessage(isRu ? 'Записи журнала восстановлены.' : 'Log entries restored.');
  };

  const handleUndo = (): void => {
    if (!undoAction) return;
    undoAction.run();
    setUndoAction(null);
    setStatusMessage(isRu ? 'Действие отменено.' : 'Action undone.');
    setErrorMessage('');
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
  const numericHeaderIdx = useMemo(() => {
    const indices = new Set<number>([2, tableHeaders.length - 1]);
    if (settings.showMolePercentage) indices.add(3);
    return indices;
  }, [settings.showMolePercentage, tableHeaders.length]);

  const tabs: ReadonlyArray<readonly [SidebarTab, string]> = [
    ['files', isRu ? 'Файлы' : 'Files'],
    ['panel', isRu ? 'Панель' : 'Panel'],
    ['layout', isRu ? 'Макет' : 'Layout'],
    ['styles', isRu ? 'Стили' : 'Styles'],
  ];

  const panelXMin = selectedDiff
    ? (selectedDiff.xlimOverride?.[0] ?? selectedDiff.x[0] ?? settings.xlim[0])
    : settings.xlim[0];
  const panelXMax = selectedDiff
    ? (selectedDiff.xlimOverride?.[1] ??
      selectedDiff.x[selectedDiff.x.length - 1] ??
      settings.xlim[1])
    : settings.xlim[1];
  const insetMin = selectedDiff?.inset?.xlim[0] ?? 0;
  const insetMax = selectedDiff?.inset?.xlim[1] ?? 1;
  const insetBounds = selectedDiff?.inset?.bounds ?? [0.48, 0.45, 0.46, 0.45];
  const [insetBx, insetBy, insetBw, insetBh] = insetBounds;

  const rangeError = (min: number, max: number): string | null =>
    min >= max
      ? isRu
        ? 'Минимум должен быть меньше максимума'
        : 'Minimum must be less than maximum'
      : null;

  return (
    <div
      className={`app-shell ${isDraggingFile ? 'drag-active' : ''}`}
      onDragEnter={(e) => {
        e.preventDefault();
        dragDepthRef.current += 1;
        setIsDraggingFile(true);
      }}
      onDragOver={(e) => {
        e.preventDefault();
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setIsDraggingFile(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragDepthRef.current = 0;
        setIsDraggingFile(false);
        void handleFiles(e.dataTransfer.files);
      }}
    >
      <header className="topbar">
        <div className="brand">
          <strong className="brand-name">xrdplot</strong>
          <span className="brand-tagline">
            {isRu
              ? 'Публикационная графика XRD и Ритвельда'
              : 'Publication-grade XRD and Rietveld graphics'}
          </span>
        </div>
        <div className="toolbar-actions" ref={toolbarRef}>
          <button
            type="button"
            className="btn"
            disabled={isLoading}
            onClick={openFileDialog}
          >
            {isLoading
              ? isRu
                ? 'Чтение…'
                : 'Reading…'
              : isRu
                ? 'Загрузить файлы…'
                : 'Load files…'}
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

          <div
            className="btn-group"
            role="group"
            aria-label={isRu ? 'Язык интерфейса' : 'Interface language'}
          >
            <button
              type="button"
              className={`btn ${settings.locale === 'ru' ? 'active' : ''}`}
              aria-pressed={settings.locale === 'ru'}
              title={isRu ? 'Русский язык' : 'Russian interface'}
              onClick={() => handleLocaleSwitch('ru')}
            >
              RU
            </button>
            <button
              type="button"
              className={`btn ${settings.locale === 'en' ? 'active' : ''}`}
              aria-pressed={settings.locale === 'en'}
              title={isRu ? 'Английский язык' : 'English interface'}
              onClick={() => handleLocaleSwitch('en')}
            >
              EN
            </button>
          </div>

          <div className="menu">
            <button
              type="button"
              className={`btn ${diffractograms.length > 0 ? 'primary' : ''}`}
              aria-haspopup="menu"
              aria-expanded={exportMenuOpen}
              disabled={diffractograms.length === 0}
              onClick={() => {
                setMoreMenuOpen(false);
                setExportMenuOpen((open) => !open);
              }}
            >
              {isRu ? 'Экспорт ▾' : 'Export ▾'}
            </button>
            {exportMenuOpen && diffractograms.length > 0 && (
              <div className="menu-list" role="menu" aria-label={isRu ? 'Экспорт' : 'Export'}>
                <button
                  type="button"
                  role="menuitem"
                  className="menu-item"
                  onClick={() => {
                    setExportMenuOpen(false);
                    handleExportSvg();
                  }}
                >
                  {isRu ? 'Рисунок SVG (.svg)' : 'SVG figure (.svg)'}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="menu-item"
                  onClick={() => {
                    setExportMenuOpen(false);
                    void handleExportPng();
                  }}
                >
                  {isRu ? `Рисунок PNG · ${settings.dpi} dpi` : `PNG figure · ${settings.dpi} dpi`}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="menu-item"
                  onClick={() => {
                    setExportMenuOpen(false);
                    void handleExportPdf();
                  }}
                >
                  {isRu ? 'Рисунок PDF (.pdf)' : 'PDF figure (.pdf)'}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="menu-item"
                  onClick={() => {
                    setExportMenuOpen(false);
                    void handleExportDocx();
                  }}
                >
                  {isRu ? 'Таблица Word (.docx)' : 'Word table (.docx)'}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="menu-item"
                  onClick={() => {
                    setExportMenuOpen(false);
                    triggerDownload(
                      buildMarkdownReport(diffractograms, settings),
                      'xrdplot_report.md',
                    );
                  }}
                >
                  {isRu ? 'Отчёт Markdown (.md)' : 'Markdown report (.md)'}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="menu-item"
                  onClick={() => {
                    setExportMenuOpen(false);
                    triggerDownload(
                      generatePythonScript(diffractograms, settings),
                      'plot_xrd.py',
                    );
                  }}
                >
                  {isRu ? 'Скрипт Python (.py)' : 'Python script (.py)'}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="menu-item"
                  onClick={() => {
                    setExportMenuOpen(false);
                    triggerDownload(
                      serializeProjectJson(diffractograms, settings),
                      'xrdplot_project.json',
                      'application/json',
                    );
                  }}
                >
                  {isRu ? 'Проект (.json)' : 'Project (.json)'}
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            className={`btn ${warnErrorCount > 0 ? 'warn-btn' : ''}`}
            onClick={() => setLogOpen(true)}
          >
            {isRu ? 'Журнал' : 'Log'}
            {warnErrorCount > 0 ? ` (${warnErrorCount})` : ''}
          </button>
          <button type="button" className="btn" onClick={() => setHelpOpen(true)}>
            {isRu ? 'Справка' : 'Help'}
          </button>

          <div className="menu">
            <button
              type="button"
              className="btn"
              aria-haspopup="menu"
              aria-expanded={moreMenuOpen}
              onClick={() => {
                setExportMenuOpen(false);
                setMoreMenuOpen((open) => !open);
              }}
            >
              {isRu ? 'Действия ▾' : 'More ▾'}
            </button>
            {moreMenuOpen && (
              <div className="menu-list" role="menu" aria-label={isRu ? 'Действия' : 'More'}>
                <button
                  type="button"
                  role="menuitem"
                  className="menu-item"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    handleResetStyles();
                  }}
                >
                  {isRu ? 'Сбросить оформление' : 'Reset styles'}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="menu-item danger-item"
                  disabled={diffractograms.length === 0}
                  onClick={() => {
                    setMoreMenuOpen(false);
                    handleClearFiles();
                  }}
                >
                  {isRu ? 'Очистить файлы' : 'Clear files'}
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {(statusMessage || errorMessage) && (
        <div
          className={`status-banner ${errorMessage ? 'error' : 'info'}`}
          role={errorMessage ? 'alert' : 'status'}
          aria-live={errorMessage ? 'assertive' : 'polite'}
        >
          <span>{errorMessage || statusMessage}</span>
          <div className="status-banner-actions">
            {undoAction && (
              <button type="button" className="link-btn" onClick={handleUndo}>
                {undoAction.label}
              </button>
            )}
            {diagnosticLog.length > 0 && (
              <button
                type="button"
                className="link-btn"
                onClick={() => setLogOpen(true)}
              >
                {isRu ? 'Открыть журнал' : 'Open log'}
              </button>
            )}
            <button
              type="button"
              className="close-btn"
              aria-label={isRu ? 'Скрыть сообщение' : 'Dismiss message'}
              onClick={() => {
                setStatusMessage('');
                setErrorMessage('');
                setUndoAction(null);
              }}
            >
              ×
            </button>
          </div>
        </div>
      )}

      <div className={`workspace ${diffractograms.length === 0 ? 'workspace-empty' : ''}`}>
        <aside className="sidebar">
          {diffractograms.length === 0 ? (
            <div className="sidebar-body sidebar-empty">
              <p className="hint">
                {isRu
                  ? 'После загрузки файла здесь появятся панели, настройки панели, макета и оформления.'
                  : 'After you load a file, this sidebar will show panels and panel, layout, and style settings.'}
              </p>
            </div>
          ) : (
            <>
              <div
                className="tabs"
                role="tablist"
                aria-label={isRu ? 'Разделы настроек' : 'Settings sections'}
              >
                {tabs.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    id={`sidebar-tab-${id}`}
                    aria-selected={activeTab === id}
                    aria-controls="sidebar-panel"
                    className={`tab-btn ${activeTab === id ? 'active' : ''}`}
                    onClick={() => setActiveTab(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div
                className="sidebar-body"
                id="sidebar-panel"
                role="tabpanel"
                aria-labelledby={`sidebar-tab-${activeTab}`}
              >
                {activeTab === 'files' && (
                  <div className="panel-list">
                    <p className="hint">
                      {isRu
                        ? 'Перетащите в окно файлы .HPF/.BAK (HighScore Plus), *_XRD_Export.txt или проект .json.'
                        : 'Drop .HPF/.BAK (HighScore Plus), *_XRD_Export.txt, or a project .json into the window.'}
                    </p>
                    {diffractograms.map((d, idx) => (
                      <div
                        key={d.id}
                        className={`file-card ${idx === safeSelectedIdx ? 'selected' : ''}`}
                      >
                        <div className="file-card-head">
                          <button
                            type="button"
                            className="file-card-select"
                            aria-pressed={idx === safeSelectedIdx}
                            onClick={() => setSelectedPanelIdx(idx)}
                          >
                            <strong>
                              ({settings.panelLetters[idx] ?? idx + 1}) {d.title}
                            </strong>
                            <small>
                              {d.sourceFileName} • {d.x.length} pts • {d.phases.length}{' '}
                              {isRu ? 'фаз' : 'phases'}
                            </small>
                          </button>
                          <div className="mini-actions">
                            <button
                              type="button"
                              disabled={idx === 0}
                              aria-label={
                                isRu
                                  ? `Переместить «${d.title}» выше`
                                  : `Move “${d.title}” up`
                              }
                              title={
                                isRu
                                  ? `Переместить «${d.title}» выше`
                                  : `Move “${d.title}” up`
                              }
                              onClick={(e) => {
                                e.stopPropagation();
                                movePanel(idx, -1);
                              }}
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              disabled={idx === diffractograms.length - 1}
                              aria-label={
                                isRu
                                  ? `Переместить «${d.title}» ниже`
                                  : `Move “${d.title}” down`
                              }
                              title={
                                isRu
                                  ? `Переместить «${d.title}» ниже`
                                  : `Move “${d.title}” down`
                              }
                              onClick={(e) => {
                                e.stopPropagation();
                                movePanel(idx, 1);
                              }}
                            >
                              ↓
                            </button>
                            <button
                              type="button"
                              aria-label={
                                isRu ? `Удалить панель «${d.title}»` : `Remove panel “${d.title}”`
                              }
                              title={
                                isRu ? `Удалить панель «${d.title}»` : `Remove panel “${d.title}”`
                              }
                              onClick={() => removePanel(idx)}
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {activeTab === 'panel' && selectedDiff && (
                  <div className="form-stack">
                    <label className="field">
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
                        <NumberField
                          label="2θ min"
                          locale={settings.locale}
                          value={panelXMin}
                          step={0.5}
                          validate={(v) => rangeError(v, panelXMax)}
                          onCommit={(v) =>
                            updatePanel(safeSelectedIdx, (d) => ({
                              ...d,
                              xlimOverride: [v, panelXMax],
                            }))
                          }
                        />
                        <NumberField
                          label="2θ max"
                          locale={settings.locale}
                          value={panelXMax}
                          step={0.5}
                          validate={(v) => rangeError(panelXMin, v)}
                          onCommit={(v) =>
                            updatePanel(safeSelectedIdx, (d) => ({
                              ...d,
                              xlimOverride: [panelXMin, v],
                            }))
                          }
                        />
                      </div>
                    )}

                    {settings.layoutMode === 'grid' && (
                      <div className="row-2">
                        <NumberField
                          label={isRu ? 'Объединение по столбцам' : 'Span columns'}
                          locale={settings.locale}
                          value={selectedDiff.gridSpan.colSpan}
                          min={1}
                          max={Math.max(1, settings.ncols)}
                          integer
                          onCommit={(v) =>
                            updatePanel(safeSelectedIdx, (d) => ({
                              ...d,
                              gridSpan: { ...d.gridSpan, colSpan: v },
                            }))
                          }
                        />
                        <NumberField
                          label={isRu ? 'Объединение по строкам' : 'Span rows'}
                          locale={settings.locale}
                          value={selectedDiff.gridSpan.rowSpan}
                          min={1}
                          max={4}
                          integer
                          onCommit={(v) =>
                            updatePanel(safeSelectedIdx, (d) => ({
                              ...d,
                              gridSpan: { ...d.gridSpan, rowSpan: v },
                            }))
                          }
                        />
                      </div>
                    )}

                    <hr />
                    <label className="section-head check-row">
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
                      <strong>
                        {isRu ? 'Врезка (увеличенный фрагмент)' : 'Inset zoom'}
                      </strong>
                    </label>

                    {selectedDiff.inset && (
                      <div className="inset-box">
                        <div className="row-2">
                          <NumberField
                            label={isRu ? 'Врезка 2θ min' : 'Inset 2θ min'}
                            locale={settings.locale}
                            value={insetMin}
                            step={0.5}
                            validate={(v) => rangeError(v, insetMax)}
                            onCommit={(v) => updateInset({ xlim: [v, insetMax] })}
                          />
                          <NumberField
                            label={isRu ? 'Врезка 2θ max' : 'Inset 2θ max'}
                            locale={settings.locale}
                            value={insetMax}
                            step={0.5}
                            validate={(v) => rangeError(insetMin, v)}
                            onCommit={(v) => updateInset({ xlim: [insetMin, v] })}
                          />
                        </div>
                        <div className="row-2">
                          <NumberField
                            label={isRu ? 'Положение X, %' : 'Position X, %'}
                            locale={settings.locale}
                            value={Math.round(insetBx * 100)}
                            min={2}
                            max={Math.max(2, Math.floor((0.98 - insetBw) * 100))}
                            integer
                            onCommit={(v) =>
                              updateInset({
                                bounds: [v / 100, insetBy, insetBw, insetBh],
                              })
                            }
                          />
                          <NumberField
                            label={isRu ? 'Положение Y (снизу), %' : 'Position Y (from bottom), %'}
                            locale={settings.locale}
                            value={Math.round(insetBy * 100)}
                            min={2}
                            max={Math.max(2, Math.floor((0.98 - insetBh) * 100))}
                            integer
                            onCommit={(v) =>
                              updateInset({
                                bounds: [insetBx, v / 100, insetBw, insetBh],
                              })
                            }
                          />
                        </div>
                        <div className="row-2">
                          <NumberField
                            label={isRu ? 'Ширина, %' : 'Width, %'}
                            locale={settings.locale}
                            value={Math.round(insetBw * 100)}
                            min={15}
                            max={Math.max(15, Math.floor((0.98 - insetBx) * 100))}
                            integer
                            onCommit={(v) =>
                              updateInset({
                                bounds: [insetBx, insetBy, v / 100, insetBh],
                              })
                            }
                          />
                          <NumberField
                            label={isRu ? 'Высота, %' : 'Height, %'}
                            locale={settings.locale}
                            value={Math.round(insetBh * 100)}
                            min={15}
                            max={Math.max(15, Math.floor((0.98 - insetBy) * 100))}
                            integer
                            onCommit={(v) =>
                              updateInset({
                                bounds: [insetBx, insetBy, insetBw, v / 100],
                              })
                            }
                          />
                        </div>
                        <p className="hint">
                          {isRu
                            ? 'Рамку врезки можно двигать мышью или стрелками (Alt+стрелки — размер), а также задать числами.'
                            : 'Move the inset frame with the mouse or arrow keys (Alt+arrows resize it), or enter values above.'}
                        </p>
                        <label className="check-row">
                          <input
                            type="checkbox"
                            checked={selectedDiff.inset.showBragg}
                            onChange={(e) => updateInset({ showBragg: e.target.checked })}
                          />
                          <span>{isRu ? 'Штрихи Брэгга на врезке' : 'Bragg ticks on inset'}</span>
                        </label>
                        <label className="check-row">
                          <input
                            type="checkbox"
                            checked={selectedDiff.inset.showDiff}
                            onChange={(e) => updateInset({ showDiff: e.target.checked })}
                          />
                          <span>
                            {isRu ? 'Разностная кривая на врезке' : 'Difference curve on inset'}
                          </span>
                        </label>
                      </div>
                    )}

                    <hr />
                    <h3 className="form-section-title">
                      {isRu ? 'Фазы образца' : 'Sample phases'}
                    </h3>
                    <p className="hint math-hint">
                      {isRu ? 'Матрежим: ' : 'Math syntax: '}
                      <code>Gd$_2$O$_3$: Yb$^{'{3+}'}$</code>{' '}
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => setHelpOpen(true)}
                      >
                        {isRu ? 'Справка' : 'Syntax help'}
                      </button>
                    </p>
                    {selectedDiff.phases.map((ph, phIdx) => {
                      const p1Warn = detectUnsymmetrizedP1Warning(ph.params, settings.locale);
                      const labelSource = ph.labelSource ?? 'formula';
                      const formula = ph.params?.chemicalFormula ?? null;
                      const duplicateFormula = Boolean(
                        labelSource === 'formula' && formula && duplicateFormulas.has(formula),
                      );
                      return (
                        <div key={`${ph.phaseId}-${phIdx}`} className="phase-card">
                          <div className="phase-card-row">
                            <label className="field phase-color-field">
                              <span>{isRu ? 'Цвет' : 'Color'}</span>
                              <input
                                type="color"
                                value={ph.color || '#1f77b4'}
                                aria-label={
                                  isRu
                                    ? `Цвет фазы ${phaseDisplayLabel(ph)}`
                                    : `Color of phase ${phaseDisplayLabel(ph)}`
                                }
                                onChange={(e) =>
                                  updatePanel(safeSelectedIdx, (d) => ({
                                    ...d,
                                    phases: d.phases.map((item, k) =>
                                      k === phIdx ? { ...item, color: e.target.value } : item,
                                    ),
                                  }))
                                }
                              />
                            </label>
                            <label className="field">
                              <span>{isRu ? 'Источник подписи' : 'Label source'}</span>
                              <select
                                value={labelSource}
                                onChange={(e) =>
                                  updatePanel(safeSelectedIdx, (d) => ({
                                    ...d,
                                    phases: d.phases.map((item, k) =>
                                      k === phIdx
                                        ? {
                                            ...item,
                                            labelSource: e.target.value === 'custom' ? 'custom' : 'formula',
                                          }
                                        : item,
                                    ),
                                  }))
                                }
                              >
                                <option value="formula">{isRu ? 'Формула' : 'Formula'}</option>
                                <option value="custom">{isRu ? 'Своё обозначение' : 'Custom label'}</option>
                              </select>
                            </label>
                          </div>
                          <label className="field">
                            <span>{isRu ? 'Своё обозначение' : 'Custom label'}</span>
                            <input
                              type="text"
                              value={ph.prettyName}
                              placeholder={ph.phaseId}
                              disabled={labelSource !== 'custom'}
                              onChange={(e) =>
                                updatePanel(safeSelectedIdx, (d) => ({
                                  ...d,
                                  phases: d.phases.map((item, k) =>
                                    k === phIdx ? { ...item, prettyName: e.target.value } : item,
                                  ),
                                }))
                              }
                            />
                          </label>
                          {ph.params && (
                            <div className="phase-meta">
                              <span>
                                {isRu ? 'Формула' : 'Formula'}: {formula ?? '—'}
                              </span>
                              <span>
                                {isRu ? 'Пространственная группа' : 'Space group'}:{' '}
                                {ph.params.SpaceGroup ?? '—'}
                              </span>
                            </div>
                          )}
                          {labelSource === 'formula' && !formula && (
                            <div className="warn-note">
                              {isRu
                                ? 'Формула недоступна — показано прежнее обозначение.'
                                : 'Formula unavailable — showing the previous label.'}
                            </div>
                          )}
                          {duplicateFormula && (
                            <div className="warn-note">
                              {isRu
                                ? 'Формула совпадает с другой фазой. '
                                : 'Formula matches another phase. '}
                              <button
                                type="button"
                                className="link-btn"
                                onClick={() =>
                                  updatePanel(safeSelectedIdx, (d) => ({
                                    ...d,
                                    phases: d.phases.map((item, k) =>
                                      k === phIdx
                                        ? {
                                            ...item,
                                            labelSource: 'custom',
                                            prettyName: formulaLabelWithSpaceGroup(item),
                                          }
                                        : item,
                                    ),
                                  }))
                                }
                              >
                                {isRu ? 'Добавить пространственную группу' : 'Add space group'}
                              </button>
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
                    <h3 className="form-section-title">
                      {isRu ? 'Компоновка' : 'Layout'}
                    </h3>
                    <label className="field">
                      <span>{isRu ? 'Режим компоновки' : 'Layout mode'}</span>
                      <select
                        value={settings.layoutMode}
                        onChange={(e) => {
                          const nextMode = e.target.value as LayoutMode;
                          const patch: Partial<PlotSettings> = { layoutMode: nextMode };
                          if (!panelLabelsManual) {
                            patch.showPanelLabels =
                              diffractograms.length > 1 && nextMode !== 'single';
                          }
                          updateSettings(patch);
                        }}
                      >
                        <option value="single">{isRu ? 'Одиночный (1×1)' : 'Single (1×1)'}</option>
                        <option value="grid">
                          {isRu ? 'Сетка панелей (R×C)' : 'Multi-panel grid'}
                        </option>
                        <option value="cascade">
                          {isRu ? 'Каскад (водопад)' : 'Cascade (waterfall)'}
                        </option>
                      </select>
                    </label>

                    {settings.layoutMode === 'grid' && (
                      <NumberField
                        label={isRu ? 'Число колонок' : 'Columns'}
                        locale={settings.locale}
                        value={settings.ncols}
                        min={1}
                        max={6}
                        integer
                        onCommit={(v) => updateSettings({ ncols: v })}
                      />
                    )}

                    {settings.layoutMode === 'cascade' && (
                      <NumberField
                        label={isRu ? 'Шаг сдвига каскада' : 'Cascade step factor'}
                        locale={settings.locale}
                        value={settings.cascadeStepFactor}
                        min={0.3}
                        max={3}
                        step={0.1}
                        onCommit={(v) => updateSettings({ cascadeStepFactor: v })}
                      />
                    )}

                    <h3 className="form-section-title">
                      {isRu ? 'Ось 2θ и размеры' : '2θ axis and sizes'}
                    </h3>
                    <label className="field">
                      <span>{isRu ? 'Ось 2θ между панелями' : '2θ axis scope'}</span>
                      <select
                        value={settings.xAxisScope}
                        onChange={(e) =>
                          updateSettings({ xAxisScope: e.target.value as XAxisScope })
                        }
                      >
                        <option value="shared">
                          {isRu ? 'Общая ось 2θ' : 'Shared 2θ axis'}
                        </option>
                        <option value="per-panel">
                          {isRu ? 'Индивидуальная на панель' : 'Per-panel 2θ'}
                        </option>
                      </select>
                    </label>

                    <div className="row-2">
                      <NumberField
                        label="2θ min"
                        locale={settings.locale}
                        value={settings.xlim[0]}
                        min={-360}
                        max={360}
                        step={1}
                        validate={(v) => rangeError(v, settings.xlim[1])}
                        onCommit={(v) => updateSettings({ xlim: [v, settings.xlim[1]] })}
                      />
                      <NumberField
                        label="2θ max"
                        locale={settings.locale}
                        value={settings.xlim[1]}
                        min={-360}
                        max={360}
                        step={1}
                        validate={(v) => rangeError(settings.xlim[0], v)}
                        onCommit={(v) => updateSettings({ xlim: [settings.xlim[0], v] })}
                      />
                    </div>

                    <label className="field">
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
                      <NumberField
                        label={isRu ? 'Ширина, мм' : 'Width, mm'}
                        locale={settings.locale}
                        value={settings.figureWidthMm}
                        min={60}
                        max={400}
                        integer
                        onCommit={(v) => updateSettings({ widthPreset: 'custom', figureWidthMm: v })}
                      />
                      <NumberField
                        label={isRu ? 'Высота панели, мм' : 'Panel height, mm'}
                        locale={settings.locale}
                        value={settings.panelHeightMm}
                        min={40}
                        max={250}
                        integer
                        onCommit={(v) => updateSettings({ panelHeightMm: v })}
                      />
                    </div>

                    <h3 className="form-section-title">
                      {isRu ? 'Шкала интенсивности' : 'Intensity scale'}
                    </h3>
                    <label className="field">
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
                        <option value="none">
                          {isRu ? 'Линейная (имп.)' : 'Linear (counts)'}
                        </option>
                        <option value="div1000">÷ 1000 (×10³)</option>
                        <option value="sqrt">√I</option>
                        <option value="log10">log₁₀(I)</option>
                      </select>
                    </label>

                    <label className="field">
                      <span>
                        {isRu ? 'Стиль разделителя единиц' : 'Unit separator style'}
                      </span>
                      <select
                        value={settings.unitSeparator}
                        onChange={(e) =>
                          handleUnitSepSwitch(e.target.value as UnitSeparatorStyle)
                        }
                      >
                        <option value="slash">
                          {isRu ? 'Косая черта (I / имп.)' : 'Slash (I / counts)'}
                        </option>
                        <option value="comma">
                          {isRu ? 'Запятая (I, имп.)' : 'Comma (I, counts)'}
                        </option>
                      </select>
                    </label>

                    <h3 className="form-section-title">
                      {isRu ? 'Подписи осей' : 'Axis labels'}
                    </h3>
                    <label className="field">
                      <span>{isRu ? 'Подпись оси X' : 'X-axis label'}</span>
                      <input
                        type="text"
                        value={settings.xlabel}
                        onChange={(e) => updateSettings({ xlabel: e.target.value })}
                      />
                    </label>
                    <label className="field">
                      <span>{isRu ? 'Подпись оси Y' : 'Y-axis label'}</span>
                      <input
                        type="text"
                        value={settings.ylabel}
                        onChange={(e) => updateSettings({ ylabel: e.target.value })}
                      />
                    </label>
                    <p className="hint math-hint">
                      {isRu ? 'Матрежим: ' : 'Math syntax: '}
                      <code>$I^{'{1/2}'}$, имп.$^{'{1/2}'}$</code>{' '}
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => setHelpOpen(true)}
                      >
                        {isRu ? 'Справка' : 'Syntax help'}
                      </button>
                    </p>
                  </div>
                )}

                {activeTab === 'styles' && (
                  <div className="form-stack">
                    <h3 className="form-section-title">
                      {isRu ? 'Кривые и шум' : 'Curves and noise'}
                    </h3>
                    <label className="check-row">
                      <input
                        type="checkbox"
                        checked={settings.showDiff}
                        onChange={(e) => updateSettings({ showDiff: e.target.checked })}
                      />
                      <span>
                        {isRu ? 'Разностная кривая (Iobs − Icalc)' : 'Difference curve (Iobs − Icalc)'}
                      </span>
                    </label>
                    <label className="check-row">
                      <input
                        type="checkbox"
                        checked={settings.showSigmaBand}
                        onChange={(e) => updateSettings({ showSigmaBand: e.target.checked })}
                      />
                      <span>
                        {isRu
                          ? 'Полоса счётной статистики ±3σ'
                          : 'Counting statistics ±3σ band'}
                      </span>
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
                        checked={settings.showRb}
                        onChange={(e) => updateSettings({ showRb: e.target.checked })}
                      />
                      <span>
                        {isRu ? 'R_B (оценка по Брэггу)' : 'R_B (Bragg estimate)'}
                      </span>
                    </label>

                    <h3 className="form-section-title">
                      {isRu ? 'Фазы и легенда' : 'Phases and legend'}
                    </h3>
                    <label className="check-row">
                      <input
                        type="checkbox"
                        checked={settings.showBragg}
                        onChange={(e) => updateSettings({ showBragg: e.target.checked })}
                      />
                      <span>
                        {isRu ? 'Штрихи Брэгга и легенда фаз' : 'Bragg ticks & phase legend'}
                      </span>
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
                        onChange={(e) =>
                          updateSettings({ showMolePercentage: e.target.checked })
                        }
                      />
                      <span>
                        {isRu ? 'Мольные доли фаз (с учётом Z)' : 'Mole percentages (using Z)'}
                      </span>
                    </label>
                    <div className="row-2">
                      <label className="field">
                        <span>Rwp</span>
                        <select
                          value={settings.showRwp}
                          onChange={(e) =>
                            updateSettings({ showRwp: e.target.value as RwpPlacement })
                          }
                        >
                          <option value="legend">
                            {isRu ? 'В легенде' : 'In legend'}
                          </option>
                          <option value="text">
                            {isRu ? 'Под заголовком' : 'In label'}
                          </option>
                          <option value="none">{isRu ? 'Скрыть' : 'Hide'}</option>
                        </select>
                      </label>
                      <label className="field">
                        <span>{isRu ? 'Сортировка фаз' : 'Phase order'}</span>
                        <select
                          value={settings.phaseOrdering}
                          onChange={(e) =>
                            updateSettings({
                              phaseOrdering: e.target.value as PhaseOrderingMode,
                            })
                          }
                        >
                          <option value="global">
                            {isRu ? 'Глобальная' : 'Global'}
                          </option>
                          <option value="weight">
                            {isRu ? 'По мас.%' : 'By weight'}
                          </option>
                        </select>
                      </label>
                    </div>
                    <div className="row-2">
                      <label className="field">
                        <span>{isRu ? 'Угол легенды' : 'Legend corner'}</span>
                        <select
                          value={settings.legendLoc}
                          onChange={(e) => updateSettings({ legendLoc: e.target.value })}
                        >
                          <option value="upper right">
                            {isRu ? 'Сверху справа' : 'Top right'}
                          </option>
                          <option value="upper left">
                            {isRu ? 'Сверху слева' : 'Top left'}
                          </option>
                        </select>
                      </label>
                      <label className="field">
                        <span>{isRu ? 'Выравнивание' : 'Alignment'}</span>
                        <select
                          value={settings.legendAlignment}
                          onChange={(e) =>
                            updateSettings({
                              legendAlignment: e.target.value as LegendAlignment,
                            })
                          }
                        >
                          <option value="left">{isRu ? 'По левому краю' : 'Left'}</option>
                          <option value="right">{isRu ? 'По правому краю' : 'Right'}</option>
                        </select>
                      </label>
                    </div>

                    <h3 className="form-section-title">
                      {isRu ? 'Метки и подписи' : 'Labels and captions'}
                    </h3>
                    <label className="check-row">
                      <input
                        type="checkbox"
                        checked={settings.showPanelLabels}
                        onChange={(e) => {
                          setPanelLabelsManual(true);
                          updateSettings({ showPanelLabels: e.target.checked });
                        }}
                      />
                      <span>
                        {isRu ? 'Нумерация панелей (a), (b)…' : 'Panel labels (a), (b)…'}
                      </span>
                    </label>
                    <label className="field">
                      <span>{isRu ? 'Положение меток (a), (b)' : 'Panel label position'}</span>
                      <select
                        value={settings.panelLabelPosition}
                        onChange={(e) =>
                          updateSettings({
                            panelLabelPosition: e.target.value as PanelLabelPosition,
                          })
                        }
                      >
                        <option value="inside">{isRu ? 'Внутри панели' : 'Inside'}</option>
                        <option value="outside">{isRu ? 'Снаружи панели' : 'Outside'}</option>
                      </select>
                    </label>

                    <h3 className="form-section-title">
                      {isRu ? 'Размеры и шрифт' : 'Sizes and typography'}
                    </h3>
                    <div className="row-2">
                      <NumberField
                        label={isRu ? 'Шрифт, pt' : 'Font size, pt'}
                        locale={settings.locale}
                        value={settings.baseFontSizePt}
                        min={6}
                        max={18}
                        step={0.5}
                        onCommit={(v) => updateSettings({ baseFontSizePt: v })}
                      />
                      <label className="field">
                        <span>{isRu ? 'Разрешение PNG' : 'PNG resolution'}</span>
                        <select
                          value={settings.dpi}
                          onChange={(e) =>
                            updateSettings({
                              dpi: Number(e.target.value) as 150 | 300 | 600,
                            })
                          }
                        >
                          <option value={150}>150 dpi</option>
                          <option value={300}>300 dpi</option>
                          <option value={600}>600 dpi</option>
                        </select>
                      </label>
                    </div>
                    <NumberField
                      label={isRu ? 'Размер маркера' : 'Marker size'}
                      locale={settings.locale}
                      value={settings.markerSize}
                      min={0.5}
                      max={10}
                      step={0.5}
                      onCommit={(v) => updateSettings({ markerSize: v })}
                    />
                    <button
                      type="button"
                      className="btn"
                      onClick={() => ttfInputRef.current?.click()}
                    >
                      {pdfFont
                        ? isRu
                          ? `Шрифт PDF: ${pdfFont.fileName} (заменить…)`
                          : `PDF font: ${pdfFont.fileName} (replace…)`
                        : isRu
                          ? 'Загрузить TTF-шрифт для PDF…'
                          : 'Load TTF font for PDF…'}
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

                    <h3 className="form-section-title">
                      {isRu ? 'Цвета кривых' : 'Curve colors'}
                    </h3>
                    <div className="row-3">
                      <label className="field">
                        <span>{isRu ? 'Наблюдаемая' : 'Observed'}</span>
                        <input
                          type="color"
                          value={settings.colorObs}
                          onChange={(e) => updateSettings({ colorObs: e.target.value })}
                        />
                      </label>
                      <label className="field">
                        <span>{isRu ? 'Расчётная' : 'Calculated'}</span>
                        <input
                          type="color"
                          value={settings.colorCalc}
                          onChange={(e) => updateSettings({ colorCalc: e.target.value })}
                        />
                      </label>
                      <label className="field">
                        <span>{isRu ? 'Разностная' : 'Difference'}</span>
                        <input
                          type="color"
                          value={settings.colorDiff}
                          onChange={(e) => updateSettings({ colorDiff: e.target.value })}
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </aside>

        <main className="canvas-area">
          {diffractograms.length === 0 ? (
            <section className="empty-state" aria-labelledby="empty-state-title">
              <h1 id="empty-state-title">
                {isRu ? 'Начните с файла дифрактограммы' : 'Start with a diffractogram file'}
              </h1>
              <p className="empty-state-text">
                {isRu
                  ? 'Вся обработка идёт в браузере: файлы не отправляются на сервер. После загрузки появится график, таблица параметров и настройки оформления.'
                  : 'Everything runs locally in your browser: files are never uploaded. After loading you get the figure, the parameter table, and styling controls.'}
              </p>
              <button
                type="button"
                className="btn primary btn-large"
                disabled={isLoading}
                onClick={openFileDialog}
              >
                {isLoading
                  ? isRu
                    ? 'Чтение…'
                    : 'Reading…'
                  : isRu
                    ? 'Загрузить файлы…'
                    : 'Load files…'}
              </button>
              <ul className="empty-formats">
                <li>
                  {isRu
                    ? 'HighScore Plus: .HPF, .BAK (бинарный формат v6)'
                    : 'HighScore Plus: .HPF, .BAK (binary format v6)'}
                </li>
                <li>
                  {isRu
                    ? 'Текстовый экспорт HighScore Plus: *_XRD_Export.txt'
                    : 'HighScore Plus text export: *_XRD_Export.txt'}
                </li>
                <li>
                  {isRu
                    ? 'Сохранённый проект xrdplot: .json'
                    : 'Saved xrdplot project: .json'}
                </li>
              </ul>
              <p className="hint">
                {isRu
                  ? 'Файлы также можно перетащить в любое место окна.'
                  : 'You can also drop files anywhere in the window.'}
              </p>
            </section>
          ) : (
            <>
              <div className="paper-card">
                {selectedDiff?.legendOffset && (
                  <div className="figure-toolbar">
                    <span className="hint">
                      {isRu ? 'Легенда сдвинута' : 'Legend moved'}
                    </span>
                    <button
                      type="button"
                      className="btn"
                      onClick={() =>
                        updatePanel(safeSelectedIdx, (d) => ({ ...d, legendOffset: null }))
                      }
                    >
                      {isRu ? 'Сбросить положение легенды' : 'Reset legend position'}
                    </button>
                  </div>
                )}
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
                      {isRu
                        ? 'Кристаллографическая таблица параметров'
                        : 'Rietveld Parameter Table'}
                    </strong>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => void handleCopyTableHtml()}
                    >
                      {isRu ? 'Копировать таблицу для Word' : 'Copy table for Word'}
                    </button>
                  </div>
                  <div className="table-scroll">
                    <table className="param-table">
                      <thead>
                        <tr>
                          {tableHeaders.map((h, hIdx) => (
                            <th
                              key={h}
                              className={numericHeaderIdx.has(hIdx) ? 'num' : undefined}
                            >
                              {h}
                            </th>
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
                            <td className="num">{row.weightCell}</td>
                            {settings.showMolePercentage && (
                              <td className="num">{row.moleCell}</td>
                            )}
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
                            <td className="num">{row.statsCell}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </>
          )}
        </main>
      </div>

      <HelpModal open={helpOpen} locale={settings.locale} onClose={() => setHelpOpen(false)} />
      <DiagnosticLogModal
        open={logOpen}
        locale={settings.locale}
        entries={diagnosticLog}
        canRestore={lastClearedLog !== null && lastClearedLog.length > 0}
        onRestore={handleRestoreLog}
        onClose={() => setLogOpen(false)}
        onClear={handleClearLog}
        onCopyText={(text) => void handleCopyDiagnosticLog(text)}
        onDownloadText={handleDownloadDiagnosticLog}
      />
    </div>
  );
};

export default App;
