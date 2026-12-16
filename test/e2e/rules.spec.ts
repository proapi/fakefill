import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { pl } from '../../src/shared/pl';

const ENGINE = fileURLToPath(new URL('../../dist/engine.js', import.meta.url));

async function open(page: Page, name: string) {
  await page.goto('/' + name + '.html');
  await page.addScriptTag({ path: ENGINE });
}

const val = (page: Page, sel: string) => page.locator(sel).inputValue();

test('unique selectors round-trip on every fixture field', async ({ page }) => {
  for (const name of ['basic', 'limits', 'shadow']) {
    await open(page, name);
    const bad = await page.evaluate(() => {
      const engine = (window as any).__fakefill;
      const all: Element[] = [];
      const walk = (root: Document | ShadowRoot) => {
        root.querySelectorAll('*').forEach((el) => {
          if (el.matches('input, select, textarea, [contenteditable]')) all.push(el);
          if (el.shadowRoot) walk(el.shadowRoot);
        });
      };
      walk(document);
      return all
        .map((el) => engine.uniqueSelector(el) as string)
        .filter((sel) => engine.countMatches(sel, 'css') !== 1);
    });
    expect(bad, name).toEqual([]);
  }
});

test('form fill honours named, unnamed, ignore and option rules', async ({ page }) => {
  await open(page, 'basic');
  await page.evaluate(() => {
    const url = location.origin + location.pathname;
    const rules = {
      named: {
        company: { name: 'company', action: { kind: 'static', text: 'ACME' } },
        username: { name: 'username', action: { kind: 'ignore' } },
        city: { name: 'city', action: { kind: 'static', text: 'named city' } },
      },
      unnamed: [{ id: 'u1', url, urlRegex: false, selector: '#city', selectorType: 'css', priority: 0, action: { kind: 'static', text: 'Kraków' } }],
      option: [
        { id: 'o1', url, urlRegex: false, selector: '#country', selectorType: 'css', priority: 0, action: { kind: 'value', value: 'de' } },
        { id: 'o2', url: '127\\.0\\.0\\.1', urlRegex: true, selector: '//input[@name="plan"][@value="team"]', selectorType: 'xpath', priority: 0, action: { kind: 'value', value: 'team' } },
      ],
    };
    (window as any).__fakefill.fill('form', document.querySelector('#first'), { rules });
  });
  expect(await val(page, '#company')).toBe('ACME');
  expect(await val(page, '#username')).toBe('');
  expect(await val(page, '#city')).toBe('Kraków');
  expect(await val(page, '#country')).toBe('de');
  expect(await page.locator('input[name=plan][value=team]').isChecked()).toBe(true);
  expect(await val(page, '#email')).toMatch(/@/);
});

test('fillWith fills one field with the chosen generator', async ({ page }) => {
  await open(page, 'basic');
  await page.evaluate(() =>
    (window as any).__fakefill.fillWith(document.querySelector('#company'), { kind: 'generator', generator: 'email' }));
  expect(await val(page, '#company')).toMatch(/@example\./);
  expect(await val(page, '#first')).toBe('');
});

test('selection fill', async ({ page }) => {
  await open(page, 'basic');
  const filled = await page.evaluate(() => {
    const r = document.createRange();
    r.setStartBefore(document.querySelector('#first')!.closest('label')!);
    r.setEndAfter(document.querySelector('#email')!.closest('label')!);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(r);
    return (window as any).__fakefill.fill('selection', null).filled;
  });
  expect(filled).toBe(3);
  expect(await val(page, '#username')).toBe('');
});

async function openManage(page: Page, selector: string, rules: unknown = { named: {}, unnamed: [], option: [] }) {
  await page.evaluate(
    ([selector, rules]) => {
      (window as any).__saved = null;
      (window as any).__fakefill.manage(document.querySelector(selector as string), {
        rules,
        href: location.href,
        onSave: (u: unknown) => void ((window as any).__saved = u),
      });
    },
    [selector, rules] as const,
  );
  return page.locator('fakefill-manage');
}

const saved = (page: Page) => page.evaluate(() => (window as any).__saved);

