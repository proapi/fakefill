import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const ENGINE = fileURLToPath(new URL('../../dist/engine.js', import.meta.url));

async function open(page: Page, name: string) {
  await page.goto('/' + name + '.html');
  await page.waitForSelector('#state');
  await page.addScriptTag({ path: ENGINE });
}

async function fill(page: Page, scope: 'single' | 'form' | 'page', target: string | null, ctx: Record<string, unknown> = {}) {
  return page.evaluate(async ([scope, target, ctx]) => {
    const e = (window as any).__fakefill;
    const filled = e.fill(scope, target ? document.querySelector(target as string) : null, ctx).filled as number;
    await e.idle();
    return filled;
  }, [scope, target, ctx] as const);
}

const state = async (page: Page) => JSON.parse((await page.locator('#state').textContent())!);

test('React Select and MUI widgets', async ({ page }) => {
  await open(page, 'widgets-react');
  await fill(page, 'form', '#city');
  const s = await state(page);
  expect(s.country).toMatch(/^(pl|de|fr|es)$/);
  expect(s.tags.length).toBeGreaterThanOrEqual(1);
  expect([10, 20, 30]).toContain(s.age);
  expect(['Alien', 'Heat', 'Up', 'Jaws', 'Fargo']).toContain(s.movie);
  expect(s.city).not.toBe('');
  // Every popup is closed again.
  await expect(page.locator('[role=listbox]')).toHaveCount(0);
  // The hidden mirror input of MUI's select is left alone.
  expect(await page.locator('input[name=age]').inputValue()).toBe(String(s.age));
});

test('Vuetify select and autocomplete', async ({ page }) => {
  await open(page, 'widgets-vue');
  await fill(page, 'form', '#vname');
  const s = await state(page);
  expect(['Apple', 'Banana', 'Cherry']).toContain(s.fruit);
  expect(['Red', 'Green', 'Blue']).toContain(s.color);
  expect(s.name).not.toBe('');
});

