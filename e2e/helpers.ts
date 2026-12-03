import { expect, type Page } from "@playwright/test";

export async function login(page: Page) {
  await page.goto("/auth/login");
  await page.waitForURL(/\/realms\/infraorgit/);
  await page.fill("#username", process.env.E2E_USERNAME ?? "admin");
  await page.fill("#password", process.env.E2E_PASSWORD ?? "dev-admin");
  await page.click("#kc-login");
  await expect(page.getByRole("heading", { name: "InfraOrgIT" })).toBeVisible();
}
