// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fillElements } from '../../src/engine/filler';
import { fakerFor } from '../../src/engine/generators';
import { FillSession } from '../../src/engine/session';
import { exportBackup, importBackup } from '../../src/shared/backup';
import { datasetFromCsv, detectDelimiter, parseCsv } from '../../src/shared/csv';
import { emptyGenerators, setCustomGenerators } from '../../src/shared/generators-list';
import { defaultData, migrate } from '../../src/shared/storage';

describe('CSV', () => {
  it('parses quotes, escaped quotes, CRLF, blank lines and a BOM', () => {
    const text = String.fromCharCode(0xfeff) + 'a,b,c\r\n1,"x, y","say ""hi"""\r\n\r\n2,"multi\nline",\n';
    expect(parseCsv(text)).toEqual([['a', 'b', 'c'], ['1', 'x, y', 'say "hi"'], ['2', 'multi\nline', '']]);
  });
  it('detects ; and tab delimiters', () => {
    expect(detectDelimiter('a;b;c\n1;2;3')).toBe(';');
    expect(detectDelimiter('a\tb\n1\t2')).toBe('\t');
    expect(detectDelimiter('"a;b",c\n')).toBe(',');
  });
  it('builds a dataset, padding short rows', () => {
    const ds = datasetFromCsv(' People ', 'name;email;\nAnna;a@x.pl\nJan', 'ds:1');
    expect(ds).toEqual({ id: 'ds:1', name: 'People', columns: ['name', 'email', 'Column 3'], rows: [['Anna', 'a@x.pl', ''], ['Jan', '', '']] });
    expect(() => datasetFromCsv('x', 'only,header')).toThrow(/header row/);
  });
});

const people = datasetFromCsv('People', 'first,last,email\n' + Array.from({ length: 20 }, (_, i) => `F${i},L${i},e${i}@x.pl`).join('\n'), 'ds:p');

describe('getDatasetValue', () => {
  it('reads columns of the same row within a session', () => {
    for (let n = 0; n < 10; n++) {
      const s = new FillSession('page', fakerFor('en'), undefined, emptyGenerators(), { datasets: [people] });
      const first = s.datasetValue('people', 'First');
      const i = first.slice(1);
      expect(s.datasetValue('People', 'email')).toBe('e' + i + '@x.pl');
      expect(s.datasetValue('ds:p', 1)).toBe('L' + i);
    }
  });
  it('throws on an unknown dataset or column', () => {
    const s = new FillSession('page', fakerFor('en'), undefined, emptyGenerators(), { datasets: [people] });
    expect(() => s.datasetValue('Nope', 'x')).toThrow(/No dataset/);
    expect(() => s.datasetValue('People', 'phone')).toThrow(/no column/);
    expect(() => s.datasetValue('People', 3)).toThrow(/no column/);
  });
  it('is available to generator code and fills a form with one record', () => {
    const gens = { ...emptyGenerators(), custom: [
      { id: 'custom:f', name: 'ds_first', code: "return fakeData.getDatasetValue('People', 'first');", locale: '' as const },
      { id: 'custom:e', name: 'ds_mail', code: "return fakeData.getDatasetValue('People', 'email');", locale: '' as const },
    ] };
    setCustomGenerators(gens.custom);
    document.body.innerHTML = '<input name="ds_first"><input name="ds_mail">';
    const els = [...document.querySelectorAll('input')];
    const s = new FillSession('form', fakerFor('en'), undefined, gens, { datasets: [people] });
    fillElements(els, s, { href: '', scope: 'form' });
    const i = els[0].value.slice(1);
    expect(els[0].value).toMatch(/^F\d+$/);
    expect(els[1].value).toBe('e' + i + '@x.pl');
    setCustomGenerators([]);
  });
});

describe('key events option', () => {
  it('fires keydown/keyup around text fills only when enabled', () => {
    document.body.innerHTML = '<input name="city">';
    const el = document.querySelector('input')!;
    const seen: string[] = [];
    for (const t of ['keydown', 'input', 'keyup']) el.addEventListener(t, () => seen.push(t));
    fillElements([el], new FillSession('single', fakerFor('en')), { href: '', scope: 'single' });
    expect(seen).toEqual(['input']);
    seen.length = 0;
    fillElements([el], new FillSession('single', fakerFor('en')), { href: '', scope: 'single', keyEvents: true });
    expect(seen).toEqual(['keydown', 'input', 'keyup']);
  });
});

describe('storage and backup', () => {
  it('migrates v3 to v4 and drops malformed datasets', () => {
    const d = migrate({ version: 3, settings: {} });
    expect(d.version).toBe(4);
    expect(d.datasets).toEqual([]);
    expect(d.settings.keyEvents).toBe(false);
    const bad = migrate({ version: 4, datasets: [people, { id: 1 }, { id: 'x', name: 'X', columns: ['a', 'b'], rows: [['1'], 'nope'] }] });
    expect(bad.datasets.map((x) => x.id)).toEqual(['ds:p', 'x']);
    expect(bad.datasets[1].rows).toEqual([['1', '']]);
  });
  it('exports and merges datasets by name', () => {
    const src = { ...defaultData(), datasets: [people] };
    const file = JSON.stringify(exportBackup(src, ['datasets']));
    const other = datasetFromCsv('Cities', 'name\nKraków', 'ds:c');
    const renamed = { ...people, id: 'ds:old', rows: [] };
    const merged = importBackup({ ...defaultData(), datasets: [renamed, other] }, file, ['datasets'], 'merge').data;
    expect(merged.datasets.map((x) => [x.id, x.rows.length])).toEqual([['ds:p', 20], ['ds:c', 1]]);
    const over = importBackup({ ...defaultData(), datasets: [other] }, file, ['datasets'], 'overwrite').data;
    expect(over.datasets.map((x) => x.id)).toEqual(['ds:p']);
  });
});
