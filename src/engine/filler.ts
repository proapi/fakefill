import { formatDate, isGeneratorId, isoWeek, parseDate, pickDate } from './generators';
import { formatFor } from './formats';
import { customGenerator, isCustomId, isFormattedId } from '../shared/generators-list';
import { classify, fallback, wantsLocalAccount, type Match } from './heuristics';
import { deepActiveElement, inputType, isContentEditableHost, isUsable, radioGroup, widgetKind } from './collect';
import { enqueue, fillAriaCheckbox, fillCombobox, fillRadioGroup, type ComboChoice } from './widgets';
import { dispatchBlur, dispatchFocus, dispatchInputAndChange, dispatchKey, setEditableText, setNativeValue } from './dom';
import { findRule, takesOptionRules, takesTextRules, type RuleMatch } from './rules';
import { snapshot, widgetSnapshot } from './undo';
import type { FillSession } from './session';
import type { Action, FieldRules, OptionAction, TextAction } from '../shared/rules';
import type { FillScope } from '../shared/types';
import { isHTMLElement, isInput, isOptGroup, isSelect, isTextArea } from './realm';

const DATE_TYPES = new Set(['date', 'datetime-local', 'month', 'week', 'time']);
/** Input types whose value format is fixed: implicit generator-name rules don't override them. */
const TYPED = new Set(['email', 'tel', 'url', 'password', 'number', 'range', 'color', ...DATE_TYPES]);
const DAY = 86400000;

export interface FillCtx {
  scope: FillScope;
  rules?: FieldRules;
  href: string;
  /** Use this action for every field instead of looking up rules (context menu / popup choice). */
  forced?: Action;
  /** Fire keydown/keyup around each text fill (Settings → developer option). */
  keyEvents?: boolean;
}

function decimalsOf(n: number): number {
  const s = String(n);
  const i = s.indexOf('.');
  return i < 0 ? 0 : s.length - i - 1;
}

/** A value for <input type=number|range> within min/max and on a step. */
function numberValue(el: HTMLInputElement, match: Match | null, session: FillSession): string {
  const f = session.f;
  const o = session.optionsFor('number', match?.options);
  const aMin = parseFloat(el.min);
  const aMax = parseFloat(el.max);
  const isRange = el.type === 'range';
  let min = Number.isFinite(aMin) ? aMin : isRange ? 0 : o.numberMin;
  let max = Number.isFinite(aMax) ? aMax : isRange ? 100 : o.numberMax;
  if (min > max) {
    if (Number.isFinite(aMin) && Number.isFinite(aMax)) return String(min);
    const span = Math.abs(o.numberMax - o.numberMin) || 100;
    if (Number.isFinite(aMin)) max = min + span;
    else min = max - span;
  }
  if (el.step === 'any') return f.number.float({ min, max, fractionDigits: 2 }).toFixed(2);
  const step = parseFloat(el.step) > 0 ? parseFloat(el.step) : 1;
  const count = Math.floor((max - min) / step + 1e-9);
  const v = min + f.number.int({ min: 0, max: Math.max(0, count) }) * step;
  return v.toFixed(Math.max(decimalsOf(step), decimalsOf(min)));
}

/** A value for the date-like input types, within min/max for date and datetime-local. */
function dateValue(el: HTMLInputElement, type: string, match: Match | null, session: FillSession): string {
  const o = session.optionsFor('dateTime', match?.options);
  if (type === 'date' || type === 'datetime-local') {
    const min = parseDate(el.min);
    const max = parseDate(el.max);
    if (min) o.dateFrom = el.min;
    if (max) o.dateTo = el.max;
    if (min && !max && min >= (parseDate(o.dateTo) ?? min)) o.dateTo = formatDate(new Date(min.getTime() + 365 * DAY), 'yyyy-MM-dd');
    if (max && !min && max <= (parseDate(o.dateFrom) ?? max)) o.dateFrom = formatDate(new Date(max.getTime() - 365 * DAY), 'yyyy-MM-dd');
  }
  const d = pickDate(session.f, o, session.identity);
  switch (type) {
    case 'date': return formatDate(d, 'yyyy-MM-dd');
    case 'datetime-local': return formatDate(d, 'yyyy-MM-dd') + 'T' + formatDate(d, 'HH:mm');
    case 'month': return formatDate(d, 'yyyy-MM');
    case 'week': return isoWeek(d);
    default: return formatDate(d, 'HH:mm');
  }
}

