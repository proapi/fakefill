/** Unique CSS selectors and selector matching (CSS with " >> " shadow-root steps, or XPath). */
import type { SelectorType } from '../shared/rules';
import { isShadowRoot } from './realm';

export const SHADOW_SEPARATOR = ' >> ';
const ORDERED_NODE_SNAPSHOT_TYPE = 7;

export function cssEscape(s: string): string {
  const css = (globalThis as { CSS?: { escape?: (s: string) => string } }).CSS;
  if (css?.escape) return css.escape(s);
  return s.replace(/^(\d)/, '\\3$1 ').replace(/[^a-zA-Z0-9_\- ]/g, (c) => '\\' + c).replace(/ /g, '\\ ');
}

/** Ids that frameworks generate (React useId, Ember, MUI…) change between page loads, so selectors avoid them. */
export function looksGenerated(id: string): boolean {
  return /\d{3,}|:|^[a-f0-9-]{12,}$/i.test(id) || /^(ember|mui-|react-|radix-|headlessui-|downshift-)/i.test(id);
}

const attrValue = (s: string) => '"' + s.replace(/["\\]/g, '\\$&') + '"';

function siblingsOf(el: Element): Element[] {
  const parent = el.parentElement ?? (el.parentNode as ParentNode | null);
  return parent ? Array.from(parent.children) : [el];
}

function stepFor(el: Element, root: Document | ShadowRoot): { sel: string; anchored: boolean } {
  if (el.id && !looksGenerated(el.id)) {
    const s = '#' + cssEscape(el.id);
    if (root.querySelectorAll(s).length === 1) return { sel: s, anchored: true };
  }
  let sel = el.localName;
  const name = el.getAttribute('name');
  if (name && /^(input|select|textarea)$/.test(sel)) sel += '[name=' + attrValue(name) + ']';
  const sameTag = siblingsOf(el).filter((c) => c.localName === el.localName);
  const sameSel = name ? sameTag.filter((c) => c.getAttribute('name') === name) : sameTag;
  if (sameSel.length > 1) sel += ':nth-of-type(' + (sameTag.indexOf(el) + 1) + ')';
  return { sel, anchored: false };
}

function selectorWithin(el: Element, root: Document | ShadowRoot): string {
  const parts: string[] = [];
  for (let n: Element | null = el; n; n = n.parentElement) {
    const step = stepFor(n, root);
    parts.unshift(step.sel);
    const sel = parts.join(' > ');
    const found = root.querySelectorAll(sel);
    if (found.length === 1 && found[0] === el) return sel;
    if (step.anchored) break;
  }
  return parts.join(' > ');
}

/** A CSS selector that matches only `el`; " >> " separates shadow-root steps. */
export function uniqueSelector(el: Element): string {
  const segments: string[] = [];
  let cur: Element = el;
  for (;;) {
    const root = cur.getRootNode() as Document | ShadowRoot;
    segments.unshift(selectorWithin(cur, root));
    if (isShadowRoot(root)) cur = root.host;
    else break;
  }
  return segments.join(SHADOW_SEPARATOR);
}

function queryCss(selector: string, doc: Document): Element[] {
  const segs = selector.split(SHADOW_SEPARATOR);
  let roots: (Document | ShadowRoot)[] = [doc];
  for (let i = 0; i < segs.length; i++) {
    const found = roots.flatMap((r) => Array.from(r.querySelectorAll(segs[i])));
    if (i === segs.length - 1) return found;
    roots = found.map((h) => h.shadowRoot).filter((r): r is ShadowRoot => !!r);
  }
  return [];
}

function xpathSnapshot(selector: string, doc: Document): XPathResult {
  return doc.evaluate(selector, doc, null, ORDERED_NODE_SNAPSHOT_TYPE, null);
}

export function matchesSelector(el: Element, selector: string, type: SelectorType): boolean {
  if (!selector.trim()) return false;
  try {
    if (type === 'xpath') {
      const snap = xpathSnapshot(selector, el.ownerDocument);
      for (let i = 0; i < snap.snapshotLength; i++) if (snap.snapshotItem(i) === el) return true;
      return false;
    }
    const segs = selector.split(SHADOW_SEPARATOR);
    if (!el.matches(segs[segs.length - 1])) return false;
    let root = el.getRootNode();
    for (let i = segs.length - 2; i >= 0; i--) {
      if (!(isShadowRoot(root)) || !root.host.matches(segs[i])) return false;
      root = root.host.getRootNode();
    }
    return !(isShadowRoot(root));
  } catch {
    return false;
  }
}

/** How many elements a selector matches in the document; -1 when it is invalid. */
export function countMatches(selector: string, type: SelectorType, doc: Document = document): number {
  if (!selector.trim()) return -1;
  try {
    return type === 'xpath' ? xpathSnapshot(selector, doc).snapshotLength : queryCss(selector, doc).length;
  } catch {
    return -1;
  }
}
