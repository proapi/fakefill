/** Payment card fields: the number, its expiry date and the security code. */
import type { Faker } from '@faker-js/faker';
import type { GenHints } from './generators';

/**
 * The published test numbers of Visa and Mastercard. Payment providers accept them in test mode and
 * decline them in live mode, and they belong to nobody, unlike a random number with a valid check digit.
 */
export const TEST_CARDS = ['4242424242424242', '4111111111111111', '4012888888881881', '5555555555554444', '5105105105105100', '2223003122003222'];

export const cardNumber = (f: Faker): string => f.helpers.arrayElement(TEST_CARDS);

export type CardField = 'number' | 'name' | 'code' | 'expiry' | 'month' | 'year';

const AUTOCOMPLETE: Record<string, CardField> = {
  'cc-number': 'number', 'cc-name': 'name', 'cc-csc': 'code', 'cc-exp': 'expiry', 'cc-exp-month': 'month', 'cc-exp-year': 'year',
};

/** On normalized text. Order matters: "name on card" and "card expiry" before the card itself. */
const CARD = /\b(card|cc|karty|karta|karcie)\b/;
const RULES: [CardField, RegExp][] = [
  ['code', /\b(cvc2?|cvv2?|card (verification|security) (code|number)|kod (zabezpieczajacy|bezpieczenstwa) karty)\b/],
  ['name', /\b(name on( the| your)?( credit| debit)? card|card ?holder( name)?|cc ?name|card ?name|(posiadacz|wlasciciel)a? karty|nazwisko na karcie)\b/],
  ['month', /\b(exp|expiry|expiration) ?month\b/],
  ['year', /\b(exp|expiry|expiration) ?year\b/],
];
const EXPIRY = /\b(exp|expiry|expiration|expires|exp ?date|valid (thru|until)|waznosci|wazna do)\b/;
const NUMBER = /\b(card ?(number|num|no)|cc ?(number|num|no)|credit ?card|debit ?card|(nr|numer|numeru) karty|karta (platnicza|kredytowa|debetowa))\b/;
const MM_YY = /^\s*(mm|\d\d)\s*[/-]\s*(yy|rr|\d\d)/i;

/** Cards nobody pays with. */
const OTHER_CARD = /\b((id|identity|loyalty|gift|library|member|membership|student|sim|business) card|kart[ay] (pacjenta|(stalego )?klienta|pobytu|lojalnosciow\w+|podarunkow\w+|biblioteczn\w+))\b/g;

/** Which card field this is. `allTexts`: its label, name and so on, normalized, most telling first. */
export function cardField(el: Element, allTexts: string[]): CardField | null {
  for (const token of (el.getAttribute('autocomplete') ?? '').toLowerCase().split(/\s+/)) {
    if (token in AUTOCOMPLETE) return AUTOCOMPLETE[token];
  }
  const texts = allTexts.map((s) => s.replace(OTHER_CARD, ' '));
  const aboutCard = texts.some((s) => CARD.test(s)) || MM_YY.test(el.getAttribute('placeholder') ?? '');
  for (const s of texts) {
    // An expiry date alone can be a passport's or a product's.
    if (aboutCard && EXPIRY.test(s) && !/\b(month|year)\b/.test(s)) return 'expiry';
    const hit = RULES.find(([, re]) => re.test(s));
    if (hit) return hit[0];
    if (NUMBER.test(s)) return 'number';
  }
  return null;
}

/** Options for an expiry date one to four years ahead, in the format the field wants. */
export function expiryHints(el: Element, part: 'expiry' | 'month' | 'year'): GenHints {
  const now = new Date();
  const year = now.getFullYear();
  const max = (el as HTMLInputElement).maxLength ?? -1;
  const placeholder = el.getAttribute('placeholder') ?? '';
  const longYear = /y{4}|r{4}|\b20\d\d\b/i.test(placeholder);
  const formats = {
    expiry: max === 4 ? 'MMyy' : longYear ? 'MM/yyyy' : 'MM/yy',
    month: 'MM',
    year: max === 2 || (/^\s*(yy|rr|\d\d)\s*$/i.test(placeholder)) ? 'yy' : 'yyyy',
  };
  return {
    dateFrom: year + 1 + '-01-01',
    dateTo: year + 4 + '-12-31',
    dateFormat: formats[part],
    numberMin: part === 'month' ? 1 : year + 1,
    numberMax: part === 'month' ? 12 : year + 4,
  };
}
