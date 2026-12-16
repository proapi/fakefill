/**
 * Background page (non-persistent). Builds the context menu, applies the toolbar-button setting,
 * routes menu clicks and keyboard commands to the content scripts, and injects the engine on request.
 */
import { api } from '../shared/api';
import { DEFAULT_GENERATORS, isPolishId } from '../shared/generators-list';
import type { CustomGenerator } from '../shared/generators-list';
import { setUiLanguage, t, tr, uiLanguage } from '../shared/i18n';
import { loadData, MENU_STATUS_KEY, migrate, STORAGE_KEY, type StoredData } from '../shared/storage';
import { activeTabId, callContent, fillFocused, fillPage } from '../shared/tabs';
import type { CommandName, MenuMessage } from '../shared/types';

const ROOT = 'fakefill';
type Ctx = chrome.contextMenus.CreateProperties['contexts'];
type MenusApi = typeof chrome.contextMenus;

// Safari exposes both `menus` and `contextMenus`; prefer the standard one.
const menus = ((api as unknown as { menus?: MenusApi }).menus ?? api.contextMenus) as MenusApi;

let menuQueue: Promise<void> = Promise.resolve();

/** Creates one item and reports any error, whether thrown or passed back through lastError. */
function createItem(props: chrome.contextMenus.CreateProperties): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      menus.create(props, () => {
        const err = api.runtime.lastError;
        resolve(err ? props.id + ': ' + (err.message ?? String(err)) : null);
      });
    } catch (err) {
      resolve(props.id + ': ' + String(err));
    }
  });
}

/** Custom generators after the defaults; a "/" in a name makes a nested submenu ("Shop/Coupon"). */
function addCustomGenerators(
  list: CustomGenerator[],
  add: (id: string, title: string | null, contexts: Ctx, parentId?: string) => void,
): void {
  if (!list.length) return;
  add('sep-custom', null, ['editable'], ROOT);
  const folders = new Set<string>();
  for (const g of list) {
    const parts = g.name.split('/').map((p) => p.trim()).filter(Boolean);
    if (!parts.length) continue;
    let parent = ROOT;
    for (let i = 0; i < parts.length - 1; i++) {
      const path = parts.slice(0, i + 1).join('/');
      const id = 'genfolder:' + path;
      if (!folders.has(path)) {
        folders.add(path);
        add(id, parts[i], ['editable'], parent);
      }
      parent = id;
    }
    add('gen:' + g.id, parts[parts.length - 1], ['editable'], parent);
  }
}

function rebuildMenus(data: StoredData): void {
  menuQueue = menuQueue.then(async () => {
    const errors: string[] = [];
    let created = 0;
    try {
      await menus.removeAll();
    } catch (err) {
      errors.push('removeAll: ' + String(err));
    }
    if (data.settings.contextMenu) {
      const items: chrome.contextMenus.CreateProperties[] = [];
      const add = (id: string, title: string | null, contexts: Ctx, parentId?: string) => {
        const props: chrome.contextMenus.CreateProperties = title === null ? { id, type: 'separator', contexts } : { id, title, contexts };
        if (parentId) props.parentId = parentId;
        items.push(props);
      };
      add(ROOT, 'Fakefill', ['editable', 'page', 'selection']);
      for (const g of DEFAULT_GENERATORS) if (!isPolishId(g.id)) add('gen:' + g.id, tr(g.label), ['editable'], ROOT);
      add('polish', t('Polish numbers'), ['editable'], ROOT);
      for (const g of DEFAULT_GENERATORS) if (isPolishId(g.id)) add('gen:' + g.id, tr(g.label), ['editable'], 'polish');
      addCustomGenerators(data.generators.custom, add);
      add('sep-fill', null, ['editable'], ROOT);
      add('fill-form', t('Fill entire form'), ['editable'], ROOT);
      add('fill-page', t('Fill entire page'), ['editable', 'page'], ROOT);
      add('fill-selection', t('Fill selected fields'), ['selection'], ROOT);
      add('manage', t('Manage field…'), ['editable', 'page'], ROOT);
      add('sep-undo', null, ['editable', 'page'], ROOT);
      add('undo-field', t('Undo fill for this field'), ['editable'], ROOT);
      add('undo-last', t('Undo last fill'), ['editable', 'page'], ROOT);
      // In order: a child needs its parent to exist first.
      for (const props of items) {
        const err = await createItem(props);
        if (err) errors.push(err);
        else created++;
      }
    }
    if (errors.length) console.warn('[Fakefill] context menu', errors);
    await api.storage.local.set({ [MENU_STATUS_KEY]: { at: Date.now(), enabled: data.settings.contextMenu, created, errors } });
  }).catch((err) => console.warn('[Fakefill] context menu', err));
}

