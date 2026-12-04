import { test, expect, type Page } from '@playwright/test';

const CAR = {
  id: 19466, cnn: '1642000', side: 'R' as const,
  lng: -122.490069, lat: 37.77888, savedAt: Date.now(),
};

type Box = { x: number; y: number; width: number; height: number; top: number; bottom: number; left: number; right: number };

function overlaps(a: Box, b: Box): boolean {
  return !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
}

/** Layout box, clipped to overflow parents and the viewport, so a scrolled dock cannot "overlap" the bar it is clipped against. */
async function visibleBox(page: Page, sel: string): Promise<Box | null> {
  return page.evaluate((s) => {
    const el = document.querySelector(s) as HTMLElement | null;
    if (!el || el.hidden) return null;
    const clip = (r: DOMRectReadOnly, c: DOMRectReadOnly) => ({
      top: Math.max(r.top, c.top), bottom: Math.min(r.bottom, c.bottom),
      left: Math.max(r.left, c.left), right: Math.min(r.right, c.right),
    });
    let r = el.getBoundingClientRect();
    let p: HTMLElement | null = el.parentElement;
    while (p) {
      const st = getComputedStyle(p);
      if (/(auto|scroll|hidden|clip)/.test(`${st.overflow}${st.overflowX}${st.overflowY}`)) {
        const c = clip(r, p.getBoundingClientRect());
        r = new DOMRect(c.left, c.top, Math.max(0, c.right - c.left), Math.max(0, c.bottom - c.top));
      }
      p = p.parentElement;
    }
    const v = clip(r, new DOMRect(0, 0, window.innerWidth, window.innerHeight));
    const w = Math.max(0, v.right - v.left), h = Math.max(0, v.bottom - v.top);
    if (w < 1 || h < 1) return null;
    return { x: v.left, y: v.top, width: w, height: h, top: v.top, bottom: v.bottom, left: v.left, right: v.right };
  }, sel);
}

async function openPlan(page: Page, withCar: boolean) {
  if (withCar) {
    await page.addInitScript((car) => {
      localStorage.setItem('sfsweep.car.v1', JSON.stringify(car));
    }, CAR);
  }
  await page.goto('/');
  await expect(page.locator('#q')).toBeEnabled({ timeout: 30000 });
  await page.locator('#mode-plan').click();
  await expect(page.locator('#plan .big')).toBeVisible({ timeout: 15000 });
  if (withCar) await expect(page.locator('#car')).toBeVisible({ timeout: 20000 });
  else await expect(page.locator('#car')).toBeHidden();
}

const viewports = [
  { name: '390x844', width: 390, height: 844 },
  { name: '360x740', width: 360, height: 740 },
];

for (const view of viewports) {
  test.describe(`${view.name}`, () => {
    test.use({ viewport: { width: view.width, height: view.height }, isMobile: true, hasTouch: true });

    test('plan card, car card and attribution do not overlap, with or without a saved car', async ({ page }, info) => {
      test.skip(info.project.name !== 'iphone-width', 'phone viewports run once on the iphone-width project');
      await openPlan(page, false);
      const plan0 = await visibleBox(page, '#plan');
      const car0 = await visibleBox(page, '#car');
      const attrib0 = await visibleBox(page, '#attrib');
      expect(plan0, 'plan card visible without a car').not.toBeNull();
      expect(car0, 'car card hidden when none is saved').toBeNull();
      expect(attrib0, 'attribution visible').not.toBeNull();
      expect(overlaps(plan0!, attrib0!), 'plan vs attribution without a car').toBe(false);
      const headerBottom = await page.locator('.top').evaluate((el) => el.getBoundingClientRect().bottom);
      expect(plan0!.top - headerBottom).toBeGreaterThanOrEqual(80);

      await openPlan(page, true);
      const plan = await visibleBox(page, '#plan');
      const car = await visibleBox(page, '#car');
      const attrib = await visibleBox(page, '#attrib');
      expect(plan, 'plan card visible with a car').not.toBeNull();
      expect(car, 'car card visible when one is saved').not.toBeNull();
      expect(attrib, 'attribution visible with a car').not.toBeNull();
      expect(overlaps(plan!, car!), 'plan vs car').toBe(false);
      expect(overlaps(plan!, attrib!), 'plan vs attribution').toBe(false);
      expect(overlaps(car!, attrib!), 'car vs attribution').toBe(false);
      expect(plan!.bottom, 'plan stacks above the car').toBeLessThanOrEqual(car!.top);
      const headerBottom2 = await page.locator('.top').evaluate((el) => el.getBoundingClientRect().bottom);
      expect(plan!.top - headerBottom2).toBeGreaterThanOrEqual(80);
    });
  });
}

test('desktop: plan stays bottom-left, car stays bottom-right, no overlap', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop layout only');
  await openPlan(page, true);
  const plan = await visibleBox(page, '#plan');
  const car = await visibleBox(page, '#car');
  const attrib = await visibleBox(page, '#attrib');
  expect(plan).not.toBeNull();
  expect(car).not.toBeNull();
  expect(attrib).not.toBeNull();
  expect(overlaps(plan!, car!)).toBe(false);
  expect(overlaps(plan!, attrib!)).toBe(false);
  expect(overlaps(car!, attrib!)).toBe(false);
  expect(plan!.right).toBeLessThanOrEqual(car!.left);
});
