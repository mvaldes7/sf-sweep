import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const base = process.argv[2] || "http://127.0.0.1:4173";
const prefix = process.argv[3] || "before";
const outDir = process.argv[4] || "docs/layout-shots";
await mkdir(outDir, { recursive: true });

const CAR = {
  id: 19466, cnn: "1642000", side: "R",
  lng: -122.490069, lat: 37.77888, savedAt: Date.now(),
};

const views = [
  { name: "390", width: 390, height: 844, isMobile: true },
  { name: "360", width: 360, height: 740, isMobile: true },
  { name: "desktop", width: 1440, height: 1000, isMobile: false },
];

const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const b = await chromium.launch();

async function shot(view, withCar) {
  const ctx = await b.newContext({
    viewport: { width: view.width, height: view.height },
    deviceScaleFactor: view.isMobile ? 2 : 1,
    isMobile: view.isMobile,
    hasTouch: view.isMobile,
    serviceWorkers: "block",
    userAgent: view.isMobile ? UA : undefined,
  });
  if (withCar) {
    await ctx.addInitScript((car) => {
      localStorage.setItem("sfsweep.car.v1", JSON.stringify(car));
    }, CAR);
  }
  const page = await ctx.newPage();
  await page.goto(base + "/", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !document.querySelector("#q")?.disabled, null, { timeout: 30000 });
  await page.click("#mode-plan");
  await page.waitForSelector("#plan:not([hidden]) .big", { timeout: 15000 });
  if (withCar) await page.waitForSelector("#car:not([hidden])", { timeout: 20000 });
  else await page.waitForFunction(() => document.querySelector("#car")?.hidden === true);
  await page.waitForTimeout(1500);
  const tag = withCar ? "car" : "plan";
  const path = `${outDir}/${prefix}-${view.name}-${tag}.png`;
  await page.screenshot({ path, fullPage: false });
  const boxes = await page.evaluate(() => {
    const box = (sel) => {
      const el = document.querySelector(sel);
      if (!el || el.hidden) return null;
      const r = el.getBoundingClientRect();
      return { sel, x: r.x, y: r.y, w: r.width, h: r.height, top: r.top, bottom: r.bottom, left: r.left, right: r.right };
    };
    return { plan: box("#plan"), car: box("#car"), attrib: box("#attrib") };
  });
  console.log(path, JSON.stringify(boxes));
  await ctx.close();
  return boxes;
}

for (const view of views) {
  await shot(view, false);
  await shot(view, true);
}
await b.close();
