// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { isUsable, resolveField, widgetKind } from '../../src/engine/collect';

describe('widgetKind', () => {
  it('recognises ARIA widgets and skips native ones', () => {
    document.body.innerHTML = `
      <div id="outer" role="combobox"><input id="inner" role="combobox"></div>
      <div id="mui" role="combobox" aria-haspopup="listbox"><span id="mui-text">x</span></div>
      <div id="old-mui" role="button" aria-haspopup="listbox"></div>
      <div id="gf" role="listbox" aria-expanded="false"><div role="option">A</div></div>
      <div id="popup" role="listbox"><div role="option">A</div></div>
      <div id="rg" role="radiogroup"><div role="radio">A</div></div>
      <div id="native-rg" role="radiogroup"><input type="radio"></div>
      <span id="cb" role="checkbox"></span>
      <label id="wrapped" role="checkbox"><input type="checkbox"></label>
      <select id="sel" role="combobox"></select>
      <input id="mirror" aria-hidden="true" tabindex="-1">
      <div id="dis" role="combobox" aria-disabled="true"></div>`;
    const k = (id: string) => widgetKind(document.getElementById(id)!);
    expect(k('outer')).toBeNull();
    expect(k('inner')).toBe('combobox');
    expect(k('mui')).toBe('combobox');
    expect(k('old-mui')).toBe('combobox');
    expect(k('gf')).toBe('combobox');
    expect(k('popup')).toBeNull();
    expect(k('rg')).toBe('radiogroup');
    expect(k('native-rg')).toBeNull();
    expect(k('cb')).toBe('checkbox');
    expect(k('wrapped')).toBeNull();
    expect(k('sel')).toBeNull();
    expect(resolveField(document.getElementById('mui-text'))?.id).toBe('mui');
    expect(isUsable(document.getElementById('mirror')!)).toBe(false);
    expect(isUsable(document.getElementById('dis')!)).toBe(false);
  });
});
