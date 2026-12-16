/**
 * Filling ARIA widgets: open a combobox the way a user would (pointer, then ArrowDown), wait for its
 * listbox, click an option; click role=radio / role=checkbox items. Combobox work is async and runs
 * one at a time (opening one closes another), queued after the synchronous part of a fill.
 * The same steps in reverse undo a fill: the widget's own DOM is never written to.
 */
import { dispatchInputAndChange, setNativeValue } from './dom';
import { isInput, viewOf } from './realm';
import { isVisible, widgetBox, type WidgetKind } from './collect';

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

const KEY_CODES: Record<string, number> = { ArrowDown: 40, Escape: 27, Enter: 13, Backspace: 8 };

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

/** Without the zero-width space that MUI shows for "nothing selected". */
const textOf = (el: Element) => (el.textContent ?? '').replace(/\u{200b}/gu, '').trim();
const dataValue = (o: Element) => o.getAttribute('data-value') ?? '';
const isSelected = (o: Element) => o.getAttribute('aria-selected') === 'true';

function isPlaceholder(o: Element): boolean {
  return o.getAttribute('data-value') === '' || PLACEHOLDER.test(textOf(o));
}

export interface ComboChoice {
  /** Pick the option whose text or data-value equals this (case-insensitive), if any. */
  wanted?: string;
  random: <T>(list: T[]) => T;
}

function findWanted(options: Element[], wanted: string | undefined): Element | undefined {
  const w = wanted?.trim().toLowerCase();
  if (!w) return undefined;
  return options.find((o) => textOf(o).toLowerCase() === w || dataValue(o).toLowerCase() === w) ??
    options.find((o) => textOf(o).toLowerCase().includes(w));
}

function choose(options: Element[], current: string[], choice: ComboChoice): Element | null {
  const hit = findWanted(options, choice.wanted);
  if (hit) return hit;
  const real = options.filter((o) => !isPlaceholder(o));
  if (!real.length) return null;
  const fresh = real.filter((o) => !isSelected(o) && !current.includes(textOf(o)));
  return choice.random(fresh.length ? fresh : real);
}

// ---------------------------------------------------------------- opening, closing, reading

/** Opens the list if needed and returns its options; empty when none show up (a free-text field, say). */
async function openList(el: Element, before: Element[]): Promise<Element[]> {
  (el as HTMLElement).focus?.({ preventScroll: true });
  const options = el.getAttribute('aria-expanded') === 'true' ? shownOptions(el, before) : [];
  if (options.length) return options;
  pointerClick(el);
  const clicked = await waitFor(() => shownOptions(el, before), 500);
  if (clicked.length) return clicked;
  pressKey(el, 'ArrowDown');
  return waitFor(() => shownOptions(el, before), 500);
}

/** Closes a list that stays open (multi-selects, React Select keeping focus) and leaves the field. */
async function closeList(el: Element, before: Element[]): Promise<void> {
  const gone = () => (shownOptions(el, before).length ? [] : [true]);
  if (!gone().length) {
    pressKey(el, 'Escape');
    // aria-expanded changes at once, while the list may still fade out.
    await waitFor(() => (el.getAttribute('aria-expanded') === 'true' ? gone() : [true]), 120);
    // MUI's Select moves the focus into its menu and only listens there.
    const option = el.getAttribute('aria-expanded') === 'true' ? shownOptions(el, before)[0] : undefined;
    if (option) pressKey(option, 'Escape');
    await waitFor(gone, 600);
  }
  if (el.ownerDocument.activeElement === el) (el as HTMLElement).blur?.();
}

async function clickOption(o: Element): Promise<void> {
  (o as HTMLElement).scrollIntoView?.({ block: 'nearest' });
  pointerClick(o);
  await sleep(30);
}

/** The "Remove Poland" buttons of a multi-select's chips (React Select, which drops chosen options from its list). */
const REMOVE = /^remove\s+/i;
const removeButtons = (el: Element) =>
  Array.from(widgetBox(el).querySelectorAll('[aria-label]')).filter((b) => REMOVE.test(b.getAttribute('aria-label')!) && !b.closest('[role=listbox]'));
const chipText = (b: Element) => b.getAttribute('aria-label')!.replace(REMOVE, '').trim();

function isMulti(el: Element, options: Element[]): boolean {
  return options[0]?.closest('[role=listbox]')?.getAttribute('aria-multiselectable') === 'true' ||
    removeButtons(el).length > 0 || options.filter(isSelected).length > 1;
}

/** The texts of the selected options, read while the list is open. */
function selectedTexts(el: Element, options: Element[], multi: boolean): string[] {
  const marked = options.filter(isSelected).map(textOf);
  if (multi) return [...new Set([...removeButtons(el).map(chipText), ...marked])];
  // What the closed widget displays comes first: some lists use aria-selected for the highlighted option.
  const texts = new Set(options.map(textOf).filter(Boolean));
  const own = isInput(el) ? el.value.trim() : textOf(el);
  if (texts.has(own)) return [own];
  for (const n of Array.from(widgetBox(el).querySelectorAll('*'))) {
    if (texts.has(textOf(n)) && !n.closest('[role=listbox],[role=option]')) return [textOf(n)];
  }
  return marked.slice(0, 1);
}

