import React, { useMemo } from 'react';
import { DiagnosticLevel, UiLocale } from '../core/models';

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

export const DiagnosticLogModal: React.FC<DiagnosticLogModalProps> = ({
  open,
  locale,
  entries,
  onClose,
  onClear,
  onCopyText,
  onDownloadText,
}) => {
  const isRu = locale === 'ru';
  const formattedText = useMemo(
    () => formatDiagnosticLogText(entries, locale),
    [entries, locale],
  );

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={isRu ? 'Диагностический журнал' : 'Diagnostic Log'}
      onClick={onClose}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{isRu ? 'Диагностический журнал загрузки' : 'Diagnostic Loading Log'}</h2>
          <button type="button" className="close-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <div className="modal-body">
          <div className="log-toolbar">
            <button
              type="button"
              className="btn primary"
              disabled={entries.length === 0}
              onClick={() => onCopyText(formattedText)}
            >
              {isRu ? 'Копировать лог' : 'Copy log'}
            </button>
            <button
              type="button"
              className="btn"
              disabled={entries.length === 0}
              onClick={() => onDownloadText(formattedText)}
            >
              {isRu ? 'Скачать .TXT' : 'Download .TXT'}
            </button>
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
              ? 'Журнал фиксирует технические сведения разбора .HPF / .TXT (без путей локальных папок). При проблеме скопируйте или скачайте этот лог и передайте разработчику.'
              : 'The log records technical parsing details for .HPF / .TXT files (without local folder paths). Copy or download this log to share with the developer if an issue occurs.'}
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
                    <span className="hint">{entry.timestamp}</span>
                  </div>
                  <div className="log-row-msg">{entry.message}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
