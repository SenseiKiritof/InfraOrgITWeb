import { expect, type Page } from "@playwright/test";

export async function login(page: Page) {
  await page.goto("/auth/login");
  await page.waitForURL(/\/realms\/infraorgit/);
  await page.fill("#username", process.env.E2E_USERNAME ?? "admin");
  await page.fill("#password", process.env.E2E_PASSWORD ?? "dev-admin");
  await page.click("#kc-login");
  await expect(page.getByRole("heading", { name: "InfraOrgIT" })).toBeVisible();
}

export async function apiFetch(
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

type HaproxyTestInstance = { id: number; name: string; serverId: number };

function itemsOf(data: unknown): unknown[] {
  if (Array.isArray(data)) return data;
  const items = (data as { items?: unknown } | null)?.items;
  return Array.isArray(items) ? items : [];
}

async function findHaproxyTestInstance(
  page: Page,
): Promise<HaproxyTestInstance | undefined> {
  const response = await apiFetch(page, "/api/haproxy/instances");
  if (response.status !== 200)
    throw new Error(
      `GET /api/haproxy/instances: ${response.status} ${JSON.stringify(response.data)}`,
    );
  return (itemsOf(response.data) as HaproxyTestInstance[]).find((item) =>
    /haproxy-test/i.test(item.name),
  );
}

/**
 * Returns the instance that points at the tools/haproxy-test fixture. On a
 * clean database (CI) the server and ServerAdmin grant come from
 * e2e/fixtures/haproxy-test-seed.sql; the instance is created here so the API
 * encrypts the fixture credential with the local key.
 */
export async function ensureHaproxyTestInstance(
  page: Page,
): Promise<HaproxyTestInstance> {
  const existing = await findHaproxyTestInstance(page);
  if (existing) return existing;

  const servers = await apiFetch(
    page,
    "/api/servers?q=e2e-haproxy&pageSize=50",
  );
  if (servers.status !== 200)
    throw new Error(
      `GET /api/servers: ${servers.status} ${JSON.stringify(servers.data)}`,
    );
  const server = (
    itemsOf(servers.data) as Array<{ id: number; name: string }>
  ).find((item) => item.name === "e2e-haproxy");
  if (!server)
    throw new Error(
      "haproxy-test fixture not seeded: apply InfraOrgITWeb/e2e/fixtures/haproxy-test-seed.sql",
    );

  const created = await apiFetch(page, "/api/haproxy/instances", {
    method: "POST",
    body: {
      serverId: server.id,
      name: "haproxy-test",
      baseUrl: "https://127.0.0.1:15556",
      transport: "Direct",
      apiHost: "127.0.0.1",
      apiPort: 15556,
      apiVersion: "v3",
      username: "admin",
      allowSelfSigned: true,
    },
  });
  if (created.status !== 201)
    throw new Error(
      `POST /api/haproxy/instances: ${created.status} ${JSON.stringify(created.data)}`,
    );
  const id = (created.data as { id: number }).id;

  const secret = await apiFetch(page, `/api/haproxy/instances/${id}/secrets`, {
    method: "PUT",
    body: { password: "local-test" },
  });
  if (secret.status >= 300)
    throw new Error(
      `PUT /api/haproxy/instances/${id}/secrets: ${secret.status} ${JSON.stringify(secret.data)}`,
    );

  const monitoring = await apiFetch(
    page,
    `/api/haproxy/instances/${id}/monitoring`,
    { method: "PUT", body: { choice: "Disabled" } },
  );
  if (monitoring.status >= 300)
    throw new Error(
      `PUT /api/haproxy/instances/${id}/monitoring: ${monitoring.status} ${JSON.stringify(monitoring.data)}`,
    );

  return { id, name: "haproxy-test", serverId: server.id };
}