function compilePattern(pattern: string): RegExp | null {
  for (const flags of ['v', 'u']) {
    try {
      return new RegExp('^(?:' + pattern + ')$', flags);
    } catch {
      // try the next flag set
    }
  }
  return null;
}

/** Best effort: when the value doesn't match pattern="", generate one from the pattern. */
function applyPattern(el: Element, v: string, session: FillSession): string {
  if (!(isInput(el)) || !el.pattern) return v;
  const re = compilePattern(el.pattern);
  if (!re || re.test(v)) return v;
  for (let i = 0; i < 5; i++) {
    try {
      const candidate = session.f.helpers.fromRegExp(el.pattern);
      if (re.test(candidate)) return candidate;
    } catch {
      break;
    }
  }
  return v;
}

/** An identification or card number in the format the field's placeholder, length limits and pattern ask for. */
function formattedValue(el: Element, v: string, gen: string): string {
  if (!isFormattedId(gen)) return v;
  const limits = isInput(el) || isTextArea(el) ? el : null;
  const re = isInput(el) && el.pattern ? compilePattern(el.pattern) : null;
  const accepts = (s: string) =>
    !(limits && limits.maxLength > 0 && s.length > limits.maxLength) &&
    !(limits && limits.minLength > 0 && s.length < limits.minLength) &&
    (!re || re.test(s));
  return formatFor(gen, v, gen === 'iban' && wantsLocalAccount(el), el.getAttribute('placeholder') ?? '', accepts);
}

function truncate(el: Element, v: string): string {
  if ((isInput(el) || isTextArea(el)) && el.maxLength > 0 && v.length > el.maxLength) {
    return v.slice(0, el.maxLength);
  }
  return v;
}

function applyLength(el: Element, v: string, session: FillSession, gen: string): string {
  if (!(isInput(el) || isTextArea(el))) return v;
  const { minLength, maxLength } = el;
  if (minLength > 0 && v.length < minLength) {
    if (gen === 'password') v += session.f.string.alphanumeric(minLength - v.length);
    else while (v.length < minLength) v += ' ' + session.f.lorem.word();
  }
  if (maxLength > 0 && v.length > maxLength) {
    v = v.slice(0, maxLength);
    if (gen !== 'password') v = v.trimEnd();
  }
  return v;
}

