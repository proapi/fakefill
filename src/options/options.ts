import { api } from '../shared/api';
import { generatorChoices, setCustomGenerators } from '../shared/generators-list';
import { setUiLanguage, t, translatePage, type Text, type UiLanguage } from '../shared/i18n';
import type { App } from './app';
import { renderBackup } from './backup';
import { renderDatasets } from './datasets';
import { renderGenerators } from './generators';
import { checkbox, empty, h, selectOf, setting, table } from './ui';
import {
  describeAction,
  isValidRegex,
  namedKey,
  type FieldRules,
  type Locator,
  type NamedRule,
  type OptionAction,
  type OptionRule,
  type SelectorType,
  type TextAction,
  type UnnamedRule,
} from '../shared/rules';
import {
  comboLabel,
  loadData,
  MENU_STATUS_KEY,
  migrate,
  STORAGE_KEY,
  updateData,
  type IconAction,
  type KeyCombo,
  type Locale,
  type MenuStatus,
  type Modifiers,
  type ShortcutAction,
  type StoredData,
  isValidRegexPattern,
} from '../shared/storage';

const content = document.getElementById('content')!;
let data: StoredData;
type Tab = 'generators' | 'fields' | 'datasets' | 'settings' | 'backup';
const TABS: Tab[] = ['generators', 'fields', 'datasets', 'settings', 'backup'];
let tab: Tab = TABS.find((x) => '#' + x === location.hash) ?? 'fields';
/** Row being edited ("named:<key>", "unnamed:<id>", "option:<id>"); re-renders keep it open. */
let editing: string | null = null;

function flash(): void {
  const s = document.getElementById('saved')!;
  s.hidden = false;
  setTimeout(() => (s.hidden = true), 1000);
}

async function save(change: (d: StoredData) => void): Promise<void> {
  data = await updateData(change);
  render();
  flash();
}

// ---------------------------------------------------------------- fields

function textActionEditor(a: TextAction) {
  const sel = h('select', {});
  const choices = generatorChoices();
  for (const g of choices) sel.append(new Option(g.label, 'g:' + g.id));
  if (a.kind === 'generator' && !choices.some((g) => g.id === a.generator)) sel.append(new Option(t('{id} (missing)', { id: a.generator }), 'g:' + a.generator));
  sel.append(new Option(t('Static text'), 'static'), new Option(t('Ignore field'), 'ignore'));
  sel.value = a.kind === 'generator' ? 'g:' + a.generator : a.kind;
  const text = h('input', { value: a.kind === 'static' ? a.text : '', placeholder: t('Text') });
  const sync = () => (text.hidden = sel.value !== 'static');
  sel.addEventListener('change', sync);
  sync();
  return {
    el: h('div', { class: 'action-editor' }, sel, text),
    read(): TextAction {
      if (sel.value === 'static') return { kind: 'static', text: text.value };
      if (sel.value === 'ignore') return { kind: 'ignore' };
      return { kind: 'generator', generator: sel.value.slice(2) };
    },
  };
}

function optionActionEditor(a: OptionAction) {
  const sel = h('select', {});
  sel.append(
    new Option(t('Random option'), 'random'),
    new Option(t('Ignore field'), 'ignore'),
    new Option(t('Specific option value'), 'value'),
    new Option(t('Checked'), 'checked'),
    new Option(t('Unchecked'), 'unchecked'),
  );
  sel.value = a.kind === 'checked' ? (a.checked ? 'checked' : 'unchecked') : a.kind;
  const value = h('input', { value: a.kind === 'value' ? a.value : '', placeholder: t('Option value') });
  const sync = () => (value.hidden = sel.value !== 'value');
  sel.addEventListener('change', sync);
  sync();
  return {
    el: h('div', { class: 'action-editor' }, sel, value),
    read(): OptionAction {
      switch (sel.value) {
        case 'ignore': return { kind: 'ignore' };
        case 'value': return { kind: 'value', value: value.value };
        case 'checked': return { kind: 'checked', checked: true };
        case 'unchecked': return { kind: 'checked', checked: false };
        default: return { kind: 'random' };
      }
    },
  };
}

function actionButtons(onEdit: () => void, onDelete: () => void): HTMLTableCellElement {
  return h('td', { class: 'actions' },
    h('button', { class: 'secondary', onclick: onEdit }, t('Edit')),
    h('button', { class: 'secondary', onclick: onDelete }, t('Delete')));
}

