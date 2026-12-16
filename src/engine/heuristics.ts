/** Automatic recognition: picks a generator from a field's type, autocomplete token, label and attributes. */
import { isPolishId } from '../shared/generators-list';
import { cardField, expiryHints } from './card';
import { yearsAgo, type GenHints, type GeneratorId } from './generators';
import { inputType } from './collect';
import { isElement, isInput } from './realm';

export interface Match {
  generator: GeneratorId;
  options?: GenHints;
  /** Where the decision came from, for debugging and the future Manage Field dialog. */
  reason: string;
}

const birthOptions = (): GenHints => ({ birth: true, dateFrom: yearsAgo(80), dateTo: yearsAgo(18) });

const AUTOCOMPLETE: Record<string, GeneratorId> = {
  name: 'fullName',
  'given-name': 'firstName',
  'additional-name': 'firstName',
  'family-name': 'lastName',
  nickname: 'username',
  username: 'username',
  email: 'email',
  'new-password': 'password',
  'current-password': 'password',
  tel: 'phone',
  'tel-national': 'phone',
  'tel-local': 'phone',
  organization: 'company',
  'organization-title': 'jobTitle',
  'street-address': 'address',
  'address-line1': 'address',
  'address-line2': 'address',
  'address-level2': 'city',
  'address-level1': 'state',
  country: 'country',
  'country-name': 'country',
  'postal-code': 'zip',
  url: 'url',
};

function autocompleteNumber(token: string): GenHints | null {
  const year = new Date().getFullYear();
  switch (token) {
    case 'bday-day': return { numberMin: 1, numberMax: 28 };
    case 'bday-month': return { numberMin: 1, numberMax: 12 };
    case 'bday-year': return { numberMin: year - 80, numberMax: year - 18 };
    case 'one-time-code': return { numberMin: 100000, numberMax: 999999 };
    default: return null;
  }
}