/** The value a text-like field (input, textarea, contenteditable) gets, honouring its rule. */
export function textValue(el: Element, session: FillSession, rule: RuleMatch | null = null): string {
  const action = rule && rule.action.kind !== 'ignore' ? (rule.action as TextAction) : null;
  if (action?.kind === 'static') return truncate(el, action.text);
  const type = isInput(el) ? inputType(el) : '';
  let gen: string | null = null;
  const known = (id: string) => isGeneratorId(id) || (isCustomId(id) && !!customGenerator(id));
  if (action?.kind === 'generator' && known(action.generator) && !(rule!.type === 'generator-name' && TYPED.has(type) && !isFormattedId(action.generator))) {
    gen = action.generator;
  }
  // A value from user code (custom generator or code override) is used as is, even on typed inputs.
  if (gen && session.hasCode(gen)) return truncate(el, session.value(gen, undefined, el));
  if (isInput(el)) {
    const auto = gen ? null : classify(el);
    const codeFor = auto && session.hasCode(auto.generator) ? auto.generator : null;
    if (codeFor && (type === 'number' || type === 'range' || DATE_TYPES.has(type))) return truncate(el, session.value(codeFor, auto!.options, el));
    // These are digits only, so a number input can hold them.
    const id = gen ?? auto?.generator;
    if (type === 'number' && (id === 'cardNumber' || id === 'pesel' || id === 'nip' || id === 'regon')) return session.value(id, undefined, el);
    if (type === 'number' || type === 'range') return numberValue(el, auto, session);
    if (DATE_TYPES.has(type)) return dateValue(el, type, auto, session);
  }
  const m: Match = gen ? { generator: gen as Match['generator'], reason: 'rule' } : classify(el) ?? fallback(el);
  const singleLine = isInput(el);
  let g: string = m.generator;
  if (singleLine && (g === 'paragraph' || g === 'text') && !session.hasCode(g)) g = 'sentence';
  if (session.hasCode(g)) return truncate(el, session.value(g, m.options, el));
  let v = session.value(g, m.options, el);
  if (singleLine) v = v.replace(/\s*\n+\s*/g, ' ');
  v = formattedValue(el, v, g);
  v = applyLength(el, v, session, g);
  v = applyPattern(el, v, session);
  return v;
}

function isPlaceholderOption(o: HTMLOptionElement, index: number): boolean {
  if (o.value === '') return true;
  return index === 0 && /^(-+|select|choose|please|pick|wybierz)/i.test(o.text.trim());
}

function fillSelect(el: HTMLSelectElement, session: FillSession, action: OptionAction | null): boolean {
  const f = session.f;
  const wanted = action?.kind === 'value' ? Array.from(el.options).find((o) => o.value === action.value) : undefined;
  if (wanted) {
    for (const o of Array.from(el.options)) o.selected = o === wanted;
    dispatchInputAndChange(el);
    return true;
  }
  const options = Array.from(el.options).filter(
    (o, i) => !o.disabled && !(isOptGroup(o.parentElement) && o.parentElement.disabled) && !isPlaceholderOption(o, i),
  );
  if (!options.length) return false;
  if (el.multiple) {
    const chosen = new Set(f.helpers.arrayElements(options, { min: 1, max: Math.min(3, options.length) }));
    for (const o of Array.from(el.options)) o.selected = chosen.has(o);
  } else {
    const fresh = options.filter((o) => !o.selected);
    f.helpers.arrayElement(fresh.length ? fresh : options).selected = true;
  }
  dispatchInputAndChange(el);
  return true;
}

function fillText(el: Element, value: string, keyEvents = false): void {
  const active = deepActiveElement(el.ownerDocument) === el;
  if (!active) dispatchFocus(el);
  const key = (type: string) => keyEvents && dispatchKey(el, type, value.slice(-1));
  key('keydown');
  if (isInput(el) || isTextArea(el)) {
    setNativeValue(el, value);
    dispatchInputAndChange(el, value);
  } else if (isHTMLElement(el)) {
    setEditableText(el, value);
  }
  key('keyup');
  if (!active) dispatchBlur(el);
}

function ruleFor(el: Element, ctx: FillCtx): RuleMatch | null {
  if (ctx.forced) {
    const a = ctx.forced;
    const isOption = a.kind === 'random' || a.kind === 'value' || a.kind === 'checked' || a.kind === 'ignore';
    if (isOption && takesOptionRules(el)) return { type: 'option', rule: undefined as never, action: a as OptionAction };
    const isText = a.kind === 'generator' || a.kind === 'static' || a.kind === 'ignore';
    return isText && takesTextRules(el) ? { type: 'unnamed', rule: undefined as never, action: a as TextAction } : null;
  }
  return findRule(el, ctx.rules, ctx.href);
}