function editButtons(onSave: () => void, error: HTMLElement): HTMLTableCellElement {
  return h('td', { class: 'actions' },
    h('button', { onclick: onSave }, t('Save')),
    h('button', { class: 'secondary', onclick: () => ((editing = null), render()) }, t('Cancel')),
    error);
}

function namedRow(key: string, r: NamedRule): HTMLTableRowElement {
  const id = 'named:' + key;
  if (editing !== id) {
    return h('tr', {},
      h('td', { class: 'mono' }, r.name),
      h('td', {}, describeAction(r.action)),
      actionButtons(() => ((editing = id), render()), () => save((d) => delete d.fields.named[key])));
  }
  const name = h('input', { value: r.name });
  const action = textActionEditor(r.action);
  const error = h('div', { class: 'error' });
  return h('tr', {},
    h('td', {}, name),
    h('td', {}, action.el),
    editButtons(() => {
      const n = name.value.trim();
      if (!n) return void (error.textContent = t('Enter a name.'));
      editing = null;
      void save((d) => {
        delete d.fields.named[key];
        d.fields.named[namedKey(n)] = { name: n, action: action.read() };
      });
    }, error));
}

function selectorProblem(selector: string, type: SelectorType): string {
  if (!selector.trim()) return t('Enter a selector.');
  try {
    if (type === 'xpath') document.evaluate(selector, document, null, 7, null);
    else selector.split(' >> ').forEach((s) => document.querySelector(s));
    return '';
  } catch {
    return t('The selector is invalid.');
  }
}

function locatorRow<T extends UnnamedRule | OptionRule>(list: 'unnamed' | 'option', r: T): HTMLTableRowElement {
  const id = list + ':' + r.id;
  const remove = () => save((d) => {
    if (list === 'unnamed') d.fields.unnamed = d.fields.unnamed.filter((x) => x.id !== r.id);
    else d.fields.option = d.fields.option.filter((x) => x.id !== r.id);
  });
  if (editing !== id) {
    return h('tr', {},
      h('td', { class: 'mono' }, r.url, r.urlRegex ? h('div', { class: 'note' }, 'RegEx') : null),
      h('td', { class: 'mono' }, r.selector, r.selectorType === 'xpath' ? h('div', { class: 'note' }, 'XPath') : null),
      h('td', {}, String(r.priority ?? 0)),
      h('td', {}, describeAction(r.action)),
      actionButtons(() => ((editing = id), render()), remove));
  }
  const url = h('input', { value: r.url });
  const regex = h('input', { type: 'checkbox', checked: r.urlRegex });
  const selector = h('input', { value: r.selector, spellcheck: false });
  const stype = h('select', {}, new Option('CSS', 'css'), new Option('XPath', 'xpath'));
  stype.value = r.selectorType;
  const priority = h('input', { type: 'number', step: '1', value: String(r.priority ?? 0) });
  const textEditor = list === 'unnamed' ? textActionEditor(r.action as TextAction) : null;
  const optionEditor = list === 'option' ? optionActionEditor(r.action as OptionAction) : null;
  const error = h('div', { class: 'error' });
  return h('tr', {},
    h('td', {}, url, h('label', {}, regex, ' RegEx')),
    h('td', {}, selector, stype),
    h('td', {}, priority),
    h('td', {}, (textEditor ?? optionEditor)!.el),
    editButtons(() => {
      const problem =
        !url.value.trim() ? t('Enter a URL.')
        : regex.checked && !isValidRegex(url.value) ? t('Invalid regular expression.')
        : selectorProblem(selector.value, stype.value as SelectorType);
      if (problem) return void (error.textContent = problem);
      const loc: Locator = {
        id: r.id,
        url: url.value.trim(),
        urlRegex: regex.checked,
        selector: selector.value.trim(),
        selectorType: stype.value as SelectorType,
        priority: Math.round(Number(priority.value)) || 0,
      };
      editing = null;
      void save((d) => {
        if (textEditor) d.fields.unnamed = d.fields.unnamed.map((x) => (x.id === r.id ? { ...loc, action: textEditor.read() } : x));
        else d.fields.option = d.fields.option.map((x) => (x.id === r.id ? { ...loc, action: optionEditor!.read() } : x));
      });
    }, error));
}

const byPriority = <T extends Locator>(list: T[]) => [...list].reverse().sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));

