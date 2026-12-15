import { describe, expect, it } from 'vitest';
import { applyUpdate, describeAction, emptyRules, pageKey, urlMatches, type FieldRules, type Locator } from '../../src/shared/rules';
import { findRule, generatorByName, preferredName, ruleUpdateFor } from '../../src/engine/rules';
import { countMatches, looksGenerated, matchesSelector, uniqueSelector } from '../../src/engine/selectors';

const HREF = location.href;
const KEY = pageKey(HREF);
const $ = <T extends Element = HTMLInputElement>(sel: string) => document.querySelector(sel) as unknown as T;
const loc = (selector: string, priority = 0, extra: Partial<Locator> = {}): Locator => ({
  id: Math.random().toString(36).slice(2), url: KEY, urlRegex: false, selector, selectorType: 'css', priority, ...extra,
});
const rules = (r: Partial<FieldRules>): FieldRules => ({ ...emptyRules(), ...r });

describe('shared rules', () => {
  it('keys pages by origin + path', () => {
    expect(pageKey('https://shop.example/signup?step=2#top')).toBe('https://shop.example/signup');
    expect(pageKey('about:blank')).toBe('about:blank');
  });

  it('matches URLs exactly or by RegEx', () => {
    const href = 'https://shop.example/signup?step=2';
    expect(urlMatches({ url: 'https://shop.example/signup', urlRegex: false }, href)).toBe(true);
    expect(urlMatches({ url: href, urlRegex: false }, href)).toBe(true);
    expect(urlMatches({ url: 'https://shop.example/login', urlRegex: false }, href)).toBe(false);
    expect(urlMatches({ url: '^https://[^/]*\\.example/', urlRegex: true }, href)).toBe(true);
    expect(urlMatches({ url: '(', urlRegex: true }, href)).toBe(false);
  });

  it('adds, replaces and removes rules', () => {
    let r = applyUpdate(emptyRules(), { add: { type: 'named', rule: { name: 'Email', action: { kind: 'ignore' } } } });
    expect(Object.keys(r.named)).toEqual(['email']);
    r = applyUpdate(r, { add: { type: 'named', rule: { name: 'EMAIL', action: { kind: 'static', text: 'x' } } } });
    expect(Object.keys(r.named)).toEqual(['email']);
    expect(r.named.email.action).toEqual({ kind: 'static', text: 'x' });
    r = applyUpdate(r, { remove: { type: 'named', name: 'email' } });
    expect(r.named).toEqual({});

    const a = { ...loc('#a'), action: { kind: 'ignore' as const } };
    r = applyUpdate(r, { add: { type: 'unnamed', rule: a } });
    r = applyUpdate(r, { add: { type: 'unnamed', rule: { ...a, id: 'other', action: { kind: 'static', text: 'y' } } } });
    expect(r.unnamed).toHaveLength(1); // same URL + selector replaces
    r = applyUpdate(r, { remove: { type: 'unnamed', id: 'other' } });
    expect(r.unnamed).toHaveLength(0);
  });

  it('describes actions', () => {
    expect(describeAction({ kind: 'generator', generator: 'email' })).toBe('Email');
    expect(describeAction(null)).toBe('Automatic');
    expect(describeAction({ kind: 'checked', checked: false })).toBe('Unchecked');
  });
});

describe('selectors', () => {
  it('spots generated ids', () => {
    for (const id of [':r1:', 'mui-12345', 'ember431', 'a1b2c3d4-e5f6-7890']) expect(looksGenerated(id), id).toBe(true);
    for (const id of ['email', 'first_name', 'field-2']) expect(looksGenerated(id), id).toBe(false);
  });

  it('builds selectors that match exactly one element', () => {
    document.body.innerHTML = `
      <form><div><input name="q"><input name="q"></div><div><input><input></div></form>
      <form id="second"><input name="q"><textarea></textarea><select name="s"></select></form>
      <div><span><input id=":r5:"></span></div>
      <div id="host"></div>`;
    const root = $<HTMLElement>('#host').attachShadow({ mode: 'open' });
    root.innerHTML = '<form><input name="q"><input name="q"></form>';
    const fields = [...Array.from(document.querySelectorAll('input, textarea, select')), ...Array.from(root.querySelectorAll('input'))];
    for (const el of fields) {
      const sel = uniqueSelector(el);
      expect(countMatches(sel, 'css'), sel).toBe(1);
      expect(matchesSelector(el, sel, 'css'), sel).toBe(true);
    }
    expect(uniqueSelector(root.querySelectorAll('input')[1])).toContain(' >> ');
    expect(uniqueSelector($('#second textarea'))).toBe('textarea'); // shortest unique
    expect(uniqueSelector($('#second input'))).toBe('#second > input[name="q"]');
    expect(uniqueSelector($('input[id=":r5:"]'))).not.toContain(':r5:');
  });

  it('matches XPath and reports invalid selectors', () => {
    document.body.innerHTML = '<input name="email"><input name="other">';
    expect(matchesSelector($('input[name=email]'), '//input[@name="email"]', 'xpath')).toBe(true);
    expect(matchesSelector($('input[name=other]'), '//input[@name="email"]', 'xpath')).toBe(false);
    expect(countMatches('//input', 'xpath')).toBe(2);
    expect(countMatches('input[', 'css')).toBe(-1);
    expect(matchesSelector($('input'), 'input[', 'css')).toBe(false);
  });
});

