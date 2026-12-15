import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import { login } from "./helpers";

/**
 * HAProxy coverage gaps from the architecture doc: discovery approval, the
 * inventory binding decision and the structured change plan apply. Everything
 * runs against the instance that points at tools/haproxy-test; writes are
 * reverted from the pre-test raw configuration.
 */
async function apiFetch(
  page: Page,
  path: string,
  init: {
    method?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {},
) {
  return page.evaluate(
    async ({ path, init }) => {
      const session = await fetch("/api/session").then((response) =>
        response.json(),
      );
      const response = await fetch(path, {
        method: init.method ?? "GET",
        credentials: "include",
        headers: {
          "X-CSRF-Token": session.csrfToken,
          ...(init.body !== undefined
            ? { "Content-Type": "application/json" }
            : {}),
          ...(init.headers ?? {}),
        },
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      });
      const text = await response.text();
      let data: unknown = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = text;
      }
      return { status: response.status, data };
    },
    { path, init },
  );
}

async function haproxyTestInstance(page: Page) {
  const response = await apiFetch(page, "/api/haproxy/instances");
  const data = response.data;
  const list = (
    Array.isArray(data) ? data : ((data as { items?: unknown[] })?.items ?? [])
  ) as Array<{
    id: number;
    name: string;
    serverId: number;
  }>;
  const target = list.find((item) => /haproxy-test/i.test(item.name));
  if (!target)
    throw new Error("haproxy-test instance missing from the database");
  return target;
}

