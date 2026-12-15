/** Background page (non-persistent). Injects the fill engine on request and initialises storage. */
import { api } from '../shared/api';
import { loadData } from '../shared/storage';

api.runtime.onInstalled.addListener(() => {
  void loadData(); // writes defaults / migrates the schema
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
  return undefined;
});