function renderFields(f: FieldRules): HTMLElement {
  const named = Object.entries(f.named).sort(([a], [b]) => a.localeCompare(b));
  const total = named.length + f.unnamed.length + f.option.length;
  return h('div', {},
    h('p', { class: 'note' },
      t('Rules are created on the page: right-click a field → Fakefill → pick a generator, or choose “Manage field…”. For a field, unnamed rules (page URL + selector) are checked first, by priority, then named rules, then automatic recognition.')),
    h('h2', {}, t('Named fields')),
    h('p', { class: 'note' }, t('Match any field whose name or id equals the rule name, on every site.')),
    named.length ? table([t('Name'), t('Value'), ''], named.map(([k, r]) => namedRow(k, r))) : empty(t('No named rules.')),
    h('h2', {}, t('Unnamed fields')),
    f.unnamed.length ? table([t('Page URL'), t('Selector'), t('Priority'), t('Value'), ''], byPriority(f.unnamed).map((r) => locatorRow('unnamed', r))) : empty(t('No unnamed rules.')),
    h('h2', {}, t('Option fields')),
    h('p', { class: 'note' }, t('Selects, radio groups and checkboxes.')),
    f.option.length ? table([t('Page URL'), t('Selector'), t('Priority'), t('Value'), ''], byPriority(f.option).map((r) => locatorRow('option', r))) : empty(t('No option rules.')),
    total
      ? h('p', {}, h('button', {
          class: 'danger',
          onclick: () => confirm(t('Delete all {n} field rules?', { n: total })) && save((d) => (d.fields = { named: {}, unnamed: [], option: [] })),
        }, t('Delete all rules')))
      : null,
  );
}

// ---------------------------------------------------------------- settings

const MOD_KEYS: [keyof Modifiers, string][] = [['meta', '⌘'], ['ctrl', '⌃'], ['alt', '⌥'], ['shift', '⇧']];
const sameMods = (a: Modifiers, b: Modifiers) => MOD_KEYS.every(([k]) => a[k] === b[k]);

function modifiersEditor(which: 'fillFieldModifiers' | 'fillFormModifiers', error: HTMLElement): HTMLElement {
  const current = data.settings[which];
  const other = data.settings[which === 'fillFieldModifiers' ? 'fillFormModifiers' : 'fillFieldModifiers'];
  const boxes = MOD_KEYS.map(([k, label]) => {
    const box = h('input', { type: 'checkbox', checked: current[k] });
    box.addEventListener('change', () => {
      const next = { ...current, [k]: box.checked };
      if (!next.meta && !next.ctrl && !next.alt) {
        error.textContent = t('Use at least one of ⌘, ⌃ or ⌥: a plain double-click selects text.');
        box.checked = !box.checked;
        return;
      }
      if (sameMods(next, other)) {
        error.textContent = t('Filling a field and filling a form need different keys.');
        box.checked = !box.checked;
        return;
      }
      error.textContent = '';
      void save((d) => (d.settings[which] = next));
    });
    return h('label', {}, box, ' ' + label);
  });
  return h('span', { class: 'mods' }, ...boxes, h('span', { class: 'note' }, t('+ double-click')));
}

const SHORTCUT_ACTIONS: [ShortcutAction, Text][] = [
  ['fillField', 'Fill the focused field'],
  ['fillForm', 'Fill the focused field’s form'],
  ['fillPage', 'Fill the entire page'],
  ['manageField', 'Manage the focused field'],
  ['openOptions', 'Open options'],
  ['generator', 'Fill the focused field with…'],
];

function recorder(index: number, error: HTMLElement): HTMLButtonElement {
  const combo = data.settings.shortcuts[index].combo;
  const button = h('button', { class: 'secondary recorder' }, combo ? comboLabel(combo) : t('Click to set'));
  button.addEventListener('click', () => {
    button.textContent = t('Press keys… (Esc cancels)');
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (['Meta', 'Control', 'Alt', 'Shift'].includes(e.key)) return;
      window.removeEventListener('keydown', onKey, true);
      if (e.key === 'Escape') return render();
      if (!e.metaKey && !e.ctrlKey && !e.altKey && !/^F\d+$/.test(e.code)) {
        error.textContent = t('Use ⌘, ⌃ or ⌥ (or a function key), so typing is not intercepted.');
        return render();
      }
      const next: KeyCombo = { code: e.code, key: e.key, meta: e.metaKey, ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey };
      const clash = data.settings.shortcuts.findIndex((s, i) => i !== index && s.combo && comboLabel(s.combo) === comboLabel(next));
      if (clash >= 0) {
        error.textContent = t('{keys} is already used by slot {n}.', { keys: comboLabel(next), n: clash + 1 });
        return render();
      }
      error.textContent = '';
      void save((d) => (d.settings.shortcuts[index].combo = next));
    };
    window.addEventListener('keydown', onKey, true);
  });
  return button;
}