test.describe("haproxy coverage", () => {
  test("a pending discovered instance can be answered from the banner", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await login(page);
    const instance = await haproxyTestInstance(page);
    const suffix = randomUUID().slice(0, 8);
    const name = `e2e-pending-${suffix}`;
    const created = await apiFetch(page, "/api/haproxy/instances", {
      method: "POST",
      body: {
        serverId: instance.serverId,
        name,
        baseUrl: "http://127.0.0.1:19999",
        transport: "SshForward",
        apiHost: "127.0.0.1",
        apiPort: 5555,
        apiVersion: "v3",
      },
    });
    expect(created.status, JSON.stringify(created.data)).toBe(201);
    const createdId = (created.data as { id: number }).id;
    try {
      await page.goto("/haproxy");
      await expect(page.getByText(/instances? detected/i).first()).toBeVisible({
        timeout: 15_000,
      });
      await page.getByRole("button", { name: "Detected", exact: true }).click();
      const row = page.locator("li").filter({ hasText: name });
      await expect(row).toBeVisible();
      await row.getByRole("button", { name: "Not now", exact: true }).click();
      await expect
        .poll(
          async () => {
            const discovery = await apiFetch(page, "/api/haproxy/discovery");
            const items = discovery.data as Array<{
              id: number;
              monitoringChoice: string;
              monitoringChangedAt: string | null;
            }>;
            const mine = items.find((item) => item.id === createdId);
            return `${mine?.monitoringChoice}|${mine?.monitoringChangedAt ? "set" : "null"}`;
          },
          { timeout: 15_000 },
        )
        .toBe("Disabled|set");
    } finally {
      await apiFetch(page, `/api/haproxy/instances/${createdId}`, {
        method: "DELETE",
      });
    }
  });

  test("route bindings of a server can be decided from the server page", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await login(page);
    const instance = await haproxyTestInstance(page);
    await page.goto(`/servers/${instance.serverId}`);
    await expect(
      page.getByText("Published routes and inventory").first(),
    ).toBeVisible({ timeout: 20_000 });
    const panel = page
      .locator("section", { hasText: "Published routes and inventory" })
      .first();
    const rows = panel.locator("tbody tr");
    const bindings = await apiFetch(page, "/api/haproxy/bindings");
    const items = (
      bindings.data as Array<{
        haproxyInstanceId: number;
        status: string;
      }>
    ).filter((item) => item.haproxyInstanceId === instance.id);
    if (items.length === 0) {
      await expect(
        page.getByText("No HAProxy route linked to the inventory yet."),
      ).toBeVisible();
      return;
    }
    await expect(rows.first()).toBeVisible();
    const suggested = rows.filter({ hasText: "Suggested" });
    if ((await suggested.count()) > 0) {
      const first = suggested.first();
      await first.getByRole("button", { name: "Ignore", exact: true }).click();
      await expect(first).toContainText("Ignored", { timeout: 15_000 });
      const after = await apiFetch(page, "/api/haproxy/bindings");
      const ignored = (
        after.data as Array<{
          haproxyInstanceId: number;
          status: string;
        }>
      ).filter(
        (item) =>
          item.haproxyInstanceId === instance.id && item.status === "Ignored",
      );
      expect(ignored.length).toBeGreaterThan(0);
    }
  });

  test("a structured route change goes through preview and apply, then restores", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await login(page);
    const instance = await haproxyTestInstance(page);
    const rawBefore = await apiFetch(
      page,
      `/api/haproxy/instances/${instance.id}/raw`,
    );
    const before = (rawBefore.data as { raw: string }).raw;
    const suffix = randomUUID().slice(0, 8);
    const port = 40000 + Math.floor(Math.random() * 9000);
    let applied = false;
    try {
      await page.goto("/haproxy");
      await page
        .getByRole("button", { name: /haproxy-test/i })
        .first()
        .click();
      await page
        .getByRole("button", { name: "New route / backend", exact: true })
        .click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await dialog
        .getByRole("combobox", { name: "Frontend", exact: true })
        .selectOption({ label: "New frontend" });
      await dialog
        .getByRole("textbox", { name: "Frontend name", exact: true })
        .fill(`fe_e2e_${suffix}`);
      await dialog
        .getByRole("textbox", { name: "Bind", exact: true })
        .fill(`:${port}`);
      await dialog
        .getByRole("combobox", { name: "Backend", exact: true })
        .selectOption({ label: "New backend" });
      await dialog
        .getByRole("textbox", { name: "Backend name", exact: true })
        .fill(`be_e2e_${suffix}`);
      await dialog
        .getByRole("textbox", { name: "Server name", exact: true })
        .fill(`srv_e2e_${suffix}`);
      await dialog
        .getByRole("textbox", { name: "Server address", exact: true })
        .fill("127.0.0.1");
      await dialog
        .getByRole("spinbutton", { name: "Server port", exact: true })
        .fill("19999");
      await dialog
        .getByRole("textbox", { name: "Host", exact: true })
        .fill(`e2e-${suffix}.example`);

      await dialog.getByRole("button", { name: "Apply", exact: true }).click();
      await expect(
        dialog.getByText("Change preview", { exact: true }),
      ).toBeVisible({ timeout: 20_000 });
      await expect(
        dialog.getByText(new RegExp(`fe_e2e_${suffix}`)).first(),
      ).toBeVisible();
      await dialog
        .getByRole("button", { name: "Apply plan", exact: true })
        .click();
      await expect(
        page.getByText("Configuration applied", { exact: true }),
      ).toBeVisible({ timeout: 30_000 });
      applied = true;
      const after = await apiFetch(
        page,
        `/api/haproxy/instances/${instance.id}/raw`,
      );
      expect((after.data as { raw: string }).raw).toContain(
        `frontend fe_e2e_${suffix}`,
      );
    } finally {
      if (applied) {
        const current = await apiFetch(
          page,
          `/api/haproxy/instances/${instance.id}/raw`,
        );
        const version = (current.data as { configurationVersion: number })
          .configurationVersion;
        const restored = await apiFetch(
          page,
          `/api/haproxy/instances/${instance.id}/raw`,
          {
            method: "PUT",
            body: { raw: before },
            headers: { "If-Match": String(version ?? "") },
          },
        );
        expect(restored.status, JSON.stringify(restored.data)).toBeLessThan(
          300,
        );
      }
    }
  });
});
