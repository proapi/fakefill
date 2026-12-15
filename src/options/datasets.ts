/** Options page → Datasets tab: CSV tables that generator code reads with fakeData.getDatasetValue(). */
import { datasetFromCsv, type Dataset } from '../shared/csv';
import type { App } from './app';
import { empty, h, table } from './ui';

const state = { name: '', text: '', note: '', noteClass: 'error' };

const quote = (s: string) => "'" + s.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";

function previewTable(ds: Dataset): HTMLElement {
  const rows = ds.rows.slice(0, 5).map((r) => h('tr', {}, ...r.map((c) => h('td', {}, c))));
  return h('div', { class: 'scroll' }, table(ds.columns, rows),
    ds.rows.length > 5 ? h('p', { class: 'note' }, '… and ' + (ds.rows.length - 5) + ' more rows.') : null);
}

function datasetRow(app: App, ds: Dataset): HTMLTableRowElement[] {
  const open = app.editing === 'dataset:' + ds.id;
  const example = 'return fakeData.getDatasetValue(' + quote(ds.name) + ', ' + quote(ds.columns[0]) + ');';
  const row = h('tr', {},
    h('td', {}, ds.name),
    h('td', {}, ds.columns.join(', ')),
    h('td', {}, String(ds.rows.length)),
    h('td', { class: 'actions' },
      h('button', { class: 'secondary', onclick: () => { app.editing = open ? null : 'dataset:' + ds.id; app.render(); } }, open ? 'Hide' : 'View'),
      h('button', { class: 'secondary', onclick: () => {
        if (!confirm('Delete the dataset “' + ds.name + '”?')) return;
        if (open) app.editing = null;
        void app.save((d) => (d.datasets = d.datasets.filter((x) => x.id !== ds.id)));
      } }, 'Delete')));
  if (!open) return [row];
  return [row, h('tr', { class: 'editor-row' }, h('td', { colSpan: 4 },
    previewTable(ds),
    h('p', { class: 'note' }, 'In generator code: ', h('code', {}, example),
      ' Within one fill, every column comes from the same random row.')))];
}

export function renderDatasets(app: App): HTMLElement {
  const list = app.data.datasets;
  const name = h('input', { type: 'text', placeholder: 'People', value: state.name });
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
  const note = (t: string, cls = 'error') => {
    state.note = msg.textContent = t;
    state.noteClass = msg.className = cls;
  };
  const add = async () => {
    const n = name.value.trim();
    if (!n) return note('Give the dataset a name.');
    if (!text.value.trim()) return note('Paste CSV or choose a file.');
    let ds: Dataset;
    try {
      ds = datasetFromCsv(n, text.value);
    } catch (e) {
      return note(e instanceof Error ? e.message : String(e));
    }
    const existing = list.find((x) => x.name.trim().toLowerCase() === n.toLowerCase());
    if (existing && !confirm('Replace the dataset “' + existing.name + '”?')) return;
    if (existing) ds.id = existing.id;
    state.name = state.text = '';
    note('Saved “' + ds.name + '”: ' + ds.columns.length + ' columns, ' + ds.rows.length + ' rows.', 'note');
    await app.save((d) => {
      const i = d.datasets.findIndex((x) => x.id === ds.id);
      if (i >= 0) d.datasets[i] = ds;
      else d.datasets.push(ds);
    });
  };
  return h('div', {},
    h('p', { class: 'note' }, 'Tables of your own data. Generator code picks a value with ',
      h('code', {}, "fakeData.getDatasetValue('People', 'email')"), ' (column by name or 0-based index).'),
    list.length ? table(['Name', 'Columns', 'Rows', ''], list.flatMap((ds) => datasetRow(app, ds))) : empty('No datasets yet.'),
    h('h2', {}, 'Add from CSV'),
    h('p', { class: 'note' }, 'The first row holds the column names. Comma, semicolon or tab separated; a dataset with the same name is replaced.'),
    h('div', { class: 'grid' }, h('label', {}, 'Name ', name), h('label', {}, 'File ', fileInput)),
    text,
    msg,
    h('p', { class: 'buttons' }, h('button', { onclick: add }, 'Save dataset')));
}
