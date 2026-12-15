import { beforeEach, describe, expect, it } from 'vitest';
import { fieldsForScope } from '../../src/engine/collect';
import { fillElements } from '../../src/engine/filler';
import { fakerFor } from '../../src/engine/generators';
import { FillSession } from '../../src/engine/session';
import { UndoStack } from '../../src/engine/undo';
import type { FillScope } from '../../src/shared/types';
import type { FieldRules } from '../../src/shared/rules';

const $ = <T extends Element = HTMLInputElement>(sel: string) => document.querySelector(sel) as unknown as T;

function fill(scope: FillScope, target: Element | null, opts = { ignoreAutocompleteOff: false }, rules?: FieldRules) {
  const session = new FillSession(scope === 'selection' ? 'multiple-fields' : scope, fakerFor('en'));
  const filled = fillElements(fieldsForScope(scope, target, opts), session, { scope, rules, href: location.href });
  return { filled, session };
}

const rules = (r: Partial<FieldRules>): FieldRules => ({ named: {}, unnamed: [], option: [], ...r });
const loc = (selector: string, priority = 0) => ({
  id: Math.random().toString(36).slice(2), url: location.origin + location.pathname, urlRegex: false, selector, selectorType: 'css' as const, priority,
});

beforeEach(() => {
  document.body.innerHTML = `
    <form id="f1">
      <label>Email <input type="email" name="email" id="email"></label>
      <label>Password <input type="password" id="p1"></label>
      <label>Repeat password <input type="password" id="p2"></label>
      <label>Short <input id="short" maxlength="4"></label>
      <label>Code <input id="code" pattern="[A-Z]{3}-[0-9]{2}"></label>
      <label>Readonly <input id="ro" value="keep" readonly></label>
      <label>Disabled <input id="dis" value="keep" disabled></label>
      <input id="hiddencss" style="display:none">
      <select id="sel"><option value="">Choose…</option><option value="a">A</option><option value="b">B</option></select>
      <label><input type="radio" name="plan" value="1" checked>1</label>
      <label><input type="radio" name="plan" value="2">2</label>
      <label><input type="checkbox" id="terms" required> Terms</label>
      <label>Qty <input type="number" id="qty" min="2" max="4" step="2"></label>
    </form>
    <input id="outside" form="f1" name="city">
    <form id="f2"><input id="other" name="nickname"></form>
  `;
});

describe('fill', () => {
  it('fills a form, including form="id" fields, and leaves other forms alone', () => {
    fill('form', $('#email'));
    expect($('#email').value).toMatch(/@example\./);
    expect($('#outside').value).not.toBe('');
    expect($('#other').value).toBe('');
  });

  it('skips readonly, disabled and hidden fields', () => {
    fill('form', $('#email'));
    expect($('#ro').value).toBe('keep');
    expect($('#dis').value).toBe('keep');
    expect($('#hiddencss').value).toBe('');
  });

  it('keeps password and confirmation equal', () => {
    fill('form', $('#email'));
    expect($('#p1').value).not.toBe('');
    expect($('#p1').value).toBe($('#p2').value);
  });

  it('respects maxlength, pattern and number step', () => {
    fill('form', $('#email'));
    expect($('#short').value.length).toBeLessThanOrEqual(4);
    expect($('#code').value).toMatch(/^[A-Z]{3}-[0-9]{2}$/);
    expect(['2', '4']).toContain($('#qty').value);
  });

  it('fills selects, radios and required checkboxes', () => {
    fill('form', $('#email'));
    expect(['a', 'b']).toContain($<HTMLSelectElement>('#sel').value);
    expect(document.querySelectorAll('input[name=plan]:checked')).toHaveLength(1);
    expect($('#terms').checked).toBe(true);
  });

  it('fires input and change events', () => {
    const events: string[] = [];
    const el = $('#email');
    for (const t of ['focus', 'input', 'change', 'blur']) el.addEventListener(t, () => events.push(t));
    fill('single', el);
    expect(events).toEqual(['focus', 'input', 'change', 'blur']);
  });

  it('bypasses an instance-level value setter (React value tracker)', () => {
    const el = $('#email');
    let tracked = '';
    const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!;
    Object.defineProperty(el, 'value', {
      configurable: true,
      get() { return proto.get!.call(this); },
      set(v) { tracked = v; proto.set!.call(this, v); },
    });
    let seen = '';
    el.addEventListener('input', () => (seen = el.value));
    fill('single', el);
    expect(tracked).toBe('');
    expect(seen).toMatch(/@/);
  });

  it('fills the single field only, falling back to it when there is no form', () => {
    fill('single', $('#email'));
    expect($('#p1').value).toBe('');
    document.body.insertAdjacentHTML('beforeend', '<input id="loose" name="company">');
    fill('form', $('#loose'));
    expect($('#loose').value).not.toBe('');
  });

  it('skips autocomplete=off fields when asked', () => {
    document.body.innerHTML = '<form><input id="a" name="city"><input id="b" name="city2" autocomplete="off"></form>';
    fill('form', $('#a'), { ignoreAutocompleteOff: true });
    expect($('#a').value).not.toBe('');
    expect($('#b').value).toBe('');
  });

  it('fills fields inside open shadow roots on a page fill', () => {
    document.body.innerHTML = '<div id="host"></div>';
    const root = $<HTMLElement>('#host').attachShadow({ mode: 'open' });
    root.innerHTML = '<label>City <input id="inner"></label>';
    fill('page', null);
    expect((root.getElementById('inner') as HTMLInputElement).value).not.toBe('');
  });

  it('fills contenteditable', () => {
    document.body.innerHTML = '<div contenteditable="true" id="ed" aria-label="Notes"></div>';
    fill('page', null);
    expect($<HTMLElement>('#ed').textContent).not.toBe('');
  });
});

