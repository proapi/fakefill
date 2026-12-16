import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { findGeneratorByName, generatorChoices, generatorLabel, generatorTitle, resolveGenerator } from '../../src/shared/generators-list';
import { resolveLanguage, setUiLanguage, t } from '../../src/shared/i18n';
import { pl } from '../../src/shared/pl';
import { describeAction } from '../../src/shared/rules';
import { migrate } from '../../src/shared/storage';

const read = (path: string) => readFileSync(path, 'utf8');
const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();

afterEach(() => setUiLanguage('en'));

describe('Polish texts', () => {
  it('keep the placeholders of the English text', () => {
    for (const [en, text] of Object.entries(pl)) {
      expect(text.trim(), en).not.toBe('');
      expect(placeholders(text), en).toEqual(placeholders(en));
    }
  });
  it('cover every marked text in the HTML pages', () => {
    for (const page of ['popup', 'options']) {
      const doc = new DOMParser().parseFromString(read('public/' + page + '.html'), 'text/html');
      const texts = [
        ...Array.from(doc.querySelectorAll('[data-t]'), (el) => el.textContent!.trim()),
        ...Array.from(doc.querySelectorAll('[data-t-placeholder]'), (el) => el.getAttribute('placeholder')!),
      ];
      expect(texts.length).toBeGreaterThan(5);
      for (const text of texts) expect(Object.keys(pl)).toContain(text);
    }
  });
  it('cover every manifest message, in both languages', () => {
    const used = [...read('public/manifest.json').matchAll(/__MSG_(\w+)__/g)].map((m) => m[1]).sort();
    for (const lang of ['en', 'pl']) {
      const messages = JSON.parse(read('public/_locales/' + lang + '/messages.json'));
      expect(messages.ui_language.message).toBe(lang);
      expect(Object.keys(messages).filter((k) => k !== 'ui_language').sort()).toEqual(used);
    }
  });
});

describe('interface language', () => {
  it('follows the setting, or the browser for "auto"', () => {
    expect(resolveLanguage('pl')).toBe('pl');
    expect(resolveLanguage('en')).toBe('en');
    expect(resolveLanguage('auto')).toBe('en'); // jsdom is en-US
    expect(migrate({ version: 4, settings: { uiLanguage: 'pl' } }).settings.uiLanguage).toBe('pl');
    expect(migrate({ version: 4, settings: { uiLanguage: 'xx' } }).settings.uiLanguage).toBe('auto');
    expect(migrate({ version: 4, settings: {} }).settings.uiLanguage).toBe('auto');
  });
  it('translates labels but keeps names stable for code and field matching', () => {
    setUiLanguage('pl');
    expect(t('Delete all {n} field rules?', { n: 3 })).toBe('Usunąć wszystkie reguły pól (3)?');
    expect(describeAction({ kind: 'generator', generator: 'password' })).toBe('Hasło');
    expect(generatorTitle('city')).toBe('Miasto');
    expect(generatorChoices()[1]).toEqual({ id: 'firstName', label: 'Imię' });
    expect(generatorLabel('password')).toBe('Password');
    expect(resolveGenerator('Password')).toBe('password');
    expect(resolveGenerator('hasło')).toBe('password');
    expect(findGeneratorByName('first_name')).toBe('firstName');
  });
});
