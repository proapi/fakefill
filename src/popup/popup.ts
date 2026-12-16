import { api } from '../shared/api';
import { generatorChoices, setCustomGenerators } from '../shared/generators-list';
import { setUiLanguage, t, translatePage } from '../shared/i18n';
import { loadData } from '../shared/storage';
import { describeAction, type Action } from '../shared/rules';
import { callContent, fillInFrames, focusedFrame, frameStates, injectEngine, pageFrames, undoFrame, type FrameState } from '../shared/tabs';
import type { FieldInfo } from '../shared/types';

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function showMessage(text: string): void {
  const p = byId('message');
  p.textContent = text;
  p.hidden = false;
}

async function act(action: () => Promise<unknown>): Promise<void> {
  try {
    await action();
    window.close();
  } catch (err) {
    showMessage(String(err));
  }
}

function bind(id: string, action: () => Promise<unknown>): void {
  const button = byId<HTMLButtonElement>(id);
  button.hidden = false;
  button.addEventListener('click', () => void act(action));
}

function ruleText(info: FieldInfo): string {
  switch (info.ruleType) {
    case 'named': return t('Rule for fields named “{name}”: {action}', { name: info.ruleName, action: describeAction(info.action) });
    case 'unnamed': return t('Rule for this field on this page: {action}', { action: describeAction(info.action) });
    case 'option': return t('Rule: {action}', { action: describeAction(info.action) });
    case 'generator-name': return t('Matched by name: {action}', { action: describeAction(info.action) });
    default: return t('Automatic: {auto}', { auto: info.auto });
  }
}

/** The generator picker for the focused text field: saves a rule and fills the field. */
function showPicker(tabId: number, frame: FrameState, info: FieldInfo): void {
  byId('field').hidden = false;
  byId('field-rule').textContent = ruleText(info);
  if (info.kind !== 'text') return;
  const picker = byId<HTMLSelectElement>('picker');
  const staticRow = byId('static-row');
  const staticText = byId<HTMLInputElement>('static-text');
  picker.hidden = false;
  picker.append(new Option(t('Automatic ({auto})', { auto: info.auto }), ''));
  const group = document.createElement('optgroup');
  group.label = t('Generators');
  for (const g of generatorChoices()) group.append(new Option(g.label, 'g:' + g.id));
  picker.append(group, new Option(t('Static text…'), 'static'), new Option(t('Ignore field'), 'ignore'));
  const a = info.ruleType === 'generator-name' ? null : info.action;
  picker.value = !a ? '' : a.kind === 'generator' ? 'g:' + a.generator : a.kind;
  if (a?.kind === 'static') {
    staticText.value = a.text;
    staticRow.hidden = false;
  }
  const apply = (action: Action | null) => act(() => callContent(tabId, [frame.frameId], 'applyAction', [action]));
  picker.addEventListener('change', () => {
    const v = picker.value;
    staticRow.hidden = v !== 'static';
    if (v === 'static') return staticText.focus();
    void apply(!v ? null : v === 'ignore' ? { kind: 'ignore' } : { kind: 'generator', generator: v.slice(2) });
  });
  const saveStatic = () => void apply({ kind: 'static', text: staticText.value });
  byId('static-save').addEventListener('click', saveStatic);
  staticText.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') saveStatic();
  });
}

async function main(): Promise<void> {
  byId('options').addEventListener('click', (e) => {
    e.preventDefault();
    void api.runtime.openOptionsPage();
    window.close();
  });

  const data = await loadData();
  setUiLanguage(data.settings.uiLanguage);
  translatePage();
  setCustomGenerators(data.generators.custom);
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  const tabId = tab?.id;
  if (tabId == null) return showMessage(t('No active tab.'));

  let frames: FrameState[];
  try {
    frames = await frameStates(tabId);
  } catch {
    return showMessage(t('Fakefill can’t access this page. Allow it in Safari → Settings → Extensions, or open a regular web page.'));
  }
  if (!frames.length) {
    return showMessage(t('Fakefill is not running on this page yet. Reload the page, or allow Fakefill on this website.'));
  }

  const focused = focusedFrame(frames);
  if (focused) {
    bind('fill-input', () => fillInFrames(tabId, [focused.frameId], 'single'));
    if (focused.state.inForm) bind('fill-form', () => fillInFrames(tabId, [focused.frameId], 'form'));
  }
  bind('fill-page', () => fillInFrames(tabId, pageFrames(frames), 'page'));
  const undo = undoFrame(frames);
  if (undo) bind('undo', () => callContent(tabId, [undo.frameId], 'undo', []));

  if (focused) {
    await injectEngine(tabId, [focused.frameId]);
    const [info] = (await callContent(tabId, [focused.frameId], 'fieldInfo', [])) as (FieldInfo | null)[];
    if (info) {
      showPicker(tabId, focused, info);
      bind('manage', () => callContent(tabId, [focused.frameId], 'manageFocused', []));
    }
  }
}

void main().catch((err) => showMessage(String(err)));
