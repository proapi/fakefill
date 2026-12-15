/**
 * Always-loaded content script (every frame of every page), so it stays small:
 * it tracks focus, handles the double-click triggers and answers the popup.
 * The fill engine (faker, matcher, filler) is injected into the frame on first use.
 */
import { api } from '../shared/api';
import { DEFAULT_SETTINGS, loadData, matchesModifiers, migrate, STORAGE_KEY, type Settings } from '../shared/storage';
import { deepActiveElement, formOf, isFillable, resolveField } from '../engine/collect';
import type { ContentState, FillScope } from '../shared/types';

function init(): void {
  let settings: Settings = DEFAULT_SETTINGS;
  let lastFocusAt = 0;

  loadData()
    .then((d) => (settings = d.settings))
    .catch(() => {});
  api.storage?.onChanged?.addListener((changes, area) => {
    if (area === 'local' && changes[STORAGE_KEY]) settings = migrate(changes[STORAGE_KEY].newValue).settings;
  });

  const fieldOf = (e: Event) => resolveField(e.composedPath()[0]);

  document.addEventListener(
    'focusin',
    (e) => {
      if (fieldOf(e)) lastFocusAt = Date.now();
    },
    true,
  );

  const scopeFor = (e: MouseEvent): FillScope | null => {
    if (matchesModifiers(e, settings.fillFormModifiers)) return 'form';
    if (matchesModifiers(e, settings.fillFieldModifiers)) return 'single';
    return null;
  };

  // The second mousedown of a double-click selects a word; stop that when the click is ours.
  document.addEventListener(
    'mousedown',
    (e) => {
      if (e.detail === 2 && scopeFor(e) && fieldOf(e)) e.preventDefault();
    },
    true,
  );

  document.addEventListener(
    'dblclick',
    (e) => {
      const scope = scopeFor(e);
      const field = scope && fieldOf(e);
      if (!scope || !field) return;
      e.preventDefault();
      e.stopPropagation();
      window.getSelection()?.removeAllRanges();
      void run(scope, field);
    },
    true,
  );

  async function ensureEngine(): Promise<void> {
    if (globalThis.__fakefill) return;
    const res = (await api.runtime.sendMessage({ type: 'ensureEngine' })) as { ok: boolean; error?: string } | undefined;
    if (!globalThis.__fakefill) throw new Error(res?.error ?? 'Fakefill engine was not injected');
  }

  async function run(scope: FillScope, target: Element | null): Promise<number> {
    try {
      await ensureEngine();
      return globalThis.__fakefill!.fill(scope, target, settings).filled;
    } catch (err) {
      console.warn('[Fakefill]', err);
      return 0;
    }
  }

  const focusedField = (): Element | null => {
    const el = deepActiveElement();
    return el && isFillable(el) ? el : null;
  };

  globalThis.__fakefillContent = {
    state(): ContentState {
      const field = focusedField();
      return {
        hasFocus: !!field,
        inForm: !!(field && formOf(field)),
        focusAt: lastFocusAt,
        hasFields: !!document.querySelector('input:not([type=hidden]), textarea, select, [contenteditable]'),
        canUndo: globalThis.__fakefill?.canUndo() ?? false,
        lastFillAt: globalThis.__fakefill?.lastFillAt() ?? 0,
      };
    },
    fill: (scope) => run(scope, scope === 'page' ? null : focusedField()),
    undo: () => globalThis.__fakefill?.undo() ?? 0,
  };
}

if (!globalThis.__fakefillContent) init();
