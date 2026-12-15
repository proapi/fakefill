import { afterEach, describe, expect, it } from 'vitest';
import { useInterpreter } from '../../src/engine/code';
import { fillElements } from '../../src/engine/filler';
import { fakerFor } from '../../src/engine/generators';
import { FillSession } from '../../src/engine/session';
import {
  emptyDefaultConfig,
  emptyGenerators,
  findGeneratorByName,
  generatorChoices,
  setCustomGenerators,
  type GeneratorsData,
} from '../../src/shared/generators-list';
import { exportBackup, importBackup } from '../../src/shared/backup';
import { defaultData, migrate, pageLoadApplies, urlPatternMatches } from '../../src/shared/storage';

function gens(partial: Partial<GeneratorsData>): GeneratorsData {
  const g = { ...emptyGenerators(), ...partial };
  setCustomGenerators(g.custom);
  return g;
}

const session = (g: GeneratorsData, type: 'page' | 'preview' = 'page') => new FillSession(type, fakerFor('en'), undefined, g);

afterEach(() => {
  useInterpreter(false);
  setCustomGenerators([]);
});

for (const mode of ['new Function', 'interpreter'] as const) {
  describe('generator code (' + mode + ')', () => {
    const setup = () => useInterpreter(mode === 'interpreter');

    it('runs custom generators with faker and fakeData', () => {
      setup();
      const g = gens({
        custom: [
          { id: 'custom:a', name: 'Shop/Coupon', code: "return 'SAVE-' + faker.string.alphanumeric(4).toUpperCase();", locale: '' },
          { id: 'custom:b', name: 'Greeting', code: "return 'Hi ' + fakeData.getGeneratorValue('First Name') + ' (' + fakeData.getFillSessionType() + ')';", locale: '' },
          { id: 'custom:c', name: 'Confirm', code: "return fakeData.getLastGeneratedValue('password');", locale: '' },
        ],
      });
      const s = session(g);
      expect(s.value('custom:a')).toMatch(/^SAVE-[A-Z0-9]{4}$/);
      expect(s.value('custom:b')).toBe('Hi ' + s.value('firstName') + ' (page)');
      const pw = s.value('password');
      expect(s.value('custom:c')).toBe(pw);
      expect(s.errors).toEqual([]);
    });

    it('applies options, code overrides and before/after code to defaults', () => {
      setup();
      const g = gens({
        defaults: {
          words: { ...emptyDefaultConfig(), options: { wordCount: 6 } },
          company: { ...emptyDefaultConfig(), useCode: true, code: "return 'ACME ' + fakeData.getCurrentGeneratorLabel();" },
          city: { ...emptyDefaultConfig(), after: 'return value.toUpperCase();' },
          zip: { ...emptyDefaultConfig(), after: '// returns nothing: keep the value' },
        },
      });
      const s = session(g);
      expect(s.value('words').split(' ')).toHaveLength(6);
      expect(s.value('company')).toBe('ACME Company');
      const city = s.value('city');
      expect(city).toBe(city.toUpperCase());
      expect(s.value('zip')).not.toBe('');
    });

    it('falls back on errors and stops runaway recursion', () => {
      setup();
      const g = gens({
        defaults: { company: { ...emptyDefaultConfig(), useCode: true, code: 'throw new Error("boom")' } },
        custom: [{ id: 'custom:loop', name: 'Loop', code: "return fakeData.getGeneratorValue('Loop');", locale: '' }],
      });
      const s = session(g);
      expect(s.value('company')).not.toBe(''); // the built-in value
      expect(s.errors.join()).toContain('boom');
      expect(s.value('custom:loop')).toBe('');
      expect(s.errors.join()).toContain('too deeply');
    });
  });
}

describe('custom generators in fills', () => {
  it('fills by rule, and by a field name equal to a custom generator name', () => {
    const g = gens({ custom: [{ id: 'custom:c', name: 'Shop/Coupon', code: "return 'C-' + (element ? element.id : 'none');", locale: '' }] });
    document.body.innerHTML = '<input id="x"><input id="coupon" name="coupon"><input type="number" id="n">';
    const s = session(g);
    const rules = { named: { x: { name: 'x', action: { kind: 'generator' as const, generator: 'custom:c' } } }, unnamed: [], option: [] };
    fillElements(Array.from(document.querySelectorAll('input')), s, { scope: 'page', rules, href: location.href });
    expect((document.getElementById('x') as HTMLInputElement).value).toBe('C-x');
    expect((document.getElementById('coupon') as HTMLInputElement).value).toBe('C-coupon');
  });

  it('lists and resolves custom generators', () => {
    gens({ custom: [{ id: 'custom:c', name: 'Shop/Coupon Code', code: '', locale: '' }] });
    expect(generatorChoices().at(-1)).toEqual({ id: 'custom:c', label: 'Shop/Coupon Code' });
    expect(findGeneratorByName('coupon_code')).toBe('custom:c');
    expect(findGeneratorByName('Shop/Coupon Code')).toBe('custom:c');
    expect(findGeneratorByName('email')).toBe('email');
  });
});

