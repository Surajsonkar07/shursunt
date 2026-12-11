/* Mobile horizontal-overflow audit: finds elements wider than the viewport.
   Usage: node scripts/mobile-overflow-check.mjs [url] [out.png] [width] */
import { chromium } from "@playwright/test";

const url = process.argv[2] || "https://shursunt.vercel.app/market/ADA?type=crypto";
const out = process.argv[3] || "mobile-overflow.png";
const width = Number(process.argv[4] || 390);

let browser;
try { browser = await chromium.launch({ channel: "msedge" }); }
catch { browser = await chromium.launch(); }

const ctx = await browser.newContext({
  viewport: { width, height: 844 },
  isMobile: true, hasTouch: true,
  userAgent: "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36",
});
const page = await ctx.newPage();
await page.goto(url, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
await page.waitForTimeout(3000);
// Protected routes bounce guests to /login — use the on-device guest mode.
const guest = page.getByText(/continue without an account/i).first();
if (await guest.isVisible().catch(() => false)) {
  await guest.click().catch(() => {});
  await page.waitForTimeout(3000);
  await page.goto(url, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(4000);
}

async function audit(label) {
  const report = await page.evaluate(() => {
    const vw = window.innerWidth, de = document.documentElement;
    const offenders = [];
    for (const el of document.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const st = getComputedStyle(el);
      if (st.display === "none" || st.visibility === "hidden") continue;
      // Elements clipped by an intermediate scroll/clip container (index tape,
      // tables) are intentional — only unclipped overflow widens the page.
      let clipped = false;
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const ox = getComputedStyle(p).overflowX;
        if (ox === "auto" || ox === "scroll" || ox === "hidden" || ox === "clip") { clipped = true; break; }
      }
      if (clipped) continue;
      if (r.right > vw + 1 || r.left < -1) {
        offenders.push({
          tag: el.tagName, id: el.id || "",
          cls: (typeof el.className === "string" ? el.className : "").slice(0, 140),
          left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width),
          text: (el.textContent || "").trim().slice(0, 50),
        });
      }
    }
    offenders.sort((a, b) => b.right - a.right);
    return { innerWidth: vw, docScrollWidth: de.scrollWidth, bodyScrollWidth: document.body?.scrollWidth ?? 0, scrollX: window.scrollX, offenders: offenders.slice(0, 40) };
  });
  console.log(`\n===== ${label} (width=${width}) =====`);
  console.log(JSON.stringify(report, null, 2));
  return report;
}

await audit("initial load");

// Scroll through the page (lazy sections mount while scrolling)
for (let i = 0; i < 6; i++) {
  await page.evaluate(() => window.scrollBy(0, 700));
  await page.waitForTimeout(900);
}
await audit("after scroll");
await page.evaluate(() => window.scrollTo(0, 0));
await page.waitForTimeout(800);

// Run the analysis like the screenshot (toast + signal panel appear after this)
const btn = page.getByRole("button", { name: /run analysis/i }).first();
if (await btn.isVisible().catch(() => false)) {
  await btn.scrollIntoViewIfNeeded().catch(() => {});
  await btn.click().catch(() => {});
  await page.waitForTimeout(20000);
  await audit("after Run analysis");
  for (let i = 0; i < 6; i++) {
    await page.evaluate(() => window.scrollBy(0, 700));
    await page.waitForTimeout(900);
  }
  await audit("after Run analysis + scroll");
}
// Try to pan the page sideways — must stay at scrollX 0 after the fix.
const pan = await page.evaluate(async () => {
  window.scrollTo(120, 0);
  await new Promise((r) => setTimeout(r, 400));
  return { scrollXAfterPanAttempt: window.scrollX, docScrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth };
});
console.log("\n===== horizontal pan attempt (expect scrollX 0) =====");
console.log(JSON.stringify(pan));
await page.evaluate(() => window.scrollTo(0, 0));
await page.waitForTimeout(500);
await page.screenshot({ path: out });
await browser.close();
console.log("screenshot:", out);
