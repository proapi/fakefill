/** Matching fields against stored rules, and building rules for a field. */
import { findGeneratorByName, generatorTitle } from '../shared/generators-list';
import { t } from '../shared/i18n';
import {
  emptyRules,
  namedKey,
  newRuleId,
  pageKey,
  urlMatches,
  type Action,
  type FieldRules,
  type Locator,
  type NamedRule,
  type OptionAction,
  type OptionRule,
  type RuleRef,
  type RulesUpdate,
  type TextAction,
  type UnnamedRule,
} from '../shared/rules';
import type { FieldInfo } from '../shared/types';
import { radioGroup, widgetKind } from './collect';
import { classify, fallback } from './heuristics';
import { looksGenerated, matchesSelector, uniqueSelector } from './selectors';
import { isInput, isSelect } from './realm';
import { radioItems, radioLabel } from './widgets';

export type RuleMatch =
  | { type: 'unnamed'; rule: UnnamedRule; action: TextAction }
  | { type: 'named'; rule: NamedRule; action: TextAction }
  | { type: 'generator-name'; action: TextAction }
  | { type: 'option'; rule: OptionRule; action: OptionAction };

export function isOptionField(el: Element): el is HTMLSelectElement | HTMLInputElement {
  return isSelect(el) || (isInput(el) && (el.type === 'checkbox' || el.type === 'radio'));
}

/** Fields that option rules apply to: native option fields and ARIA widgets. */
export const takesOptionRules = (el: Element): boolean => isOptionField(el) || widgetKind(el) !== null;

/** Comboboxes take both kinds of rule: many are text fields with suggestions. */
export const takesTextRules = (el: Element): boolean => !takesOptionRules(el) || widgetKind(el) === 'combobox';

/** A generator whose name equals the field's name ("email", "first_name" -> First Name; custom names too). */
export const generatorByName = findGeneratorByName;

function fieldNames(el: Element): string[] {
  return [el.getAttribute('name') ?? '', el.id].map((s) => s.trim()).filter(Boolean);
}

/** The name a named rule for this field would use: the name attribute, else a non-generated id. */
export function preferredName(el: Element): string | null {
  const name = el.getAttribute('name')?.trim();
  if (name) return name;
  return el.id && !looksGenerated(el.id) ? el.id : null;
}

function byPriority<T extends Locator>(list: T[]): T[] {
  return [...list].reverse().sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
}

const locatorMatches = (el: Element, r: Locator, href: string) =>
  urlMatches(r, href) && matchesSelector(el, r.selector, r.selectorType);

/** Rule priority: option rules for option fields and widgets; else unnamed (by priority), named, generator names. */
export function findRule(el: Element, rules: FieldRules = emptyRules(), href: string = location.href): RuleMatch | null {
  if (takesOptionRules(el)) {
    const candidates = isInput(el) && el.type === 'radio' ? radioGroup(el) : [el];
    const hit = byPriority(rules.option).find((r) => candidates.some((c) => locatorMatches(c, r, href)));
    if (hit) return { type: 'option', rule: hit, action: hit.action };
    if (isOptionField(el)) return null;
  }
  const unnamed = byPriority(rules.unnamed).find((r) => locatorMatches(el, r, href));
  if (unnamed) return { type: 'unnamed', rule: unnamed, action: unnamed.action };
  const names = fieldNames(el);
  for (const n of names) {
    const r = rules.named[namedKey(n)];
    if (r) return { type: 'named', rule: r, action: r.action };
  }
  // <input name="number" autocomplete="cc-number"> isn't for the Number generator.
  if (/\bcc-/i.test(el.getAttribute('autocomplete') ?? '')) return null;
  for (const n of names) {
    const g = generatorByName(n);
    if (g) return { type: 'generator-name', action: { kind: 'generator', generator: g } };
  }
  return null;
}

export function refOf(m: RuleMatch): RuleRef | undefined {
  switch (m.type) {
    case 'named': return { type: 'named', name: m.rule.name };
    case 'unnamed': return { type: 'unnamed', id: m.rule.id };
    case 'option': return { type: 'option', id: m.rule.id };
    default: return undefined;
  }
}

