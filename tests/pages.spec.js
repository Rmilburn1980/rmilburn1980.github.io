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

// Everything on show that you can tap and that is less than 44px high.
const small = (page) => page.evaluate(() => [...document.querySelectorAll('button, a[href], select, input:not([type=hidden]), textarea, summary')].filter((e) => e.checkVisibility()).map((e) => {
  // A link inside a sentence takes the height of its line.
  if (e.tagName === 'A' && getComputedStyle(e).display === 'inline' && e.parentElement.textContent.trim().length > e.textContent.trim().length + 12) return '';
  // A tick box or file button is tapped through its label.
  const box = (/checkbox|radio|file/.test(e.type) && (e.closest('label') || e.labels[0])) || e;
  const b = box.getBoundingClientRect();
  // Skip links and file buttons kept off the screen.
  if (b.width < 2 || b.height < 2 || b.right < 0 || b.bottom + scrollY < 0) return '';
  return b.height < 43.5 ? `${e.tagName} "${(e.textContent || e.getAttribute('aria-label') || e.id).trim().slice(0, 40)}" ${Math.round(b.height)}px` : '';
}).filter(Boolean));

// Pages that keep an unreadable copy of their saved data, and where they keep the data.
const GUARDED = PAGES.map((file) => {
  const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
  if (!html.includes('-damaged-')) return null;
  const key = html.match(/var KEYS=\["([^"]+)"/) || html.match(/\bKEY="([^"]+)"/);
  return { file, key: key && key[1] };
}).filter(Boolean);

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

    test('everything you tap is at least 44px high on a phone', async ({ page }) => {
      await open(page, file, 390);
      await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
      await page.waitForTimeout(50);
      expect(await small(page)).toEqual([]);
      // Each tab in turn, where the page has them.
      const tabs = page.locator('[role=tab]:visible, nav.tabs button:visible, .tabs .btn:visible');
      for (let i = 0; i < await tabs.count(); i++) {
        await tabs.nth(i).evaluate((b) => b.click());
        await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
        await page.waitForTimeout(50);
        expect(await small(page), `tab ${i + 1}`).toEqual([]);
      }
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

test('every page that guards its saved data is tested', () => {
  expect(GUARDED.length).toBeGreaterThanOrEqual(30);
  expect(GUARDED.filter((g) => !g.key)).toEqual([]);
});

for (const { file, key } of GUARDED) {
  test(`${file}: saved data that cannot be read is kept, and the warning fits a phone`, async ({ page }) => {
    await page.addInitScript((k) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem(k, '{"broken');
    }, key);
    const errors = await open(page, file, 390);
    await expect(page.getByText(/could not be read|cannot be read|can't be read|unreadable/i).filter({ visible: true }).first()).toBeVisible();
    const kept = await page.evaluate((k) => Object.entries(localStorage).filter(([n]) => n.startsWith(`${k}-damaged-`)).map(([, v]) => v), key);
    expect(kept).toEqual(['{"broken']);
    expect(await small(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
}

test('the skills figures say 260 critical processes', async ({ page }) => {
  await open(page, 'skills-matrix-dashboard.html', 1280);
  const text = await page.locator('body').innerText();
  expect(text).toContain('260 critical processes');
  expect(text).not.toContain('348 of 401');
});