async function applyIconAction(data: StoredData): Promise<void> {
  await api.action.setPopup({ popup: data.settings.iconAction === 'popup' ? 'popup.html' : '' });
}

let menuKey = '';

function applySettings(data: StoredData): void {
  // Rules change often (autolearn); rebuild the menu only when what it shows changed.
  setUiLanguage(data.settings.uiLanguage);
  const key = JSON.stringify([uiLanguage(), data.settings.contextMenu, data.generators.custom.map((g) => [g.id, g.name])]);
  if (key !== menuKey) {
    menuKey = key;
    rebuildMenus(data);
  }
  void applyIconAction(data);
}

// Runs on every wake of the non-persistent background page, and again on install/startup in case
// the browser dropped the menu while the page was asleep.
const refresh = () => void loadData().then((d) => { menuKey = ''; applySettings(d); }).catch((err) => console.warn('[Fakefill]', err));
refresh();
api.runtime.onInstalled.addListener(refresh);
api.runtime.onStartup?.addListener(refresh);

api.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[STORAGE_KEY]) applySettings(migrate(changes[STORAGE_KEY].newValue));
});

menus.onClicked.addListener((info, tab) => {
  if (tab?.id == null) return;
  const id = String(info.menuItemId);
  const msg = (id.startsWith('gen:') ? { action: 'generator', generator: id.slice(4) } : { action: id }) as MenuMessage;
  const frameIds = typeof info.frameId === 'number' ? [info.frameId] : null;
  void callContent(tab.id, frameIds, 'onMenu', [msg, frameIds !== null]).catch((err) => console.warn('[Fakefill]', err));
});

api.action.onClicked.addListener(async (tab) => {
  const tabId = tab.id;
  if (tabId == null) return;
  const { settings } = await loadData();
  try {
    switch (settings.iconAction) {
      case 'options': await api.runtime.openOptionsPage(); break;
      case 'fillField': await fillFocused(tabId, 'single'); break;
      case 'fillForm': await fillFocused(tabId, 'form'); break;
      case 'fillPage': await fillPage(tabId); break;
      default: break;
    }
  } catch (err) {
    console.warn('[Fakefill]', err);
  }
});

api.commands?.onCommand.addListener(async (command, tab) => {
  const tabId = tab?.id ?? (await activeTabId());
  if (tabId == null) return;
  void callContent(tabId, null, 'command', [command as CommandName]).catch((err) => console.warn('[Fakefill]', err));
});

api.runtime.onMessage.addListener((msg: unknown, sender, sendResponse) => {
  const m = msg as { type?: string } | null;
  if (m?.type === 'ensureEngine' && sender.tab?.id != null) {
    api.scripting
      .executeScript({ target: { tabId: sender.tab.id, frameIds: [sender.frameId ?? 0] }, files: ['engine.js'] })
      .then(
        () => sendResponse({ ok: true }),
        (err: unknown) => sendResponse({ ok: false, error: String(err) }),
      );
    return true; // async response
  }
  if (m?.type === 'rebuildMenus') {
    refresh();
    return undefined;
  }
  if (m?.type === 'openOptions') {
    void api.runtime.openOptionsPage();
  }
  return undefined;
});
