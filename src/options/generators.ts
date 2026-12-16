/** Options page → Generators tab: options and custom code for the defaults, and custom generators. */
import {
  DEFAULT_GENERATORS,
  DEFAULT_OPTIONS,
  GENERATOR_OPTION_KEYS,
  emptyDefaultConfig,
  isFormattedId,
  newCustomId,
  type CustomGenerator,
  type DefaultGeneratorConfig,
  type DefaultGeneratorId,
  type GenOptions,
  type GeneratorsData,
} from '../shared/generators-list';
import type { Locale } from '../shared/storage';
import { t, tr, type Text } from '../shared/i18n';
import type { App } from './app';
import { preview } from './preview';
import { codeArea, empty, h, table } from './ui';

const OPTION_LABELS: Record<keyof GenOptions, Text> = {
  passwordLength: 'Length',
  passwordMemorable: 'Memorable (words)',
  phoneFormat: 'Format (# = digit, empty = national)',
  wordCount: 'Words',
  sentencesPerParagraph: 'Sentences per paragraph',
  paragraphsPerText: 'Paragraphs',
  dateFrom: 'From',
  dateTo: 'To',
  dateFormat: 'Format (yyyy MM dd HH mm ss)',
  numberMin: 'Min',
  numberMax: 'Max',
  numberDecimals: 'Decimals',
};

const CODE_HELP: Text =
  'A function body that returns the value. It gets fakeData (getGeneratorValue("Email"), getLastGeneratedValue("Password"), getFakeValue("field name"), getFillSessionType(), getCurrentGeneratorLabel(), fillElement(el), getUniqueSelector(el), triggerInputChangeEvent(el)), faker (Faker.js in the generator’s language) and element (the field; null in Test).';

function localeSelect(value: Locale | ''): HTMLSelectElement {
  const sel = h('select', {}, new Option(t('Language from Settings'), ''), new Option('English', 'en'), new Option('Polski', 'pl'));
  sel.value = value;
  return sel;
}

/** Result line for a Test button. */
function tester(app: App, id: string, draft: () => GeneratorsData): [HTMLButtonElement, HTMLElement] {
  const out = h('div', { class: 'preview' });
  const button = h('button', {
    class: 'secondary',
    onclick: () => {
      const r = preview(id, draft(), app.data.settings.locale, app.data.datasets);
      out.replaceChildren(
        r.value !== '' ? h('code', {}, r.value) : h('span', { class: 'note' }, t('(empty)')),
        ...r.errors.map((e) => h('div', { class: 'error' }, e)),
      );
    },
  }, t('Test'));
  return [button, out];
}

function summary(c: DefaultGeneratorConfig | undefined): string {
  if (!c) return '';
  const parts: string[] = [];
  if (c.locale) parts.push(c.locale === 'pl' ? 'Polski' : 'English');
  if (Object.keys(c.options).length) parts.push(t('options'));
  if (c.useCode && c.code.trim()) parts.push(t('custom code'));
  if (c.before.trim()) parts.push(t('before code'));
  if (c.after.trim()) parts.push(t('after code'));
  return parts.join(', ');
}

function optionInput(key: keyof GenOptions, value: unknown): HTMLInputElement {
  const def = DEFAULT_OPTIONS[key];
  if (typeof def === 'boolean') return h('input', { type: 'checkbox', checked: !!value });
  if (typeof def === 'number') return h('input', { type: 'number', step: key === 'numberMin' || key === 'numberMax' ? 'any' : '1', value: String(value) });
  if (key === 'dateFrom' || key === 'dateTo') return h('input', { type: 'date', value: String(value) });
  return h('input', { value: String(value), placeholder: key === 'phoneFormat' ? '+48 ### ### ###' : '' });
}

