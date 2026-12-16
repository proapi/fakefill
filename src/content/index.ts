/**
 * Always-loaded content script (every frame of every page), so it stays small:
 * it tracks focus and right-clicks, handles double-click and keyboard triggers, keeps the
 * stored rules and settings, and answers the popup and background. The fill engine
 * (faker, matcher, filler, Manage Field dialog) is injected into the frame on first use.
 */
import { api } from '../shared/api';
import { comboMatches, defaultData, loadData, matchesModifiers, migrate, pageLoadApplies, saveData, STORAGE_KEY, type Shortcut, type StoredData } from '../shared/storage';
import { applyUpdate, type Action, type RulesUpdate } from '../shared/rules';
import { adoptedFrameDocument, collectDeep, deepActiveElement, formOf, isFillable, isOwnUi, resolveField, widgetKind } from '../engine/collect';
import type { CommandName, ContentState, FakefillEngine, FillContext, FillScope, MenuMessage } from '../shared/types';
import { isElement } from '../engine/realm';

/** A context-menu click without a frameId goes to every frame; only the frame right-clicked recently acts. */
const CONTEXT_MENU_WINDOW_MS = 15000;

function init(): void {
  let data: StoredData = defaultData();
  let lastFocusAt = 0;
  let contextTarget: Element | null = null;
  let contextAt = 0;

  loadData()
    .then((d) => {
      data = d;
      startPageLoad();
    })
    .catch(() => {});
  api.storage?.onChanged?.addListener((changes, area) => {
    if (area === 'local' && changes[STORAGE_KEY]) data = migrate(changes[STORAGE_KEY].newValue);
  });

  const fieldOf = (e: Event) => resolveField(e.composedPath()[0]);
  const fromOwnUi = (e: Event) => e.composedPath().some((n) => isElement(n) && isOwnUi(n));
  const ctx = (): FillContext => ({ settings: data.settings, rules: data.fields, href: location.href, generators: data.generators, datasets: data.datasets });

  const focusedField = (): Element | null => {
    const el = deepActiveElement();
    return el && isFillable(el) && !isOwnUi(el) ? el : null;
  };

  const scopeFor = (e: MouseEvent): FillScope | null => {
    if (matchesModifiers(e, data.settings.fillFormModifiers)) return 'form';
    if (matchesModifiers(e, data.settings.fillFieldModifiers)) return 'single';
    return null;
  };

  /**
   * Event handlers for this frame's document, and for the documents of same-origin
   * about:srcdoc / about:blank child frames, where Safari runs no content script.
   */
  const listened = new WeakSet<Document>();
  function listen(doc: Document): void {
    if (listened.has(doc)) return;
    listened.add(doc);
    const win = doc.defaultView;
    const active = () => !parentOwnsThisFrame() && (doc === document || adoptedDocOf(doc));

    doc.addEventListener('focusin', (e) => {
      if (active() && fieldOf(e)) lastFocusAt = Date.now();
    }, true);

    doc.addEventListener('contextmenu', (e) => {
      if (!active()) return;
      contextTarget = fieldOf(e);
      contextAt = Date.now();
    }, true);

    // The second mousedown of a double-click selects a word; stop that when the click is ours.
    doc.addEventListener('mousedown', (e) => {
      if (active() && e.detail === 2 && scopeFor(e) && fieldOf(e)) e.preventDefault();
    }, true);

    // A widget must not react to the clicks of our double-click: its list would open and cover it, or
    // a checkbox would flip. pointerdown isn't cancelled, because that would cancel the mouse events.
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'] as const) {
      doc.addEventListener(type, (e) => {
        // Without modifiers (a possible setting) this would disable the widget altogether.
        if (!active() || e.button !== 0 || !(e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) || !scopeFor(e)) return;
        const field = fieldOf(e);
        if (!field || !widgetKind(field)) return;
        e.stopImmediatePropagation();
        if (type !== 'pointerdown') e.preventDefault();
      }, true);
    }

    doc.addEventListener('dblclick', (e) => {
      if (!active()) return;
      const scope = scopeFor(e);
      const field = scope && fieldOf(e);
      if (!scope || !field) return;
      e.preventDefault();
      e.stopPropagation();
      doc.getSelection()?.removeAllRanges();
      void run(scope, field);
    }, true);

    win?.addEventListener('keydown', (e) => {
      if (!active() || e.repeat || e.isComposing || fromOwnUi(e)) return;
      const slot = data.settings.shortcuts.find((s) => s.combo && comboMatches(e, s.combo));
      if (!slot) return;
      e.preventDefault();
      e.stopPropagation();
      void runShortcut(slot);
    }, true);

    // Child frames: those present now, and each newly loaded document (srcdoc replaces the initial one).
    doc.addEventListener('load', (e) => {
      if (isElement(e.target)) adoptFrame(e.target);
    }, true);
    doc.querySelectorAll('iframe, frame').forEach(adoptFrame);
  }

  /** In a same-origin about: frame the parent frame's content script does the work (see adoptedFrameDocument). */
  const parentOwnsThisFrame = (): boolean => {
    if (location.protocol !== 'about:' || window.parent === window) return false;
    try {
      return !!(window.parent as typeof window & { __fakefillContent?: unknown }).__fakefillContent;
    } catch {
      return false;
    }
  };

  /** True while doc is still the document of a frame Fakefill handles from here. */
  const adoptedDocOf = (doc: Document): boolean => {
    const frame = doc.defaultView?.frameElement;
    return !!frame && adoptedFrameDocument(frame) === doc;
  };

  function adoptFrame(el: Element): void {
    const doc = adoptedFrameDocument(el);
    if (!doc) return;
    listen(doc);
    if (monitoring) observe(doc);
  }

  // ---------------------------------------------------------------- fill on page load

  const observed = new WeakSet<Document>();
  const autoSeen = new WeakSet<Element>();
  const pending = new Set<Element>();
  let monitoring = false;
  let flushTimer: ReturnType<typeof setTimeout> | undefined;

  /** Settings → "Fill on page load": fill this frame now, and fields added later when monitoring. */
  function startPageLoad(): void {
    if (parentOwnsThisFrame()) return; // the parent frame does it
    const pl = data.settings.pageLoad;
    if (!pageLoadApplies(pl, location.href)) return;
    if (hasFields()) void run('page', null);
    if (pl.monitor) {
      monitoring = true;
      observe(document);
      document.querySelectorAll('iframe, frame').forEach((f) => {
        const d = adoptedFrameDocument(f);
        if (d) observe(d);
      });
    }
  }

  function observe(doc: Document): void {
    if (observed.has(doc) || !doc.documentElement) return;
    observed.add(doc);
    new MutationObserver((records) => {
      for (const r of records) r.addedNodes.forEach((n) => isElement(n) && pending.add(n));
      if (!pending.size) return;
      clearTimeout(flushTimer);
      flushTimer = setTimeout(flushAdded, 300);
    }).observe(doc.documentElement, { childList: true, subtree: true });
  }

  /** Fills fields inside the nodes added since the last call (each field once). */
  function flushAdded(): void {
    const fields: Element[] = [];
    for (const root of pending) {
      if (!root.isConnected || isOwnUi(root)) continue;
      for (const el of isFillable(root) ? [root] : collectDeep(root)) {
        if (autoSeen.has(el)) continue;
        autoSeen.add(el);
        fields.push(el);
      }
      // A frame added later: watch its document too.
      for (const f of root.matches('iframe, frame') ? [root] : Array.from(root.querySelectorAll('iframe, frame'))) {
        const d = adoptedFrameDocument(f);
        if (d) observe(d);
      }
    }
    pending.clear();
    if (fields.length) void guarded(async () => (await engine()).fillFields(fields, ctx()).filled, 0);
  }

  listen(document);

  async function engine(): Promise<FakefillEngine> {
    if (!globalThis.__fakefill) {
      const res = (await api.runtime.sendMessage({ type: 'ensureEngine' })) as { ok: boolean; error?: string } | undefined;
      if (!globalThis.__fakefill) throw new Error(res?.error ?? 'Fakefill engine was not injected');
    }
    return globalThis.__fakefill!;
  }

  async function guarded<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      console.warn('[Fakefill]', err);
      return fallback;
    }
  }

  const run = (scope: FillScope, target: Element | null) =>
    guarded(async () => (await engine()).fill(scope, target, ctx()).filled, 0);

  async function saveUpdate(update: RulesUpdate): Promise<void> {
    if (!update.add && !update.remove) return;
    const d = await loadData();
    d.fields = applyUpdate(d.fields, update);
    await saveData(d);
    data = d;
  }

  /** Remember `action` for the field (null: back to automatic), then fill it accordingly. */
  const apply = (target: Element, action: Action | null) =>
    guarded(async () => {
      const e = await engine();
      await saveUpdate(e.ruleUpdateFor(target, action, ctx()));
      if (!action) e.fill('single', target, ctx());
      else if (action.kind !== 'ignore') e.fillWith(target, action, ctx());
    }, undefined);

  const manage = (target: Element) =>
    guarded(async () => {
      const e = await engine();
      e.manage(target, {
        rules: data.fields,
        href: location.href,
        generators: data.generators,
        uiLanguage: data.settings.uiLanguage,
        onSave: async (update) => {
          await saveUpdate(update);
          if (update.add?.rule.action.kind !== 'ignore') e.fill('single', target, ctx());
        },
      });
    }, undefined);

  function runShortcut(s: Shortcut): Promise<unknown> {
    const field = focusedField();
    switch (s.action) {
      case 'fillField': return field ? run('single', field) : Promise.resolve();
      case 'fillForm': return field ? run('form', field) : Promise.resolve();
      case 'fillPage': return run('page', null);
      case 'manageField': return field ? manage(field) : Promise.resolve();
      case 'openOptions': return api.runtime.sendMessage({ type: 'openOptions' });
      case 'generator': return field ? apply(field, { kind: 'generator', generator: s.generator }) : Promise.resolve();
    }
  }

  const hasFields = (doc: Document = document): boolean =>
    !!doc.querySelector('input:not([type=hidden]), textarea, select, [contenteditable]') ||
    Array.from(doc.querySelectorAll('iframe, frame')).some((f) => {
      const d = adoptedFrameDocument(f);
      return !!d && hasFields(d);
    });

  globalThis.__fakefillContent = {
    state(): ContentState {
      const field = focusedField();
      return {
        hasFocus: !!field,
        inForm: !!(field && formOf(field)),
        focusAt: lastFocusAt,
        hasFields: hasFields(),
        canUndo: globalThis.__fakefill?.canUndo() ?? false,
        lastFillAt: globalThis.__fakefill?.lastFillAt() ?? 0,
      };
    },
    fill: (scope) => run(scope, scope === 'page' || scope === 'selection' ? null : focusedField()),
    undo: () => globalThis.__fakefill?.undo() ?? 0,
    async fieldInfo() {
      const field = focusedField();
      return field ? guarded(async () => (await engine()).fieldInfo(field, ctx()), null) : null;
    },
    async applyAction(action) {
      const field = focusedField();
      if (field) await apply(field, action);
    },
    async manageFocused() {
      const field = focusedField();
      if (field) await manage(field);
    },
    async onMenu(msg: MenuMessage, targeted: boolean) {
      if (!targeted && Date.now() - contextAt > CONTEXT_MENU_WINDOW_MS) return;
      contextAt = 0; // one click, one action
      const target = contextTarget?.isConnected ? contextTarget : null;
      switch (msg.action) {
        case 'generator':
          if (target) await apply(target, { kind: 'generator', generator: msg.generator });
          break;
        case 'fill-form':
          if (target) await run('form', target);
          break;
        case 'fill-page':
          await run('page', null);
          break;
        case 'fill-selection':
          await run('selection', null);
          break;
        case 'manage': {
          const field = target ?? focusedField();
          if (field) await manage(field);
          break;
        }
        case 'undo-field':
          if (target) globalThis.__fakefill?.undo(target);
          break;
        case 'undo-last':
          globalThis.__fakefill?.undo();
          break;
      }
    },
    async command(name: CommandName) {
      if (name === 'fill-page') {
        if (hasFields()) await run('page', null);
        return;
      }
      if (!document.hasFocus()) return;
      const field = focusedField();
      if (!field) return;
      if (name === 'fill-field') await run('single', field);
      else if (name === 'fill-form') await run('form', field);
      else await manage(field);
    },
  };
}

if (!globalThis.__fakefillContent) init();
