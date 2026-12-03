import { test, expect, type Page } from '@playwright/test';

function track(page: Page) {
  const seen: string[] = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/data/')) seen.push(u.pathname); });
  return {
    cells: () => seen.filter((p) => p.startsWith('/data/sweep/cells/')),
    has: (p: string) => seen.includes(p),
    all: () => seen,
  };
}

test.use({ geolocation: { longitude: -122.39, latitude: 37.72 } });

test('loads only the chunks it needs: no whole-city file, cells on demand, search file on first search', async ({ page }) => {
  const net = track(page);
  await page.goto('/');
  await expect(page.locator('#q')).toBeEnabled();
  await page.waitForTimeout(2500); // let the locate fly-in finish and its moveend fire
  expect(net.has('/data/sweep/manifest.json')).toBe(true);
  expect(net.all().some((p) => p.endsWith('sweep-index.json') || p.endsWith('sweep-sides.geojson'))).toBe(false);
  expect(net.has('/data/sweep/search.json')).toBe(false);
  // The located view (Bayview) has no fixture block; no cell is fetched until something needs one.
  expect(net.cells()).toEqual([]);

  const input = page.locator('#q');
  await input.fill('30th ave');
  await expect(page.locator('#results li').first()).toBeVisible();
  expect(net.has('/data/sweep/search.json')).toBe(true);
  expect(net.cells()).toEqual([]);

  await input.press('ArrowDown');
  await input.press('Enter');
  await expect(page.locator('#detail h2')).toHaveText('30th Ave');
  expect(net.cells()).toHaveLength(1); // only the 30th Ave cell, not Valencia St's
});

test('shows an error and recovers when a chunk fails to load', async ({ page }) => {
  await page.route('**/data/sweep/cells/*.json', (route) => route.abort());
  await page.goto('/');
  await expect(page.locator('#q')).toBeEnabled();
  const input = page.locator('#q');
  await input.fill('valencia');
  await expect(page.locator('#results li').first()).toBeVisible();
  await input.press('ArrowDown');
  await input.press('Enter');
  await expect(page.locator('#toast')).toContainText('Could not load that block');
  await expect(page.locator('#chunk-status')).toContainText('Some blocks did not load');
  const retry = page.locator('#chunk-retry');
  await expect(retry).toBeVisible();
  const box = await retry.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(36); // 36px pill with a 44px padded hit area (.pill.sm::before)
  await page.unroute('**/data/sweep/cells/*.json');
  await retry.click();
  await expect(page.locator('#chunk-status')).toBeHidden();
  await expect(page.locator('#detail')).toBeHidden();
  // Tapping the block now works: choose it again from search.
  await input.fill('valencia');
  await expect(page.locator('#results li').first()).toBeVisible();
  await input.press('ArrowDown');
  await input.press('Enter');
  await expect(page.locator('#detail h2')).toHaveText('Valencia St');
});
