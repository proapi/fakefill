/** The in-page "Manage field" dialog (shadow-DOM overlay). Saving goes through opts.onSave. */
import { generatorChoices } from '../shared/generators-list';
import {
  isValidRegex,
  newRuleId,
  urlMatches,
  type Action,
  type Locator,
  type OptionAction,
  type RulesUpdate,
  type SelectorType,
  type TextAction,
} from '../shared/rules';
import { setUiLanguage, t, type Text } from '../shared/i18n';
import type { ManageOptions } from '../shared/types';
import { OWN_UI_TAG, widgetKind } from './collect';
import { fieldInfo, findRule, newLocator, refOf } from './rules';
import { countMatches, matchesSelector } from './selectors';
import { isHTMLElement } from './realm';
import { comboboxOptions, enqueue } from './widgets';

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** A translated text for the HTML below. */
const T = (text: Text) => esc(t(text));

const STYLE = [
  ':host { all: initial; }',
  '.backdrop { position: fixed; inset: 0; background: rgba(0,0,0,.35); }',
  '.dialog { position: fixed; top: 8vh; left: 50%; transform: translateX(-50%); width: min(460px, calc(100vw - 32px));',
  '  max-height: 84vh; overflow: auto; box-sizing: border-box; background: #fff; color: #111; border-radius: 10px;',
  '  box-shadow: 0 10px 40px rgba(0,0,0,.3); padding: 16px 18px; font: 13px/1.45 -apple-system, BlinkMacSystemFont, system-ui, sans-serif; }',
  'h2 { margin: 0 0 2px; font-size: 15px; }',
  '.desc { margin: 0 0 10px; color: #6b7280; word-break: break-all; font-family: ui-monospace, Menlo, monospace; font-size: 12px; }',
  'label { display: block; margin: 8px 0; }',
  'label.block > input, label.block > select { display: block; width: 100%; margin-top: 3px; box-sizing: border-box; padding: 5px 6px; font: inherit; }',
  'fieldset { border: 1px solid #ddd; border-radius: 6px; margin: 10px 0; padding: 4px 10px; }',
  'legend { padding: 0 4px; color: #6b7280; }',
  '.row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }',
  '.row select, .row input[type=number] { padding: 4px 6px; font: inherit; }',
  '.buttons { display: flex; gap: 8px; margin-top: 14px; }',
  '.spacer { flex: 1; }',
  'button { padding: 6px 12px; border-radius: 6px; border: 0; background: #4f46e5; color: #fff; font: inherit; cursor: pointer; }',
  'button.secondary { background: transparent; color: inherit; border: 1px solid #ccc; }',
  '.note { color: #6b7280; font-size: 12px; }',
  '.error { color: #dc2626; }',
  '[hidden] { display: none !important; }',
  '@media (prefers-color-scheme: dark) {',
  '  .dialog { background: #1f2937; color: #f3f4f6; }',
  '  input, select { background: #111827; color: inherit; border: 1px solid #374151; border-radius: 4px; }',
  '  fieldset { border-color: #374151; } button { background: #818cf8; color: #111; } button.secondary { border-color: #4b5563; }',
  '}',
].join('\n');

function actionKey(a: Action | null): string {
  if (!a) return '';
  switch (a.kind) {
    case 'generator': return 'g:' + a.generator;
    case 'checked': return a.checked ? 'checked' : 'unchecked';
    case 'random': return '';
    default: return a.kind;
  }
}

/** Opens the dialog; a combobox is opened first to read its options. */
export async function manageField(target: Element, opts: ManageOptions): Promise<void> {
  if (widgetKind(target) !== 'combobox') return void openManageDialog(target, opts);
  await enqueue(async () => openManageDialog(target, opts, await comboboxOptions(target)));
}