test('Manage field: named static text rule', async ({ page }) => {
  await open(page, 'basic');
  const dialog = await openManage(page, '#company');
  await expect(dialog.locator('.desc')).toHaveText('<input type="text" name="company">');
  await dialog.locator('#action').selectOption('static');
  await dialog.locator('#static').fill('ACME');
  await dialog.locator('#save').click();
  expect(await saved(page)).toEqual({ add: { type: 'named', rule: { name: 'company', action: { kind: 'static', text: 'ACME' } } } });
  await expect(page.locator('fakefill-manage')).toHaveCount(0);
});

test('Manage field: unnamed rule with Validate', async ({ page }) => {
  await open(page, 'basic');
  const dialog = await openManage(page, '#company');
  await dialog.locator('#action').selectOption('g:email');
  await dialog.locator('input[name=target][value=unnamed]').check();
  await dialog.locator('#validate').click();
  await expect(dialog.locator('#validate-result')).toHaveText('Matches 1 element, including this field.');
  await expect(dialog.locator('#url-result')).toHaveText('Matches this page.');
  await dialog.locator('#priority').fill('2');
  await dialog.locator('#save').click();
  const u = await saved(page);
  expect(u.add.type).toBe('unnamed');
  expect(u.add.rule).toMatchObject({ selector: '#company', selectorType: 'css', priority: 2, urlRegex: false, action: { kind: 'generator', generator: 'email' } });
});

test('Manage field: invalid selector is rejected', async ({ page }) => {
  await open(page, 'basic');
  const dialog = await openManage(page, '#company');
  await dialog.locator('#action').selectOption('ignore');
  await dialog.locator('input[name=target][value=unnamed]').check();
  await dialog.locator('#selector').fill('input[');
  await dialog.locator('#save').click();
  await expect(dialog.locator('#error')).toHaveText('The selector is invalid.');
  expect(await saved(page)).toBeNull();
});

test('Manage field: option rule and removing an existing rule', async ({ page }) => {
  await open(page, 'basic');
  let dialog = await openManage(page, '#country');
  await expect(dialog.locator('#target')).toBeHidden();
  await dialog.locator('#action').selectOption('value');
  await dialog.locator('#choice').selectOption('de');
  await dialog.locator('#save').click();
  const u = await saved(page);
  expect(u.add).toMatchObject({ type: 'option', rule: { selector: '#country', action: { kind: 'value', value: 'de' } } });

  dialog = await openManage(page, '#country', { named: {}, unnamed: [], option: [u.add.rule] });
  await expect(dialog.locator('#action')).toHaveValue('value');
  await dialog.locator('#remove').click();
  expect(await saved(page)).toEqual({ remove: { type: 'option', id: u.add.rule.id } });
});

test('page fills skip the Manage field dialog', async ({ page }) => {
  await open(page, 'basic');
  await openManage(page, '#company');
  await page.evaluate(() => (window as any).__fakefill.fill('page', null));
  const dialogValues = await page.evaluate(() => {
    const root = document.querySelector('fakefill-manage')!.shadowRoot!;
    return Array.from(root.querySelectorAll<HTMLInputElement>('input:not([type=radio]):not([type=checkbox])')).map((i) => i.id + '=' + i.value);
  });
  expect(dialogValues.find((v) => v.startsWith('static='))).toBe('static=');
});

test('Manage field: Polish texts', async ({ page }) => {
  await open(page, 'basic');
  await page.evaluate(() => (window as any).__fakefill.manage(document.querySelector('#company'), {
    rules: { named: {}, unnamed: [], option: [] }, href: location.href, uiLanguage: 'pl', onSave() {},
  }));
  const dialog = page.locator('fakefill-manage');
  await dialog.locator('#action').selectOption({ label: 'Hasło' });
  await dialog.locator('input[name=target][value=unnamed]').check();
  await dialog.locator('#validate').click();
  await expect(dialog.locator('#validate-result')).toHaveText('Pasujące elementy: 1, w tym to pole.');
  await expect(dialog.locator('#url-result')).toHaveText('Pasuje do tej strony.');
  const english = Object.entries(pl).filter(([en, text]) => en !== text).map(([en]) => en);
  const left = await page.evaluate((english) => {
    const texts: string[] = [];
    const walk = document.createTreeWalker(document.querySelector('fakefill-manage')!.shadowRoot!, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) texts.push(walk.currentNode.textContent!.trim());
    return texts.filter((x) => english.includes(x));
  }, english);
  expect(left).toEqual([]);
});
