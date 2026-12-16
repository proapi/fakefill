/** Options page → Backup tab. */
import { exportBackup, importBackup, SECTIONS, type Section } from '../shared/backup';
import { saveData } from '../shared/storage';
import { t, type Text } from '../shared/i18n';
import type { App } from './app';
import { h } from './ui';

const LABELS: Record<Section, Text> = { generators: 'Generators', fields: 'Fields', datasets: 'Datasets', settings: 'Settings' };

const names = (list: Section[]) => list.map((s) => t(LABELS[s])).join(', ');

function sectionBoxes(): { el: HTMLElement; read(): Section[] } {
  const boxes = SECTIONS.map((s) => [s, h('input', { type: 'checkbox', checked: true })] as const);
  return {
    el: h('div', { class: 'mods' }, ...boxes.map(([s, b]) => h('label', {}, b, ' ' + t(LABELS[s])))),
    read: () => boxes.filter(([, b]) => b.checked).map(([s]) => s),
  };
}

function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// Kept across re-renders (any storage change re-renders the page).
const state = { exported: '', exportNote: '', input: '', note: '', noteClass: '' };

export function renderBackup(app: App): HTMLElement {
  const exp = sectionBoxes();
  const output = h('textarea', { class: 'code', rows: 8, readOnly: true, placeholder: t('The exported JSON appears here.'), value: state.exported });
  const expMsg = h('p', { class: 'note' }, state.exportNote);
  const setExpMsg = (t: string) => (expMsg.textContent = state.exportNote = t);
  const json = () => {
    const sections = exp.read();
    if (!sections.length) {
      setExpMsg(t('Choose at least one section.'));
      return null;
    }
    const text = JSON.stringify(exportBackup(app.data, sections), null, 2);
    output.value = state.exported = text;
    setExpMsg('');
    return text;
  };

  const imp = sectionBoxes();
  const input = h('textarea', { class: 'code', rows: 8, placeholder: t('Paste a backup here, or choose a file.'), value: state.input });
  input.addEventListener('input', () => (state.input = input.value));
  const file = h('input', { type: 'file', accept: 'application/json,.json' });
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    if (f) input.value = state.input = await f.text();
  });
  const merge = h('input', { type: 'radio', name: 'mode', value: 'merge', checked: true });
  const overwrite = h('input', { type: 'radio', name: 'mode', value: 'overwrite' });
  const impMsg = h('p', { class: state.noteClass }, state.note);
  const note = (text: string, cls = 'error') => {
    state.note = text;
    state.noteClass = cls;
    impMsg.textContent = text;
    impMsg.className = cls;
  };

  const doImport = async () => {
    const sections = imp.read();
    if (!sections.length) return note(t('Choose at least one section.'));
    if (!input.value.trim()) return note(t('Paste a backup or choose a file first.'));
    try {
      const mode = overwrite.checked ? 'overwrite' : 'merge';
      const r = importBackup(app.data, input.value, sections, mode);
      if (!r.imported.length) return note(t('The file has none of the chosen sections.'));
      if (mode === 'overwrite' && !confirm(t('Replace these sections with the backup: {sections}?', { sections: names(r.imported) }))) return;
      note(t('Imported: {sections}.', { sections: names(r.imported) }) +
        (r.missing.length ? ' ' + t('Not in the file: {sections}.', { sections: names(r.missing) }) : ''), 'note');
      await saveData(r.data);
      await app.save(() => {});
    } catch (e) {
      note(e instanceof Error ? e.message : String(e));
    }
  };

  return h('div', {},
    h('h2', {}, t('Export')),
    exp.el,
    h('div', { class: 'buttons' },
      h('button', {
        onclick: () => {
          const text = json();
          if (text) download('fakefill-backup-' + new Date().toISOString().slice(0, 10) + '.json', text);
        },
      }, t('Download')),
      h('button', {
        class: 'secondary',
        onclick: async () => {
          const text = json();
          if (!text) return;
          try {
            await navigator.clipboard.writeText(text);
            setExpMsg(t('Copied to the clipboard.'));
          } catch {
            output.select();
            setExpMsg(t('Select the text below and copy it.'));
          }
        },
      }, t('Copy'))),
    expMsg,
    output,
    h('h2', {}, t('Import')),
    imp.el,
    h('div', { class: 'mods' },
      h('label', {}, merge, ' ', t('Merge: add to what you have; entries with the same name or id are replaced')),
    ),
    h('div', { class: 'mods' }, h('label', {}, overwrite, ' ', t('Overwrite: replace the chosen sections'))),
    h('p', { class: 'note' }, t('Settings are always replaced by the file’s settings.')),
    file,
    input,
    h('div', { class: 'buttons' }, h('button', { onclick: doImport }, t('Import'))),
    impMsg,
  );
}
