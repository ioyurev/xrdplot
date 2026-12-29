import { Diffractogram, PlotSettings, UiLocale, createDefaultPlotSettings, normalizePhaseLabels } from './models';

export interface DraftState {
  version: 1;
  settings: PlotSettings;
  diffractograms: Diffractogram[];
  panelLabelsManual: boolean;
}

export type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const DRAFT_STORAGE_KEY = 'xrdplot:draft:v1';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isDiffractogramLike(value: unknown): value is Diffractogram {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    Array.isArray(value.x) &&
    Array.isArray(value.phases)
  );
}

export function parseDraft(raw: string | null): DraftState | null {
  if (raw === null || raw === '') return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.version !== 1) return null;
    if (!isRecord(parsed.settings)) return null;
    const locale: UiLocale = parsed.settings.locale === 'en' ? 'en' : 'ru';
    const defaults = createDefaultPlotSettings(locale);
    const storedSettings = parsed.settings as Partial<PlotSettings>;
    const settings: PlotSettings = { ...defaults, ...storedSettings, locale };
    const diffractograms = Array.isArray(parsed.diffractograms)
      ? parsed.diffractograms.filter(isDiffractogramLike).map(normalizePhaseLabels)
      : [];
    const panelLabelsManual = parsed.panelLabelsManual === true;
    return { version: 1, settings, diffractograms, panelLabelsManual };
  } catch {
    return null;
  }
}

function resolveStorage(storage?: DraftStorage): DraftStorage | null {
  if (storage) return storage;
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadDraft(storage?: DraftStorage): DraftState | null {
  const target = resolveStorage(storage);
  if (!target) return null;
  try {
    return parseDraft(target.getItem(DRAFT_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function saveDraft(state: DraftState, storage?: DraftStorage): boolean {
  const target = resolveStorage(storage);
  if (!target) return false;
  try {
    target.setItem(DRAFT_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearDraft(storage?: DraftStorage): void {
  const target = resolveStorage(storage);
  if (!target) return;
  try {
    target.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // Хранилище недоступно (приватный режим/запрет) — черновик не очистить.
  }
}