/** Makes exactly `target` selected in a multi-select: removes what isn't in it, then adds what is missing. */
async function setMulti(el: Element, before: Element[], current: string[], target: string[]): Promise<void> {
  for (const text of current.filter((x) => !target.includes(x))) {
    const chip = removeButtons(el).find((b) => chipText(b) === text);
    if (chip) {
      pointerClick(chip);
      await sleep(30);
      continue;
    }
    const option = (await openList(el, before)).find((o) => isSelected(o) && textOf(o) === text);
    if (option) await clickOption(option);
  }
  for (const text of target.filter((x) => !current.includes(x))) {
    const option = (await openList(el, before)).find((o) => textOf(o) === text);
    if (option && !isSelected(option)) await clickOption(option);
  }
}

// ---------------------------------------------------------------- combobox: fill, undo, list

/** What a combobox held before a fill. */
export interface ComboState {
  selected: string[];
  /** The text typed into an input combobox. */
  text: string;
}

/** 1-3 options of a multi-select, or just the wanted one. */
function chooseSeveral(options: Element[], current: string[], choice: ComboChoice): string[] {
  const w = choice.wanted?.trim().toLowerCase();
  const chosen = w ? current.find((x) => x.toLowerCase() === w) : undefined; // may be missing from the list
  if (chosen) return [chosen];
  const hit = findWanted(options, choice.wanted);
  if (hit) return [textOf(hit)];
  const pool = [...new Set([...options.filter((o) => !isPlaceholder(o)).map(textOf), ...current])];
  const count = pool.length ? choice.random([1, 2, 3].filter((n) => n <= pool.length)) : 0;
  return Array.from({ length: count }, () => pool.splice(pool.indexOf(choice.random(pool)), 1)[0]);
}

/**
 * Opens the combobox, clicks an option and closes it again; a multi-select gets 1-3 options instead of
 * what it had. Returns false when no options showed up (a free-text autocomplete, say): the caller then
 * types a value instead. `record` gets the state to go back to, before anything changes.
 */
export async function fillCombobox(el: Element, choice: ComboChoice, record?: (s: ComboState) => void): Promise<boolean> {
  if (!shown(el)) return false;
  const before = visibleListboxes(el.ownerDocument);
  const text = isInput(el) ? el.value : '';
  const options = await openList(el, before);
  const multi = isMulti(el, options);
  if (!options.length && !multi) return false;
  const current = selectedTexts(el, options, multi);
  let done = true;
  if (multi) {
    record?.({ selected: current, text });
    await setMulti(el, before, current, chooseSeveral(options, current, choice));
  } else {
    const pick = choose(options, current, choice);
    if (pick) {
      record?.({ selected: current, text });
      await clickOption(pick);
    }
    done = !!pick;
  }
  await closeList(el, before);
  return done;
}

/** A control that empties the widget: "Clear" buttons, and React Select's unlabelled one. */
const CLEAR = '[aria-label^="clear" i],[title^="clear" i],[aria-label^="wyczyść" i],[title^="wyczyść" i],[class*="clear-indicator" i],[class*="clearindicator" i]';

/** Puts a combobox back to an earlier state. One that offers no way to be emptied keeps its value. */
export async function restoreCombobox(el: Element, state: ComboState): Promise<void> {
  if (!shown(el)) return;
  const before = visibleListboxes(el.ownerDocument);
  const options = await openList(el, before);
  const multi = isMulti(el, options);
  const current = selectedTexts(el, options, multi);
  const same = current.length === state.selected.length && current.every((x) => state.selected.includes(x));
  if (same) return closeList(el, before);
  if (multi) {
    await setMulti(el, before, current, state.selected);
    return closeList(el, before);
  }
  const option = state.selected.length ? options.find((o) => textOf(o) === state.selected[0]) : options.find(isPlaceholder);
  if (option) await clickOption(option);
  await closeList(el, before);
  if (option || state.selected.length) return;
  const clear = Array.from(widgetBox(el).querySelectorAll(CLEAR)).find((b) => !b.closest('[role=listbox]'));
  if (clear) pointerClick(clear);
  else if (isInput(el) && !el.readOnly && el.value !== state.text) {
    setNativeValue(el, state.text);
    dispatchInputAndChange(el, state.text);
  } else {
    (el as HTMLElement).focus?.({ preventScroll: true });
    pressKey(el, 'Backspace');
  }
  await sleep(30);
  await closeList(el, before);
}

/** The option texts of a combobox, for the Manage field dialog: opens it briefly. Empty for a free-text field. */
export async function comboboxOptions(el: Element): Promise<string[]> {
  if (!shown(el)) return [];
  const before = visibleListboxes(el.ownerDocument);
  const options = await openList(el, before);
  const multi = isMulti(el, options);
  const listed = options.filter((o) => !isPlaceholder(o)).map(textOf);
  const texts = [...new Set([...listed, ...(multi ? selectedTexts(el, options, multi) : [])])].filter(Boolean);
  await closeList(el, before);
  return texts;
}

// ---------------------------------------------------------------- radio groups and checkboxes

export const checked = (el: Element) => el.getAttribute('aria-checked') === 'true';

export const radioItems = (group: Element): Element[] =>
  Array.from(group.querySelectorAll('[role=radio]:not(input)')).filter((r) => shown(r) && r.getAttribute('aria-disabled') !== 'true');

export const radioLabel = (r: Element): string => (r.getAttribute('aria-label') ?? '').trim() || textOf(r);

export const checkedRadio = (group: Element): Element | null => radioItems(group).find(checked) ?? null;

export function fillRadioGroup(group: Element, choice: ComboChoice): boolean {
  const radios = radioItems(group);
  if (!radios.length) return false;
  let pick: Element | undefined;
  if (choice.wanted !== undefined) {
    const w = choice.wanted.trim().toLowerCase();
    pick = radios.find((r) => radioLabel(r).toLowerCase() === w || dataValue(r).toLowerCase() === w);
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
