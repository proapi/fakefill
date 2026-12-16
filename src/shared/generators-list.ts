/**
 * Generator definitions shared by every bundle: the defaults, their options, the user's
 * overrides and custom generators. Faker-free, so the popup, options page and background can use it.
 */
import { tr } from './i18n';
import type { Locale } from './storage';

/** The default generators, in UI order. */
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
  { id: 'cardNumber', label: 'Card Number' },
  { id: 'pesel', label: 'PESEL' },
  { id: 'nip', label: 'NIP' },
  { id: 'regon', label: 'REGON' },
  { id: 'iban', label: 'Bank Account' },
  { id: 'idCard', label: 'ID Card' },
] as const;

/** Polish identification numbers: the same in every data language, and a submenu in the context menu. */
const POLISH_IDS = ['pesel', 'nip', 'regon', 'iban', 'idCard'] as const;
export type PolishId = (typeof POLISH_IDS)[number];
export const isPolishId = (id: string | null | undefined): id is PolishId => (POLISH_IDS as readonly string[]).includes(id ?? '');

/** Numbers that are written in the format a field asks for, and don't depend on the data language. */
export type FormattedId = PolishId | 'cardNumber';
export const isFormattedId = (id: string | null | undefined): id is FormattedId => id === 'cardNumber' || isPolishId(id);

export type DefaultGeneratorId = (typeof DEFAULT_GENERATORS)[number]['id'];

export const isDefaultGeneratorId = (id: string): id is DefaultGeneratorId => DEFAULT_GENERATORS.some((g) => g.id === id);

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

/** Which options each default generator has (for the options page). */
export const GENERATOR_OPTION_KEYS: Partial<Record<DefaultGeneratorId, (keyof GenOptions)[]>> = {
  password: ['passwordLength', 'passwordMemorable'],
  phone: ['phoneFormat'],
  words: ['wordCount'],
  paragraph: ['sentencesPerParagraph'],
  text: ['paragraphsPerText'],
  dateTime: ['dateFrom', 'dateTo', 'dateFormat'],
  number: ['numberMin', 'numberMax', 'numberDecimals'],
};

/** The user's changes to a default generator. */
export interface DefaultGeneratorConfig {
  options: Partial<GenOptions>;
  /** '' = the language from Settings. */
  locale: Locale | '';
  /** Replace the built-in generator with `code`. */
  useCode: boolean;
  code: string;
  /** Runs before the value is generated. */
  before: string;
  /** Runs after; gets `value` and may return a new one. */
  after: string;
}

export interface CustomGenerator {
  id: string;
  /** A "/" nests it in the context menu ("Shop/Coupon"). */
  name: string;
  code: string;
  locale: Locale | '';
}

export interface GeneratorsData {
  defaults: Partial<Record<DefaultGeneratorId, DefaultGeneratorConfig>>;
  /** In the user's order. */
  custom: CustomGenerator[];
}

export const emptyGenerators = (): GeneratorsData => ({ defaults: {}, custom: [] });

export const emptyDefaultConfig = (): DefaultGeneratorConfig => ({ options: {}, locale: '', useCode: false, code: '', before: '', after: '' });

export const CUSTOM_PREFIX = 'custom:';
export const isCustomId = (id: string): boolean => id.startsWith(CUSTOM_PREFIX);
export const newCustomId = (): string => CUSTOM_PREFIX + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// ---------------------------------------------------------------- registry

let registry: CustomGenerator[] = [];

/** Each bundle calls this with the stored custom generators before using the lookups below. */
export function setCustomGenerators(list: CustomGenerator[] | undefined): void {
  registry = list ?? [];
}

export const customGenerator = (id: string): CustomGenerator | undefined => registry.find((g) => g.id === id);

/** Defaults first, then custom generators in the user's order. Labels are in the interface language. */
export function generatorChoices(): { id: string; label: string }[] {
  return [...DEFAULT_GENERATORS.map((g) => ({ id: g.id as string, label: tr(g.label) })), ...registry.map((g) => ({ id: g.id, label: g.name }))];
}

const INTERNAL_LABELS: Record<string, string> = { url: 'URL', color: 'Color' };

/** The generator's English label or custom name: stable, so generator code can rely on it. */
export function generatorLabel(id: string): string {
  return DEFAULT_GENERATORS.find((g) => g.id === id)?.label ?? customGenerator(id)?.name ?? INTERNAL_LABELS[id] ?? id;
}

/** The same in the interface language, for showing. */
export function generatorTitle(id: string): string {
  const c = customGenerator(id);
  return c ? c.name : tr(generatorLabel(id));
}

const compact = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * The generator a name refers to: a default's label or id, or a custom generator's full name or
 * last "/" segment, compared case-insensitively ignoring punctuation ("first_name" -> First Name).
 * A custom generator's full name goes first: it may be older than a default of the same name.
 */
export function findGeneratorByName(name: string): string | null {
  const k = compact(name);
  if (!k) return null;
  const own = registry.find((g) => compact(g.name) === k);
  if (own) return own.id;
  const d = DEFAULT_GENERATORS.find((g) => compact(g.label) === k || compact(g.id) === k);
  if (d) return d.id;
  return registry.find((g) => compact(g.name.split('/').pop() ?? '') === k)?.id ?? null;
}

/** An id, label or name of an existing generator, resolved to its id. */
export function resolveGenerator(nameOrId: string): string | null {
  if (isDefaultGeneratorId(nameOrId) || customGenerator(nameOrId) || nameOrId in INTERNAL_LABELS) return nameOrId;
  const byName = findGeneratorByName(nameOrId);
  if (byName) return byName;
  // Generator code may also use the label the interface shows ("Hasło").
  const k = nameOrId.trim().toLowerCase();
  return DEFAULT_GENERATORS.find((g) => tr(g.label).toLowerCase() === k)?.id ?? null;
}
