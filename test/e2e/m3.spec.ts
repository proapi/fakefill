import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { pl } from '../../src/shared/pl';

const DIST = fileURLToPath(new URL('../../dist/', import.meta.url));

/** Serves dist/*.js from the page's own origin, so a strict CSP (script-src 'self') allows it. */
async function serveDist(page: Page) {
  await page.route('**/__ext/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/__ext\//, '');
    if (path === 'probe.js') {
      const body = "try { eval('1'); document.documentElement.dataset.evalAllowed = 'yes'; } catch { document.documentElement.dataset.evalAllowed = 'no'; }";
      return route.fulfill({ contentType: 'text/javascript', body });
    }
    const type = path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : path.endsWith('.png') ? 'image/png' : 'text/html';
    route.fulfill({ contentType: type, body: await readFile(DIST + path) });
  });
}

test('custom generator code runs on a strict-CSP page (interpreter fallback)', async ({ page }) => {
  await serveDist(page);
  await page.goto('/csp.html');
  await page.addScriptTag({ url: '/__ext/engine.js' });
  // Scripts on this page can't eval.
  await page.addScriptTag({ url: '/__ext/probe.js' });
  await expect(page.locator('html')).toHaveAttribute('data-eval-allowed', 'no');
  const filled = await page.evaluate(() => {
    const generators = {
      defaults: { fullName: { options: {}, locale: '', useCode: false, code: '', before: '', after: 'return value.toUpperCase();' } },
      custom: [{ id: 'custom:c', name: 'Shop/Coupon', code: "return 'SAVE-' + faker.string.numeric(4) + '-' + fakeData.getFillSessionType();", locale: '' }],
    };
    return (window as any).__fakefill.fill('page', null, { generators }).filled as number;
  });
  expect(filled).toBe(4);
  await expect(page.locator('[name=coupon]')).toHaveValue(/^SAVE-\d{4}-page$/);
  const name = await page.locator('[name=full_name]').inputValue();
  expect(name).toBe(name.toUpperCase());
  expect(name).not.toBe('');
});

async function openWithContent(page: Page, name: string, stored: unknown) {
  await serveDist(page);
  await page.addInitScript((data) => {
    const ev = { addListener() {} };
    (window as any).chrome = {
      storage: { local: { get: async (k: string) => ({ [k]: data }), set: async () => {} }, onChanged: ev },
      runtime: { sendMessage: async () => ({ ok: true }) },
    };
  }, stored);
  await page.goto('/' + name + '.html');
  await page.addScriptTag({ url: '/__ext/engine.js' });
  await page.addScriptTag({ url: '/__ext/content.js' });
}

const pageLoad = (urls: { pattern: string; regex: boolean }[], mode = 'whitelist') => ({
  version: 3,
  settings: { pageLoad: { enabled: true, monitor: true, mode, urls } },
});

test('fills on page load and fills fields added later', async ({ page }) => {
  await openWithContent(page, 'basic', pageLoad([{ pattern: 'http://127.0.0.1', regex: false }]));
  await expect(page.locator('#first')).not.toHaveValue('');
  await page.evaluate(() => {
    const visible = document.createElement('input');
    visible.name = 'city';
    visible.id = 'late-city';
    const hidden = document.createElement('input');
    hidden.id = 'late-hidden';
    hidden.style.display = 'none';
    document.body.append(visible, hidden);
  });
  await expect(page.locator('#late-city')).not.toHaveValue('');
  await page.waitForTimeout(600);
  expect(await page.locator('#late-hidden').inputValue()).toBe('');
});

test('page load respects the URL list', async ({ page }) => {
  await openWithContent(page, 'basic', pageLoad([{ pattern: '127\\.0\\.0\\.1', regex: true }], 'blacklist'));
  await page.waitForTimeout(800);
  expect(await page.locator('#first').inputValue()).toBe('');
});

/** The options page with an in-memory stand-in for extension storage. */
async function openOptions(page: Page, data?: unknown) {
  await serveDist(page);
  await page.addInitScript((data) => {
    const store: Record<string, unknown> = data ? { data } : {};
    const listeners: ((c: Record<string, { newValue: unknown }>, area: string) => void)[] = [];
    (window as any).chrome = {
      storage: {
        local: {
          get: async (k: string) => ({ [k]: store[k] }),
          set: async (items: Record<string, unknown>) => {
            const changes: Record<string, { newValue: unknown }> = {};
            for (const [k, v] of Object.entries(items)) {
              store[k] = JSON.parse(JSON.stringify(v));
              changes[k] = { newValue: store[k] };
            }
            listeners.forEach((l) => l(changes, 'local'));
          },
        },
        onChanged: { addListener: (l: (typeof listeners)[number]) => listeners.push(l) },
      },
      runtime: { sendMessage: async () => undefined, openOptionsPage: async () => undefined },
    };
    (window as any).__store = store;
  }, data);
  await page.goto('/__ext/options.html#generators');
}

