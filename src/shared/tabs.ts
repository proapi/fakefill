/** Talking to the content scripts of a tab (popup and background). */
import { api } from './api';
import type { ContentState, FakefillContent, FillScope } from './types';

export interface FrameState {
  frameId: number;
  state: ContentState;
}

export async function frameStates(tabId: number): Promise<FrameState[]> {
  const results = await api.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: () => globalThis.__fakefillContent?.state() ?? null,
  });
  return results.filter((r) => r.result).map((r) => ({ frameId: r.frameId ?? 0, state: r.result as ContentState }));
}

export const focusedFrame = (frames: FrameState[]): FrameState | undefined =>
  frames.filter((f) => f.state.hasFocus).sort((a, b) => b.state.focusAt - a.state.focusAt)[0];

export const undoFrame = (frames: FrameState[]): FrameState | undefined =>
  frames.filter((f) => f.state.canUndo).sort((a, b) => b.state.lastFillAt - a.state.lastFillAt)[0];

export const pageFrames = (frames: FrameState[]): number[] =>
  frames.filter((f) => f.state.hasFields || f.frameId === 0).map((f) => f.frameId);

export async function injectEngine(tabId: number, frameIds: number[]): Promise<void> {
  await api.scripting.executeScript({ target: { tabId, frameIds }, files: ['engine.js'] });
}

type Method = keyof FakefillContent;

/** Calls a content-script method in the given frames (null: all frames). Returns each frame's result. */
export async function callContent<M extends Method>(
  tabId: number,
  frameIds: number[] | null,
  method: M,
  args: Parameters<FakefillContent[M]>,
): Promise<unknown[]> {
  const results = await api.scripting.executeScript({
    target: frameIds ? { tabId, frameIds } : { tabId, allFrames: true },
    func: (m: string, a: unknown[]) => {
      const c = globalThis.__fakefillContent as unknown as Record<string, (...x: unknown[]) => unknown> | undefined;
      return c?.[m]?.(...a) ?? null;
    },
    args: [method, args as unknown[]],
  });
  return results.map((r) => r.result);
}

export async function fillInFrames(tabId: number, frameIds: number[], scope: FillScope): Promise<void> {
  if (!frameIds.length) return;
  await injectEngine(tabId, frameIds);
  await callContent(tabId, frameIds, 'fill', [scope]);
}

/** Fill the focused field (or its form) in whichever frame has it. Returns false when nothing is focused. */
export async function fillFocused(tabId: number, scope: 'single' | 'form'): Promise<boolean> {
  const focused = focusedFrame(await frameStates(tabId));
  if (!focused) return false;
  await fillInFrames(tabId, [focused.frameId], scope);
  return true;
}

export async function fillPage(tabId: number): Promise<void> {
  await fillInFrames(tabId, pageFrames(await frameStates(tabId)), 'page');
}

export async function activeTabId(): Promise<number | undefined> {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  return tab?.id;
}
