/** Polish identification numbers with correct check digits, and the formats forms ask for. */
import type { Faker } from '@faker-js/faker';
import type { PolishId } from '../shared/generators-list';
import type { Identity } from './generators';

const digits = (f: Faker, n: number): string => f.string.numeric({ length: n, allowLeadingZeros: true });

function weighted(s: string, weights: number[]): number {
  return weights.reduce((sum, w, i) => sum + w * Number(s[i]), 0);
}

/** Appends a mod 11 check digit; null when the remainder is 10 (no such NIP; ambiguous for REGON). */
function withMod11(s: string, weights: number[]): string | null {
  const r = weighted(s, weights) % 11;
  return r === 10 ? null : s + r;
}

function retry(make: () => string | null): string {
  for (;;) {
    const v = make();
    if (v !== null) return v;
  }
}

/** Birth date and sex come from the session's identity, so they agree with the name and birth-date fields. */
export function pesel(f: Faker, { birthDate, sex }: Pick<Identity, 'birthDate' | 'sex'>): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const year = birthDate.getFullYear();
  const month = birthDate.getMonth() + 1 + (year >= 2000 ? 20 : 0);
  const sexDigit = f.number.int({ min: 0, max: 4 }) * 2 + (sex === 'male' ? 1 : 0);
  const s = pad(year % 100) + pad(month) + pad(birthDate.getDate()) + digits(f, 3) + sexDigit;
  return s + ((10 - (weighted(s, [1, 3, 7, 9, 1, 3, 7, 9, 1, 3]) % 10)) % 10);
}

export function nip(f: Faker): string {
  return retry(() => withMod11(f.string.numeric({ length: 3, exclude: ['0'] }) + digits(f, 6), [6, 5, 7, 2, 3, 4, 5, 6, 7]));
}

/** The 9-digit REGON. It starts with a voivodeship code: an odd number up to 97. */
export function regon(f: Faker): string {
  return retry(() => {
    const region = String(f.number.int({ min: 0, max: 48 }) * 2 + 1).padStart(2, '0');
    return withMod11(region + digits(f, 6), [8, 9, 2, 3, 4, 5, 6, 7]);
  });
}

/** The 14-digit REGON of a local unit of the same company. */
function regon14(nine: string): string {
  let unit = 1;
  return retry(() => withMod11(nine + String(unit++).padStart(4, '0'), [2, 4, 8, 5, 0, 9, 7, 3, 6, 1, 2, 4, 8]));
}

/** Sort codes of PKO BP, mBank, Millennium and Santander: some forms look the bank up. */
const SORT_CODES = ['10201026', '11402004', '11602202', '10901014'];

function mod97(s: string): number {
  let r = 0;
  for (const d of s) r = (r * 10 + Number(d)) % 97;
  return r;
}

/** "PL" + 26 digits. */
export function iban(f: Faker): string {
  const account = f.helpers.arrayElement(SORT_CODES) + digits(f, 16);
  // 2521 = "PL" as numbers (A = 10).
  return 'PL' + String(98 - mod97(account + '252100')).padStart(2, '0') + account;
}

/** Three letters (no O or Q), a check digit and five digits. */
export function idCard(f: Faker): string {
  const letters = f.helpers.arrayElement(['A', 'C', 'D']) + f.string.fromCharacters('ABCDEFGHIJKLMNPRSTUVWXYZ', 2);
  const rest = digits(f, 5);
  const sum = weighted(rest, [7, 3, 1, 7, 3]) + [7, 3, 1].reduce((s, w, i) => s + w * (letters.charCodeAt(i) - 55), 0);
  return letters + (sum % 10) + rest;
}

const groups = (s: string, ...sizes: number[]): string[] => {
  let i = 0;
  return sizes.map((n) => s.slice(i, (i += n)));
};

const PLAIN: Record<PolishId, RegExp> = { pesel: /^\d{11}$/, nip: /^\d{10}$/, regon: /^\d{9}$/, iban: /^PL\d{26}$/, idCard: /^[A-Z]{3}\d{6}$/ };

/** The ways forms want the same number written, the usual one first. `local`: an account number without "PL". */
function formats(id: PolishId, v: string, local: boolean): string[] {
  switch (id) {
    case 'pesel': return [v];
    case 'nip': return [v, groups(v, 3, 3, 2, 2).join('-'), groups(v, 3, 2, 2, 3).join('-'), 'PL' + v];
    case 'regon': return [v, regon14(v)];
    case 'idCard': return [v, groups(v, 3, 6).join(' ')];
    case 'iban': {
      const nrb = v.slice(2);
      const spaced = groups(nrb, 2, 4, 4, 4, 4, 4, 4).join(' ');
      return local ? [nrb, spaced, v, 'PL' + spaced] : [v, 'PL' + spaced, nrb, spaced];
    }
  }
}

/** "123-456-78-90" and "___-___-__-__" have the same shape, "ABC 123456" and "XXX 000000" too. */
const shape = (s: string): string => s.trim().replace(/[\dA-Za-z_]/g, '#');

/**
 * Writes a generated number the way the field wants it: in its placeholder's format when that is
 * recognisable, else the first format that `accepts` (length and pattern) allows.
 */
export function formatFor(id: PolishId, v: string, local: boolean, placeholder: string, accepts: (s: string) => boolean): string {
  if (!PLAIN[id].test(v)) return v; // changed by the user's "after" code
  const fitting = formats(id, v, local).filter(accepts);
  const wanted = /[\d_#X]/.test(placeholder) ? shape(placeholder) : null; // not a hint in words
  return fitting.find((x) => shape(x) === wanted) ?? fitting[0] ?? v;
}
