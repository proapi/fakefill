import { faker as fakerEn } from '@faker-js/faker/locale/en';
import { faker as fakerPl } from '@faker-js/faker/locale/pl';
import type { Faker } from '@faker-js/faker';
import type { Locale } from '../shared/storage';

/** The 20 default generators, in UI order. */
export const DEFAULT_GENERATORS = [
  { id: 'fullName', label: 'Full Name' },
  { id: 'firstName', label: 'First Name' },
  { id: 'lastName', label: 'Last Name' },
  { id: 'username', label: 'Username' },
  { id: 'email', label: 'Email' },
  { id: 'password', label: 'Password' },
  { id: 'phone', label: 'Phone' },
  { id: 'jobTitle', label: 'Job Title' },
  { id: 'company', label: 'Company' },
  { id: 'address', label: 'Address' },
  { id: 'city', label: 'City' },
  { id: 'country', label: 'Country' },
  { id: 'state', label: 'State' },
  { id: 'zip', label: 'Zip' },
  { id: 'words', label: 'Words' },
  { id: 'sentence', label: 'Sentence' },
  { id: 'paragraph', label: 'Paragraph' },
  { id: 'text', label: 'Text' },
  { id: 'dateTime', label: 'Date & time' },
  { id: 'number', label: 'Number' },
] as const;

export type DefaultGeneratorId = (typeof DEFAULT_GENERATORS)[number]['id'];
/** Defaults plus internal generators used only by the type fallback. */
export type GeneratorId = DefaultGeneratorId | 'url' | 'color';

export interface GenOptions {
  passwordLength: number;
  passwordMemorable: boolean;
  /** '' = the locale's national format; otherwise # is replaced by a digit. */
  phoneFormat: string;
  wordCount: number;
  sentencesPerParagraph: number;
  paragraphsPerText: number;
  /** ISO dates. */
  dateFrom: string;
  dateTo: string;
  /** Tokens: yyyy MM dd HH mm ss. */
  dateFormat: string;
  numberMin: number;
  numberMax: number;
  numberDecimals: number;
}

export const DEFAULT_OPTIONS: GenOptions = {
  passwordLength: 14,
  passwordMemorable: false,
  phoneFormat: '',
  wordCount: 3,
  sentencesPerParagraph: 4,
  paragraphsPerText: 3,
  dateFrom: '1960-01-01',
  dateTo: '2030-12-31',
  dateFormat: 'yyyy-MM-dd',
  numberMin: 0,
  numberMax: 1000,
  numberDecimals: 0,
};

/** Generators whose value is generated once per fill session and reused (confirm fields, consistent identity). */
export const STABLE: ReadonlySet<GeneratorId> = new Set<GeneratorId>([
  'fullName', 'firstName', 'lastName', 'username', 'email', 'password', 'phone',
  'jobTitle', 'company', 'address', 'city', 'country', 'state', 'zip',
]);

const FAKERS: Record<Locale, Faker> = { en: fakerEn, pl: fakerPl };

export function fakerFor(locale: Locale): Faker {
  return FAKERS[locale] ?? fakerEn;
}

export interface Identity {
  sex: 'female' | 'male';
  firstName: string;
  lastName: string;
}

export function makeIdentity(f: Faker): Identity {
  const sex = f.person.sexType() as 'female' | 'male';
  return { sex, firstName: f.person.firstName(sex), lastName: f.person.lastName(sex) };
}

/** Lower-case ASCII letters and digits only ("Łukasz Żółć" -> "lukaszzolc"). */
export function asciiSlug(s: string): string {
  return s
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^A-Za-z0-9]+/g, '')
    .toLowerCase();
}

export interface GenContext {
  f: Faker;
  identity: Identity;
  opts: GenOptions;
}

const pad = (n: number, len = 2) => String(n).padStart(len, '0');

export function formatDate(d: Date, fmt: string): string {
  const parts: Record<string, string> = {
    yyyy: String(d.getFullYear()),
    MM: pad(d.getMonth() + 1),
    dd: pad(d.getDate()),
    HH: pad(d.getHours()),
    mm: pad(d.getMinutes()),
    ss: pad(d.getSeconds()),
  };
  return fmt.replace(/yyyy|MM|dd|HH|mm|ss/g, (t) => parts[t]);
}

