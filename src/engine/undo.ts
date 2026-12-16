import { dispatchInputAndChange, setNativeChecked, setNativeValue } from './dom';
import { widgetKind } from './collect';
import { isHTMLElement, isInput, isSelect, isTextArea } from './realm';
import { checked, checkedRadio, enqueue, pointerClick, restoreCombobox, type ComboState } from './widgets';

export type UndoEntry =
  | { kind: 'value'; el: HTMLInputElement | HTMLTextAreaElement; value: string }
  | { kind: 'checked'; el: HTMLInputElement; checked: boolean }
  | { kind: 'select'; el: HTMLSelectElement; selected: boolean[] }
  | { kind: 'editable'; el: HTMLElement; html: string }
  | { kind: 'aria-radio'; el: Element; radio: Element | null }
  | { kind: 'aria-checked'; el: Element; checked: boolean }
  /** `state` is filled in when the queued fill opens the list; null: the fill changed nothing. */
  | { kind: 'combobox'; el: Element; state: ComboState | null };

export function widgetSnapshot(el: Element): UndoEntry {
  switch (widgetKind(el)) {
    case 'radiogroup': return { kind: 'aria-radio', el, radio: checkedRadio(el) };
    case 'checkbox': return { kind: 'aria-checked', el, checked: checked(el) };
    default: return { kind: 'combobox', el, state: null };
  }
}

export function snapshot(el: Element): UndoEntry | null {
  if (isInput(el)) {
    if (el.type === 'checkbox' || el.type === 'radio') return { kind: 'checked', el, checked: el.checked };
    return { kind: 'value', el, value: el.value };
  }
  if (isTextArea(el)) return { kind: 'value', el, value: el.value };
  if (isSelect(el)) return { kind: 'select', el, selected: Array.from(el.options, (o) => o.selected) };
  if (isHTMLElement(el)) return { kind: 'editable', el, html: el.innerHTML };
  return null;
}

/** Restores snapshots, firing the same events as a fill (comboboxes: queued). Returns the number of fields changed back. */
export function restore(entries: UndoEntry[]): number {
  let changed = 0;
  const radiosToClear: HTMLInputElement[] = [];
  // Previously checked radios first, so clicking them unchecks the rest of their group.
  const wasChecked = (e: UndoEntry) => Number(e.kind === 'checked' && e.checked);
  const ordered = [...entries].sort((a, b) => wasChecked(b) - wasChecked(a));
  for (const e of ordered) {
    if (!e.el.isConnected) continue;
    switch (e.kind) {
      case 'value':
        if (e.el.value === e.value) break;
        setNativeValue(e.el, e.value);
        dispatchInputAndChange(e.el, e.value);
        changed++;
        break;
      case 'checked':
        if (e.el.checked === e.checked) break;
        if (e.el.type === 'radio' && !e.checked) {
          radiosToClear.push(e.el);
          break;
        }
        e.el.click();
        changed++;
        break;
      case 'select': {
        const current = Array.from(e.el.options, (o) => o.selected);
        if (current.every((s, i) => s === e.selected[i])) break;
        Array.from(e.el.options).forEach((o, i) => (o.selected = e.selected[i] ?? false));
        dispatchInputAndChange(e.el);
        changed++;
        break;
      }
      case 'editable':
        if (e.el.innerHTML === e.html) break;
        e.el.innerHTML = e.html;
        e.el.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
        changed++;
        break;
      case 'aria-radio': {
        // With none chosen before: click the chosen one again, which unselects it where that is possible.
        const now = checkedRadio(e.el);
        const click = e.radio ?? now;
        if (now === e.radio || !click?.isConnected) break;
        pointerClick(click);
        changed++;
        break;
      }
      case 'aria-checked':
        if (checked(e.el) === e.checked) break;
        pointerClick(e.el);
        changed++;
        break;
      case 'combobox':
        void enqueue(async () => {
          if (e.state && e.el.isConnected) await restoreCombobox(e.el, e.state);
        });
        changed++;
        break;
    }
  }
  // A group that had nothing checked before the fill: uncheck what the fill selected.
  for (const r of radiosToClear) {
    if (!r.checked) continue;
    setNativeChecked(r, false);
    dispatchInputAndChange(r);
    changed++;
  }
  return changed;
}

export class UndoStack {
  private stack: { at: number; entries: UndoEntry[] }[] = [];

  constructor(private readonly limit = 20) {}

  push(entries: UndoEntry[]): void {
    if (!entries.length) return;
    this.stack.push({ at: Date.now(), entries });
    if (this.stack.length > this.limit) this.stack.shift();
  }

  /** Undoes the last fill. With `el`, restores only that field from the latest fill that touched it. */
  undo(el?: Element): number {
    if (!el) {
      const last = this.stack.pop();
      return last ? restore(last.entries) : 0;
    }
    for (let i = this.stack.length - 1; i >= 0; i--) {
      const mine = this.stack[i].entries.filter((e) => e.el === el);
      if (mine.length) {
        this.stack[i].entries = this.stack[i].entries.filter((e) => e.el !== el);
        if (!this.stack[i].entries.length) this.stack.splice(i, 1);
        return restore(mine);
      }
    }
    return 0;
  }

  get canUndo(): boolean {
    return this.stack.length > 0;
  }

  get lastAt(): number {
    return this.stack.at(-1)?.at ?? 0;
  }
}
