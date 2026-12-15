import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "../../lib/i18n";
import { EnvironmentDetailPage } from "./EnvironmentsPage";

vi.mock("../../app/AuthProvider", () => ({
  useAuth: () => ({ session: { csrfToken: "csrf" } }),
}));

vi.mock("../../lib/useServerAccess", () => ({
  useIsSystemAdmin: () => true,
}));

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const page = <T,>(items: T[]) => ({
  items,
  total: items.length,
  page: 1,
  pageSize: 200,
});

const requested: string[] = [];

describe("EnvironmentDetailPage", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    requested.length = 0;
  });

  it("reads group roles by the provider-environment ids, not the environment id", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        requested.push(url);
        if (url.endsWith("/api/environments/1"))
          return json({ id: 1, name: "PRE", description: "" });
        if (url.includes("/api/providers")) return json(page([]));
        if (url.includes("/api/groups"))
          return json(page([{ id: 5, name: "Ops" }]));
        if (url.includes("/api/roles"))
          return json(
            page([
              {
                id: 7,
                name: "ServerAdmin",
                label: "ServerAdmin",
                scopeEnum: "Environment",
              },
            ]),
          );
        if (url.includes("/api/provider-environments?environmentId=1"))
          return json(
            page([
              { id: 23, providerId: 1, providerName: "AWS", serverCount: 2 },
              { id: 24, providerId: 2, providerName: "Azure", serverCount: 0 },
            ]),
          );
        if (url.includes("/api/provider-environments/23/group-roles"))
          return json(
            page([
              {
                id: 99,
                providerEnvironmentId: 23,
                groupId: 5,
                groupName: "Ops",
                roleId: 7,
                roleName: "ServerAdmin",
              },
            ]),
          );
        if (url.includes("/api/provider-environments/24/group-roles"))
          return json(page([]));
        throw new Error(`unexpected fetch ${url}`);
      }),
    );

    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <LanguageProvider initialLanguage="en">
          <MemoryRouter initialEntries={["/environments/1"]}>
            <Routes>
              <Route
                path="/environments/:id"
                element={<EnvironmentDetailPage />}
              />
            </Routes>
          </MemoryRouter>
        </LanguageProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("ServerAdmin")).toBeInTheDocument();
    expect(screen.getByText("Ops")).toBeInTheDocument();
    expect(screen.getAllByText("AWS")).toHaveLength(2);
    expect(screen.queryByText("Loading…")).not.toBeInTheDocument();
    expect(
      requested.some((url) =>
        url.includes("/api/provider-environments/1/group-roles"),
      ),
    ).toBe(false);
    expect(
      requested.some((url) =>
        url.includes("/api/provider-environments/23/group-roles"),
      ),
    ).toBe(true);
  });
});
