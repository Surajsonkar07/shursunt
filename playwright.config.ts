import { defineConfig, devices } from "@playwright/test";

/**
 * Tests run against PW_BASE_URL when set (e.g. a production `next start`), otherwise
 * Playwright starts `npm run dev` on port 3000.
 */
const external = process.env.PW_BASE_URL;
const baseURL = external || "http://localhost:3000";
// Locally, use the installed Google Chrome instead of downloading Playwright's build (set PW_CHANNEL="" to opt out).
const channel = process.env.CI ? undefined : process.env.PW_CHANNEL ?? "chrome";

export default defineConfig({
    testDir: "./tests",
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 2 : 1, // tests read live third-party feeds; one retry absorbs a slow upstream
    workers: process.env.CI ? 1 : 2,
    reporter: process.env.CI ? "html" : "list",
    timeout: 60_000,
    expect: { timeout: 15_000 }, // live market APIs can be slow on a busy machine
    use: { baseURL, trace: "on-first-retry" },
    projects: [
        { name: "chromium", use: { ...devices["Desktop Chrome"], channel: channel || undefined } },
        { name: "mobile-chrome", use: { ...devices["Pixel 7"], channel: channel || undefined } },
        ...(process.env.PW_ALL_BROWSERS
            ? [
                  { name: "firefox", use: { ...devices["Desktop Firefox"] } },
                  { name: "webkit", use: { ...devices["Desktop Safari"] } },
              ]
            : []),
    ],
    webServer: external
        ? undefined
        : { command: "npm run dev", url: baseURL, timeout: 180_000, stdout: "pipe", reuseExistingServer: !process.env.CI },
});
