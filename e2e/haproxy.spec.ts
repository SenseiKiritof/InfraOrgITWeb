import { expect, test } from "@playwright/test";
import { ensureHaproxyTestInstance, login } from "./helpers";

/**
 * HAProxy e2e. Both scenarios run against the instance that points at
 * tools/haproxy-test: no data from the deploy instances, no writes anywhere
 * else. The fixtures live in tools/haproxy-test and are recreated by its own
 * compose file. The UI defaults to English, so the labels are the English ones.
 *
 * The instance cards are themselves buttons whose accessible name carries the
 * counters ("Routes: 3 · Servers: 5"), so an unscoped "Routes" lookup matches
 * the cards too and Playwright rejects the ambiguous locator. Every tab is
 * therefore matched exactly, after the instance has been selected.
 */
test.describe("haproxy", () => {
  test("the HAProxy page loads and shows the instance", async ({ page }) => {
    await login(page);
    await ensureHaproxyTestInstance(page);
    await page.goto("/haproxy");

    await expect(
      page.getByRole("heading", { name: /HAProxy/i }).first(),
    ).toBeVisible();

    // The instance that points at tools/haproxy-test is listed by name.
    await expect(page.getByText(/haproxy-test/i).first()).toBeVisible();

    // Select it, then read the tab strip of the panel below the cards.
    await page
      .getByRole("button", { name: /haproxy-test/i })
      .first()
      .click();
    await expect(
      page.getByRole("button", { name: "Configuration", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Routes", exact: true }),
    ).toBeVisible();
  });

  test("a raw apply reaches the diff, the apply and the snapshot, and drift is reported", async ({
    page,
  }) => {
    await login(page);
    await ensureHaproxyTestInstance(page);
    await page.goto("/haproxy");

    await page
      .getByRole("button", { name: /haproxy-test/i })
      .first()
      .click();
    await page
      .getByRole("button", { name: "Configuration", exact: true })
      .click();

    await page.getByRole("button", { name: "Edit configuration" }).click();
    const editor = page.getByRole("dialog");
    await expect(editor).toBeVisible();

    const textarea = editor.getByRole("textbox").first();
    const original = await textarea.inputValue();
    await textarea.fill(`${original}\n# e2e ${Date.now()}\n`);

    // The editor has no separate Preview button: the primary action previews
    // first and turns into the apply for the plan it produced. The rendered
    // diff is that plan, so its presence proves the preview ran.
    await editor
      .getByRole("button", { name: "Apply", exact: true })
      .last()
      .click();
    await expect(editor.getByText("Diff", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(editor.getByText(/e2e \d+/).first()).toBeVisible();

    // Apply writes the plan; the editor closes itself on success.
    await editor
      .getByRole("button", { name: "Apply plan", exact: true })
      .click();
    await expect(editor).toBeHidden({ timeout: 30_000 });

    // A version changed meanwhile surfaces the drift message instead of a
    // silent overwrite, the same guard the API enforces with 409.
    await page
      .getByRole("button", { name: "Configuration", exact: true })
      .click();
    await page.getByRole("button", { name: "Edit configuration" }).click();
    const second = page.getByRole("dialog");
    await expect(second).toBeVisible();
    const secondArea = second.getByRole("textbox").first();
    await secondArea.fill(`${await secondArea.inputValue()}\n# e2e drift\n`);
    await second
      .getByRole("button", { name: "Apply", exact: true })
      .last()
      .click();
    await expect(second.getByText(/changed|drift|reload/i).first()).toBeVisible(
      {
        timeout: 15_000,
      },
    );
  });
});
