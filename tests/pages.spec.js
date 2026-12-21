// Smoke tests for every page: it loads without errors, has one visible main
// heading, fits a phone screen without scrolling sideways, and its links point
// at pages and sections that exist. Pages are opened from disk and outside
// requests are blocked, so the tests do not depend on the network.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..');
const PAGES = fs.readdirSync(ROOT).filter((f) => f.endsWith('.html')).sort();

async function open(page, file, width) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width, height: 800 });
  await page.route('**/*', (r) => (r.request().url().startsWith('file:') ? r.continue() : r.abort()));
  await page.goto(pathToFileURL(path.join(ROOT, file)).href);
  await page.waitForLoadState('load');
  await page.waitForTimeout(300);
  return errors;
}

test('every page is tested', () => {
  expect(PAGES.length).toBeGreaterThanOrEqual(37);
});

for (const file of PAGES) {
  test.describe(file, () => {
    test('loads without errors, has one visible h1 and fits a 390px phone', async ({ page }) => {
      const errors = await open(page, file, 390);
      expect(errors).toEqual([]);
      // Print-only copies of the heading are hidden on screen, so count what is shown.
      const h1 = await page.evaluate(() => [...document.querySelectorAll('h1')].filter((h) => h.checkVisibility()).length);
      expect(h1).toBe(1);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(over).toBeLessThanOrEqual(0);
    });

    test('fits a 320px phone without scrolling sideways', async ({ page }) => {
      await open(page, file, 320);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(over).toBeLessThanOrEqual(0);
    });

    test('local links point at pages and sections that exist', async ({ page }) => {
      await open(page, file, 1280);
      const ids = new Set(await page.$$eval('[id]', (els) => els.map((e) => e.id)));
      const hrefs = await page.$$eval('a[href]', (as) => as.map((a) => a.getAttribute('href')));
      const local = [...new Set(hrefs)].filter((h) => !/^(https?:|mailto:|tel:|javascript:|data:)/.test(h) && h !== '#');
      for (const href of local) {
        const [target, hash] = href.split('#');
        const name = (target || file).split('?')[0];
        // Paths such as sqcdp-dashboard/ are other projects served on the same site.
        if (name.includes('/') && !fs.existsSync(path.join(ROOT, name.split('/')[0]))) continue;
        expect(fs.existsSync(path.join(ROOT, name)), `${href} on ${file}`).toBe(true);
        // A hash with "=" carries data to the next page, not a section to scroll to.
        if (!hash || hash.includes('=') || !name.endsWith('.html')) continue;
        if (name === file) {
          expect(ids.has(hash), `#${hash} on ${file}`).toBe(true);
        } else {
          const html = fs.readFileSync(path.join(ROOT, name), 'utf8');
          const found = [`id="${hash}"`, `id='${hash}'`, `id: "${hash}"`, `id:"${hash}"`].some((s) => html.includes(s));
          expect(found, `#${hash} in ${name} (linked from ${file})`).toBe(true);
        }
      }
    });
  });
}

test('the skills figures say 260 critical processes', async ({ page }) => {
  await open(page, 'skills-matrix-dashboard.html', 1280);
  const text = await page.locator('body').innerText();
  expect(text).toContain('260 critical processes');
  expect(text).not.toContain('348 of 401');
});

test.describe('SMED simulator in 3D', () => {
  const file = 'smed-simulator.html';
  const seek = (page, t) => page.$eval('#scrub', (e, v) => { e.value = v; e.dispatchEvent(new Event('input')); }, t);

  test('shows both cells in 3D, and they change as the clock moves', async ({ page }) => {
    const errors = await open(page, file, 1280);
    await expect(page.locator('#v3B canvas')).toBeVisible();
    await expect(page.locator('#v3A canvas')).toBeVisible();
    await expect(page.locator('#sceneB')).toBeHidden();
    await page.waitForTimeout(500);
    const start = await page.locator('#v3B').screenshot();
    // Every task in both sheets, including the moments between them.
    for (let t = -360; t <= 1860; t += 60) await seek(page, t);
    await seek(page, 520);
    await page.waitForTimeout(500);
    expect((await page.locator('#v3B').screenshot()).equals(start)).toBe(false);
    await expect(page.locator('#nowB')).toContainText('4. Remove old die');
    expect(errors).toEqual([]);
  });

  test('copes with a zero time and with internal and external work swapped', async ({ page }) => {
    const errors = await open(page, file, 1280);
    await expect(page.locator('#v3A canvas')).toBeVisible();
    await page.click('#tabA');
    await page.click('#editBtn');
    await page.fill('input[data-i="3"][data-f="dur"]', '0');
    await page.selectOption('select[data-i="4"][data-f="type"]', 'I');
    await page.selectOption('select[data-i="5"][data-f="type"]', 'E');
    for (let t = -360; t <= 1860; t += 60) await seek(page, t);
    await page.waitForTimeout(300);
    expect(errors).toEqual([]);
  });

  test('switches to the flat drawing, remembers it, and switches back', async ({ page }) => {
    await open(page, file, 1280);
    await expect(page.locator('#v3B canvas')).toBeVisible();
    await page.click('#v3d');
    await expect(page.locator('#sceneB')).toBeVisible();
    await page.reload();
    await expect(page.locator('#v3d')).toHaveText('Show in 3D');
    await expect(page.locator('#sceneB')).toBeVisible();
    await page.click('#v3d');
    await expect(page.locator('#v3B canvas')).toBeVisible();
  });

  test('keeps the flat drawing when the browser has no 3D', async ({ page }) => {
    await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
    const errors = await open(page, file, 390);
    await expect(page.locator('#sceneB')).toBeVisible();
    await expect(page.locator('#v3d')).toBeHidden();
    expect(errors).toEqual([]);
  });
});