function autocompleteMatch(el: Element): Match | null {
  const tokens = (el.getAttribute('autocomplete') ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  for (const t of tokens) {
    if (t === 'bday') return { generator: 'dateTime', options: birthOptions(), reason: 'autocomplete' };
    const num = autocompleteNumber(t);
    if (num) return { generator: 'number', options: num, reason: 'autocomplete' };
    const gen = AUTOCOMPLETE[t];
    if (gen) return { generator: gen, reason: 'autocomplete' };
  }
  return null;
}

/** Lower-case ASCII words: "userName" -> "user name", "Miejscowość" -> "miejscowosc". */
export function normalize(s: string): string {
  return s
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

type Rule = [GeneratorId, RegExp, (() => GenHints)?];

/** Keyword rules (EN + PL), first match wins, so specific rules come before generic ones. */
const RULES: Rule[] = [
  ['pesel', /\bpesel\b/],
  ['nip', /\b(nip|numer identyfikacji podatkowej)\b/],
  ['regon', /\bregon\b/],
  ['iban', /\b(iban|nrb|bank account|(nr|numer|numeru) (konta|rachunku)|(konto|konta) bankowe(go)?|rachun(ek|ku) bankow(y|ego))\b/],
  ['idCard', /\b(id card|identity card|(nr|numer|numeru) dowodu(?! (zakupu|sprzedazy|wplaty|dostawy|rejestracyjnego))|dowod(u)? osobist(y|ego))\b/],
  ['fullName', /\b(imie i nazwisko|nazwisko i imie|first (and|&) last name)\b/],
  ['email', /\b(e ?mail|mail|correo)\b/],
  ['password', /\b(pass ?word|passwd|pass|pwd|haslo|hasla)\b/],
  ['username', /\b(user ?name|user ?id|login|nick ?name|nick|uzytkownik|uzytkownika)\b/],
  ['company', /\b(company|organi[sz]ation|employer|business|firma|firmy|pracodawca)\b/],
  ['firstName', /\b(first ?name|fname|given ?name|forename|imie|imiona)\b/],
  ['lastName', /\b(last ?name|lname|surname|family ?name|nazwisko)\b/],
  ['fullName', /\b(full ?name|your ?name|name|contact ?person|osoba kontaktowa|imie i nazwisko)\b/],
  ['phone', /\b(phone|telephone|tel|mobile|cell|telefon|telefonu|komorka|komorki)\b/],
  ['zip', /\b(zip|zip ?code|postal|post ?code|postcode|kod pocztowy)\b/],
  ['city', /\b(city|town|miasto|miejscowosc)\b/],
  ['state', /\b(state|province|region|county|wojewodztwo)\b/],
  ['country', /\b(country|kraj|panstwo)\b/],
  ['address', /\b(address|street|addr|address ?line ?1|ulica|adres)\b/],
  ['jobTitle', /\b(job ?title|job|position|occupation|stanowisko|zawod)\b/],
  ['dateTime', /\b(birth ?day|birth ?date|date of birth|dob|bday|data urodzenia|urodzenia|urodziny)\b/, birthOptions],
  ['dateTime', /\b(date|data)\b/],
  ['url', /\b(url|website|web ?site|homepage|home ?page|www|strona)\b/],
  ['number', /\b(age|wiek)\b/, () => ({ numberMin: 18, numberMax: 80 })],
  ['number', /\b(year|rok)\b/, () => ({ numberMin: new Date().getFullYear() - 60, numberMax: new Date().getFullYear() })],
  ['number', /\b(quantity|qty|amount|count|ilosc|liczba)\b/, () => ({ numberMin: 1, numberMax: 20 })],
  ['paragraph', /\b(message|comments?|description|bio|about|notes?|wiadomosc|komentarz|opis|uwagi|tresc)\b/],
  ['sentence', /\b(subject|topic|headline|temat|tytul)\b/],
];

function textOf(el: Element): string {
  const clone = el.cloneNode(true) as Element;
  clone.querySelectorAll('input, select, textarea, option, script, style').forEach((n) => n.remove());
  return (clone.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function labelText(el: Element): string {
  const labels = (el as HTMLInputElement).labels;
  return labels ? Array.from(labels).map(textOf).join(' ') : '';
}

function labelledByText(el: Element): string {
  const ids = el.getAttribute('aria-labelledby');
  if (!ids) return '';
  const root = el.getRootNode() as Document | ShadowRoot;
  return ids
    .split(/\s+/)
    .map((id) => root.getElementById?.(id) ?? el.ownerDocument.getElementById(id))
    .filter((n): n is HTMLElement => !!n)
    .map(textOf)
    .join(' ');
}

const FIELD_SELECTOR = 'input, select, textarea, [contenteditable]';

/** Text right before the field (a preceding <span>, text node, or table cell), when there is no <label>. */
function nearbyText(el: Element): string {
  let node: Node | null = el;
  for (let depth = 0; depth < 3 && node; depth++) {
    for (let s: Node | null = node.previousSibling; s; s = s.previousSibling) {
      if (isElement(s) && (s.matches(FIELD_SELECTOR) || s.querySelector(FIELD_SELECTOR))) return '';
      const t = (s.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (t) return t.slice(-80);
    }
    node = node.parentNode;
    if (!(isElement(node)) || node.matches('form, body, fieldset')) break;
  }
  return '';
}

/** Text sources in priority order: the first source with a keyword match wins. */
function sources(el: Element): [string, string][] {
  const out: [string, string][] = [];
  const add = (reason: string, s: string | null | undefined) => {
    const n = normalize(s ?? '');
    if (n) out.push([reason, n]);
  };
  const label = labelText(el);
  add('label', label);
  add('aria-labelledby', labelledByText(el));
  add('aria-label', el.getAttribute('aria-label'));
  add('name', el.getAttribute('name'));
  add('id', el.id);
  add('placeholder', el.getAttribute('placeholder'));
  add('title', el.getAttribute('title'));
  if (!label) add('nearby text', nearbyText(el));
  return out;
}

export function keywordMatch(el: Element): Match | null {
  for (const [reason, text] of sources(el)) {
    for (const [generator, re, options] of RULES) {
      if (re.test(text)) return { generator, options: options?.(), reason: reason + ' keyword' };
    }
  }
  return null;
}

/** An account-number field that wants the 26 digits without "PL". */
export function wantsLocalAccount(el: Element): boolean {
  const text = sources(el).map(([, s]) => s).join(' ');
  return !/\biban\b/.test(text) && /\b(nrb|konta|konto|rachunku|rachunek)\b/.test(text);
}

/** Payment card fields, whatever input type they use (tel and password are common). */
function cardMatch(el: Element, type: string): Match | null {
  if (!['', 'text', 'tel', 'number', 'password', 'month', 'search'].includes(type)) return null;
  const field = autocompleteMatch(el) ? null : cardField(el, sources(el).map(([, s]) => s));
  const reason = 'card field';
  switch (field) {
    case null: return null;
    case 'number': return type === 'month' ? null : { generator: 'cardNumber', reason };
    case 'name': return type === 'number' || type === 'month' ? null : { generator: 'fullName', reason };
    case 'code': return { generator: 'number', options: { numberMin: 100, numberMax: 999, numberDecimals: 0 }, reason };
    default: return { generator: type === 'number' ? 'number' : 'dateTime', options: expiryHints(el, field), reason };
  }
}

const DATE_TYPES = new Set(['date', 'datetime-local', 'month', 'week', 'time']);

/** The generator for a text-like field, or null when nothing recognises it (use fallback()). */
export function classify(el: Element): Match | null {
  const type = isInput(el) ? inputType(el) : '';
  const card = isInput(el) ? cardMatch(el, type) : null;
  if (card) return card;
  if (DATE_TYPES.has(type)) {
    const ac = autocompleteMatch(el);
    const kw = ac?.generator === 'dateTime' ? ac : keywordMatch(el);
    return { generator: 'dateTime', options: kw?.generator === 'dateTime' ? kw.options : undefined, reason: 'type' };
  }
  if (type === 'number' || type === 'range') {
    const ac = autocompleteMatch(el);
    const kw = ac?.generator === 'number' ? ac : keywordMatch(el);
    if (type === 'number' && isPolishId(kw?.generator)) return kw!;
    return { generator: 'number', options: kw?.generator === 'number' ? kw.options : undefined, reason: 'type' };
  }
  if (type === 'color') return { generator: 'color', reason: 'type' };
  if (type === 'email') return { generator: 'email', reason: 'type' };
  if (type === 'password') return { generator: 'password', reason: 'type' };
  if (type === 'tel') {
    // Also used for other numbers, to get a numeric keypad.
    const kw = autocompleteMatch(el) ? null : keywordMatch(el);
    return isPolishId(kw?.generator) ? kw! : { generator: 'phone', reason: 'type' };
  }
  if (type === 'url') return { generator: 'url', reason: 'type' };
  return autocompleteMatch(el) ?? keywordMatch(el);
}

/** Last resort, by element type. */
export function fallback(el: Element): Match {
  if (isInput(el)) return { generator: 'words', reason: 'fallback' };
  return { generator: 'paragraph', reason: 'fallback' };
}