export function newLocator(el: Element, href: string): Locator {
  return { id: newRuleId(), url: pageKey(href), urlRegex: false, selector: uniqueSelector(el), selectorType: 'css', priority: 0 };
}

const locatorOf = (r: Locator): Locator => ({
  id: r.id, url: r.url, urlRegex: r.urlRegex, selector: r.selector, selectorType: r.selectorType, priority: r.priority,
});

/**
 * The storage change that gives the field `action` (null: remove its rule, back to automatic).
 * Keeps the kind of rule the field already has; otherwise prefers a named rule, then URL + selector.
 */
export function ruleUpdateFor(el: Element, action: Action | null, rules: FieldRules = emptyRules(), href: string = location.href): RulesUpdate {
  const existing = findRule(el, rules, href);
  const remove = existing ? refOf(existing) : undefined;
  if (!action) return { remove };
  const optionKind = action.kind === 'random' || action.kind === 'value' || action.kind === 'checked';
  const textKind = action.kind === 'generator' || action.kind === 'static';
  // A generator for a select, or "Checked" for a text field: nothing sensible to store.
  if ((textKind && !takesTextRules(el)) || (optionKind && !takesOptionRules(el))) return {};
  if (optionKind || !takesTextRules(el)) {
    const loc = existing?.type === 'option' ? locatorOf(existing.rule) : newLocator(el, href);
    return { remove, add: { type: 'option', rule: { ...loc, action: action as OptionAction } } };
  }
  const textAction = action as TextAction;
  if (existing?.type === 'unnamed') return { remove, add: { type: 'unnamed', rule: { ...locatorOf(existing.rule), action: textAction } } };
  const name = existing?.type === 'named' ? existing.rule.name : preferredName(el);
  if (name) return { remove, add: { type: 'named', rule: { name, action: textAction } } };
  return { remove, add: { type: 'unnamed', rule: { ...newLocator(el, href), action: textAction } } };
}

export function describeField(el: Element): string {
  let s = '<' + el.localName;
  if (isInput(el)) s += ' type="' + el.type + '"';
  else if (widgetKind(el)) s += ' role="' + (el.getAttribute('role') ?? '') + '"';
  const name = el.getAttribute('name');
  if (name) s += ' name="' + name + '"';
  else if (el.id) s += ' id="' + el.id + '"';
  return s + '>';
}

function optionChoices(el: Element): { value: string; label: string }[] {
  if (isSelect(el)) {
    return Array.from(el.options)
      .filter((o) => o.value !== '')
      .map((o) => ({ value: o.value, label: o.text.trim() || o.value }));
  }
  if (isInput(el) && el.type === 'radio') {
    return radioGroup(el).map((r) => {
      const label = r.labels?.[0]?.textContent?.trim();
      return { value: r.value, label: label || r.value };
    });
  }
  if (widgetKind(el) === 'radiogroup') return radioItems(el).map(radioLabel).filter(Boolean).map((s) => ({ value: s, label: s }));
  return [];
}

/**
 * `listed`: the options of a combobox, when the caller opened it to look (the Manage field dialog).
 * Otherwise an input combobox counts as a text field, since it may be one with suggestions.
 */
export function fieldInfo(el: Element, rules: FieldRules = emptyRules(), href: string = location.href, listed?: string[]): FieldInfo {
  const m = findRule(el, rules, href);
  const combobox = widgetKind(el) === 'combobox';
  const option = combobox ? (listed ? listed.length > 0 : !isInput(el)) : takesOptionRules(el);
  return {
    kind: option ? 'option' : 'text',
    description: describeField(el),
    action: m?.action ?? null,
    ruleType: m?.type ?? null,
    ruleName: m?.type === 'named' ? m.rule.name : '',
    auto: option ? t('Random') : generatorTitle((classify(el) ?? fallback(el)).generator),
    name: option ? null : preferredName(el),
    options: combobox ? (listed ?? []).map((s) => ({ value: s, label: s })) : optionChoices(el),
    checkbox: (isInput(el) && el.type === 'checkbox') || widgetKind(el) === 'checkbox',
  };
}
