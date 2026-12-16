import { afterEach, describe, expect, it } from 'vitest';
import { fakerFor } from '../../src/engine/generators';
import { classify } from '../../src/engine/heuristics';
import { textValue } from '../../src/engine/filler';
import { findRule } from '../../src/engine/rules';
import { FillSession } from '../../src/engine/session';
import { findGeneratorByName, setCustomGenerators } from '../../src/shared/generators-list';
import { valid } from '../polish-valid';

const session = (locale: 'en' | 'pl' = 'pl') => new FillSession('form', fakerFor(locale));

function field(html: string): Element {
  document.body.innerHTML = html;
  return document.querySelector('input, textarea')!;
}
const fillOne = (html: string, s = session()) => {
  const el = field(html);
  return textValue(el, s, findRule(el));
};

afterEach(() => setCustomGenerators([]));

describe('check digits', () => {
  it('the test validators accept known numbers and reject changed ones', () => {
    const known = {
      pesel: '44051401359', nip: '5260250274', regon: '123456785', regon14: '12345678512347',
      iban: 'PL61109010140000071219812874', idCard: 'ABA300000',
    } as const;
    for (const [k, v] of Object.entries(known)) {
      const check = valid[k as keyof typeof valid];
      expect(check(v), k).toBe(true);
      expect(check(v.slice(0, -1) + ((Number(v.slice(-1)) + 1) % 10)), k).toBe(false);
    }
  });
  it('every generated number is valid', () => {
    for (let i = 0; i < 500; i++) {
      const s = session(i % 2 ? 'pl' : 'en');
      for (const id of ['pesel', 'nip', 'regon', 'iban', 'idCard'] as const) expect(valid[id](s.value(id)), id + ' ' + s.value(id)).toBe(true);
    }
  });
  it('PESEL holds the identity’s birth date and sex', () => {
    for (let i = 0; i < 200; i++) {
      const s = session();
      const p = s.value('pesel');
      const { birthDate: b, sex } = s.identity;
      const month = Number(p.slice(2, 4));
      expect([(month > 20 ? 2000 : 1900) + Number(p.slice(0, 2)), month % 20, Number(p.slice(4, 6))]).toEqual([b.getFullYear(), b.getMonth() + 1, b.getDate()]);
      expect(Number(p[9]) % 2).toBe(sex === 'male' ? 1 : 0);
    }
  });
});

describe('recognition', () => {
  it.each([
    ['<label>Nr PESEL <input></label>', 'pesel'],
    ['<input name="peselNumber">', 'pesel'],
    ['<input type="tel" name="pesel">', 'pesel'],
    ['<input type="number" name="nip">', 'nip'],
    ['<label>NIP firmy <input></label>', 'nip'],
    ['<label>REGON <input></label>', 'regon'],
    ['<label>Numer konta bankowego <input></label>', 'iban'],
    ['<label>Nr rachunku <input></label>', 'iban'],
    ['<input name="iban">', 'iban'],
    ['<label>Numer dowodu <input></label>', 'idCard'],
    ['<label>Seria i nr dowodu osobistego <input></label>', 'idCard'],
    ['<label>Telefon <input type="tel"></label>', 'phone'],
    ['<input type="tel" autocomplete="tel" name="nip">', 'phone'],
    ['<label>Nazwa firmy <input></label>', 'company'],
    ['<label>Hasło do konta <input></label>', 'password'],
  ])('%s -> %s', (html, expected) => {
    expect(classify(field(html))?.generator).toBe(expected);
  });
  it('leaves other "dowód" fields alone', () => {
    expect(classify(field('<label>Numer dowodu zakupu <input></label>'))).toBeNull();
  });
  it('an older custom generator called NIP still wins for fields with that name', () => {
    setCustomGenerators([{ id: 'custom:n', name: 'NIP', code: "return 'mine'", locale: '' }]);
    expect(findGeneratorByName('nip')).toBe('custom:n');
    setCustomGenerators([{ id: 'custom:e', name: 'Shop/Email', code: "return 'mine'", locale: '' }]);
    expect(findGeneratorByName('email')).toBe('email');
  });
});

describe('formats', () => {
  it.each([
    ['<input name="nip">', /^\d{10}$/],
    ['<input name="nip" placeholder="123-456-78-90">', /^\d{3}-\d{3}-\d{2}-\d{2}$/],
    ['<input name="nip" pattern="[0-9]{3}-[0-9]{2}-[0-9]{2}-[0-9]{3}">', /^\d{3}-\d{2}-\d{2}-\d{3}$/],
    ['<input name="nip" pattern="PL[0-9]{10}">', /^PL\d{10}$/],
    ['<input type="tel" name="nip">', /^\d{10}$/],
    ['<input type="number" name="nip">', /^\d{10}$/],
    ['<input name="regon" minlength="14">', /^\d{14}$/],
    ['<label>IBAN <input></label>', /^PL\d{26}$/],
    ['<label>IBAN <input maxlength="26"></label>', /^\d{26}$/],
    ['<label>Numer konta <input></label>', /^\d{26}$/],
    ['<label>Numer konta <input placeholder="00 0000 0000 0000 0000 0000 0000"></label>', /^\d{2}( \d{4}){6}$/],
    ['<label>Numer konta <input pattern="PL[0-9]{26}"></label>', /^PL\d{26}$/],
    ['<label>Numer dowodu <input placeholder="ABC 123456"></label>', /^[A-Z]{3} \d{6}$/],
  ])('%s', (html, expected) => {
    const v = fillOne(html);
    expect(v).toMatch(expected);
    const bare = v.replace(/[ -]/g, '');
    if (html.includes('nip')) expect(valid.nip(bare.replace('PL', ''))).toBe(true);
    if (html.includes('regon')) expect(valid.regon14(bare)).toBe(true);
    if (/konta|IBAN/.test(html)) expect(valid.iban('PL' + bare.replace('PL', ''))).toBe(true);
    if (html.includes('dowodu')) expect(valid.idCard(bare)).toBe(true);
  });
  it('birth-date fields agree with the PESEL, unless their limits exclude it', () => {
    const s = session();
    const p = fillOne('<input name="pesel">', s);
    const date = fillOne('<label>Data urodzenia <input type="date"></label>', s);
    expect(date.slice(2, 4)).toBe(p.slice(0, 2));
    expect(date.slice(8)).toBe(p.slice(4, 6));
    expect(fillOne('<label>Data urodzenia <input></label>', s)).toBe(date);
    expect(fillOne('<label>Data urodzenia dziecka <input type="date" min="2020-01-01" max="2020-12-31"></label>', s)).toMatch(/^2020-/);
  });
});