describe('fill with rules', () => {
  it('applies a named static-text rule, truncated to maxlength', () => {
    fill('form', $('#email'), undefined, rules({
      named: { short: { name: 'short', action: { kind: 'static', text: 'ACME Corp' } }, city: { name: 'city', action: { kind: 'static', text: 'Gdańsk' } } },
    }));
    expect($('#short').value).toBe('ACME');
    expect($('#outside').value).toBe('Gdańsk');
  });

  it('skips ignored fields in form fills but fills them on an explicit single fill', () => {
    const r = rules({ named: { email: { name: 'email', action: { kind: 'ignore' } } } });
    fill('form', $('#p1'), undefined, r);
    expect($('#email').value).toBe('');
    expect($('#p1').value).not.toBe('');
    fill('single', $('#email'), undefined, r);
    expect($('#email').value).not.toBe('');
  });

  it('applies option rules to selects, checkboxes and radio groups', () => {
    fill('form', $('#email'), undefined, rules({
      option: [
        { ...loc('#sel'), action: { kind: 'value', value: 'b' } },
        { ...loc('#terms'), action: { kind: 'checked', checked: false } },
        { ...loc('input[name=plan][value="2"]'), action: { kind: 'value', value: '2' } },
      ],
    }));
    expect($<HTMLSelectElement>('#sel').value).toBe('b');
    expect($('#terms').checked).toBe(false);
    expect($('input[name=plan][value="2"]').checked).toBe(true);
  });

  it('lets unnamed rules win over named rules, and higher priority win', () => {
    fill('form', $('#email'), undefined, rules({
      named: { city: { name: 'city', action: { kind: 'static', text: 'named' } } },
      unnamed: [
        { ...loc('#outside', 1), action: { kind: 'static', text: 'high' } },
        { ...loc('#outside', 0), action: { kind: 'static', text: 'low' } },
      ],
    }));
    expect($('#outside').value).toBe('high');
  });

  it('does not let an implicit generator-name rule override the input type', () => {
    document.body.innerHTML = '<form><input type="email" name="username" id="u"><input name="email" id="e"></form>';
    fill('form', $('#u'));
    expect($('#u').value).toMatch(/@/);
    expect($('#e').value).toMatch(/@/);
  });

  it('fills only the fields inside the text selection', () => {
    document.body.innerHTML = '<p id="a">A <input id="x" name="city"> <input id="y" name="company"></p><p>B <input id="z" name="zip"></p>';
    const range = document.createRange();
    range.setStartBefore($('#x'));
    range.setEndAfter($('#y'));
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(range);
    expect(fill('selection', null).filled).toBe(2);
    expect($('#z').value).toBe('');
  });
});

describe('undo', () => {
  it('restores the values from before the fill', () => {
    $('#email').value = 'mine@example.com';
    const stack = new UndoStack();
    const { session } = fill('form', $('#email'));
    stack.push(session.entries);
    expect($('#email').value).not.toBe('mine@example.com');
    stack.undo();
    expect($('#email').value).toBe('mine@example.com');
    expect($('#p1').value).toBe('');
    expect($<HTMLSelectElement>('#sel').value).toBe('');
    expect($('input[name=plan][value="1"]').checked).toBe(true);
    expect($('#terms').checked).toBe(false);
    expect(stack.canUndo).toBe(false);
  });

  it('clears a radio group that had nothing selected', () => {
    document.body.innerHTML = '<form><input type="radio" name="r" id="r1"><input type="radio" name="r" id="r2"></form>';
    const stack = new UndoStack();
    stack.push(fill('page', null).session.entries);
    expect(document.querySelectorAll('input:checked')).toHaveLength(1);
    stack.undo();
    expect(document.querySelectorAll('input:checked')).toHaveLength(0);
  });

  it('can restore a single field', () => {
    const stack = new UndoStack();
    stack.push(fill('form', $('#email')).session.entries);
    stack.undo($('#email'));
    expect($('#email').value).toBe('');
    expect($('#p1').value).not.toBe('');
  });
});
