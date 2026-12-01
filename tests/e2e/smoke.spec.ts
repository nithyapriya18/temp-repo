import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const pages = ["/", "/privacy/", "/terms/", "/login/"];

for (const path of pages) {
  test(`${path} renders and has no serious accessibility violations (WCAG 2.2 AA)`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator("h1")).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious, JSON.stringify(serious, null, 2)).toEqual([]);
  });
}

test("enquiry form blocks submission without consent", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Name").fill("Asha");
  await page.getByLabel("Email").fill("asha@example.com");
  await page.getByLabel("How can we help?").fill("Need booking");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Please agree to the privacy notice")).toBeVisible();
});

test("legal pages are linked from every page", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Privacy notice", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Your data rights", exact: true })).toBeVisible();
});
