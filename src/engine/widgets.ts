/**
 * Filling ARIA widgets: open a combobox the way a user would (pointer, then ArrowDown), wait for its
 * listbox, click an option; click role=radio / role=checkbox items. Combobox fills are async and run
 * one at a time (opening one closes another), queued after the synchronous part of a fill.
 */
import { viewOf } from './realm';
import { isVisible, type WidgetKind } from './collect';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const shown = (el: Element) => el.isConnected && isVisible(el) && el.getClientRects().length > 0;

export function pointerClick(el: Element): void {
  const view = viewOf(el) as Window & typeof globalThis;
  const r = el.getBoundingClientRect();
  const base = { bubbles: true, cancelable: true, composed: true, view, button: 0, buttons: 1, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
  const P = view.PointerEvent ?? view.MouseEvent;
  el.dispatchEvent(new P('pointerdown', { ...base, pointerType: 'mouse', isPrimary: true }));
  el.dispatchEvent(new view.MouseEvent('mousedown', base));
  el.dispatchEvent(new P('pointerup', { ...base, buttons: 0, pointerType: 'mouse', isPrimary: true }));
  el.dispatchEvent(new view.MouseEvent('mouseup', { ...base, buttons: 0 }));
  el.dispatchEvent(new view.MouseEvent('click', { ...base, buttons: 0 }));
}

const KEY_CODES: Record<string, number> = { ArrowDown: 40, Escape: 27, Enter: 13 };

export function pressKey(el: Element, key: string): void {
  const view = viewOf(el) as Window & typeof globalThis;
  el.dispatchEvent(new view.KeyboardEvent('keydown', { key, code: key, keyCode: KEY_CODES[key], which: KEY_CODES[key], bubbles: true, cancelable: true, composed: true }));
}

const visibleListboxes = (doc: Document) => Array.from(doc.querySelectorAll('[role=listbox]')).filter(shown);

/** The options the widget currently shows. `before`: listboxes visible before opening (not ours). */
export function shownOptions(el: Element, before: Element[] = []): Element[] {
  const doc = el.ownerDocument;
  const containers: Element[] = [];
  for (const attr of ['aria-controls', 'aria-owns']) {
    for (const id of (el.getAttribute(attr) ?? '').split(/\s+/).filter(Boolean)) {
      const c = doc.getElementById(id);
      if (c) containers.push(c);
    }
  }
  if (el.getAttribute('role') === 'listbox') containers.push(el);
  const fresh = visibleListboxes(doc).filter((lb) => !before.includes(lb) && !el.contains(lb));
  containers.push(...fresh.reverse());
  for (const c of containers) {
    const opts = Array.from(c.querySelectorAll('[role=option]')).filter((o) => shown(o) && o.getAttribute('aria-disabled') !== 'true');
    if (opts.length) return opts;
  }
  return [];
}

async function waitFor<T>(get: () => T[], ms: number): Promise<T[]> {
  for (let t = 0; ; t += 40) {
    const v = get();
    if (v.length || t >= ms) return v;
    await sleep(40);
  }
}

const PLACEHOLDER = /^(|-+|none|select|choose|pick|please select|wybierz|brak)…?$/i;

const optionText = (o: Element) => (o.textContent ?? '').trim();

function isPlaceholder(o: Element): boolean {
  return o.getAttribute('data-value') === '' || PLACEHOLDER.test(optionText(o));
}

export interface ComboChoice {
  /** Pick the option whose text or data-value equals this (case-insensitive), if any. */
  wanted?: string;
  random: <T>(list: T[]) => T;
}

function choose(options: Element[], choice: ComboChoice): Element | null {
  if (choice.wanted !== undefined) {
    const w = choice.wanted.trim().toLowerCase();
    const hit = options.find((o) => optionText(o).toLowerCase() === w || (o.getAttribute('data-value') ?? '').toLowerCase() === w) ??
      options.find((o) => w && optionText(o).toLowerCase().includes(w));
    if (hit) return hit;
  }
  const real = options.filter((o) => !isPlaceholder(o));
  if (!real.length) return null;
  const fresh = real.filter((o) => o.getAttribute('aria-selected') !== 'true');
  return choice.random(fresh.length ? fresh : real);
}

/**
 * Opens the combobox, clicks an option and closes it again. Returns false when no options showed up
 * (a free-text autocomplete, say): the caller then types a value instead.
 */
export async function fillCombobox(el: Element, choice: ComboChoice): Promise<boolean> {
  if (!shown(el)) return false;
  const doc = el.ownerDocument;
  const before = visibleListboxes(doc);
  (el as HTMLElement).focus?.({ preventScroll: true });
  let options = el.getAttribute('aria-expanded') === 'true' ? shownOptions(el, before) : [];
  if (!options.length) {
    pointerClick(el);
    options = await waitFor(() => shownOptions(el, before), 500);
  }
  if (!options.length) {
    pressKey(el, 'ArrowDown');
    options = await waitFor(() => shownOptions(el, before), 500);
  }
  if (!options.length) return false;
  const pick = choose(options, choice);
  if (pick) {
    (pick as HTMLElement).scrollIntoView?.({ block: 'nearest' });
    pointerClick(pick);
    await sleep(30);
  }
  // Close a list that stays open (multi-selects, React Select keeping focus).
  if (shownOptions(el, before).length) {
    pressKey(el, 'Escape');
    await waitFor(() => (shownOptions(el, before).length ? [] : [true]), 300);
  }
  if (doc.activeElement === el) (el as HTMLElement).blur?.();
  return !!pick;
}

const checked = (el: Element) => el.getAttribute('aria-checked') === 'true';

export function fillRadioGroup(group: Element, choice: ComboChoice): boolean {
  const radios = Array.from(group.querySelectorAll('[role=radio]:not(input)')).filter((r) => shown(r) && r.getAttribute('aria-disabled') !== 'true');
  if (!radios.length) return false;
  const label = (r: Element) => (r.getAttribute('aria-label') ?? '') || optionText(r);
  let pick: Element | undefined;
  if (choice.wanted !== undefined) {
    const w = choice.wanted.trim().toLowerCase();
    pick = radios.find((r) => label(r).toLowerCase() === w || (r.getAttribute('data-value') ?? '').toLowerCase() === w);
  }
  if (!pick) {
    const fresh = radios.filter((r) => !checked(r));
    pick = choice.random(fresh.length ? fresh : radios);
  }
  if (!checked(pick)) pointerClick(pick);
  return true;
}

export function fillAriaCheckbox(el: Element, want: boolean): boolean {
  if (checked(el) !== want) pointerClick(el);
  return true;
}

// One combobox at a time, across fill sessions.
let queue: Promise<unknown> = Promise.resolve();

export function enqueue(task: () => Promise<unknown>): Promise<unknown> {
  queue = queue.then(task, task).catch(() => undefined);
  return queue;
}

/** Resolves when every queued widget fill has finished (tests, page-load monitor). */
export const widgetsIdle = () => queue;

export type { WidgetKind };