/** What a rule asks a widget to pick: an option text (static text, option value, or a generated value). */
function widgetChoice(el: Element, rule: RuleMatch | null, session: FillSession): ComboChoice {
  const random = <T,>(list: T[]) => session.f.helpers.arrayElement(list);
  const a = rule?.action;
  if (!a) return { random };
  if (a.kind === 'static') return { random, wanted: a.text };
  if (a.kind === 'value') return { random, wanted: a.value };
  // An explicit generator rule: try to find its value among the options. Implicit name matches don't count.
  if (a.kind === 'generator' && rule!.type !== 'generator-name') return { random, wanted: textValue(el, session, rule) };
  return { random };
}

/**
 * ARIA widgets (custom selects, radio groups, checkboxes). Comboboxes are queued: they open a popup
 * and wait for it. Undo goes through the widget as well, because the framework owns its DOM.
 */
function fillWidget(el: Element, session: FillSession, rule: RuleMatch | null, ctx: FillCtx): boolean {
  const kind = widgetKind(el);
  const undo = widgetSnapshot(el);
  session.entries.push(undo);
  if (kind === 'checkbox') {
    const a = rule?.action;
    const want = a?.kind === 'checked' ? a.checked : el.getAttribute('aria-required') === 'true' || session.f.datatype.boolean();
    return fillAriaCheckbox(el, want);
  }
  if (kind === 'radiogroup') return fillRadioGroup(el, widgetChoice(el, rule, session));
  const choice = widgetChoice(el, rule, session);
  void enqueue(async () => {
    const done = await fillCombobox(el, choice, (state) => {
      if (undo.kind === 'combobox') undo.state = state;
    });
    // A free-text combobox (no list showed up): type a value like any input.
    if (!done && isInput(el) && el.isConnected) {
      const snap = snapshot(el);
      if (snap) session.entries.push(snap);
      fillText(el, textValue(el, session, rule), ctx.keyEvents);
    }
  });
  return true;
}

/** Fills the given fields; records undo snapshots in session.entries. Returns how many fields changed. */
export function fillElements(els: Element[], session: FillSession, ctx: FillCtx): number {
  const seen = new Set<Element>();
  // "Ignore field" applies to form, page and selection fills; an explicit single fill still fills.
  const honourIgnore = ctx.scope !== 'single' || !!ctx.forced;
  let filled = 0;
  for (const el of els) {
    if (seen.has(el)) continue;
    seen.add(el);
    const rule = ruleFor(el, ctx);
    const ignored = rule?.action.kind === 'ignore' && honourIgnore;
    if (isInput(el) && el.type === 'radio') {
      const group = radioGroup(el).filter(isUsable);
      group.forEach((r) => seen.add(r));
      if (ignored || !group.length) continue;
      for (const r of group) {
        const s = snapshot(r);
        if (s) session.entries.push(s);
      }
      const action = rule?.action as OptionAction | undefined;
      const wanted = action?.kind === 'value' ? group.find((r) => r.value === action.value) : undefined;
      const fresh = group.filter((r) => !r.checked);
      const pick = wanted ?? session.f.helpers.arrayElement(fresh.length ? fresh : group);
      if (!pick.checked) pick.click();
      filled++;
      continue;
    }
    if (ignored) continue;
    if (widgetKind(el)) {
      if (fillWidget(el, session, rule, ctx)) filled++;
      continue;
    }
    const snap = snapshot(el);
    if (snap) session.entries.push(snap);
    if (isInput(el) && el.type === 'checkbox') {
      const action = rule?.action as OptionAction | undefined;
      const want = action?.kind === 'checked' ? action.checked : el.required || session.f.datatype.boolean();
      if (el.checked !== want) el.click();
      filled++;
    } else if (isSelect(el)) {
      if (fillSelect(el, session, (rule?.action as OptionAction | undefined) ?? null)) filled++;
    } else if (isInput(el) || isTextArea(el) || isContentEditableHost(el)) {
      fillText(el, textValue(el, session, rule), ctx.keyEvents);
      filled++;
    }
  }
  return filled;
}
