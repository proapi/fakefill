import { api } from './api';

export type Locale = 'en' | 'pl';

export interface Modifiers {
  meta: boolean;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
}

export interface Settings {
  locale: Locale;
  /** Modifiers held during a double-click that fill one field. */
  fillFieldModifiers: Modifiers;
  /** Modifiers held during a double-click that fill the field's form. */
  fillFormModifiers: Modifiers;
  /** Developer option: skip fields with autocomplete="off" in form and page fills. */
  ignoreAutocompleteOff: boolean;
}

export interface StoredData {
  version: number;
  /** Custom generators and overrides (M3). */
  generators: unknown[];
  /** Field rules (M2). */
  fields: { named: Record<string, unknown>; unnamed: unknown[]; option: unknown[] };
  settings: Settings;
}

export const SCHEMA_VERSION = 1;
export const STORAGE_KEY = 'data';

export const DEFAULT_SETTINGS: Settings = {
  locale: 'en',
  fillFieldModifiers: { meta: true, ctrl: false, alt: false, shift: false },
  fillFormModifiers: { meta: true, ctrl: false, alt: false, shift: true },
  ignoreAutocompleteOff: false,
};

function cloneSettings(s: Settings): Settings {
  return { ...s, fillFieldModifiers: { ...s.fillFieldModifiers }, fillFormModifiers: { ...s.fillFormModifiers } };
}

export function defaultData(): StoredData {
  return {
    version: SCHEMA_VERSION,
    generators: [],
    fields: { named: {}, unnamed: [], option: [] },
    settings: cloneSettings(DEFAULT_SETTINGS),
  };
}

/** Migrations keyed by the version they upgrade from. Add one per schema bump. */
const MIGRATIONS: Record<number, (data: any) => any> = {};

/** Upgrades stored data to the current schema and fills in anything missing with defaults. */
export function migrate(raw: unknown): StoredData {
  const base = defaultData();
  if (!raw || typeof raw !== 'object') return base;
  let d = raw as any;
  if (typeof d.version !== 'number' || d.version < 1) d = { ...d, version: 1 };
  while (d.version < SCHEMA_VERSION) {
    const step = MIGRATIONS[d.version];
    if (!step) break;
    d = step(d);
  }
  const s = d.settings ?? {};
  return {
    version: Math.max(d.version, SCHEMA_VERSION),
    generators: Array.isArray(d.generators) ? d.generators : base.generators,
    fields: { ...base.fields, ...(d.fields ?? {}) },
    settings: {
      ...base.settings,
      ...s,
      fillFieldModifiers: { ...base.settings.fillFieldModifiers, ...(s.fillFieldModifiers ?? {}) },
      fillFormModifiers: { ...base.settings.fillFormModifiers, ...(s.fillFormModifiers ?? {}) },
    },
  };
}

export interface StorageAreaLike {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

const localArea = (): StorageAreaLike | undefined => api?.storage?.local as StorageAreaLike | undefined;

/** Reads (and, when the schema changed, rewrites) the stored data. */
export async function loadData(area: StorageAreaLike | undefined = localArea()): Promise<StoredData> {
  if (!area) return defaultData();
  const raw = (await area.get(STORAGE_KEY))[STORAGE_KEY];
  const data = migrate(raw);
  if (JSON.stringify(raw) !== JSON.stringify(data)) await area.set({ [STORAGE_KEY]: data });
  return data;
}

export async function saveData(data: StoredData, area: StorageAreaLike | undefined = localArea()): Promise<void> {
  await area?.set({ [STORAGE_KEY]: data });
}

export function matchesModifiers(
  e: { metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean },
  m: Modifiers,
): boolean {
  return e.metaKey === m.meta && e.ctrlKey === m.ctrl && e.altKey === m.alt && e.shiftKey === m.shift;
}