function shortcutRow(index: number, error: HTMLElement): HTMLTableRowElement {
  const s = data.settings.shortcuts[index];
  const generator = selectOf(generatorChoices().map((g) => [g.id, g.label] as [string, string]), s.generator, (v) =>
    save((d) => (d.settings.shortcuts[index].generator = v)));
  generator.hidden = s.action !== 'generator';
  return h('tr', {},
    h('td', {}, String(index + 1)),
    h('td', {}, recorder(index, error)),
    h('td', {}, selectOf(SHORTCUT_ACTIONS.map(([a, text]) => [a, t(text)] as [ShortcutAction, string]), s.action, (v) => save((d) => (d.settings.shortcuts[index].action = v))), generator),
    h('td', { class: 'actions' }, s.combo ? h('button', { class: 'secondary', onclick: () => save((d) => (d.settings.shortcuts[index].combo = null)) }, t('Clear')) : null));
}

let menuStatus: MenuStatus | null = null;

function menuStatusLine(): HTMLElement {
  const st = menuStatus;
  const text = !st
    ? t('Context menu status: not built yet.')
    : !st.enabled
      ? t('Context menu is off.')
      : st.errors.length
        ? t('Context menu: {created} items created, {failed} failed: {errors}', { created: st.created, failed: st.errors.length, errors: st.errors.join('; ') })
        : t('Context menu: {created} items created at {time}.', { created: st.created, time: new Date(st.at).toLocaleTimeString() });
  return h('p', { class: st?.errors.length ? 'error' : 'note' }, text, ' ',
    h('button', { class: 'secondary', onclick: () => void api.runtime.sendMessage({ type: 'rebuildMenus' }) }, t('Rebuild')));
}

function urlRow(index: number, error: HTMLElement): HTMLTableRowElement {
  const u = data.settings.pageLoad.urls[index];
  const pattern = h('input', { value: u.pattern, placeholder: 'https://localhost:3000/*', spellcheck: false });
  const regex = h('input', { type: 'checkbox', checked: u.regex });
  const commit = () => {
    const p = pattern.value.trim();
    if (regex.checked && !isValidRegexPattern(p)) return void (error.textContent = t('Invalid regular expression: {pattern}', { pattern: p }));
    error.textContent = '';
    void save((d) => (d.settings.pageLoad.urls[index] = { pattern: p, regex: regex.checked }));
  };
  pattern.addEventListener('change', commit);
  regex.addEventListener('change', commit);
  return h('tr', {},
    h('td', {}, pattern),
    h('td', {}, h('label', {}, regex, ' RegEx')),
    h('td', { class: 'actions' }, h('button', { class: 'secondary', onclick: () => save((d) => d.settings.pageLoad.urls.splice(index, 1)) }, t('Delete'))));
}

let urlError: HTMLElement | null = null;

function renderPageLoad(): HTMLElement[] {
  const p = data.settings.pageLoad;
  urlError ??= h('p', { class: 'error' });
  return [
    h('h2', {}, t('Fill on page load')),
    setting(t('Fill all fields'), checkbox(p.enabled, (v) => save((d) => (d.settings.pageLoad.enabled = v))), t('when a matching page loads')),
    setting(t('Monitor DOM changes'), checkbox(p.monitor, (v) => save((d) => (d.settings.pageLoad.monitor = v))),
      t('Also fill fields added later (fields only hidden with CSS are not picked up when shown)')),
    setting(t('Pages'), selectOf<'whitelist' | 'blacklist'>([
      ['whitelist', t('Only the pages listed below')],
      ['blacklist', t('Every page except those listed below')],
    ], p.mode, (v) => save((d) => (d.settings.pageLoad.mode = v)))),
    h('p', { class: 'note' }, t('An entry matches URLs that start with it; * matches anything. With RegEx it is a regular expression tested against the full URL.')),
    p.urls.length ? table([t('URL'), '', ''], p.urls.map((_, i) => urlRow(i, urlError!))) : empty(t('No URLs yet.')),
    urlError,
    h('p', {}, h('button', { class: 'secondary', onclick: () => save((d) => d.settings.pageLoad.urls.push({ pattern: '', regex: false })) }, t('Add URL'))),
  ];
}

