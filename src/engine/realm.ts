/**
 * Type checks that work across frames. Fakefill handles fields inside same-origin about:srcdoc
 * and about:blank frames from the parent frame (Safari doesn't inject content scripts there), and
 * `el instanceof HTMLInputElement` is false for an element from another frame's realm.
 */
const HTML_NS = 'http://www.w3.org/1999/xhtml';

export const isElement = (x: unknown): x is Element =>
  !!x && typeof x === 'object' && (x as Node).nodeType === 1;

export const isHTMLElement = (x: unknown): x is HTMLElement => isElement(x) && x.namespaceURI === HTML_NS;

export const isShadowRoot = (x: unknown): x is ShadowRoot =>
  !!x && typeof x === 'object' && (x as Node).nodeType === 11 && 'host' in (x as object);

const tag = <T extends HTMLElement>(name: string) => (x: unknown): x is T => isHTMLElement(x) && x.localName === name;

export const isInput = tag<HTMLInputElement>('input');
export const isTextArea = tag<HTMLTextAreaElement>('textarea');
export const isSelect = tag<HTMLSelectElement>('select');
export const isOptGroup = tag<HTMLOptGroupElement>('optgroup');

/** The window a node belongs to (its own frame's window, not necessarily this one). */
export const viewOf = (n: Node): Window => (n.ownerDocument ?? (n as Document)).defaultView ?? window;
