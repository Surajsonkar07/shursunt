// Responsive audit: visits every page at several viewports and reports layout problems.
// Usage: node tests/audit-responsive.mjs <baseURL> <outDir> [pathFilter]
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const base = process.argv[2] || "http://localhost:3048";
const out = process.argv[3] || "audit-shots";
const filter = process.argv[4];
fs.mkdirSync(out, { recursive: true });

const PAGES = [
    "/", "/login", "/signup", "/forgot-password", "/blog", "/blog/bitcoin-halving-impact-analysis",
    "/price-prediction/bitcoin", "/dashboard", "/expert", "/predictions", "/top-picks", "/watchlist",
    "/market", "/market/RELIANCE.NS?type=stock", "/market/BTC?type=crypto", "/stocks", "/crypto", "/ipo",
    "/mutual-funds", "/billing", "/settings", "/does-not-exist",
].filter((p) => !filter || p.includes(filter));

const VIEWPORTS = [
    { name: "320", width: 320, height: 640, mobile: true },
    { name: "390", width: 390, height: 844, mobile: true },
    { name: "768", width: 768, height: 1024, mobile: true },
    { name: "1024", width: 1024, height: 768, mobile: false },
    { name: "1440", width: 1440, height: 900, mobile: false },
];

const browser = await chromium.launch({ channel: "chrome" });
const report = [];
for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.mobile, hasTouch: vp.mobile, deviceScaleFactor: 1 });
    await ctx.addCookies([{ name: "st_guest", value: "1", url: base }]);
    const page = await ctx.newPage();
    for (const p of PAGES) {
        const errors = [];
        page.removeAllListeners("pageerror");
        page.on("pageerror", (e) => errors.push(String(e.message).slice(0, 160)));
        try {
            await page.goto(base + p, { waitUntil: "domcontentloaded", timeout: 90_000 });
            await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
            await page.waitForTimeout(1500);
        } catch (e) {
            report.push({ vp: vp.name, page: p, fatal: String(e.message).slice(0, 200) });
            continue;
        }
        const issues = await page.evaluate(() => {
            const W = document.documentElement.clientWidth;
            const res = { docOverflow: document.documentElement.scrollWidth - W, wide: [], smallTaps: [], clipped: [] };
            const desc = (el) => {
                const cls = typeof el.className === "string" ? el.className.slice(0, 80) : "";
                const t = (el.innerText || el.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 40);
                return `${el.tagName.toLowerCase()}.${cls} "${t}"`;
            };
            const inScroller = (el) => {
                for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
                    const s = getComputedStyle(a);
                    if (/(auto|scroll|hidden|clip)/.test(s.overflowX) && a.getBoundingClientRect().right <= W + 1) return true;
                }
                return false;
            };
            for (const el of document.querySelectorAll("body *")) {
                const r = el.getBoundingClientRect();
                if (!r.width || !r.height) continue;
                const s = getComputedStyle(el);
                if (s.visibility === "hidden" || s.position === "fixed" && r.right < 0) continue;
                if ((r.right > W + 1 || r.left < -1) && !inScroller(el) && res.wide.length < 8) res.wide.push(`${desc(el)} [${Math.round(r.left)}..${Math.round(r.right)}]`);
                if (el.matches("a,button,[role=button],input,select,[role=tab]") && (r.height < 24 || r.width < 24) && res.smallTaps.length < 8 && r.top < 4000)
                    res.smallTaps.push(`${desc(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
                if (el.children.length === 0 && el.scrollWidth > el.clientWidth + 2 && s.overflow !== "visible" && s.textOverflow !== "ellipsis" && res.clipped.length < 6)
                    res.clipped.push(desc(el));
            }
            return res;
        });
        const file = `${vp.name}_${p.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "home"}.png`;
        await page.screenshot({ path: path.join(out, file), fullPage: true }).catch(() => {});
        report.push({ vp: vp.name, page: p, url: page.url().replace(base, ""), errors, ...issues });
        process.stdout.write(".");
    }
    await ctx.close();
}
await browser.close();
fs.writeFileSync(path.join(out, "report.json"), JSON.stringify(report, null, 1));
console.log("\n");
for (const r of report) {
    const flags = [];
    if (r.fatal) flags.push("FATAL " + r.fatal);
    if (r.docOverflow > 1) flags.push(`H-OVERFLOW ${r.docOverflow}px`);
    if (r.wide?.length) flags.push("wide: " + r.wide.join(" | "));
    if (r.smallTaps?.length && Number(r.vp) < 1024) flags.push("small taps: " + r.smallTaps.join(" | "));
    if (r.clipped?.length) flags.push("clipped: " + r.clipped.join(" | "));
    if (r.errors?.length) flags.push("JS errors: " + r.errors.join(" | "));
    if (flags.length) console.log(`[${r.vp}] ${r.page} -> ${r.url}\n   ` + flags.join("\n   "));
}
