/** Tiny DOM helpers for the options page. */
export type Child = Node | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'class') el.className = String(v);
    else if (k in el) (el as unknown as Record<string, unknown>)[k] = v;
    else el.setAttribute(k, String(v));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

export function table(headers: string[], rows: HTMLTableRowElement[]): HTMLElement {
  return h('table', {}, h('thead', {}, h('tr', {}, ...headers.map((t) => h('th', {}, t)))), h('tbody', {}, ...rows));
}

export const empty = (text: string) => h('p', { class: 'empty' }, text);

export function setting(label: string, control: Node, note?: string): HTMLElement {
  return h('label', { class: 'setting' }, h('span', {}, label), control, note ? h('span', { class: 'note' }, note) : null);
}

export function selectOf<T extends string>(options: [T, string][], value: T, onChange: (v: T) => void): HTMLSelectElement {
  const sel = h('select', {}, ...options.map(([v, l]) => new Option(l, v)));
  sel.value = value;
  sel.addEventListener('change', () => onChange(sel.value as T));
  return sel;
}

export function checkbox(checked: boolean, onChange: (v: boolean) => void): HTMLInputElement {
  return h('input', { type: 'checkbox', checked, onchange: (e: Event) => onChange((e.target as HTMLInputElement).checked) });
}

/** Lets a textarea take Tab as an indent instead of moving focus. */
export function codeArea(value: string, placeholder = ''): HTMLTextAreaElement {
  const ta = h('textarea', { class: 'code', value, placeholder, spellcheck: false, rows: 6 });
  ta.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    const { selectionStart: s, selectionEnd: end } = ta;
    ta.setRangeText('  ', s, end, 'end');
  });
  return ta;
}
