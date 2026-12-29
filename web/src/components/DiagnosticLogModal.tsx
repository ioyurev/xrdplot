import React, { useMemo, useRef } from 'react';
import { DiagnosticLevel, UiLocale } from '../core/models';
import { useModalFocus } from './useModalFocus';

export interface DiagnosticLogEntry {
  id: string;
  timestamp: string;
  fileName: string;
  level: DiagnosticLevel;
  code: string;
  message: string;
}

export interface DiagnosticLogModalProps {
  open: boolean;
  locale: UiLocale;
  entries: DiagnosticLogEntry[];
  canRestore: boolean;
  onRestore: () => void;
  onClose: () => void;
  onClear: () => void;
  onCopyText: (text: string) => void;
  onDownloadText: (text: string) => void;
}

export function formatDiagnosticLogText(
  entries: DiagnosticLogEntry[],
  locale: UiLocale,
): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'node/test';
  const header = [
    `xrdplot-web diagnostic log (locale=${locale})`,
    `User-Agent: ${ua}`,
    `Generated: ${new Date().toISOString()}`,
    `Entries: ${entries.length}`,
    '---',
  ];
  const rows = entries.map(
    (e) => `[${e.timestamp}] [${e.level.toUpperCase()}] [${e.fileName}] ${e.code}: ${e.message}`,
  );
  return [...header, ...rows].join('\n');
}

export function formatLocalTimestamp(timestamp: string, locale: UiLocale): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return timestamp;
  try {
    return new Intl.DateTimeFormat(locale === 'ru' ? 'ru-RU' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'medium',
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

export const DiagnosticLogModal: React.FC<DiagnosticLogModalProps> = ({
  open,
  locale,
  entries,
  canRestore,
  onRestore,
  onClose,
  onClear,
  onCopyText,
  onDownloadText,
}) => {
  const isRu = locale === 'ru';
  const containerRef = useRef<HTMLDivElement | null>(null);
  useModalFocus(open, containerRef, onClose);
  const formattedText = useMemo(
    () => formatDiagnosticLogText(entries, locale),
    [entries, locale],
  );

  if (!open) return null;
  const titleId = 'log-modal-title';

  return (
    <div className="modal-backdrop">
      <div
        ref={containerRef}
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="modal-head">
          <h2 id={titleId}>
            {isRu ? 'Диагностический журнал загрузки' : 'Diagnostic Loading Log'}
          </h2>
        </div>

        <div className="modal-body">
          <div className="log-toolbar">
            <button
              type="button"
              className="btn primary"
              disabled={entries.length === 0}
              onClick={() => onCopyText(formattedText)}
            >
              {isRu ? 'Копировать журнал' : 'Copy log'}
            </button>
            <button
              type="button"
              className="btn"
              disabled={entries.length === 0}
              onClick={() => onDownloadText(formattedText)}
            >
              {isRu ? 'Скачать .TXT' : 'Download .TXT'}
            </button>
            {entries.length === 0 && canRestore && (
              <button type="button" className="btn" onClick={onRestore}>
                {isRu ? 'Вернуть записи' : 'Restore entries'}
              </button>
            )}
            <span className="log-toolbar-spacer" />
            <button
              type="button"
              className="btn danger"
              disabled={entries.length === 0}
              onClick={onClear}
            >
              {isRu ? 'Очистить' : 'Clear'}
            </button>
          </div>

          <p className="hint">
            {isRu
              ? 'Журнал фиксирует технические сведения разбора .HPF / .TXT (без путей локальных папок). Очистку журнала можно отменить кнопкой «Вернуть записи»; для передачи разработчику скопируйте или скачайте журнал.'
              : 'The log records technical parsing details for .HPF / .TXT files (without local folder paths). Clearing the log can be undone with “Restore entries”; copy or download the log to share it with the developer.'}
          </p>

          {entries.length === 0 ? (
            <p className="hint log-empty">
              {isRu ? 'Записей пока нет. Загрузите файл данных.' : 'No entries yet. Load a data file.'}
            </p>
          ) : (
            <div className="log-list">
              {entries.map((entry) => (
                <div key={entry.id} className="log-row">
                  <div className="log-row-meta">
                    <span className={`log-badge ${entry.level}`}>{entry.level.toUpperCase()}</span>
                    <strong>{entry.fileName}</strong>
                    <code>{entry.code}</code>
                    <span className="hint" title={entry.timestamp}>
                      {formatLocalTimestamp(entry.timestamp, locale)}
                    </span>
                  </div>
                  <div className="log-row-msg">{entry.message}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="modal-foot">
          <button type="button" className="btn primary" onClick={onClose}>
            {isRu ? 'Закрыть' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
