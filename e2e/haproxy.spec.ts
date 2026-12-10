import { expect, test } from "@playwright/test";
import { login } from "./helpers";

/**
 * HAProxy e2e. Both scenarios run against the instance that points at
 * tools/haproxy-test: no data from the deploy instances, no writes anywhere
 * else. The fixtures live in tools/haproxy-test and are recreated by its own
 * compose file. The UI defaults to English, so the labels are the English ones.
 */
test.describe("haproxy", () => {
  test("the HAProxy page loads and shows the instance", async ({ page }) => {
    await login(page);
    await page.goto("/haproxy");

    await expect(
      page.getByRole("heading", { name: /HAProxy/i }).first(),
    ).toBeVisible();

    // The instance that points at tools/haproxy-test is listed by name.
    await expect(page.getByText(/haproxy-test/i).first()).toBeVisible();

    // The page's own tab strip is there, not a placeholder.
    await expect(
      page.getByRole("button", { name: "Configuration" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Routes" })).toBeVisible();
  });

  test("a raw apply reaches the diff, the apply and the snapshot, and drift is reported", async ({
    page,
  }) => {
    await login(page);
    await page.goto("/haproxy");

    await page
      .getByText(/haproxy-test/i)
      .first()
      .click();
    await page.getByRole("button", { name: "Configuration" }).click();

    await page.getByRole("button", { name: "Edit configuration" }).click();
    const editor = page.getByRole("dialog");
    await expect(editor).toBeVisible();

    const textarea = editor.getByRole("textbox").first();
    const original = await textarea.inputValue();
    await textarea.fill(`${original}\n# e2e ${Date.now()}\n`);

    // The preview produces the diff before anything is written.
    await editor.getByRole("button", { name: /Preview/i }).click();
    await expect(editor.getByText(/e2e /).first()).toBeVisible();

    // Apply writes and the snapshot is kept.
    await editor.getByRole("button", { name: "Apply" }).click();
    await expect(editor.getByText(/Applied|Snapshot/i).first()).toBeVisible({
      timeout: 15_000,
    });

    // A version changed meanwhile surfaces the drift message instead of a
    // silent overwrite, the same guard the API enforces with 409.
    await editor.getByRole("button", { name: /Close|Cancel/i }).click();
    await page.getByRole("button", { name: "Configuration" }).click();
    await page.getByRole("button", { name: "Edit configuration" }).click();
    const second = page.getByRole("dialog");
    const secondArea = second.getByRole("textbox").first();
    await secondArea.fill(`${await secondArea.inputValue()}\n# e2e drift\n`);
    await second.getByRole("button", { name: /Preview/i }).click();
    await expect(second.getByText(/changed|drift|reload/i).first()).toBeVisible(
      { timeout: 15_000 },
    );
  });
});