describe('storage v3', () => {
  it('migrates v2 generators and adds page-load settings', () => {
    const d = migrate({ version: 2, generators: [], settings: { locale: 'pl' } });
    expect(d.version).toBe(4);
    expect(d.generators).toEqual({ defaults: {}, custom: [] });
    expect(d.settings.locale).toBe('pl');
    expect(d.settings.pageLoad).toEqual({ enabled: false, monitor: true, mode: 'whitelist', urls: [] });
  });

  it('drops malformed generator entries', () => {
    const d = migrate({ version: 3, generators: { defaults: { nope: {}, city: { after: 'x' } }, custom: [{ id: 'custom:a', name: 'A' }, { name: 1 }] } });
    expect(Object.keys(d.generators.defaults)).toEqual(['city']);
    expect(d.generators.defaults.city?.after).toBe('x');
    expect(d.generators.custom).toEqual([{ id: 'custom:a', name: 'A', code: '', locale: '' }]);
  });

  it('matches page-load URL lists', () => {
    expect(urlPatternMatches({ pattern: 'http://localhost:3000', regex: false }, 'http://localhost:3000/signup?x=1')).toBe(true);
    expect(urlPatternMatches({ pattern: 'https://*.example.com/form*', regex: false }, 'https://a.example.com/form/2')).toBe(true);
    expect(urlPatternMatches({ pattern: 'https://*.example.com/form*', regex: false }, 'https://example.org/form')).toBe(false);
    expect(urlPatternMatches({ pattern: 'signup$', regex: true }, 'https://x.test/signup')).toBe(true);
    expect(urlPatternMatches({ pattern: '(', regex: true }, 'https://x.test/')).toBe(false);
    const p = { enabled: true, monitor: true, mode: 'whitelist' as const, urls: [{ pattern: 'http://127.0.0.1', regex: false }] };
    expect(pageLoadApplies(p, 'http://127.0.0.1:5179/basic.html')).toBe(true);
    expect(pageLoadApplies(p, 'https://bank.example/')).toBe(false);
    expect(pageLoadApplies({ ...p, mode: 'blacklist' }, 'https://bank.example/')).toBe(true);
    expect(pageLoadApplies({ ...p, enabled: false }, 'http://127.0.0.1:5179/')).toBe(false);
  });
});

describe('backup', () => {
  const sample = () => {
    const d = defaultData();
    d.settings.locale = 'pl';
    d.fields.named.email = { name: 'email', action: { kind: 'static', text: 'a@example.com' } };
    d.generators.custom.push({ id: 'custom:a', name: 'A', code: 'return 1', locale: '' });
    return d;
  };

  it('round-trips the chosen sections', () => {
    const file = JSON.stringify(exportBackup(sample(), ['fields', 'generators']));
    expect(JSON.parse(file).settings).toBeUndefined();
    const r = importBackup(defaultData(), file, ['generators', 'fields', 'settings'], 'overwrite');
    expect(r.imported).toEqual(['generators', 'fields']);
    expect(r.missing).toEqual(['settings']);
    expect(r.data.fields.named.email.action).toEqual({ kind: 'static', text: 'a@example.com' });
    expect(r.data.generators.custom[0].name).toBe('A');
    expect(r.data.settings.locale).toBe('en');
  });

  it('merges by name and id, or overwrites', () => {
    const current = defaultData();
    current.fields.named.phone = { name: 'phone', action: { kind: 'ignore' } };
    current.generators.custom.push({ id: 'custom:x', name: 'a', code: 'return 0', locale: '' });
    const file = JSON.stringify(exportBackup(sample(), ['fields', 'generators', 'settings']));
    const merged = importBackup(current, file, ['fields', 'generators'], 'merge').data;
    expect(Object.keys(merged.fields.named).sort()).toEqual(['email', 'phone']);
    expect(merged.generators.custom).toHaveLength(1); // "A" replaced "a"
    expect(merged.generators.custom[0].code).toBe('return 1');
    const over = importBackup(current, file, ['fields'], 'overwrite').data;
    expect(Object.keys(over.fields.named)).toEqual(['email']);
  });

  it('rejects other files', () => {
    expect(() => importBackup(defaultData(), 'nope', ['fields'], 'merge')).toThrow(/JSON/);
    expect(() => importBackup(defaultData(), '{"foo":1}', ['fields'], 'merge')).toThrow(/not a Fakefill backup/);
  });
});
