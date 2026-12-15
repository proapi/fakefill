import { formatDate, isoWeek, parseDate, randomDate, type GeneratorId } from './generators';
import { classify, fallback, type Match } from './heuristics';
import { deepActiveElement, inputType, isContentEditableHost, isUsable } from './collect';
import { dispatchBlur, dispatchFocus, dispatchInputAndChange, setEditableText, setNativeValue } from './dom';
import { snapshot } from './undo';
import type { FillSession } from './session';

const DATE_TYPES = new Set(['date', 'datetime-local', 'month', 'week', 'time']);
const DAY = 86400000;

function decimalsOf(n: number): number {
  const s = String(n);
  const i = s.indexOf('.');
  return i < 0 ? 0 : s.length - i - 1;
}

/** A value for <input type=number|range> within min/max and on a step. */
function numberValue(el: HTMLInputElement, match: Match | null, session: FillSession): string {
  const f = session.f;
  const o = { ...session.opts, ...match?.options };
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
  const o = { ...session.opts, ...match?.options };
  if (type === 'date' || type === 'datetime-local') {
    const min = parseDate(el.min);
    const max = parseDate(el.max);
    if (min) o.dateFrom = el.min;
    if (max) o.dateTo = el.max;
    if (min && !max && min >= (parseDate(o.dateTo) ?? min)) o.dateTo = formatDate(new Date(min.getTime() + 365 * DAY), 'yyyy-MM-dd');
    if (max && !min && max <= (parseDate(o.dateFrom) ?? max)) o.dateFrom = formatDate(new Date(max.getTime() - 365 * DAY), 'yyyy-MM-dd');
  }
  const d = randomDate(session.f, o);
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
  if (!(el instanceof HTMLInputElement) || !el.pattern) return v;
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

function applyLength(el: Element, v: string, session: FillSession, gen: GeneratorId): string {
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return v;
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

/** The value a text-like field (input, textarea, contenteditable) gets. */
export function textValue(el: Element, session: FillSession): string {
  const match = classify(el);
  if (el instanceof HTMLInputElement) {
    if (el.type === 'number' || el.type === 'range') return numberValue(el, match, session);
    const type = inputType(el);
    if (DATE_TYPES.has(type)) return dateValue(el, type, match, session);
  }
  const m = match ?? fallback(el);
  const singleLine = el instanceof HTMLInputElement;
  let gen = m.generator;
  if (singleLine && (gen === 'paragraph' || gen === 'text')) gen = 'sentence';
  let v = session.value(gen, m.options);
  if (singleLine) v = v.replace(/\s*\n+\s*/g, ' ');
  v = applyLength(el, v, session, gen);
  v = applyPattern(el, v, session);
  return v;
}

function isPlaceholderOption(o: HTMLOptionElement, index: number): boolean {
  if (o.value === '') return true;
  return index === 0 && /^(-+|select|choose|please|pick|wybierz)/i.test(o.text.trim());
}

function fillSelect(el: HTMLSelectElement, session: FillSession): boolean {
  const f = session.f;
  const options = Array.from(el.options).filter(
    (o, i) => !o.disabled && !(o.parentElement instanceof HTMLOptGroupElement && o.parentElement.disabled) && !isPlaceholderOption(o, i),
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

export function radioGroup(el: HTMLInputElement): HTMLInputElement[] {
  if (!el.name) return [el];
  const root = el.getRootNode() as Document | ShadowRoot;
  return Array.from(root.querySelectorAll<HTMLInputElement>('input[type="radio"]')).filter(
    (r) => r.name === el.name && r.form === el.form,
  );
}

function fillText(el: Element, value: string): void {
  const active = deepActiveElement(el.ownerDocument) === el;
  if (!active) dispatchFocus(el);
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    setNativeValue(el, value);
    dispatchInputAndChange(el, value);
  } else if (el instanceof HTMLElement) {
    setEditableText(el, value);
  }
  if (!active) dispatchBlur(el);
}

/** Fills the given fields; records undo snapshots in session.entries. Returns how many fields changed. */
export function fillElements(els: Element[], session: FillSession): number {
  const seen = new Set<Element>();
  let filled = 0;
  for (const el of els) {
    if (seen.has(el)) continue;
    seen.add(el);
    if (el instanceof HTMLInputElement && el.type === 'radio') {
      const group = radioGroup(el).filter(isUsable);
      for (const r of group) {
        seen.add(r);
        const s = snapshot(r);
        if (s) session.entries.push(s);
      }
      if (!group.length) continue;
      const fresh = group.filter((r) => !r.checked);
      const pick = session.f.helpers.arrayElement(fresh.length ? fresh : group);
      if (!pick.checked) pick.click();
      filled++;
      continue;
    }
    const snap = snapshot(el);
    if (snap) session.entries.push(snap);
    if (el instanceof HTMLInputElement && el.type === 'checkbox') {
      const want = el.required || session.f.datatype.boolean();
      if (el.checked !== want) el.click();
      filled++;
    } else if (el instanceof HTMLSelectElement) {
      if (fillSelect(el, session)) filled++;
    } else if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || isContentEditableHost(el)) {
      fillText(el, textValue(el, session));
      filled++;
    }
  }
  return filled;
}
