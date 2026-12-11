/* Chart touch-interaction check: two-finger pinch (zoom in) + mouse-wheel zoom
   on the main candle chart, mobile viewport. Usage:
   node scripts/chart-pinch-check.mjs [baseUrl] */
import { chromium } from "@playwright/test";

const base = process.argv[2] || "http://localhost:3100";
let browser;
try { browser = await chromium.launch({ channel: "msedge" }); }
catch { browser = await chromium.launch(); }

const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true, hasTouch: true,
  userAgent: "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36",
});
const page = await ctx.newPage();
await page.goto(`${base}/market/ADA?type=crypto`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
await page.waitForTimeout(3000);
const guest = page.getByText(/continue without an account/i).first();
if (await guest.isVisible().catch(() => false)) {
  await guest.click().catch(() => {});
  await page.waitForTimeout(3000);
  await page.goto(`${base}/market/ADA?type=crypto`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
}

const canvas = page.locator("canvas").first();
await canvas.waitFor({ state: "visible", timeout: 30000 });
await canvas.scrollIntoViewIfNeeded();
await page.waitForTimeout(2500);
const box = await canvas.boundingBox();
console.log("chart canvas box:", JSON.stringify(box));
const chain = await page.evaluate(() => {
  const out = [];
  let el = document.querySelector("canvas");
  while (el && out.length < 8) {
    out.push(`${el.tagName}.${typeof el.className === "string" ? el.className.slice(0, 40) : ""} touch-action=${getComputedStyle(el).touchAction}`);
    el = el.parentElement;
  }
  return out;
});
console.log("touch-action chain (expect 'none' on chart container):\n" + chain.join("\n"));
await page.screenshot({ path: "chart-before.png", clip: box });

const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
const cdp = await page.context().newCDPSession(page);
const pt = (id, x, y) => ({ x: Math.round(x), y: Math.round(y), id });
await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [pt(1, cx - 25, cy), pt(2, cx + 25, cy)] });
for (let i = 1; i <= 10; i++) {
  const spread = 25 + i * 11;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [pt(1, cx - spread, cy), pt(2, cx + spread, cy)] });
  await page.waitForTimeout(50);
}
await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
await page.waitForTimeout(900);
await page.screenshot({ path: "chart-after-pinch.png", clip: box });
console.log("pinch done -> chart-after-pinch.png");

// Wheel zoom (desktop-style) as a second interaction path
await page.mouse.move(cx, cy);
for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, -500); await page.waitForTimeout(250); }
await page.waitForTimeout(600);
await page.screenshot({ path: "chart-after-wheel.png", clip: box });
console.log("wheel done -> chart-after-wheel.png");

const pan = await page.evaluate(() => ({ scrollX: window.scrollX, docW: document.documentElement.scrollWidth, iw: window.innerWidth }));
console.log("page state (expect scrollX 0, docW == iw):", JSON.stringify(pan));
await browser.close();
