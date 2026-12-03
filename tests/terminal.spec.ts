import { test, expect, type Page } from "@playwright/test";

async function enterAsGuest(page: Page) {
    await page.context().addCookies([{ name: "st_guest", value: "1", url: test.info().project.use.baseURL! }]);
}

test.describe("Terminal (guest)", () => {
    test.beforeEach(async ({ page }) => enterAsGuest(page));

    test("overview shows live indices and a chart", async ({ page }) => {
        await page.goto("/dashboard");
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(page.getByRole("region", { name: "Benchmark indices" })).toContainText("NIFTY 50");
        await expect(page.locator("canvas").first()).toBeVisible({ timeout: 30_000 });
        await expect(page.getByRole("button", { name: /EMA/ })).toBeVisible();
    });

    test("overview rule checker evaluates trading rules and consensus status", async ({ page }) => {
        await page.goto("/dashboard");
        const panel = page.locator("#rule-checker");
        await panel.scrollIntoViewIfNeeded();
        await expect(panel).toBeVisible();
        await expect(panel.getByRole("list", { name: "Trading rule gates" })).toBeVisible({ timeout: 30_000 });
        await expect(panel.getByText("Entry, Why & Exit Guide (Hinglish)")).toBeVisible();
        await expect(panel.getByText("8-model consensus check")).toBeVisible();
    });

    test("screener lists instruments and filters them", async ({ page }) => {
        await page.goto("/market");
        await expect(page.getByText(/^\d+ instruments$/)).toBeVisible();
        const filter = page.getByRole("textbox", { name: /Filter NSE instruments/ });
        await filter.fill("RELIANCE");
        await expect(page.getByText(/^1 instrument$/)).toBeVisible();
    });

    test("starring a coin adds it to the watchlist", async ({ page }) => {
        await page.goto("/crypto");
        await page.getByRole("button", { name: "Add BTC to watchlist" }).first().click();
        await page.goto("/watchlist");
        await expect(page.locator("main").getByText("BTC", { exact: true }).filter({ visible: true }).first()).toBeVisible();
    });

    test("no horizontal scroll on key pages", async ({ page }) => {
        for (const path of ["/dashboard", "/market", "/predictions", "/expert", "/ipo", "/mutual-funds"]) {
            await page.goto(path);
            const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
            expect(overflow, path).toBeLessThanOrEqual(1);
        }
    });

    test("trader desk API returns a verdict, checklist, BTC/ETH influence and a plan", async ({ request }) => {
        const res = await request.get("/api/expert?symbol=SOL&type=crypto&timeframe=4h");
        expect(res.ok()).toBeTruthy();
        const { analysis: a } = await res.json();
        expect(["STRONG BUY", "BUY", "HOLD", "SELL", "STRONG SELL"]).toContain(a.verdict);
        expect(a.concepts.length).toBeGreaterThanOrEqual(18);
        expect(a.concepts.map((c: { id: string }) => c.id)).toEqual(expect.arrayContaining(["ema-stack", "ema-cross", "rsi", "macd", "structure"]));
        expect(a.leaders.map((l: { symbol: string }) => l.symbol)).toEqual(["BTC", "ETH"]);
        expect(a.timeframes.length).toBeGreaterThanOrEqual(2);
        expect(a.projection.low).toBeLessThan(a.projection.high);
        if (a.plan.side === "long") expect(a.plan.stop).toBeLessThan(a.price);
        if (a.plan.side === "short") expect(a.plan.stop).toBeGreaterThan(a.price);
        expect((await request.get("/api/expert?symbol=SOL&type=crypto&timeframe=5m")).ok()).toBeTruthy();
        expect((await request.get("/api/expert?symbol=SOL&type=crypto&timeframe=30m")).ok()).toBeTruthy();
        expect((await request.get("/api/expert?symbol=SOL&type=crypto&timeframe=7m")).status()).toBe(400);
    });

    test("trader desk page shows the final call for a coin and a stock", async ({ page }) => {
        await page.goto("/expert?symbol=ETH&type=crypto&timeframe=30m");
        await expect(page.getByText(/ETH · 30m · final call/)).toBeVisible({ timeout: 30_000 });
        await expect(page.getByText("Entry, Why & Exit Playbook (Hinglish)")).toBeVisible();
        await expect(page.getByText("Market leaders: BTC and ETH")).toBeVisible();
        await expect(page.getByText(/Checklist · \d+ concepts/)).toBeVisible();
        await page.goto("/expert?symbol=TCS&type=stock&timeframe=1d");
        await expect(page.getByText(/TCS · 1d · final call/)).toBeVisible({ timeout: 30_000 });
        await expect(page.getByText("Benchmarks: NIFTY 50 and NIFTY BANK")).toBeVisible();
    });

    test("account pages still need a sign-in", async ({ page }) => {
        await page.goto("/settings");
        await expect(page).toHaveURL(/login/);
    });
});

test.describe("Public pages", () => {
    test("landing renders the live board", async ({ page }) => {
        await page.goto("/");
        await expect(page.getByRole("heading", { level: 1 })).toContainText("shows its working");
    });

    test("unknown URLs get the designed 404", async ({ page }) => {
        const res = await page.goto("/no-such-page");
        expect(res?.status()).toBe(404);
        await expect(page.getByText("No such page")).toBeVisible();
    });

    test("PWA manifest and service worker are served", async ({ request }) => {
        const manifest = await request.get("/manifest.webmanifest");
        expect(manifest.ok()).toBeTruthy();
        expect((await manifest.json()).icons.length).toBeGreaterThanOrEqual(3);
        const sw = await request.get("/serwist/sw.js");
        expect(sw.ok()).toBeTruthy();
    });

    test("admin and sync APIs reject anonymous callers", async ({ request }) => {
        expect((await request.get("/api/admin/users")).status()).toBe(401);
        expect((await request.get("/api/sync")).status()).toBe(401);
        expect((await request.get("/api/proxy?url=https://evil.example/?stock.indianapi.in")).status()).toBe(403);
    });
});
