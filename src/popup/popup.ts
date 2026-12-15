import { api } from '../shared/api';
import type { ContentState, FillScope } from '../shared/types';

interface FrameState {
  frameId: number;
  state: ContentState;
}

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function showMessage(text: string): void {
  const p = byId('message');
  p.textContent = text;
  p.hidden = false;
}

function bind(id: string, action: () => Promise<unknown>): void {
  const button = byId<HTMLButtonElement>(id);
  button.hidden = false;
  button.addEventListener('click', async () => {
    try {
      await action();
      window.close();
    } catch (err) {
      showMessage(String(err));
    }
  });
}

async function injectEngine(tabId: number, frameIds: number[]): Promise<void> {
  await api.scripting.executeScript({ target: { tabId, frameIds }, files: ['engine.js'] });
}

async function fillIn(tabId: number, frameIds: number[], scope: FillScope): Promise<void> {
  await injectEngine(tabId, frameIds);
  await api.scripting.executeScript({
    target: { tabId, frameIds },
    func: (s: FillScope) => globalThis.__fakefillContent?.fill(s),
    args: [scope],
  });
}

async function main(): Promise<void> {
  byId('options').addEventListener('click', (e) => {
    e.preventDefault();
    void api.runtime.openOptionsPage();
    window.close();
  });

  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  const tabId = tab?.id;
  if (tabId == null) return showMessage('No active tab.');

  let frames: FrameState[];
  try {
    const results = await api.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: () => globalThis.__fakefillContent?.state() ?? null,
    });
    frames = results
      .filter((r) => r.result)
      .map((r) => ({ frameId: r.frameId ?? 0, state: r.result as ContentState }));
  } catch {
    return showMessage("Fakefill can't access this page. Allow it in Safari → Settings → Extensions, or open a regular web page.");
  }
  if (!frames.length) {
    return showMessage('Fakefill is not running on this page yet. Reload the page, or allow Fakefill on this website.');
  }

  const focused = frames.filter((f) => f.state.hasFocus).sort((a, b) => b.state.focusAt - a.state.focusAt)[0];
  if (focused) {
    bind('fill-input', () => fillIn(tabId, [focused.frameId], 'single'));
    if (focused.state.inForm) bind('fill-form', () => fillIn(tabId, [focused.frameId], 'form'));
  }

  const pageFrames = frames.filter((f) => f.state.hasFields || f.frameId === 0).map((f) => f.frameId);
  bind('fill-page', () => fillIn(tabId, pageFrames, 'page'));

  const undoFrame = frames.filter((f) => f.state.canUndo).sort((a, b) => b.state.lastFillAt - a.state.lastFillAt)[0];
  if (undoFrame) {
    bind('undo', () =>
      api.scripting.executeScript({
        target: { tabId, frameIds: [undoFrame.frameId] },
        func: () => globalThis.__fakefillContent?.undo(),
      }),
    );
  }
}

void main();
