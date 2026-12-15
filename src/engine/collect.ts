/** DOM helpers for finding fillable fields. Small and faker-free: the content script uses them too. */
import type { FillScope } from '../shared/types';

export const SKIP_INPUT_TYPES = new Set(['hidden', 'submit', 'button', 'reset', 'image', 'file']);

const editableAttr = (el: Element) => {
  const v = el.getAttribute('contenteditable');
  return v !== null && v !== 'false';
};

/** The outermost element of a contenteditable region. */
export function isContentEditableHost(el: Element): el is HTMLElement {
  if (!(el instanceof HTMLElement) || !editableAttr(el)) return false;
  const parent = el.parentElement?.closest('[contenteditable]');
  return !parent || !editableAttr(parent);
}

const DATE_LIKE = new Set(['date', 'datetime-local', 'month', 'week', 'time']);

/**
 * The input's type, using the type attribute for date-like types the browser doesn't support
 * (Safari renders type=month and type=week as text, but the page still expects yyyy-MM / yyyy-Www).
 */
export function inputType(el: HTMLInputElement): string {
  if (el.type !== 'text') return el.type;
  const attr = (el.getAttribute('type') ?? '').toLowerCase();
  return DATE_LIKE.has(attr) ? attr : 'text';
}

export function isFillable(el: Element): boolean {
  if (el instanceof HTMLInputElement) return !SKIP_INPUT_TYPES.has(el.type);
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
  return isContentEditableHost(el);
}

/** The field an event target belongs to (e.g. the contenteditable host for a click on its child). */
export function resolveField(target: EventTarget | null | undefined): Element | null {
  if (!(target instanceof Element)) return null;
  if (isFillable(target)) return target;
  let host: Element | null = null;
  for (let n: Element | null = target.closest('[contenteditable]'); n && editableAttr(n); n = n.parentElement?.closest('[contenteditable]') ?? null) {
    host = n;
  }
  return host && isFillable(host) ? host : null;
}

export function isUsable(el: Element): boolean {
  if (el.matches(':disabled')) return false;
  if ((el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && el.readOnly) return false;
  return true;
}

function parentAcrossShadow(n: Element): Element | null {
  if (n.parentElement) return n.parentElement;
  const root = n.parentNode;
  return root instanceof ShadowRoot ? root.host : null;
}

export function isVisible(el: Element): boolean {
  const withCheck = el as Element & { checkVisibility?: (o?: Record<string, boolean>) => boolean };
  if (typeof withCheck.checkVisibility === 'function') return withCheck.checkVisibility({ visibilityProperty: true });
  for (let n: Element | null = el; n; n = parentAcrossShadow(n)) {
    if (n.hasAttribute('hidden')) return false;
    const cs = getComputedStyle(n);
    if (cs.display === 'none') return false;
    if (n === el && cs.visibility === 'hidden') return false;
  }
  return true;
}

/** Fillable fields under root in document order, descending into open shadow roots. */
export function collectDeep(root: Document | ShadowRoot | Element, out: Element[] = []): Element[] {
  for (const el of Array.from(root.querySelectorAll('*'))) {
    if (isFillable(el)) out.push(el);
    if (el.shadowRoot) collectDeep(el.shadowRoot, out);
  }
  return out;
}

/** The form a field belongs to: `el.form` (honours form="id"), or the closest <form> for contenteditable. */
export function formOf(el: Element): HTMLFormElement | null {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return el.form;
  return el.closest('form');
}

/** The focused element, looking inside open shadow roots. */
export function deepActiveElement(doc: Document = document): Element | null {
  let el: Element | null = doc.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el;
}

export function fieldsForScope(
  scope: FillScope,
  target: Element | null,
  opts: { ignoreAutocompleteOff: boolean },
): Element[] {
  if (scope === 'single') return target && isFillable(target) && isUsable(target) ? [target] : [];
  let fields: Element[];
  if (scope === 'form') {
    const form = target && formOf(target);
    if (!form) return fieldsForScope('single', target, opts);
    const root = form.getRootNode();
    fields = collectDeep(root instanceof ShadowRoot ? root : document).filter((el) => formOf(el) === form);
  } else {
    fields = collectDeep(document);
  }
  return fields.filter(
    (el) =>
      isUsable(el) &&
      isVisible(el) &&
      !(opts.ignoreAutocompleteOff && el.getAttribute('autocomplete')?.trim().toLowerCase() === 'off'),
  );
}