export function isoWeek(d: Date): string {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const year = t.getUTCFullYear();
  const week = Math.ceil(((t.getTime() - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7);
  return year + '-W' + pad(week);
}

export function parseDate(s: string | undefined): Date | null {
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function randomDate(f: Faker, opts: Pick<GenOptions, 'dateFrom' | 'dateTo'>): Date {
  const from = parseDate(opts.dateFrom) ?? new Date(1960, 0, 1);
  const to = parseDate(opts.dateTo) ?? new Date();
  return to <= from ? from : f.date.between({ from, to });
}

/** An ISO date n years before today. */
export function yearsAgo(n: number): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() - n);
  return formatDate(d, 'yyyy-MM-dd');
}

function email(ctx: GenContext): string {
  const { f, identity } = ctx;
  const first = asciiSlug(identity.firstName) || f.lorem.word();
  const last = asciiSlug(identity.lastName) || f.lorem.word();
  const local = f.helpers.arrayElement([
    first + '.' + last,
    first + last,
    first + '_' + last,
    first[0] + last,
    first + '.' + last + f.number.int({ min: 1, max: 99 }),
  ]);
  // Reserved example domains: nothing generated here can reach a real inbox.
  return local + '@' + f.helpers.arrayElement(['example.com', 'example.org', 'example.net']);
}

function username(ctx: GenContext): string {
  const { f, identity } = ctx;
  const first = asciiSlug(identity.firstName) || f.lorem.word();
  const last = asciiSlug(identity.lastName) || f.lorem.word();
  return f.helpers.arrayElement([
    first + '.' + last,
    first + last[0],
    first[0] + last,
    first + '_' + last,
    first + f.number.int({ min: 1, max: 999 }),
  ]);
}

const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGITS = '23456789';
const SYMBOLS = '!@#$%^&*-_?';

function password(ctx: GenContext): string {
  const { f, opts } = ctx;
  const length = Math.max(4, opts.passwordLength);
  if (opts.passwordMemorable) {
    const words: string[] = [];
    while (words.join('-').length + 3 < length) {
      const w = f.word.sample();
      words.push(w[0].toUpperCase() + w.slice(1).toLowerCase());
    }
    return words.join('-') + '-' + f.number.int({ min: 10, max: 99 });
  }
  const chars = [LOWER, UPPER, DIGITS, SYMBOLS].map((set) => f.helpers.arrayElement(set.split('')));
  const all = (LOWER + UPPER + DIGITS + SYMBOLS).split('');
  while (chars.length < length) chars.push(f.helpers.arrayElement(all));
  return f.helpers.shuffle(chars).join('');
}

function number(ctx: GenContext): string {
  const { f, opts } = ctx;
  const min = Math.min(opts.numberMin, opts.numberMax);
  const max = Math.max(opts.numberMin, opts.numberMax);
  if (opts.numberDecimals > 0) {
    return f.number.float({ min, max, fractionDigits: opts.numberDecimals }).toFixed(opts.numberDecimals);
  }
  return String(f.number.int({ min: Math.ceil(min), max: Math.floor(max) }));
}

export function generate(id: GeneratorId, ctx: GenContext): string {
  const { f, identity, opts } = ctx;
  switch (id) {
    case 'fullName': return identity.firstName + ' ' + identity.lastName;
    case 'firstName': return identity.firstName;
    case 'lastName': return identity.lastName;
    case 'username': return username(ctx);
    case 'email': return email(ctx);
    case 'password': return password(ctx);
    case 'phone': return opts.phoneFormat ? f.helpers.replaceSymbols(opts.phoneFormat) : f.phone.number({ style: 'national' });
    case 'jobTitle': return f.person.jobTitle();
    case 'company': return f.company.name();
    case 'address': return f.location.streetAddress();
    case 'city': return f.location.city();
    case 'country': return f.location.country();
    case 'state': return f.location.state();
    case 'zip': return f.location.zipCode();
    case 'words': return f.lorem.words(opts.wordCount);
    case 'sentence': return f.lorem.sentence();
    case 'paragraph': return f.lorem.paragraph(opts.sentencesPerParagraph);
    case 'text': return f.lorem.paragraphs(opts.paragraphsPerText, '\n\n');
    case 'dateTime': return formatDate(randomDate(f, opts), opts.dateFormat);
    case 'number': return number(ctx);
    case 'url': return f.internet.url();
    case 'color': return f.color.rgb({ format: 'hex', casing: 'lower' });
  }
}

/** Like generate(), but falls back to English data when the locale lacks a definition. */
export function safeGenerate(id: GeneratorId, ctx: GenContext): string {
  try {
    return generate(id, ctx);
  } catch {
    return generate(id, { ...ctx, f: fakerEn });
  }
}
