/** DOM helpers for finding fillable fields. Small and faker-free: the content script uses them too. */
import type { FillScope } from '../shared/types';
import { isElement, isHTMLElement, isInput, isSelect, isShadowRoot, isTextArea, viewOf } from './realm';

export const SKIP_INPUT_TYPES = new Set(['hidden', 'submit', 'button', 'reset', 'image', 'file']);

const editableAttr = (el: Element) => {
  const v = el.getAttribute('contenteditable');
  return v !== null && v !== 'false';
};

/** The outermost element of a contenteditable region. */
export function isContentEditableHost(el: Element): el is HTMLElement {
  if (!(isHTMLElement(el)) || !editableAttr(el)) return false;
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

/**
 * Custom widgets built from ARIA roles (React Select, MUI, Vuetify, Angular Material, Google Forms…):
 * - combobox: role=combobox (or a trigger with aria-haspopup=listbox, or a collapsible role=listbox)
 *   whose options appear in a listbox once opened; the innermost one when they nest
 * - radiogroup: role=radiogroup made of non-native role=radio items
 * - checkbox: a non-native role=checkbox / role=switch
 */
export type WidgetKind = 'combobox' | 'radiogroup' | 'checkbox';

export function widgetKind(el: Element): WidgetKind | null {
  if (isSelect(el) || isTextArea(el)) return null;
  const role = el.getAttribute('role');
  const native = isInput(el);
  if (role === 'combobox' || (!native && el.getAttribute('aria-haspopup') === 'listbox' && role !== 'listbox' && role !== 'menuitem')) {
    if (native && SKIP_INPUT_TYPES.has((el as HTMLInputElement).type)) return null;
    return el.querySelector('[role=combobox]') ? null : 'combobox';
  }
  if (native) return null;
  if (role === 'listbox' && el.hasAttribute('aria-expanded') && !el.parentElement?.closest('[role=combobox]')) return 'combobox';
  if (role === 'radiogroup' && el.querySelector('[role=radio]:not(input)')) return 'radiogroup';
  if ((role === 'checkbox' || role === 'switch') && !el.querySelector('input[type=checkbox]')) return 'checkbox';
  return null;
}

export function isFillable(el: Element): boolean {
  if (isInput(el)) return !SKIP_INPUT_TYPES.has(el.type);
  if (isTextArea(el) || isSelect(el)) return true;
  return isContentEditableHost(el) || widgetKind(el) !== null;
}

const WIDGET_SELECTOR = '[role=combobox],[aria-haspopup=listbox],[role=listbox][aria-expanded],[role=radiogroup],[role=checkbox],[role=switch]';

const PART_SELECTOR = 'input, textarea, select, [contenteditable], ' + WIDGET_SELECTOR;

/**
 * The box a combobox is drawn in: its value, chips, arrow and clear button are often siblings of the
 * role=combobox element (React Select). The largest of a few ancestors that holds no other field.
 */
export function widgetBox(el: Element): Element {
  let box = el;
  for (let n = el.parentElement, i = 0; n && i < 6 && !n.matches('form, fieldset, label, table, tr, body, [role=dialog]'); n = n.parentElement, i++) {
    const others = Array.from(n.querySelectorAll(PART_SELECTOR)).some(
      (f) => f !== el && !f.contains(el) && !el.contains(f) && !f.closest('[role=listbox]') && isFillable(f) && isUsable(f),
    );
    if (others) break;
    box = n;
  }
  return box;
}

/** A combobox whose box was clicked beside the combobox element itself (its value, arrow or padding). */
function comboboxAround(target: Element): Element | null {
  if (target.closest('[role=listbox],[role=option]')) return null;
  for (let n: Element | null = target, i = 0; n && i < 6; n = n.parentElement, i++) {
    if (n.matches('form, fieldset, label, table, tr, body')) return null;
    const combo = Array.from(n.querySelectorAll(WIDGET_SELECTOR)).find((w) => widgetKind(w) === 'combobox');
    // A taller box is more likely a section of the page with one combobox in it.
    if (combo) return n.getBoundingClientRect().height <= 120 && widgetBox(combo).contains(target) ? combo : null;
  }
  return null;
}

/** The field an event target belongs to (e.g. the contenteditable host for a click on its child). */
export function resolveField(target: EventTarget | null | undefined): Element | null {
  if (!(isElement(target)) || isOwnUi(target)) return null;
  if (isFillable(target)) return target;
  for (let w = target.closest(WIDGET_SELECTOR); w; w = w.parentElement?.closest(WIDGET_SELECTOR) ?? null) {
    if (widgetKind(w)) return w;
  }
  let host: Element | null = null;
  for (let n: Element | null = target.closest('[contenteditable]'); n && editableAttr(n); n = n.parentElement?.closest('[contenteditable]') ?? null) {
    host = n;
  }
  if (host) return isFillable(host) ? host : null;
  return comboboxAround(target);
}

export function isUsable(el: Element): boolean {
  if (el.matches(':disabled')) return false;
  if (el.getAttribute('aria-disabled') === 'true' || el.getAttribute('aria-readonly') === 'true') return false;
  const widget = widgetKind(el);
  // A read-only input acting as a combobox (Vuetify) is still chosen from its list.
  if ((isInput(el) || isTextArea(el)) && el.readOnly && widget !== 'combobox') return false;
  // Hidden mirror inputs of custom selects (MUI's aria-hidden native input) aren't for users.
  if (isInput(el) && el.getAttribute('aria-hidden') === 'true' && el.tabIndex < 0) return false;
  return true;
}

function parentAcrossShadow(n: Element): Element | null {
  if (n.parentElement) return n.parentElement;
  const root = n.parentNode;
  return isShadowRoot(root) ? root.host : null;
}

export function isVisible(el: Element): boolean {
  const withCheck = el as Element & { checkVisibility?: (o?: Record<string, boolean>) => boolean };
  if (typeof withCheck.checkVisibility === 'function') return withCheck.checkVisibility({ visibilityProperty: true });
  for (let n: Element | null = el; n; n = parentAcrossShadow(n)) {
    if (n.hasAttribute('hidden')) return false;
    const cs = viewOf(n).getComputedStyle(n);
    if (cs.display === 'none') return false;
    if (n === el && cs.visibility === 'hidden') return false;
  }
  return true;
}

/** Tag of Fakefill's own in-page UI (the Manage Field dialog), which fills must never touch. */
export const OWN_UI_TAG = 'fakefill-manage';

export function isOwnUi(el: Element): boolean {
  for (let root = el.getRootNode(); isShadowRoot(root); root = root.host.getRootNode()) {
    if (root.host.localName === OWN_UI_TAG) return true;
  }
  return el.localName === OWN_UI_TAG;
}

/**
 * The document of a same-origin about:srcdoc / about:blank child frame. The parent frame handles
 * their fields: Safari runs the content script there, but won't let scripting.executeScript inject
 * the engine (or show the context menu), because no host permission matches an about: URL.
 * Null for every other element.
 */
export function adoptedFrameDocument(el: Element): Document | null {
  if (el.localName !== 'iframe' && el.localName !== 'frame') return null;
  try {
    const frame = el as HTMLIFrameElement;
    const doc = frame.contentDocument;
    return doc && doc.location.protocol === 'about:' ? doc : null;
  } catch {
    return null; // cross-origin
  }
}

/** Fillable fields under root in document order, descending into open shadow roots and adopted frames. */
export function collectDeep(root: Document | ShadowRoot | Element, out: Element[] = []): Element[] {
  for (const el of Array.from(root.querySelectorAll('*'))) {
    if (el.localName === OWN_UI_TAG) continue;
    if (isFillable(el)) out.push(el);
    if (el.shadowRoot) collectDeep(el.shadowRoot, out);
    const frameDoc = adoptedFrameDocument(el);
    if (frameDoc) collectDeep(frameDoc, out);
  }
  return out;
}

export function radioGroup(el: HTMLInputElement): HTMLInputElement[] {
  if (!el.name) return [el];
  const root = el.getRootNode() as Document | ShadowRoot;
  return Array.from(root.querySelectorAll<HTMLInputElement>('input[type="radio"]')).filter(
    (r) => r.name === el.name && r.form === el.form,
  );
}

function selectedFields(doc: Document): Element[] {
  const sel = doc.getSelection();
  if (!sel) return [];
  const ranges = Array.from({ length: sel.rangeCount }, (_, i) => sel.getRangeAt(i)).filter((r) => !r.collapsed);
  if (!ranges.length) return [];
  return collectDeep(doc).filter((el) => ranges.some((r) => r.intersectsNode(el)));
}

/** The form a field belongs to: `el.form` (honours form="id"), or the closest <form> for contenteditable. */
export function formOf(el: Element): HTMLFormElement | null {
  if (isInput(el) || isTextArea(el) || isSelect(el)) return el.form;
  return el.closest('form');
}

/** The focused element, looking inside open shadow roots and adopted frames. */
export function deepActiveElement(doc: Document = document): Element | null {
  let el: Element | null = doc.activeElement;
  while (el) {
    const next: Element | null = el.shadowRoot?.activeElement ?? adoptedFrameDocument(el)?.activeElement ?? null;
    if (!next) break;
    el = next;
  }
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
    fields = collectDeep(isShadowRoot(root) ? root : form.ownerDocument).filter((el) => formOf(el) === form);
  } else if (scope === 'selection') {
    fields = selectedFields(target?.ownerDocument ?? document);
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
