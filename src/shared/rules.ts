/** Field rules: what a field gets instead of automatic recognition. Pure data + helpers, no DOM. */
import { generatorTitle } from './generators-list';
import { t } from './i18n';

/** For text-like fields. */
export type TextAction = { kind: 'generator'; generator: string } | { kind: 'static'; text: string } | { kind: 'ignore' };
/** For selects, radios and checkboxes. */
export type OptionAction =
  | { kind: 'random' }
  | { kind: 'ignore' }
  | { kind: 'value'; value: string }
  | { kind: 'checked'; checked: boolean };
export type Action = TextAction | OptionAction;

export type SelectorType = 'css' | 'xpath';

/** Matches every field whose name or id equals `name` (case-insensitive), on any site. */
export interface NamedRule {
  name: string;
  action: TextAction;
}

/** Matches by page URL (or RegEx on the full URL) plus a selector. CSS selectors use " >> " to cross into shadow roots. */
export interface Locator {
  id: string;
  url: string;
  urlRegex: boolean;
  selector: string;
  selectorType: SelectorType;
  /** Higher wins; ties go to the newer rule. */
  priority: number;
}

export interface UnnamedRule extends Locator {
  action: TextAction;
}

export interface OptionRule extends Locator {
  action: OptionAction;
}

export interface FieldRules {
  /** Keyed by namedKey(name). */
  named: Record<string, NamedRule>;
  unnamed: UnnamedRule[];
  option: OptionRule[];
}

export type RuleRef = { type: 'named'; name: string } | { type: 'unnamed'; id: string } | { type: 'option'; id: string };
export type NewRule =
  | { type: 'named'; rule: NamedRule }
  | { type: 'unnamed'; rule: UnnamedRule }
  | { type: 'option'; rule: OptionRule };

export interface RulesUpdate {
  remove?: RuleRef;
  add?: NewRule;
}

export const emptyRules = (): FieldRules => ({ named: {}, unnamed: [], option: [] });
export const namedKey = (name: string): string => name.trim().toLowerCase();
export const newRuleId = (): string => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function sameLocator(a: Locator, b: Locator): boolean {
  return a.url === b.url && a.urlRegex === b.urlRegex && a.selector === b.selector && a.selectorType === b.selectorType;
}

function upsert<T extends Locator>(list: T[], rule: T): T[] {
  const i = list.findIndex((r) => r.id === rule.id || sameLocator(r, rule));
  if (i < 0) return [...list, rule];
  const copy = [...list];
  copy[i] = rule;
  return copy;
}

export function applyUpdate(rules: FieldRules, u: RulesUpdate): FieldRules {
  const next: FieldRules = { named: { ...rules.named }, unnamed: [...rules.unnamed], option: [...rules.option] };
  if (u.remove) {
    const ref = u.remove;
    if (ref.type === 'named') delete next.named[namedKey(ref.name)];
    else if (ref.type === 'unnamed') next.unnamed = next.unnamed.filter((r) => r.id !== ref.id);
    else next.option = next.option.filter((r) => r.id !== ref.id);
  }
  if (u.add) {
    const add = u.add;
    if (add.type === 'named') next.named[namedKey(add.rule.name)] = add.rule;
    else if (add.type === 'unnamed') next.unnamed = upsert(next.unnamed, add.rule);
    else next.option = upsert(next.option, add.rule);
  }
  return next;
}

/** "https://example.com/signup" for a URL with a query and hash; the full URL for about:blank and similar. */
export function pageKey(href: string): string {
  try {
    const u = new URL(href);
    return u.origin === 'null' ? u.href.split('#')[0] : u.origin + u.pathname;
  } catch {
    return href;
  }
}

export function urlMatches(r: Pick<Locator, 'url' | 'urlRegex'>, href: string): boolean {
  if (r.urlRegex) {
    try {
      return new RegExp(r.url).test(href);
    } catch {
      return false;
    }
  }
  return r.url === pageKey(href) || r.url === href;
}

export function isValidRegex(s: string): boolean {
  try {
    new RegExp(s);
    return true;
  } catch {
    return false;
  }
}

export function describeAction(a: Action | null): string {
  if (!a) return t('Automatic');
  switch (a.kind) {
    case 'generator': return generatorTitle(a.generator);
    case 'static': return t('Static text “{text}”', { text: a.text });
    case 'ignore': return t('Ignore field');
    case 'random': return t('Random option');
    case 'value': return t('Option “{value}”', { value: a.value });
    case 'checked': return a.checked ? t('Checked') : t('Unchecked');
  }
}
