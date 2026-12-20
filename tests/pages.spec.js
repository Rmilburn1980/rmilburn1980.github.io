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