function defaultEditor(app: App, id: DefaultGeneratorId, label: string): HTMLTableRowElement {
  const cfg = app.data.generators.defaults[id] ?? emptyDefaultConfig();
  const locale = localeSelect(cfg.locale);
  const keys = GENERATOR_OPTION_KEYS[id] ?? [];
  const inputs = keys.map((k) => [k, optionInput(k, cfg.options[k] ?? DEFAULT_OPTIONS[k])] as const);
  const useCode = h('input', { type: 'checkbox', checked: cfg.useCode });
  const code = codeArea(cfg.code, 'return faker.person.fullName();');
  const before = codeArea(cfg.before, t('// runs before the value is generated'));
  const after = codeArea(cfg.after, 'return value.toUpperCase();');
  const error = h('div', { class: 'error' });

  const read = (): DefaultGeneratorConfig => {
    const options: Partial<GenOptions> = {};
    for (const [k, input] of inputs) {
      const def = DEFAULT_OPTIONS[k];
      const v = typeof def === 'boolean' ? input.checked : typeof def === 'number' ? Number(input.value) : input.value;
      if (v !== def && !(typeof def === 'number' && !Number.isFinite(v as number))) (options as Record<string, unknown>)[k] = v;
    }
    return { options, locale: locale.value as Locale | '', useCode: useCode.checked, code: code.value, before: before.value, after: after.value };
  };
  const draft = (): GeneratorsData => ({ ...app.data.generators, defaults: { ...app.data.generators.defaults, [id]: read() } });
  const [testButton, testOut] = tester(app, id, draft);

  const save = () => {
    const c = read();
    if (c.useCode && !c.code.trim()) return void (error.textContent = t('Enter the custom code, or untick “Replace with custom code”.'));
    app.editing = null;
    const unchanged = !c.locale && !Object.keys(c.options).length && !c.useCode && !c.code.trim() && !c.before.trim() && !c.after.trim();
    void app.save((d) => {
      if (unchanged) delete d.generators.defaults[id];
      else d.generators.defaults[id] = c;
    });
  };

  return h('tr', { class: 'editor-row' }, h('td', { colspan: 3 },
    h('h3', {}, label),
    h('div', { class: 'grid' },
      isFormattedId(id) ? null : h('label', {}, t('Language'), locale),
      ...inputs.map(([k, input]) => h('label', { class: input.type === 'checkbox' ? 'inline' : '' }, t(OPTION_LABELS[k]), input)),
    ),
    h('label', { class: 'inline' }, useCode, ' ' + t('Replace with custom code')),
    code,
    h('details', { open: !!(cfg.before.trim() || cfg.after.trim()) },
      h('summary', {}, t('Code to run before and after')),
      h('div', { class: 'note' }, t('Before: runs first, its return value is ignored. After: gets value and may return a new one.')),
      before,
      after),
    h('p', { class: 'note' }, t(CODE_HELP)),
    h('div', { class: 'buttons' },
      h('button', { onclick: save }, t('Save')),
      testButton,
      h('button', {
        class: 'secondary',
        onclick: () => {
          app.editing = null;
          void app.save((d) => delete d.generators.defaults[id]);
        },
      }, t('Reset to built-in')),
      h('button', { class: 'secondary', onclick: () => ((app.editing = null), app.render()) }, t('Cancel'))),
    error,
    testOut,
  ));
}

const compact = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

function nameProblem(app: App, name: string, selfId: string): string {
  const n = name.trim();
  if (!n) return t('Enter a name.');
  if (n.split('/').some((p) => !p.trim())) return t('Use “/” only between names, e.g. “Shop/Coupon”.');
  const k = compact(n);
  if (DEFAULT_GENERATORS.some((g) => compact(g.label) === k || compact(g.id) === k)) return t('A default generator already has this name.');
  if (app.data.generators.custom.some((g) => g.id !== selfId && compact(g.name) === k)) return t('Another custom generator already has this name.');
  return '';
}

function customEditor(app: App, g: CustomGenerator, isNew: boolean): HTMLTableRowElement {
  const name = h('input', { value: g.name, placeholder: t('Coupon, or Shop/Coupon for a submenu') });
  const locale = localeSelect(g.locale);
  const code = codeArea(g.code, "return 'SAVE-' + faker.string.alphanumeric(6).toUpperCase();");
  code.rows = 8;
  const error = h('div', { class: 'error' });
  const read = (): CustomGenerator => ({ id: g.id, name: name.value.trim(), code: code.value, locale: locale.value as Locale | '' });
  const draft = (): GeneratorsData => {
    const custom = app.data.generators.custom.filter((x) => x.id !== g.id);
    return { ...app.data.generators, custom: [...custom, read()] };
  };
  const [testButton, testOut] = tester(app, g.id, draft);
  const save = () => {
    const c = read();
    const problem = nameProblem(app, c.name, g.id) || (!c.code.trim() ? t('Enter the code.') : '');
    if (problem) return void (error.textContent = problem);
    app.editing = null;
    void app.save((d) => {
      const i = d.generators.custom.findIndex((x) => x.id === g.id);
      if (i >= 0) d.generators.custom[i] = c;
      else d.generators.custom.push(c);
    });
  };
  return h('tr', { class: 'editor-row' }, h('td', { colspan: 4 },
    h('h3', {}, isNew ? t('New generator') : g.name),
    h('div', { class: 'grid' }, h('label', {}, t('Name'), name), h('label', {}, t('Language'), locale)),
    code,
    h('p', { class: 'note' }, t(CODE_HELP)),
    h('div', { class: 'buttons' },
      h('button', { onclick: save }, t('Save')),
      testButton,
      h('button', { class: 'secondary', onclick: () => ((app.editing = null), app.render()) }, t('Cancel'))),
    error,
    testOut,
  ));
}

