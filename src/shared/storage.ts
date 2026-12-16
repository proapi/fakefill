import { api } from './api';
import { emptyRules, type FieldRules } from './rules';
import { emptyDefaultConfig, emptyGenerators, isDefaultGeneratorId, type GeneratorsData } from './generators-list';
import type { Dataset } from './csv';
import type { UiLanguage } from './i18n';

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

/** A page-load URL list entry: a URL prefix (with * wildcards), or a RegEx on the full URL. */
export interface UrlPattern {
  pattern: string;
  regex: boolean;
}

export interface PageLoadSettings {
  /** Fill all fields when a page loads. */
  enabled: boolean;
  /** Also fill fields added to the page later. */
  monitor: boolean;
  /** blacklist: every page except the listed ones; whitelist: only the listed ones. */
  mode: 'blacklist' | 'whitelist';
  urls: UrlPattern[];
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function isValidRegexPattern(s: string): boolean {
  try {
    new RegExp(s);
    return true;
  } catch {
    return false;
  }
}

/** Whether a URL-list entry matches href. */
export function urlPatternMatches(u: UrlPattern, href: string): boolean {
  const p = u.pattern.trim();
  if (!p) return false;
  if (u.regex) {
    try {
      return new RegExp(p).test(href);
    } catch {
      return false;
    }
  }
  const re = new RegExp('^' + p.split('*').map(escapeRegex).join('.*'), 'i');
  return re.test(href);
}

/** Whether page-load filling applies to href. */
export function pageLoadApplies(p: PageLoadSettings, href: string): boolean {
  if (!p.enabled) return false;
  const listed = p.urls.some((u) => urlPatternMatches(u, href));
  return p.mode === 'whitelist' ? listed : !listed;
}

export interface Settings {
  /** Language of Fakefill's own interface. */
  uiLanguage: UiLanguage;
  /** Language of the generated data. */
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
  pageLoad: PageLoadSettings;
  /** Developer option: also fire keydown/keyup around each text fill. */
  keyEvents: boolean;
}

export interface StoredData {
  version: number;
  /** Overrides of the default generators, and custom generators. */
  generators: GeneratorsData;
  fields: FieldRules;
  settings: Settings;
  /** CSV tables for fakeData.getDatasetValue(). */
  datasets: Dataset[];
}

export const SCHEMA_VERSION = 4;
export const STORAGE_KEY = 'data';

export const emptyShortcut = (): Shortcut => ({ combo: null, action: 'fillField', generator: 'fullName' });

export const DEFAULT_SETTINGS: Settings = {
  uiLanguage: 'auto',
  locale: 'en',
  fillFieldModifiers: { meta: true, ctrl: false, alt: false, shift: false },
  fillFormModifiers: { meta: true, ctrl: false, alt: false, shift: true },
  ignoreAutocompleteOff: false,
  iconAction: 'popup',
  contextMenu: true,
  shortcuts: Array.from({ length: SHORTCUT_SLOTS }, emptyShortcut),
  pageLoad: { enabled: false, monitor: true, mode: 'whitelist', urls: [] },
  keyEvents: false,
};

function cloneSettings(s: Settings): Settings {
  return {
    ...s,
    fillFieldModifiers: { ...s.fillFieldModifiers },
    fillFormModifiers: { ...s.fillFormModifiers },
    shortcuts: s.shortcuts.map((x) => ({ ...x, combo: x.combo && { ...x.combo } })),
    pageLoad: { ...s.pageLoad, urls: s.pageLoad.urls.map((u) => ({ ...u })) },
  };
}

export function defaultData(): StoredData {
  return { version: SCHEMA_VERSION, generators: emptyGenerators(), fields: emptyRules(), settings: cloneSettings(DEFAULT_SETTINGS), datasets: [] };
}

/** Migrations keyed by the version they upgrade from. Add one per schema bump. */
const MIGRATIONS: Record<number, (data: any) => any> = {
  // v2: rules, icon action, context menu and shortcut settings (all filled in from defaults).
  1: (d) => ({ ...d, version: 2 }),
  // v3: generators become { defaults, custom } (v2 always stored []); page-load settings.
  2: (d) => ({ ...d, version: 3, generators: Array.isArray(d.generators) ? emptyGenerators() : d.generators }),
  // v4: datasets; keyEvents setting (default filled in).
  3: (d) => ({ ...d, version: 4, datasets: [] }),
};

function normalizeDatasets(raw: unknown): Dataset[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x: any) => x && typeof x.id === 'string' && typeof x.name === 'string' && Array.isArray(x.columns) && Array.isArray(x.rows))
    .map((x: any) => ({
      id: x.id,
      name: x.name,
      columns: x.columns.map(String),
      rows: x.rows.filter(Array.isArray).map((r: unknown[]) => x.columns.map((_: unknown, i: number) => String(r[i] ?? ''))),
    }));
}

function normalizeGenerators(raw: any): GeneratorsData {
  const out = emptyGenerators();
  if (!raw || typeof raw !== 'object') return out;
  if (raw.defaults && typeof raw.defaults === 'object') {
    for (const [id, c] of Object.entries(raw.defaults as Record<string, any>)) {
      if (!isDefaultGeneratorId(id) || !c || typeof c !== 'object') continue;
      out.defaults[id] = { ...emptyDefaultConfig(), ...c, options: { ...(c.options ?? {}) } };
    }
  }
  if (Array.isArray(raw.custom)) {
    out.custom = raw.custom
      .filter((g: any) => g && typeof g.id === 'string' && typeof g.name === 'string')
      .map((g: any) => ({ id: g.id, name: g.name, code: String(g.code ?? ''), locale: g.locale === 'en' || g.locale === 'pl' ? g.locale : '' }));
  }
  return out;
}

function normalizePageLoad(raw: any): PageLoadSettings {
  const base = DEFAULT_SETTINGS.pageLoad;
  const p = raw && typeof raw === 'object' ? raw : {};
  return {
    enabled: typeof p.enabled === 'boolean' ? p.enabled : base.enabled,
    monitor: typeof p.monitor === 'boolean' ? p.monitor : base.monitor,
    mode: p.mode === 'blacklist' ? 'blacklist' : 'whitelist',
    urls: Array.isArray(p.urls)
      ? p.urls.filter((u: any) => u && typeof u.pattern === 'string').map((u: any) => ({ pattern: u.pattern, regex: !!u.regex }))
      : [],
  };
}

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
    generators: normalizeGenerators(d.generators),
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
      pageLoad: normalizePageLoad(s.pageLoad),
      uiLanguage: s.uiLanguage === 'en' || s.uiLanguage === 'pl' ? s.uiLanguage : 'auto',
      keyEvents: typeof s.keyEvents === 'boolean' ? s.keyEvents : base.settings.keyEvents,
    },
    datasets: normalizeDatasets(d.datasets),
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
