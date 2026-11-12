import { test, expect } from "@playwright/test";

test.describe("Authentication & access", () => {
    test("weak password is blocked before any email is sent", async ({ page }) => {
        await page.goto("/signup");
        await expect(page.locator("#email")).toBeVisible();
        await page.fill("#name", "QA Test User");
        await page.fill("#email", "qa_weak@test.com");
        await page.fill("#password", "weak");
        await page.click('button[type="submit"]');
        await expect(page.getByText("Password does not meet every requirement")).toBeVisible();
    });

    test("inputs show a visible focus ring", async ({ page }) => {
        await page.goto("/login");
        const email = page.locator("#email");
        await email.focus();
        await expect(email).toHaveCSS("box-shadow", /rgb|oklch|color/);
    });

    test("terminal redirects to sign-in without a session", async ({ page }) => {
        await page.goto("/dashboard");
        await expect(page).toHaveURL(/login/);
    });

    test("guest mode opens the terminal", async ({ page }) => {
        await page.goto("/login");
        await page.getByRole("button", { name: "Continue without an account" }).click();
        await expect(page).toHaveURL(/dashboard/);
        await expect(page.getByText("Guest mode")).toBeVisible();
    });
});