test('ARIA radio, checkbox, listbox and overlay combobox (Google Forms / Angular Material style)', async ({ page }) => {
  await open(page, 'aria');
  await fill(page, 'page', null);
  const s = await state(page);
  expect(s.size).toMatch(/^[SML]$/);
  expect(s.terms).toBe(true);
  expect(typeof s.news).toBe('boolean');
  expect(s.transport).toMatch(/^(car|bike|train)$/);
  expect(s.colour).toMatch(/^(Red|Green|Blue)$/);
  await expect(page.locator('#gf-drop')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#mat-panel')).toHaveCount(0);
});

test('a single widget fill, and a static-text rule picks that option', async ({ page }) => {
  await open(page, 'widgets-react');
  const rules = { named: { country: { name: 'country', action: { kind: 'static', text: 'Germany' } } }, unnamed: [], option: [] };
  await fill(page, 'single', '#country', { rules });
  expect((await state(page)).country).toBe('de');
  await fill(page, 'single', '#age');
  expect([10, 20, 30]).toContain((await state(page)).age);
});

test('a free-text combobox without a list gets typed text', async ({ page }) => {
  await open(page, 'aria');
  await page.evaluate(() => {
    const i = document.createElement('input');
    i.id = 'search';
    i.name = 'city';
    i.setAttribute('role', 'combobox');
    i.setAttribute('aria-autocomplete', 'list');
    document.getElementById('af')!.append(i);
  });
  await fill(page, 'single', '#search');
  expect(await page.locator('#search').inputValue()).not.toBe('');
});

async function undo(page: Page, target?: string) {
  await page.evaluate(async (target) => {
    const e = (window as any).__fakefill;
    e.undo(target ? document.querySelector(target) : undefined);
    await e.idle();
  }, target);
}

const between = (n: number, min: number, max: number) => expect(n >= min && n <= max, String(n)).toBe(true);

test('multi-selects get 1-3 options, replaced by the next fill', async ({ page }) => {
  for (const [name, start, keys] of [['widgets-react', '#city', ['tags', 'sizes', 'genres']], ['widgets-vue', '#vname', ['days']]] as const) {
    await open(page, name);
    for (let i = 0; i < 4; i++) {
      await fill(page, 'form', start);
      const s = await state(page);
      for (const k of keys) {
        between(s[k].length, 1, 3);
        expect(new Set(s[k]).size, k).toBe(s[k].length);
      }
    }
    await expect(page.locator('[role=listbox]:visible')).toHaveCount(0);
  }
});

test('undo restores React Select and MUI widgets', async ({ page }) => {
  await open(page, 'widgets-react');
  const empty = await state(page);
  await fill(page, 'form', '#city');
  const first = await state(page);
  await fill(page, 'form', '#city');
  await undo(page);
  const sorted = (s: any) => ({ ...s, tags: s.tags.sort(), sizes: s.sizes.sort(), genres: s.genres.sort() });
  expect(sorted(await state(page))).toEqual(sorted(first));
  await undo(page);
  // The country select isn't clearable, so there is no way back to "nothing".
  expect(await state(page)).toEqual({ ...empty, country: first.country });
  await expect(page.locator('[role=listbox]')).toHaveCount(0);
});

test('undo restores Vuetify widgets', async ({ page }) => {
  await open(page, 'widgets-vue');
  await fill(page, 'form', '#vname');
  const first = await state(page);
  await fill(page, 'form', '#vname');
  await undo(page);
  const sorted = (s: any) => ({ ...s, days: s.days.sort() });
  expect(sorted(await state(page))).toEqual(sorted(first));
  await undo(page);
  const s = await state(page);
  // Like the country select, this one isn't clearable.
  expect(s.fruit).toBe(first.fruit);
  expect({ days: s.days, drink: s.drink, name: s.name, color: s.color ?? null }).toEqual({ days: [], drink: null, name: '', color: null });
});

test('undo restores ARIA widgets, and a single field', async ({ page }) => {
  await open(page, 'aria');
  await page.locator('[role=radio][data-value=M]').click();
  await page.locator('#gf-news').click();
  await fill(page, 'page', null);
  await undo(page, '#gf-size');
  expect((await state(page)).size).toBe('M');
  expect((await state(page)).transport).not.toBe('');
  await undo(page);
  const s = await state(page);
  expect([s.size, s.news, s.terms, s.transport]).toEqual(['M', true, false, '']);
});

test('option rules: a specific option, ignore, checked', async ({ page }) => {
  await open(page, 'widgets-react');
  const rule = (selector: string, action: unknown) => ({ id: selector, url: page.url(), urlRegex: false, selector, selectorType: 'css', priority: 0, action });
  const rules = { named: {}, unnamed: [], option: [
    rule('#country', { kind: 'value', value: 'Spain' }), rule('#tags', { kind: 'value', value: 'France' }), rule('#sizes', { kind: 'value', value: 'XL' }), rule('#movie', { kind: 'ignore' }),
  ] };
  for (let i = 0; i < 2; i++) {
    await fill(page, 'form', '#city', { rules });
    const s = await state(page);
    expect([s.country, s.tags, s.sizes, s.movie]).toEqual(['es', ['fr'], ['XL'], null]);
  }
  await open(page, 'aria');
  await fill(page, 'page', null, { rules: { named: {}, unnamed: [], option: [
    rule('#gf-size', { kind: 'value', value: 'Large' }), rule('#gf-terms', { kind: 'checked', checked: false }), rule('#mat-colour', { kind: 'value', value: 'Blue' }),
  ].map((r) => ({ ...r, url: page.url() })) } });
  const s = await state(page);
  expect([s.size, s.terms, s.colour]).toEqual(['L', false, 'Blue']);
});

async function manage(page: Page, selector: string, rules: unknown = { named: {}, unnamed: [], option: [] }) {
  await page.evaluate(([selector, rules]) => {
    (window as any).__saved = null;
    (window as any).__fakefill.manage(document.querySelector(selector as string), { rules, href: location.href, onSave: (u: unknown) => void ((window as any).__saved = u) });
  }, [selector, rules] as const);
  const dialog = page.locator('fakefill-manage');
  await dialog.locator('#action').waitFor();
  return dialog;
}
const saved = (page: Page) => page.evaluate(() => (window as any).__saved);

test('Manage field lists the options of widgets and saves an option rule', async ({ page }) => {
  await open(page, 'widgets-react');
  for (const [sel, options] of [
    ['#country', ['Poland', 'Germany', 'France', 'Spain']], ['#age', ['Ten', 'Twenty', 'Thirty']], ['#movie', ['Alien', 'Heat', 'Up', 'Jaws', 'Fargo']], ['#sizes', ['S', 'M', 'L', 'XL']],
  ] as const) {
    const before = await state(page);
    const dialog = await manage(page, sel);
    await expect(page.locator('[role=listbox]')).toHaveCount(0);
    expect(await dialog.locator('#choice option').allTextContents()).toEqual(options);
    await dialog.locator('#action').selectOption('value');
    await dialog.locator('#choice').selectOption(options[1]);
    await dialog.locator('#save').click();
    const u = await saved(page);
    expect(u.add).toMatchObject({ type: 'option', rule: { selector: sel, action: { kind: 'value', value: options[1] } } });
    expect(await state(page)).toEqual(before);
    const again = await manage(page, sel, { named: {}, unnamed: [], option: [u.add.rule] });
    await expect(again.locator('#action')).toHaveValue('value');
    await expect(again.locator('#choice')).toHaveValue(options[1]);
    await again.locator('#cancel').click();
  }
  await open(page, 'aria');
  let dialog = await manage(page, '#gf-size');
  expect(await dialog.locator('#choice option').allTextContents()).toEqual(['Small', 'Medium', 'Large']);
  dialog = await manage(page, '#gf-news');
  expect(await dialog.locator('#action option').allTextContents()).toEqual(['Automatic (random)', 'Ignore field', 'Checked', 'Unchecked']);
});

test('Cmd+double-click fills a widget without opening it first; plain clicks still work', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).chrome = { storage: { local: { get: async () => ({}), set: async () => {} }, onChanged: { addListener() {} } }, runtime: { sendMessage: async () => ({ ok: true }) } };
  });
  const CONTENT = fileURLToPath(new URL('../../dist/content.js', import.meta.url));
  const idle = () => page.evaluate(() => (window as any).__fakefill.idle());
  const cases = [
    ['widgets-react', '#country', 'country'], ['widgets-react', '.rs__control >> nth=1', 'tags'], ['widgets-react', '#age', 'age'], ['widgets-react', '#movie', 'movie'],
    ['widgets-vue', '.v-field >> nth=0', 'fruit'], ['widgets-vue', '.v-field >> nth=1', 'color'],
    ['aria', '#gf-drop', 'transport'], ['aria', '#mat-colour', 'colour'],
  ] as const;
  for (const [name, sel, key] of cases) {
    await open(page, name);
    await page.addScriptTag({ path: CONTENT });
    const empty = JSON.stringify((await state(page))[key]);
    await page.locator(sel).dblclick({ modifiers: ['Meta'], force: true });
    await expect.poll(async () => JSON.stringify((await state(page))[key]), { message: name + ' ' + sel }).not.toBe(empty);
    await idle();
    const s = await state(page);
    // Only that field.
    if (name === 'widgets-react') expect(s.city).toBe('');
    await expect(page.locator('[role=listbox][aria-multiselectable]:visible, #mat-panel')).toHaveCount(0);
  }
  await page.locator('#mat-colour').click();
  await expect(page.locator('#mat-panel')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.locator('#gf-terms').dblclick({ modifiers: ['Meta'] });
  await expect.poll(async () => (await state(page)).terms).toBe(true);
});