let modsError: HTMLElement | null = null;
let keysError: HTMLElement | null = null;

function renderSettings(): HTMLElement {
  const s = data.settings;
  modsError ??= h('p', { class: 'error' });
  keysError ??= h('p', { class: 'error' });
  return h('div', {},
    h('h2', {}, t('General')),
    setting(t('Interface language'), selectOf<UiLanguage>([
      ['auto', t('Automatic (Safari’s language)')], ['en', 'English'], ['pl', 'Polski'],
    ], s.uiLanguage, (v) => save((d) => (d.settings.uiLanguage = v)))),
    setting(t('Data language'), selectOf<Locale>([['en', 'English'], ['pl', 'Polski']], s.locale, (v) => save((d) => (d.settings.locale = v)))),
    setting(t('Toolbar button'), selectOf<IconAction>([
      ['popup', t('Show the popup')],
      ['options', t('Open options')],
      ['fillField', t('Fill the focused field')],
      ['fillForm', t('Fill the focused field’s form')],
      ['fillPage', t('Fill the entire page')],
    ], s.iconAction, (v) => save((d) => (d.settings.iconAction = v)))),
    setting(t('Context menu'), checkbox(s.contextMenu, (v) => save((d) => (d.settings.contextMenu = v))), t('Show “Fakefill” when right-clicking')),
    menuStatusLine(),
    setting('autocomplete="off"', checkbox(s.ignoreAutocompleteOff, (v) => save((d) => (d.settings.ignoreAutocompleteOff = v))),
      t('Skip these fields in form and page fills')),
    setting(t('Key events'), checkbox(s.keyEvents, (v) => save((d) => (d.settings.keyEvents = v))),
      t('Also send keydown/keyup when filling text (for pages that validate on key presses)')),
    h('h2', {}, t('Double-click')),
    setting(t('Fill a field'), modifiersEditor('fillFieldModifiers', modsError)),
    setting(t('Fill its form'), modifiersEditor('fillFormModifiers', modsError)),
    modsError,
    h('h2', {}, t('Keyboard shortcuts')),
    h('p', { class: 'note' },
      t('Built in, where Safari supports extension commands: ⌃⇧1 fill field, ⌃⇧2 fill form, ⌃⇧3 fill page, ⌃⇧4 manage field. The slots below work on every page Fakefill runs on.')),
    table(['#', t('Keys'), t('Action'), ''], s.shortcuts.map((_, i) => shortcutRow(i, keysError!))),
    keysError,
    ...renderPageLoad(),
  );
}

// ---------------------------------------------------------------- page

const app: App = {
  get data() {
    return data;
  },
  save,
  render,
  get editing() {
    return editing;
  },
  set editing(v) {
    editing = v;
  },
};

function render(): void {
  setCustomGenerators(data.generators.custom);
  setUiLanguage(data.settings.uiLanguage);
  translatePage();
  document.querySelectorAll<HTMLButtonElement>('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  content.replaceChildren(
    tab === 'generators' ? renderGenerators(app)
    : tab === 'fields' ? renderFields(data.fields)
    : tab === 'datasets' ? renderDatasets(app)
    : tab === 'backup' ? renderBackup(app)
    : renderSettings(),
  );
}

async function main(): Promise<void> {
  data = await loadData();
  menuStatus = ((await api.storage.local.get(MENU_STATUS_KEY))[MENU_STATUS_KEY] as MenuStatus | undefined) ?? null;
  document.querySelectorAll<HTMLButtonElement>('.tab').forEach((b) =>
    b.addEventListener('click', () => {
      tab = b.dataset.tab as typeof tab;
      editing = null;
      history.replaceState(null, '', '#' + tab);
      render();
    }));
  // Rules added on a page while this tab is open.
  api.storage?.onChanged?.addListener((changes, area) => {
    if (area === 'local' && changes[MENU_STATUS_KEY]) {
      menuStatus = (changes[MENU_STATUS_KEY].newValue as MenuStatus | undefined) ?? null;
      if (tab === 'settings' && !changes[STORAGE_KEY]) render();
    }
    if (area !== 'local' || !changes[STORAGE_KEY]) return;
    data = migrate(changes[STORAGE_KEY].newValue);
    if (!editing) render();
  });
  render();
}

void main();
