import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const ENGINE = fileURLToPath(new URL('../../dist/engine.js', import.meta.url));

async function open(page: Page, name: string) {
  await page.goto('/' + name + '.html');
  await page.addScriptTag({ path: ENGINE });
}

/** Runs the engine in the page; target is a CSS selector, optionally prefixed by a shadow host ("#host >> #inner"). */
function fill(page: Page, scope: 'single' | 'form' | 'page', target?: string, settings: Record<string, unknown> = {}) {
  return page.evaluate(
    ([scope, target, settings]) => {
      let el: Element | null = null;
      if (target) {
        const [host, inner] = (target as string).split(' >> ');
        el = inner ? document.querySelector(host)!.shadowRoot!.querySelector(inner) : document.querySelector(host);
      }
      return (window as any).__fakefill.fill(scope, el, settings).filled as number;
    },
    [scope, target ?? null, settings] as const,
  );
}

const val = (page: Page, sel: string) => page.locator(sel).inputValue();

test('basic form fill', async ({ page }) => {
  await open(page, 'basic');
  expect(await fill(page, 'form', '#first')).toBeGreaterThan(15);

  const first = await val(page, '#first');
  const last = await val(page, '#last');
  expect(first).not.toBe('');
  expect(await val(page, '#email')).toMatch(/^[a-z0-9._]+@example\.(com|org|net)$/);
  expect(await val(page, '#password')).toBe(await val(page, '#password2'));
  expect(await val(page, '#password')).toHaveLength(14);
  for (const id of ['username', 'phone', 'company', 'job', 'street', 'city', 'state', 'zip', 'message']) {
    expect(await val(page, '#' + id), id).not.toBe('');
  }
  expect(await val(page, '#country')).toMatch(/^(pl|de|us)$/);
  expect(await val(page, '#website')).toMatch(/^https?:\/\//);
  const birth = await val(page, '#birth');
  expect(birth).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  const age = new Date().getFullYear() - Number(birth.slice(0, 4));
  expect(age).toBeGreaterThanOrEqual(17);
  expect(age).toBeLessThanOrEqual(81);
  const ageField = Number(await val(page, '#age'));
  expect(ageField).toBeGreaterThanOrEqual(18);
  expect(ageField).toBeLessThanOrEqual(99);
  expect(await page.locator('input[name=plan]:checked').count()).toBe(1);
  expect(await page.locator('#terms').isChecked()).toBe(true);

  // untouched
  expect(await val(page, '#ro')).toBe('keep');
  expect(await val(page, '#dis')).toBe('keep');
  expect(await val(page, '#hiddencss')).toBe('');
  expect(await val(page, '#token')).toBe('keep');
  expect(await val(page, '#nick')).toBe('');
  // form="f1" outside the form element
  expect(await val(page, '#outside')).toMatch(/@example\./);
  // all text fields are valid according to the browser
  expect(await page.evaluate(() => (document.getElementById('f1') as HTMLFormElement).checkValidity())).toBe(true);
  expect(last).not.toBe('');
});

test('single field fill touches only that field', async ({ page }) => {
  await open(page, 'basic');
  expect(await fill(page, 'single', '#email')).toBe(1);
  expect(await val(page, '#email')).toMatch(/@/);
  expect(await val(page, '#first')).toBe('');
});

test('Polish locale', async ({ page }) => {
  await open(page, 'basic');
  await fill(page, 'form', '#first', { locale: 'pl' });
  expect(await val(page, '#zip')).toMatch(/^\d{2}-\d{3}$/);
});

test('limits and input types', async ({ page }) => {
  await open(page, 'limits');
  await fill(page, 'page');
  expect(await val(page, '#kod')).toMatch(/^\d{2}-\d{3}$/);
  expect((await val(page, '#short')).length).toBeLessThanOrEqual(5);
  expect(await val(page, '.noid')).not.toBe('');
  expect((await val(page, '#minlen')).length).toBeGreaterThanOrEqual(40);
  const qty = Number(await val(page, '#qty'));
  expect(Number.isInteger(qty) && qty >= 1 && qty <= 10).toBe(true);
  const price = Number(await val(page, '#price'));
  expect(price >= 0 && price <= 5 && (price * 4) % 1 === 0).toBe(true);
  const range = Number(await val(page, '#range'));
  expect(range >= 0 && range <= 10).toBe(true);
  expect(await val(page, '#color')).toMatch(/^#[0-9a-f]{6}$/);
  expect(await val(page, '#dtl')).toMatch(/^2025-\d{2}-\d{2}T\d{2}:\d{2}$/);
  expect(await val(page, '#month')).toMatch(/^\d{4}-\d{2}$/);
  expect(await val(page, '#week')).toMatch(/^\d{4}-W\d{2}$/);
  expect(await val(page, '#time')).toMatch(/^\d{2}:\d{2}$/);
  expect(await page.locator('#multi option:checked').count()).toBeGreaterThan(0);
  expect(await val(page, '#acoff')).not.toBe('');
  expect(await val(page, '#nf-name')).not.toBe('');
  expect(await page.locator('#editable').textContent()).not.toBe('');
  expect(await page.evaluate(() => (document.getElementById('f3') as HTMLFormElement).checkValidity())).toBe(true);
});

test('autocomplete=off can be skipped', async ({ page }) => {
  await open(page, 'limits');
  await fill(page, 'page', undefined, { ignoreAutocompleteOff: true });
  expect(await val(page, '#acoff')).toBe('');
  expect(await val(page, '#kod')).not.toBe('');
});

for (const fw of ['react', 'vue'] as const) {
  test(fw + ' state follows the fill', async ({ page }) => {
    await open(page, fw);
    await fill(page, 'form', 'input[name=firstName]');
    await expect(page.locator('#state')).not.toHaveText(/"firstName":""/);
    const state = JSON.parse((await page.locator('#state').textContent())!);
    expect(state.firstName).toBe(await val(page, 'input[name=firstName]'));
    expect(state.email).toBe(await val(page, 'input[name=email]'));
    expect(state.email).toMatch(/@example\./);
    expect(['free', 'pro']).toContain(state.plan);
    expect(state.agree).toBe(true);
    expect(state.bio.length).toBeGreaterThan(10);
  });
}

test('shadow DOM', async ({ page }) => {
  await open(page, 'shadow');
  await fill(page, 'page');
  const values = await page.evaluate(() => {
    const card = document.getElementById('card')!.shadowRoot!;
    const nested = card.querySelector('nested-field')!.shadowRoot!;
    return {
      first: (card.getElementById('s-first') as HTMLInputElement).value,
      email: (card.getElementById('s-email') as HTMLInputElement).value,
      city: (nested.getElementById('s-city') as HTMLInputElement).value,
      outer: (document.getElementById('outer') as HTMLInputElement).value,
    };
  });
  expect(values.first).not.toBe('');
  expect(values.email).toMatch(/@/);
  expect(values.city).not.toBe('');
  expect(values.outer).not.toBe('');
});

test('form scope inside a shadow root', async ({ page }) => {
  await open(page, 'shadow');
  await fill(page, 'form', '#card >> #s-first');
  const r = await page.evaluate(() => {
    const card = document.getElementById('card')!.shadowRoot!;
    return {
      email: (card.getElementById('s-email') as HTMLInputElement).value,
      outer: (document.getElementById('outer') as HTMLInputElement).value,
    };
  });
  expect(r.email).toMatch(/@/);
  expect(r.outer).toBe('');
});

test('dynamically added fields', async ({ page }) => {
  await open(page, 'dynamic');
  await page.click('#add');
  await page.click('#add');
  expect(await fill(page, 'page')).toBe(4);
  expect(await val(page, 'input[name=email_2]')).toMatch(/@/);
});

test('undo restores the previous values', async ({ page }) => {
  await open(page, 'basic');
  await page.fill('#first', 'Ada');
  await fill(page, 'form', '#first');
  expect(await val(page, '#first')).not.toBe('Ada');
  const undone = await page.evaluate(() => (window as any).__fakefill.undo());
  expect(undone).toBeGreaterThan(10);
  expect(await val(page, '#first')).toBe('Ada');
  expect(await val(page, '#email')).toBe('');
  expect(await val(page, '#country')).toBe('');
  expect(await page.locator('input[name=plan][value=free]').isChecked()).toBe(true);
  expect(await page.locator('#terms').isChecked()).toBe(false);
});