export function openManageDialog(target: Element, opts: ManageOptions, listed?: string[]): HTMLElement {
  setUiLanguage(opts.uiLanguage);
  document.querySelector(OWN_UI_TAG)?.remove();
  const info = fieldInfo(target, opts.rules, opts.href, listed);
  const existing = findRule(target, opts.rules, opts.href);
  const existingLocator: Locator | null = existing && (existing.type === 'unnamed' || existing.type === 'option') ? existing.rule : null;
  const loc = existingLocator ?? newLocator(target, opts.href);
  const isOption = info.kind === 'option';

  let actionOptions: string;
  if (isOption) {
    actionOptions =
      '<option value="">' + T('Automatic (random)') + '</option><option value="ignore">' + T('Ignore field') + '</option>' +
      (info.checkbox
        ? '<option value="checked">' + T('Checked') + '</option><option value="unchecked">' + T('Unchecked') + '</option>'
        : '<option value="value">' + T('Specific option') + '</option>');
  } else {
    actionOptions =
      '<option value="">' + esc(t('Automatic ({auto})', { auto: info.auto })) + '</option><optgroup label="' + T('Generators') + '">' +
      generatorChoices().map((g) => '<option value="g:' + esc(g.id) + '">' + esc(g.label) + '</option>').join('') +
      '</optgroup><option value="static">' + T('Static text') + '</option><option value="ignore">' + T('Ignore field') + '</option>';
  }
  // The option an existing rule picks; a static text rule does the same for a widget.
  const a = existing?.action;
  const picked = a?.kind === 'value' ? a.value : isOption && a?.kind === 'static' ? a.text : null;
  if (picked && !info.options.some((o) => o.value === picked)) info.options.push({ value: picked, label: picked });
  const choices = info.options.map((o) => '<option value="' + esc(o.value) + '">' + esc(o.label) + '</option>').join('');

  const host = document.createElement(OWN_UI_TAG);
  host.style.cssText = 'all: initial; position: fixed; inset: 0; z-index: 2147483647;';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML =
    '<style>' + STYLE + '</style>' +
    '<div class="backdrop"></div>' +
    '<div class="dialog" role="dialog" aria-modal="true" aria-label="' + T('Manage field') + '">' +
    '<h2>' + T('Manage field') + '</h2>' +
    '<p class="desc">' + esc(info.description) + '</p>' +
    '<label class="block">' + T('Value') + ' <select id="action">' + actionOptions + '</select></label>' +
    '<label class="block" id="static-row">' + T('Text') + ' <input id="static" autocomplete="off"></label>' +
    '<label class="block" id="choice-row">' + T('Option') + ' <select id="choice">' + choices + '</select></label>' +
    '<fieldset id="target"><legend>' + T('Apply to') + '</legend>' +
    '<label><input type="radio" name="target" value="named"> ' + esc(t('Every field named “{name}” (any site)', { name: info.name ?? '' })) + '</label>' +
    '<label><input type="radio" name="target" value="unnamed"> ' + T('This field, on pages matching the URL below') + '</label>' +
    '</fieldset>' +
    '<div id="locator">' +
    '<label class="block">' + T('Page URL') + ' <input id="url" autocomplete="off"></label>' +
    '<label><input type="checkbox" id="regex"> ' + T('URL is a regular expression (matched against the full URL)') + '</label>' +
    '<p class="note" id="url-result"></p>' +
    '<label class="block">' + T('Selector') + ' <input id="selector" autocomplete="off" spellcheck="false"></label>' +
    '<div class="row"><select id="stype"><option value="css">CSS</option><option value="xpath">XPath</option></select>' +
    '<button type="button" class="secondary" id="validate">' + T('Validate') + '</button>' +
    '<label class="row">' + T('Priority') + ' <input type="number" id="priority" step="1" style="width:5em"></label></div>' +
    '<p class="note" id="validate-result"></p>' +
    '</div>' +
    '<p class="error" id="error" hidden></p>' +
    '<div class="buttons"><button type="button" class="secondary" id="remove">' + T('Remove rule') + '</button><span class="spacer"></span>' +
    '<button type="button" class="secondary" id="cancel">' + T('Cancel') + '</button><button type="button" id="save">' + T('Save') + '</button></div>' +
    '</div>';

  const $ = <T extends HTMLElement>(id: string) => root.getElementById(id) as T;
  const actionSel = $<HTMLSelectElement>('action');
  const staticInput = $<HTMLInputElement>('static');
  const choiceSel = $<HTMLSelectElement>('choice');
  const url = $<HTMLInputElement>('url');
  const regex = $<HTMLInputElement>('regex');
  const selector = $<HTMLInputElement>('selector');
  const stype = $<HTMLSelectElement>('stype');
  const priority = $<HTMLInputElement>('priority');
  const error = $<HTMLElement>('error');
  const targetRadios = Array.from(root.querySelectorAll<HTMLInputElement>('input[name=target]'));
  const targetValue = () => targetRadios.find((r) => r.checked)?.value ?? 'unnamed';

  actionSel.value = actionKey(existing?.type === 'generator-name' ? null : existing?.action ?? null);
  if (existing?.action.kind === 'static') staticInput.value = existing.action.text;
  if (picked !== null) {
    actionSel.value = 'value';
    choiceSel.value = picked;
  }
  const initialTarget = existing?.type === 'unnamed' || !info.name ? 'unnamed' : 'named';
  targetRadios.forEach((r) => (r.checked = r.value === initialTarget));
  url.value = loc.url;
  regex.checked = loc.urlRegex;
  selector.value = loc.selector;
  stype.value = loc.selectorType;
  priority.value = String(loc.priority ?? 0);
  $('remove').hidden = !existing || existing.type === 'generator-name';

  const checkUrl = () => {
    const r = $('url-result');
    if (regex.checked && !isValidRegex(url.value)) r.textContent = t('Invalid regular expression.');
    else r.textContent = urlMatches({ url: url.value.trim(), urlRegex: regex.checked }, opts.href) ? t('Matches this page.') : t('Does not match this page.');
  };
  const validate = () => {
    const n = countMatches(selector.value.trim(), stype.value as SelectorType, target.ownerDocument);
    const r = $('validate-result');
    if (n < 0) r.textContent = t('Invalid selector.');
    else {
      const self = matchesSelector(target, selector.value.trim(), stype.value as SelectorType);
      r.textContent =
        n === 1 ? t(self ? 'Matches 1 element, including this field.' : 'Matches 1 element, but not this field.')
        : t(self ? 'Matches {n} elements, including this field.' : 'Matches {n} elements, but not this field.', { n });
    }
  };
  const sync = () => {
    const a = actionSel.value;
    $('static-row').hidden = a !== 'static';
    $('choice-row').hidden = a !== 'value';
    $('target').hidden = isOption || !info.name || a === '';
    $('locator').hidden = a === '' || (!isOption && targetValue() === 'named' && !!info.name);
    checkUrl();
  };
  actionSel.addEventListener('change', sync);
  targetRadios.forEach((r) => r.addEventListener('change', sync));
  url.addEventListener('input', checkUrl);
  regex.addEventListener('change', checkUrl);
  $('validate').addEventListener('click', validate);
  sync();

  const readAction = (): Action | null => {
    const a = actionSel.value;
    if (!a) return null;
    if (a.startsWith('g:')) return { kind: 'generator', generator: a.slice(2) };
    if (a === 'static') return { kind: 'static', text: staticInput.value };
    if (a === 'ignore') return { kind: 'ignore' };
    if (a === 'value') return { kind: 'value', value: choiceSel.value };
    return { kind: 'checked', checked: a === 'checked' };
  };

  const close = () => {
    host.remove();
    if (isHTMLElement(target)) target.focus({ preventScroll: true });
  };
  const save = async (update: RulesUpdate) => {
    try {
      await opts.onSave(update);
      close();
    } catch (err) {
      error.textContent = String(err);
      error.hidden = false;
    }
  };

  $('save').addEventListener('click', () => {
    const action = readAction();
    const remove = existing ? refOf(existing) : undefined;
    if (!action) return void save({ remove });
    const useLocator = isOption || targetValue() === 'unnamed' || !info.name;
    if (useLocator) {
      const sel = selector.value.trim();
      const problem =
        countMatches(sel, stype.value as SelectorType, target.ownerDocument) < 0 ? t('The selector is invalid.')
        : regex.checked && !isValidRegex(url.value) ? t('The URL regular expression is invalid.')
        : !url.value.trim() ? t('Enter a page URL.')
        : '';
      if (problem) {
        error.textContent = problem;
        error.hidden = false;
        return;
      }
      const l: Locator = {
        id: existingLocator?.id ?? newRuleId(),
        url: url.value.trim(),
        urlRegex: regex.checked,
        selector: sel,
        selectorType: stype.value as SelectorType,
        priority: Math.round(Number(priority.value)) || 0,
      };
      return void save(
        isOption
          ? { remove, add: { type: 'option', rule: { ...l, action: action as OptionAction } } }
          : { remove, add: { type: 'unnamed', rule: { ...l, action: action as TextAction } } },
      );
    }
    const name = existing?.type === 'named' ? existing.rule.name : info.name!;
    void save({ remove, add: { type: 'named', rule: { name, action: action as TextAction } } });
  });
  $('remove').addEventListener('click', () => void save({ remove: existing ? refOf(existing) : undefined }));
  $('cancel').addEventListener('click', close);
  root.querySelector('.backdrop')!.addEventListener('click', close);
  host.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') close();
  });

  document.documentElement.appendChild(host);
  actionSel.focus();
  return host;
}
