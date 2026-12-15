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
  expect(s.tags.length).toBe(1);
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