describe('findRule', () => {
  it('orders unnamed (by priority, newest first on ties) before named before generator names', () => {
    document.body.innerHTML = '<input id="city" name="town">';
    const el = $('#city');
    const r = rules({
      named: { town: { name: 'town', action: { kind: 'static', text: 'named' } } },
      unnamed: [
        { ...loc('#city', 0), action: { kind: 'static', text: 'old' } },
        { ...loc('#city', 0), action: { kind: 'static', text: 'new' } },
        { ...loc('#city', -1), action: { kind: 'static', text: 'low' } },
      ],
    });
    expect(findRule(el, r, HREF)?.action).toEqual({ kind: 'static', text: 'new' });
    r.unnamed[2].priority = 5;
    expect(findRule(el, r, HREF)?.action).toEqual({ kind: 'static', text: 'low' });
    r.unnamed = r.unnamed.map((u) => ({ ...u, url: 'https://elsewhere.example/' }));
    expect(findRule(el, r, HREF)).toMatchObject({ type: 'named' });
    expect(findRule(el, emptyRules(), HREF)).toMatchObject({ type: 'generator-name', action: { generator: 'city' } });
  });

  it('matches named rules by name or id, case-insensitively', () => {
    document.body.innerHTML = '<input id="Promo">';
    expect(findRule($('#Promo'), rules({ named: { promo: { name: 'promo', action: { kind: 'ignore' } } } }), HREF)?.type).toBe('named');
  });

  it('maps field names to generators', () => {
    expect(generatorByName('first_name')).toBe('firstName');
    expect(generatorByName('EMAIL')).toBe('email');
    expect(generatorByName('foo')).toBeNull();
  });

  it('applies an option rule to the whole radio group', () => {
    document.body.innerHTML = '<input type="radio" name="p" value="a" id="a"><input type="radio" name="p" value="b" id="b">';
    const r = rules({ option: [{ ...loc('#b'), action: { kind: 'value', value: 'b' } }] });
    expect(findRule($('#a'), r, HREF)?.type).toBe('option');
  });
});

describe('ruleUpdateFor', () => {
  it('prefers a named rule', () => {
    document.body.innerHTML = '<input name="promo_code">';
    expect(ruleUpdateFor($('input'), { kind: 'generator', generator: 'words' }, emptyRules(), HREF)).toEqual({
      remove: undefined,
      add: { type: 'named', rule: { name: 'promo_code', action: { kind: 'generator', generator: 'words' } } },
    });
  });

  it('keeps the existing rule kind and name', () => {
    document.body.innerHTML = '<input id="Promo" name="promo">';
    const named = rules({ named: { promo: { name: 'Promo', action: { kind: 'ignore' } } } });
    const u = ruleUpdateFor($('input'), { kind: 'static', text: 'X' }, named, HREF);
    expect(u.remove).toEqual({ type: 'named', name: 'Promo' });
    expect(u.add).toEqual({ type: 'named', rule: { name: 'Promo', action: { kind: 'static', text: 'X' } } });

    const l = loc('#Promo', 3);
    const unnamed = rules({ unnamed: [{ ...l, action: { kind: 'ignore' } }] });
    const u2 = ruleUpdateFor($('input'), { kind: 'static', text: 'Y' }, unnamed, HREF);
    expect(u2.add).toEqual({ type: 'unnamed', rule: { ...l, action: { kind: 'static', text: 'Y' } } });
  });

  it('uses URL + selector for fields without a usable name', () => {
    document.body.innerHTML = '<form><input id=":r9:"></form>';
    expect(preferredName($('input'))).toBeNull();
    const u = ruleUpdateFor($('input'), { kind: 'ignore' }, emptyRules(), HREF);
    expect(u.add?.type).toBe('unnamed');
    const rule = u.add!.rule as Locator;
    expect(rule.url).toBe(KEY);
    expect(countMatches(rule.selector, 'css')).toBe(1);
  });

  it('creates option rules for option fields, and only removes for null', () => {
    document.body.innerHTML = '<select name="s"><option>a</option></select>';
    expect(ruleUpdateFor($('select'), { kind: 'value', value: 'a' }, emptyRules(), HREF).add?.type).toBe('option');
    expect(ruleUpdateFor($('select'), null, emptyRules(), HREF)).toEqual({ remove: undefined });
    expect(ruleUpdateFor($('select'), { kind: 'generator', generator: 'email' }, emptyRules(), HREF)).toEqual({});
  });
});
