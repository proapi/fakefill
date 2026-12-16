/** The formats forms ask for when they want an identification or card number. */
import type { FormattedId } from '../shared/generators-list';
import { regon14 } from './polish';

const groups = (s: string, ...sizes: number[]): string[] => {
  let i = 0;
  return sizes.map((n) => s.slice(i, (i += n)));
};

const PLAIN: Record<FormattedId, RegExp> = { cardNumber: /^\d{16}$/, pesel: /^\d{11}$/, nip: /^\d{10}$/, regon: /^\d{9}$/, iban: /^PL\d{26}$/, idCard: /^[A-Z]{3}\d{6}$/ };

/** The ways forms want the same number written, the usual one first. `local`: an account number without "PL". */
function formats(id: FormattedId, v: string, local: boolean): string[] {
  switch (id) {
    case 'cardNumber': return [v, groups(v, 4, 4, 4, 4).join(' '), groups(v, 4, 4, 4, 4).join('-')];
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
export function formatFor(id: FormattedId, v: string, local: boolean, placeholder: string, accepts: (s: string) => boolean): string {
  if (!PLAIN[id].test(v)) return v; // changed by the user's "after" code
  const fitting = formats(id, v, local).filter(accepts);
  const wanted = /[\d_#X]/.test(placeholder) ? shape(placeholder) : null; // not a hint in words
  return fitting.find((x) => shape(x) === wanted) ?? fitting[0] ?? v;
}
