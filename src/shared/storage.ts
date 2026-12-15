import { api } from './api';
import { emptyRules, type FieldRules } from './rules';

export type Locale = 'en' | 'pl';

export interface Modifiers {
  meta: boolean;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
}

export type IconAction = 'popup' | 'options' | 'fillField' | 'fillForm' | 'fillPage';

export interface KeyCombo extends Modifiers {
  /** KeyboardEvent.code (layout-independent), e.g. "KeyF", "Digit1". */
  code: string;
  /** KeyboardEvent.key when recorded, for display. */
  key: string;
}

export type ShortcutAction = 'fillField' | 'fillForm' | 'fillPage' | 'manageField' | 'openOptions' | 'generator';

export interface Shortcut {
  combo: KeyCombo | null;
  action: ShortcutAction;
  /** Generator id for action "generator". */
  generator: string;
}

export const SHORTCUT_SLOTS = 10;

export interface Settings {
  locale: Locale;
  /** Modifiers held during a double-click that fill one field. */
  fillFieldModifiers: Modifiers;
  /** Modifiers held during a double-click that fill the field's form. */
  fillFormModifiers: Modifiers;
  /** Developer option: skip fields with autocomplete="off" in form and page fills. */
  ignoreAutocompleteOff: boolean;
  /** What the toolbar button does. */
  iconAction: IconAction;
  /** Show the Fakefill context menu. */
  contextMenu: boolean;
  /** Configurable keyboard shortcuts, handled by the content script. */
  shortcuts: Shortcut[];
}

export interface StoredData {
  version: number;
  /** Custom generators and overrides (M3). */
  generators: unknown[];
  fields: FieldRules;
  settings: Settings;
}

export const SCHEMA_VERSION = 2;
export const STORAGE_KEY = 'data';

export const emptyShortcut = (): Shortcut => ({ combo: null, action: 'fillField', generator: 'fullName' });

export const DEFAULT_SETTINGS: Settings = {
  locale: 'en',
  fillFieldModifiers: { meta: true, ctrl: false, alt: false, shift: false },
  fillFormModifiers: { meta: true, ctrl: false, alt: false, shift: true },
  ignoreAutocompleteOff: false,
  iconAction: 'popup',
  contextMenu: true,
  shortcuts: Array.from({ length: SHORTCUT_SLOTS }, emptyShortcut),
};

function cloneSettings(s: Settings): Settings {
  return {
    ...s,
    fillFieldModifiers: { ...s.fillFieldModifiers },
    fillFormModifiers: { ...s.fillFormModifiers },
    shortcuts: s.shortcuts.map((x) => ({ ...x, combo: x.combo && { ...x.combo } })),
  };
}

export function defaultData(): StoredData {
  return { version: SCHEMA_VERSION, generators: [], fields: emptyRules(), settings: cloneSettings(DEFAULT_SETTINGS) };
}

/** Migrations keyed by the version they upgrade from. Add one per schema bump. */
const MIGRATIONS: Record<number, (data: any) => any> = {
  // v2: rules, icon action, context menu and shortcut settings (all filled in from defaults).
  1: (d) => ({ ...d, version: 2 }),
};

function normalizeShortcuts(raw: unknown): Shortcut[] {
  const list = Array.isArray(raw) ? raw : [];
  return Array.from({ length: SHORTCUT_SLOTS }, (_, i) => ({ ...emptyShortcut(), ...(list[i] ?? {}) }));
}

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
  const f = d.fields ?? {};
  return {
    version: Math.max(d.version, SCHEMA_VERSION),
    generators: Array.isArray(d.generators) ? d.generators : base.generators,
    fields: {
      named: f.named && typeof f.named === 'object' && !Array.isArray(f.named) ? f.named : {},
      unnamed: Array.isArray(f.unnamed) ? f.unnamed : [],
      option: Array.isArray(f.option) ? f.option : [],
    },
    settings: {
      ...base.settings,
      ...s,
      fillFieldModifiers: { ...base.settings.fillFieldModifiers, ...(s.fillFieldModifiers ?? {}) },
      fillFormModifiers: { ...base.settings.fillFormModifiers, ...(s.fillFormModifiers ?? {}) },
      shortcuts: normalizeShortcuts(s.shortcuts),
    },
  };
}

export interface StorageAreaLike {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

const localArea = (): StorageAreaLike | undefined => api?.storage?.local as StorageAreaLike | undefined;

/** Reads (and, when the schema changed, rewrites) the stored data. */
/** Written by the background page after (re)building the context menu; shown in Options. */
export const MENU_STATUS_KEY = 'fakefill.menuStatus';
export interface MenuStatus {
  at: number;
  enabled: boolean;
  created: number;
  errors: string[];
}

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

/** Load, change, save. Returns the saved data. */
export async function updateData(change: (d: StoredData) => void, area: StorageAreaLike | undefined = localArea()): Promise<StoredData> {
  const d = await loadData(area);
  change(d);
  await saveData(d, area);
  return d;
}

type ModifierState = { metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean };

export function matchesModifiers(e: ModifierState, m: Modifiers): boolean {
  return e.metaKey === m.meta && e.ctrlKey === m.ctrl && e.altKey === m.alt && e.shiftKey === m.shift;
}

export function comboMatches(e: ModifierState & { code: string }, c: KeyCombo): boolean {
  return e.code === c.code && matchesModifiers(e, c);
}

export function modifiersLabel(m: Modifiers): string {
  return (m.ctrl ? '⌃' : '') + (m.alt ? '⌥' : '') + (m.shift ? '⇧' : '') + (m.meta ? '⌘' : '');
}

export function comboLabel(c: KeyCombo): string {
  let key = c.code;
  if (key.startsWith('Key')) key = key.slice(3);
  else if (key.startsWith('Digit')) key = key.slice(5);
  else if (c.key.length === 1) key = c.key.toUpperCase();
  return modifiersLabel(c) + key;
}