let dragFrom = -1;

function customRow(app: App, g: CustomGenerator, index: number, count: number): HTMLTableRowElement {
  const move = (to: number) => app.save((d) => {
    const [item] = d.generators.custom.splice(index, 1);
    d.generators.custom.splice(to, 0, item);
  });
  const row = h('tr', { draggable: true, class: 'draggable' },
    h('td', { class: 'handle', title: t('Drag to reorder') }, '⠿'),
    h('td', {}, g.name),
    h('td', { class: 'mono note' }, g.code.split('\n')[0].slice(0, 60)),
    h('td', { class: 'actions' },
      h('button', { class: 'secondary', disabled: index === 0, title: t('Move up'), onclick: () => move(index - 1) }, '↑'),
      h('button', { class: 'secondary', disabled: index === count - 1, title: t('Move down'), onclick: () => move(index + 1) }, '↓'),
      h('button', { class: 'secondary', onclick: () => ((app.editing = 'custom:' + g.id), app.render()) }, t('Edit')),
      h('button', {
        class: 'secondary',
        onclick: () => confirm(t('Delete “{name}”? Rules that use it fall back to automatic recognition.', { name: g.name })) &&
          app.save((d) => (d.generators.custom = d.generators.custom.filter((x) => x.id !== g.id))),
      }, t('Delete'))),
  );
  row.addEventListener('dragstart', (e) => {
    dragFrom = index;
    e.dataTransfer?.setData('text/plain', String(index));
  });
  row.addEventListener('dragover', (e) => {
    e.preventDefault();
    row.classList.add('drop');
  });
  row.addEventListener('dragleave', () => row.classList.remove('drop'));
  row.addEventListener('drop', (e) => {
    e.preventDefault();
    row.classList.remove('drop');
    if (dragFrom >= 0 && dragFrom !== index) {
      const from = dragFrom;
      void app.save((d) => {
        const [item] = d.generators.custom.splice(from, 1);
        d.generators.custom.splice(index, 0, item);
      });
    }
    dragFrom = -1;
  });
  return row;
}

export function renderGenerators(app: App): HTMLElement {
  const gens = app.data.generators;
  const defaults = DEFAULT_GENERATORS.map((g) => {
    if (app.editing === 'default:' + g.id) return defaultEditor(app, g.id, tr(g.label));
    return h('tr', {},
      h('td', {}, tr(g.label)),
      h('td', { class: 'note' }, summary(gens.defaults[g.id])),
      h('td', { class: 'actions' }, h('button', { class: 'secondary', onclick: () => ((app.editing = 'default:' + g.id), app.render()) }, t('Edit'))));
  });
  const newId = app.editing?.startsWith('new:') ? app.editing.slice(4) : null;
  const custom = gens.custom.map((g, i) =>
    app.editing === 'custom:' + g.id ? customEditor(app, g, false) : customRow(app, g, i, gens.custom.length));
  if (newId) custom.push(customEditor(app, { id: newId, name: '', code: '', locale: '' }, true));
  return h('div', {},
    h('h2', {}, t('Custom generators')),
    h('p', { class: 'note' },
      t('They appear in the context menu, the popup and Manage field. A field whose name or id equals a generator’s name uses it automatically. A “/” in the name makes a submenu.')),
    custom.length ? table(['', t('Name'), t('Code'), ''], custom) : empty(t('No custom generators yet.')),
    h('p', {}, h('button', { onclick: () => ((app.editing = 'new:' + newCustomId()), app.render()), disabled: !!newId }, t('Add generator'))),
    h('h2', {}, t('Default generators')),
    h('p', { class: 'note' }, t('Change a default’s options or language, or replace it with your own code. Defaults can’t be renamed or deleted.')),
    table([t('Name'), t('Changes'), ''], defaults),
  );
}
