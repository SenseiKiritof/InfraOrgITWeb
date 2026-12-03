import { expect, type Page } from "@playwright/test";

async function searchRow(page: Page, name: string) {
  const search = page.getByRole("textbox", { name: "Search" });
  if (await search.count()) {
    await search.fill(name);
    await page.getByRole("button", { name: "Search" }).click();
  }
  return page.getByRole("row", { name });
}

/** Opens the detail page of the first row matching `name`; returns its path. */
async function openRowPath(page: Page, path: string, name: string) {
  await page.goto(path);
  const row = await searchRow(page, name);
  if ((await row.count()) === 0) return null;
  const open = row.getByRole("link", { name: "Open" });
  if ((await open.count()) === 0) return null;
  await open.first().click();
  return new URL(page.url()).pathname;
}

/**
 * Deletes the row matching `name` from the list at `path`, if present.
 * Entities without a Delete action (e.g. environments) are left alone.
 */
export async function deleteBySearch(page: Page, path: string, name: string) {
  if (!name) return;
  await page.goto(path);
  const row = await searchRow(page, name);
  if ((await row.count()) === 0) return;
  const remove = row.getByRole("button", { name: "Delete" });
  if ((await remove.count()) === 0) return;
  page.once("dialog", (dialog) => void dialog.accept());
  await remove.first().click();
  await expect(row).toHaveCount(0);
}

/** Deletes every version of an application: the application cannot go otherwise. */
export async function deleteApplicationVersions(
  page: Page,
  application: string,
) {
  if (!application) return;
  const path = await openRowPath(page, "/applications", application);
  if (!path) return;
  const versions = await page
    .getByRole("cell", { name: /^\d+\.\d+\.\d+$/ })
    .allTextContents();
  for (const version of versions) await deleteBySearch(page, path, version);
}

/** Removes the provider link: the provider cannot be deleted while linked. */
export async function deleteProviderLink(
  page: Page,
  environment: string,
  provider: string,
) {
  if (!environment || !provider) return;
  const path = await openRowPath(page, "/environments", environment);
  if (!path) return;
  await deleteBySearch(page, path, provider);
}

/**
 * Deletes an environment through the API: the UI has no delete action for it.
 */
export async function deleteEnvironment(page: Page, name: string) {
  if (!name) return;
  await page.evaluate(async (target) => {
    const session = await fetch("/api/session").then((response) =>
      response.json(),
    );
    const list = await fetch(
      `/api/environments?q=${encodeURIComponent(target)}&pageSize=50`,
      { credentials: "include" },
    ).then((response) => response.json());
    const row = (list.items ?? []).find(
      (item: { id: number; name: string }) => item.name === target,
    );
    if (!row) return;
    await fetch(`/api/environments/${row.id}`, {
      method: "DELETE",
      credentials: "include",
      headers: { "X-CSRF-Token": session.csrfToken },
    });
  }, name);
}

/**
 * Runs cleanup steps, ignoring the ones lost with the session: a test that
 * failed at login must not be masked by cleanup errors. Other errors surface.
 */
export async function cleanupAll(
  page: Page,
  steps: Array<() => Promise<void>>,
) {
  try {
    for (const step of steps) await step();
  } catch (error) {
    if (/\/auth\/login|realms\/infraorgit/.test(page.url())) return;
    throw error;
  }
}
