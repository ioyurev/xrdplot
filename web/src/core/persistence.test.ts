import { describe, expect, it } from 'vitest';
import { Diffractogram, createDefaultPlotSettings } from './models';
import {
  DRAFT_STORAGE_KEY,
  DraftStorage,
  clearDraft,
  loadDraft,
  parseDraft,
  saveDraft,
} from './persistence';

function memoryStorage(initial: Record<string, string> = {}): DraftStorage {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

const sampleDiffractogram = {
  id: 'sample-1',
  title: 'Sample',
  sourceFileName: 'sample.HPF',
  x: [20, 21],
  phases: [],
} as unknown as Diffractogram;

describe('persistence draft', () => {
  it('round-trips settings, locale, panels and manual label flag', () => {
    const storage = memoryStorage();
    const settings = { ...createDefaultPlotSettings('en'), ncols: 3 };
    const saved = saveDraft(
      {
        version: 1,
        settings,
        diffractograms: [sampleDiffractogram],
        panelLabelsManual: true,
      },
      storage,
    );
    expect(saved).toBe(true);
    const loaded = loadDraft(storage);
    expect(loaded).not.toBeNull();
    expect(loaded?.settings.locale).toBe('en');
    expect(loaded?.settings.ncols).toBe(3);
    expect(loaded?.diffractograms).toHaveLength(1);
    expect(loaded?.panelLabelsManual).toBe(true);
  });

  it('migrates old drafts without labelSource to formula labels preserving custom text', () => {
    const parsed = parseDraft(
      JSON.stringify({
        version: 1,
        settings: { locale: 'ru' },
        diffractograms: [
          {
            id: 'old',
            sourceFileName: 'old.hpf',
            title: 'Old',
            x: [1],
            phases: [
              {
                phaseId: 'Phase_1',
                angles: [],
                prettyName: 'Моё имя',
                color: '#000',
                params: { chemicalFormula: 'Nd2Se3' },
              },
            ],
          },
        ],
      }),
    );
    expect(parsed?.diffractograms[0].phases[0].labelSource).toBe('formula');
    expect(parsed?.diffractograms[0].phases[0].prettyName).toBe('Моё имя');
    expect(parsed?.diffractograms[0].phases[0].params?.chemicalFormula).toBe('Nd2Se3');
  });

  it('returns null for corrupted payloads and unknown versions', () => {
    expect(parseDraft('{not json')).toBeNull();
    expect(parseDraft(JSON.stringify({ version: 2, settings: {} }))).toBeNull();
    expect(parseDraft(null)).toBeNull();
  });

  it('fills missing settings from locale defaults', () => {
    const parsed = parseDraft(
      JSON.stringify({
        version: 1,
        settings: { locale: 'en', ncols: 4 },
        diffractograms: [],
        panelLabelsManual: false,
      }),
    );
    expect(parsed).not.toBeNull();
    expect(parsed?.settings.locale).toBe('en');
    expect(parsed?.settings.ncols).toBe(4);
    expect(parsed?.settings.layoutMode).toBe(createDefaultPlotSettings('en').layoutMode);
    expect(parsed?.settings.xlabel).toBe(createDefaultPlotSettings('en').xlabel);
  });

  it('replaces an invalid locale with ru defaults', () => {
    const parsed = parseDraft(
      JSON.stringify({
        version: 1,
        settings: { locale: 'de' },
        diffractograms: [],
      }),
    );
    expect(parsed?.settings.locale).toBe('ru');
  });

  it('reports save failure on quota errors without throwing', () => {
    const failing: DraftStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => undefined,
    };
    const saved = saveDraft(
      {
        version: 1,
        settings: createDefaultPlotSettings('ru'),
        diffractograms: [],
        panelLabelsManual: false,
      },
      failing,
    );
    expect(saved).toBe(false);
    expect(loadDraft(failing)).toBeNull();
  });

  it('clears the stored draft', () => {
    const storage = memoryStorage({ [DRAFT_STORAGE_KEY]: '{}' });
    clearDraft(storage);
    expect(storage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
  });
});