test('options: add, test and save a custom generator; edit a default', async ({ page }) => {
  await openOptions(page);
  await page.getByRole('button', { name: 'Add generator' }).click();
  const editor = page.locator('.editor-row');
  await editor.locator('input').first().fill('Shop/Coupon');
  await editor.locator('textarea').fill("return 'SAVE-' + faker.string.numeric(3);");
  await editor.getByRole('button', { name: 'Test' }).click();
  await expect(editor.locator('.preview code')).toHaveText(/^SAVE-\d{3}$/);
  await editor.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('tbody tr').first()).toContainText('Shop/Coupon');

  // A duplicate name is rejected.
  await page.getByRole('button', { name: 'Add generator' }).click();
  await page.locator('.editor-row input').first().fill('shop/coupon');
  await page.locator('.editor-row textarea').fill('return 1');
  await page.locator('.editor-row').getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.editor-row .error')).toContainText('already has this name');
  await page.locator('.editor-row').getByRole('button', { name: 'Cancel' }).click();

  // Default generator: word count option, then Test.
  await page.locator('tr', { hasText: 'Words' }).getByRole('button', { name: 'Edit' }).click();
  await page.locator('.editor-row label', { hasText: 'Words' }).locator('input').fill('5');
  await page.locator('.editor-row').getByRole('button', { name: 'Test' }).click();
  await expect(page.locator('.editor-row .preview code')).toHaveText(/^\S+( \S+){4}$/);
  await page.locator('.editor-row').getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('tr', { hasText: 'Words' })).toContainText('options');

  const stored = await page.evaluate(() => (window as any).__store.data.generators);
  expect(stored.defaults.words.options).toEqual({ wordCount: 5 });
  expect(stored.custom[0].name).toBe('Shop/Coupon');
});

test('options: backup export and import', async ({ page }) => {
  await openOptions(page);
  await page.getByRole('button', { name: 'Add generator' }).click();
  await page.locator('.editor-row input').first().fill('Coupon');
  await page.locator('.editor-row textarea').fill('return 1');
  await page.locator('.editor-row').getByRole('button', { name: 'Save' }).click();
  await page.locator('[data-tab=backup]').click();
  await page.getByRole('button', { name: 'Copy' }).click();
  const exported = await page.locator('textarea[readonly]').inputValue();
  expect(JSON.parse(exported).generators.custom[0].name).toBe('Coupon');

  // Wipe the generator, then restore it from the backup.
  await page.evaluate(async () => {
    const s = (window as any).__store.data;
    s.generators.custom = [];
    await (window as any).chrome.storage.local.set({ data: s });
  });
  await page.locator('textarea[placeholder^="Paste"]').fill(exported);
  await page.getByRole('button', { name: 'Import' }).click();
  await expect(page.locator('main')).toContainText('Imported: Generators, Fields, Datasets, Settings.');
  expect(await page.evaluate(() => (window as any).__store.data.generators.custom.length)).toBe(1);
  await page.locator('textarea[placeholder^="Paste"]').fill('{"hello": 1}');
  await page.getByRole('button', { name: 'Import' }).click();
  await expect(page.locator('main')).toContainText('not a Fakefill backup');
});

test('options: add a dataset from CSV and use it in a generator', async ({ page }) => {
  await openOptions(page);
  await page.locator('[data-tab=datasets]').click();
  await page.locator('main input[type=text]').fill('People');
  await page.locator('main textarea').fill('first;email\nAnna;anna@example.com');
  await page.getByRole('button', { name: 'Save dataset' }).click();
  await expect(page.locator('main tbody tr').first()).toContainText('first, email');
  await page.getByRole('button', { name: 'View' }).click();
  await expect(page.locator('.editor-row code')).toHaveText("return fakeData.getDatasetValue('People', 'first');");
  await page.locator('[data-tab=generators]').click();
  await page.getByRole('button', { name: 'Add generator' }).click();
  await page.locator('.editor-row input').first().fill('Mail');
  await page.locator('.editor-row textarea').fill("return fakeData.getDatasetValue('People', 'email');");
  await page.locator('.editor-row').getByRole('button', { name: 'Test' }).click();
  await expect(page.locator('.editor-row .preview code')).toHaveText('anna@example.com');
});

test('options: Polish interface, switched on the page', async ({ page }) => {
  await openOptions(page);
  await page.locator('[data-tab=settings]').click();
  await page.locator('label', { hasText: 'Interface language' }).locator('select').selectOption('pl');
  await expect(page.locator('[data-tab=settings]')).toHaveText('Ustawienia');
  await expect(page.locator('html')).toHaveAttribute('lang', 'pl');
  expect(await page.evaluate(() => (window as any).__store.data.settings.uiLanguage)).toBe('pl');
  // Nothing that has a Polish text is left in English, on any tab.
  const english = Object.entries(pl).filter(([en, text]) => en !== text).map(([en]) => en);
  for (const tab of ['generators', 'fields', 'datasets', 'settings', 'backup']) {
    await page.locator('[data-tab=' + tab + ']').click();
    if (tab === 'generators') await page.locator('tr', { hasText: 'Hasło' }).getByRole('button', { name: 'Edytuj' }).click();
    const left = await page.evaluate((english) => {
      const texts: string[] = [];
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) texts.push(walk.currentNode.textContent!.trim());
      document.querySelectorAll('[placeholder], [title]').forEach((el) => texts.push(el.getAttribute('placeholder') ?? '', el.getAttribute('title') ?? ''));
      return texts.filter((x) => english.includes(x));
    }, english);
    expect(left, tab).toEqual([]);
  }
  await page.locator('[data-tab=settings]').click();
  await page.locator('label', { hasText: 'Język interfejsu' }).locator('select').selectOption('en');
  await expect(page.locator('[data-tab=settings]')).toHaveText('Settings');
});
