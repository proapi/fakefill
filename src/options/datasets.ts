/** Options page → Datasets tab: CSV tables that generator code reads with fakeData.getDatasetValue(). */
import { datasetFromCsv, type Dataset } from '../shared/csv';
import { t } from '../shared/i18n';
import type { App } from './app';
import { empty, h, table } from './ui';

const state = { name: '', text: '', note: '', noteClass: 'error' };

const quote = (s: string) => "'" + s.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";

function previewTable(ds: Dataset): HTMLElement {
  const rows = ds.rows.slice(0, 5).map((r) => h('tr', {}, ...r.map((c) => h('td', {}, c))));
  return h('div', { class: 'scroll' }, table(ds.columns, rows),
    ds.rows.length > 5 ? h('p', { class: 'note' }, t('… and {n} more rows.', { n: ds.rows.length - 5 })) : null);
}

function datasetRow(app: App, ds: Dataset): HTMLTableRowElement[] {
  const open = app.editing === 'dataset:' + ds.id;
  const example = 'return fakeData.getDatasetValue(' + quote(ds.name) + ', ' + quote(ds.columns[0]) + ');';
  const row = h('tr', {},
    h('td', {}, ds.name),
    h('td', {}, ds.columns.join(', ')),
    h('td', {}, String(ds.rows.length)),
    h('td', { class: 'actions' },
      h('button', { class: 'secondary', onclick: () => { app.editing = open ? null : 'dataset:' + ds.id; app.render(); } }, open ? t('Hide') : t('View')),
      h('button', { class: 'secondary', onclick: () => {
        if (!confirm(t('Delete the dataset “{name}”?', { name: ds.name }))) return;
        if (open) app.editing = null;
        void app.save((d) => (d.datasets = d.datasets.filter((x) => x.id !== ds.id)));
      } }, t('Delete'))));
  if (!open) return [row];
  return [row, h('tr', { class: 'editor-row' }, h('td', { colSpan: 4 },
    previewTable(ds),
    h('p', { class: 'note' }, t('In generator code: '), h('code', {}, example),
      t(' Within one fill, every column comes from the same random row.'))))];
}

export function renderDatasets(app: App): HTMLElement {
  const list = app.data.datasets;
  const name = h('input', { type: 'text', placeholder: t('People'), value: state.name });
  name.addEventListener('input', () => (state.name = name.value));
  const text = h('textarea', { class: 'code', rows: 6, placeholder: 'first_name,last_name,email\nAnna,Nowak,anna@example.com', value: state.text });
  text.addEventListener('input', () => (state.text = text.value));
  const fileInput = h('input', { type: 'file', accept: '.csv,.tsv,text/csv,text/plain' });
  fileInput.addEventListener('change', async () => {
    const f = fileInput.files?.[0];
    if (!f) return;
    text.value = state.text = await f.text();
    if (!name.value.trim()) name.value = state.name = f.name.replace(/\.[^.]+$/, '');
  });
  const msg = h('p', { class: state.noteClass }, state.note);
  const note = (text: string, cls = 'error') => {
    state.note = msg.textContent = text;
    state.noteClass = msg.className = cls;
  };
  const add = async () => {
    const n = name.value.trim();
    if (!n) return note(t('Give the dataset a name.'));
    if (!text.value.trim()) return note(t('Paste CSV or choose a file.'));
    let ds: Dataset;
    try {
      ds = datasetFromCsv(n, text.value);
    } catch (e) {
      return note(e instanceof Error ? e.message : String(e));
    }
    const existing = list.find((x) => x.name.trim().toLowerCase() === n.toLowerCase());
    if (existing && !confirm(t('Replace the dataset “{name}”?', { name: existing.name }))) return;
    if (existing) ds.id = existing.id;
    state.name = state.text = '';
    note(t('Saved “{name}”: {columns} columns, {rows} rows.', { name: ds.name, columns: ds.columns.length, rows: ds.rows.length }), 'note');
    await app.save((d) => {
      const i = d.datasets.findIndex((x) => x.id === ds.id);
      if (i >= 0) d.datasets[i] = ds;
      else d.datasets.push(ds);
    });
  };
  return h('div', {},
    h('p', { class: 'note' }, t('Tables of your own data. Generator code picks a value with '),
      h('code', {}, "fakeData.getDatasetValue('People', 'email')"), t(' (column by name or 0-based index).')),
    list.length ? table([t('Name'), t('Columns'), t('Rows'), ''], list.flatMap((ds) => datasetRow(app, ds))) : empty(t('No datasets yet.')),
    h('h2', {}, t('Add from CSV')),
    h('p', { class: 'note' }, t('The first row holds the column names. Comma, semicolon or tab separated; a dataset with the same name is replaced.')),
    h('div', { class: 'grid' }, h('label', {}, t('Name'), ' ', name), h('label', {}, t('File'), ' ', fileInput)),
    text,
    msg,
    h('p', { class: 'buttons' }, h('button', { onclick: add }, t('Save dataset'))));
}
