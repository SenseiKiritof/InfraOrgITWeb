import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  HaproxyCertificate,
  HaproxyConfiguration,
  HaproxyDeployment,
  HaproxyInstance,
  HaproxyRoute,
} from "../../lib/haproxy";
import { LanguageProvider } from "../../lib/i18n";
import { HaproxyConfigModal } from "./HaproxyConfigModal";

const instance: HaproxyInstance = {
  id: 5,
  serverId: 2,
  serverName: "lb-01",
  providerEnvironmentId: 3,
  environmentLabel: "Test",
  serverApplicationId: null,
  clusterId: null,
  clusterName: null,
  name: "haproxy-test",
  baseUrl: "https://lb-01:9000",
  transport: "Direct",
  apiHost: "lb-01",
  apiPort: 9000,
  apiVersion: "v3",
  effectiveApiVersion: "v3",
  monitoringChoice: "Enabled",
  monitoringChangedAt: null,
  discoveryStatus: "Ready",
  detectedVersion: "2.9",
  detectedConfigPath: "/etc/haproxy/haproxy.cfg",
  lastSeenAt: null,
  lastTestAt: null,
  lastTestStatus: null,
  lastTestDetail: null,
  lastRefreshAt: null,
  lastRefreshStatus: null,
  lastRefreshDetail: null,
  routeCount: 0,
  serverCount: 0,
  certificateCount: 0,
  username: null,
  statsUsername: null,
  statsBaseUrl: null,
  caPem: null,
  hasCredentials: false,
  allowSelfSigned: false,
  configurationVersion: null,
};

const existingRoute: HaproxyRoute = {
  id: 1,
  frontend: "fe_main",
  bind: ":443",
  mode: "http",
  host: "app.example.com",
  path: "/",
  backend: "be_app",
  isDefault: false,
  rawCondition: null,
  configurationVersion: null,
  collectedAt: "2026-01-01T00:00:00Z",
  proxyRouteId: null,
  proxyRouteLabel: null,
  applicationName: null,
  hostPort: null,
};

const secondRoute: HaproxyRoute = {
  ...existingRoute,
  id: 2,
  backend: "be_other",
  host: "other.example.com",
};

const defaultRoute: HaproxyRoute = {
  ...existingRoute,
  id: 1,
  isDefault: true,
  host: "",
  rawCondition: "default_backend",
  backend: "be_app",
  mode: "http",
};

const bindConfiguration: HaproxyConfiguration = {
  raw: "",
  global: null,
  defaults: [],
  frontends: [
    {
      name: "fe_main",
      binds: { b1: { name: "b1", address: "*", port: 443 } },
    },
  ],
  backends: [],
  reloads: [],
  configurationVersion: null,
};

const certificate: HaproxyCertificate = {
  id: 1,
  storageName: "app",
  path: "/etc/ssl/app.pem",
  domains: "app.test",
  issuer: "CA",
  notBefore: null,
  notAfter: null,
  size: 100,
  collectedAt: "2026-01-01T00:00:00Z",
  expiring30: false,
  expiring7: false,
};

function renderModal(
  routes: HaproxyRoute[],
  onApplied = vi.fn(),
  route: HaproxyRoute | null = null,
  overrides: {
    certificates?: HaproxyCertificate[];
    deployments?: HaproxyDeployment[];
    deploymentsLoading?: boolean;
    configuration?: HaproxyConfiguration | null;
  } = {},
) {
  render(
    <LanguageProvider initialLanguage="en">
      <HaproxyConfigModal
        instance={instance}
        routes={routes}
        route={route}
        configuration={overrides.configuration ?? null}
        certificates={overrides.certificates ?? []}
        deployments={overrides.deployments ?? []}
        deploymentsLoading={overrides.deploymentsLoading ?? false}
        csrf="csrf"
        configurationVersion={null}
        onClose={() => {}}
        onApplied={onApplied}
      />
    </LanguageProvider>,
  );
  return onApplied;
}

async function applyAndConfirm() {
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  fireEvent.click(await screen.findByRole("button", { name: "Apply plan" }));
}

describe("HaproxyConfigModal", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: RequestInfo | URL) => {
        const body = String(url).includes("/changes/preview")
          ? {
              planId: 42,
              expiresAt: "2026-12-10T10:00:00Z",
              diff: [{ type: "add", text: "backend be_app" }],
              warnings: [],
            }
          : { planId: 42, status: "Applied" };
        return new Response(JSON.stringify(body), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("defaults to new frontend and backend and submits", async () => {
    const onApplied = renderModal([]);

    expect(screen.getByText(/No existing frontend/)).toBeTruthy();
    expect(screen.getByText(/No existing backend/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Frontend name"), {
      target: { value: "fe_app" },
    });
    fireEvent.change(screen.getByLabelText("Backend name"), {
      target: { value: "be_app" },
    });
    fireEvent.change(screen.getByLabelText("Server address"), {
      target: { value: "10.0.0.5" },
    });
    fireEvent.change(screen.getByLabelText("Host"), {
      target: { value: "app.example.com" },
    });
    await applyAndConfirm();

    await waitFor(() =>
      expect(screen.getByText("Configuration applied")).toBeTruthy(),
    );
    const call = vi.mocked(fetch).mock.calls[0];
    expect(String(call[0])).toBe("/api/haproxy/instances/5/changes/preview");
    const body = JSON.parse(String(call[1]?.body));
    expect(body.newFrontend).toBe(true);
    expect(body.newBackend).toBe(true);
    expect(body.frontendName).toBe("fe_app");
    expect(body.backendName).toBe("be_app");
    expect(body.serverAddress).toBe("10.0.0.5");
    expect(body.host).toBe("app.example.com");
    expect(onApplied).toHaveBeenCalled();
  });

  it("defaults to existing entries and requires the host", async () => {
    const onApplied = renderModal([existingRoute]);

    fireEvent.click(screen.getByLabelText("Create a new backend"));

    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(screen.getByRole("alert").textContent).toContain(
      "Host is required for an existing frontend.",
    );
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Host"), {
      target: { value: "app.example.com" },
    });
    await applyAndConfirm();

    await waitFor(() => expect(onApplied).toHaveBeenCalled());
    const body = JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body));
    expect(body.newFrontend).toBe(false);
    expect(body.newBackend).toBe(false);
    expect(body.frontendName).toBe("fe_main");
    expect(body.backendName).toBe("be_app");
  });

  it("shows the API error without calling onApplied", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ detail: "Config non valida" }), {
            status: 422,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    );
    const onApplied = renderModal([]);

    fireEvent.change(screen.getByLabelText("Frontend name"), {
      target: { value: "fe_app" },
    });
    fireEvent.change(screen.getByLabelText("Backend name"), {
      target: { value: "be_app" },
    });
    fireEvent.change(screen.getByLabelText("Server address"), {
      target: { value: "10.0.0.5" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain(
        "Config non valida",
      ),
    );
    expect(onApplied).not.toHaveBeenCalled();
  });

  it("hides single-value selects", () => {
    renderModal([existingRoute]);

    expect(screen.queryByLabelText("Frontend")).toBeNull();
    expect(screen.queryByLabelText("Backend")).toBeNull();

    const createFrontend = screen.getByLabelText(
      "Create a new frontend",
    ) as HTMLInputElement;
    expect(createFrontend.checked).toBe(false);
    expect(screen.queryByLabelText("Frontend name")).toBeNull();

    fireEvent.click(createFrontend);
    expect(screen.getByLabelText("Frontend name")).toBeTruthy();
  });

  it("edits an existing route", async () => {
    const onApplied = renderModal(
      [existingRoute, secondRoute],
      vi.fn(),
      existingRoute,
    );

    expect(screen.getByText("Edit route")).toBeTruthy();
    expect(screen.queryByLabelText("Frontend")).toBeNull();
    expect((screen.getByLabelText("Host") as HTMLInputElement).value).toBe(
      "app.example.com",
    );
    expect((screen.getByLabelText("Path") as HTMLInputElement).value).toBe("/");

    fireEvent.change(screen.getByLabelText("Host"), {
      target: { value: "new.example.com" },
    });
    fireEvent.change(screen.getByLabelText("Path"), {
      target: { value: "/api" },
    });
    fireEvent.change(screen.getByLabelText("Backend"), {
      target: { value: "be_other" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(screen.getByText("Configuration applied")).toBeTruthy(),
    );
    const call = vi.mocked(fetch).mock.calls[0];
    expect(String(call[0])).toBe("/api/haproxy/instances/5/routes");
    expect(call[1]?.method).toBe("PUT");
    expect(JSON.parse(String(call[1]?.body))).toEqual({
      key: {
        frontend: "fe_main",
        bind: ":443",
        mode: "http",
        host: "app.example.com",
        path: "/",
        backend: "be_app",
        isDefault: false,
        rawCondition: null,
      },
      input: {
        host: "new.example.com",
        path: "/api",
        backendName: "be_other",
      },
    });
    expect(onApplied).toHaveBeenCalled();
  });

  it("edits the default route backend only", async () => {
    const onApplied = renderModal(
      [existingRoute, secondRoute],
      vi.fn(),
      defaultRoute,
    );

    expect(screen.getByText("Edit default backend")).toBeTruthy();
    expect(screen.queryByLabelText("Host")).toBeNull();
    expect(screen.queryByLabelText("Path")).toBeNull();
    expect((screen.getByLabelText("Backend") as HTMLSelectElement).value).toBe(
      "be_app",
    );

    fireEvent.change(screen.getByLabelText("Backend"), {
      target: { value: "be_other" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(screen.getByText("Configuration applied")).toBeTruthy(),
    );
    const call = vi.mocked(fetch).mock.calls[0];
    expect(String(call[0])).toBe("/api/haproxy/instances/5/routes");
    expect(call[1]?.method).toBe("PUT");
    expect(JSON.parse(String(call[1]?.body))).toEqual({
      key: {
        frontend: "fe_main",
        bind: ":443",
        mode: "http",
        host: "",
        path: "/",
        backend: "be_app",
        isDefault: true,
        rawCondition: "default_backend",
      },
      input: { host: "", path: "/", backendName: "be_other" },
    });
    expect(onApplied).toHaveBeenCalled();
  });

  it("resets the create form after editing", () => {
    const { unmount } = render(
      <LanguageProvider initialLanguage="en">
        <HaproxyConfigModal
          instance={instance}
          routes={[existingRoute]}
          route={existingRoute}
          certificates={[]}
          deployments={[]}
          deploymentsLoading={false}
          csrf="csrf"
          configurationVersion={null}
          onClose={() => {}}
          onApplied={() => {}}
        />
      </LanguageProvider>,
    );
    expect(screen.getByText("Edit route")).toBeTruthy();
    unmount();

    render(
      <LanguageProvider initialLanguage="en">
        <HaproxyConfigModal
          instance={instance}
          routes={[existingRoute]}
          route={null}
          certificates={[]}
          deployments={[]}
          deploymentsLoading={false}
          csrf="csrf"
          configurationVersion={null}
          onClose={() => {}}
          onApplied={() => {}}
        />
      </LanguageProvider>,
    );

    expect(screen.getByText("New route / backend")).toBeTruthy();
    expect((screen.getByLabelText("Host") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Path") as HTMLInputElement).value).toBe("/");
    expect(screen.getByLabelText("Backend name")).toBeTruthy();
    expect(screen.queryByDisplayValue("app.example.com")).toBeNull();
  });

  it("rejects a bind already used by another frontend", () => {
    renderModal([], vi.fn(), null, { configuration: bindConfiguration });

    fireEvent.change(screen.getByLabelText("Frontend name"), {
      target: { value: "fe_x" },
    });
    fireEvent.change(screen.getByLabelText("Backend name"), {
      target: { value: "be_x" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

    expect(screen.getByRole("alert").textContent).toContain(
      "The bind is already used by another frontend.",
    );
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });

  it("requires a certificate when SSL is enabled", () => {
    renderModal([]);

    fireEvent.change(screen.getByLabelText("Frontend name"), {
      target: { value: "fe_x" },
    });
    fireEvent.change(screen.getByLabelText("Backend name"), {
      target: { value: "be_x" },
    });
    fireEvent.click(screen.getByLabelText("SSL"));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

    expect(screen.getByRole("alert").textContent).toContain(
      "Select a certificate for the SSL bind.",
    );
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });

  it("warns when the backend server is not in the inventory", () => {
    renderModal([]);

    fireEvent.change(screen.getByLabelText("Server address"), {
      target: { value: "10.0.0.9" },
    });
    fireEvent.change(screen.getByLabelText("Server port"), {
      target: { value: "9999" },
    });

    expect(
      screen.getByText("No deployment in inventory for 10.0.0.9:9999."),
    ).toBeTruthy();
  });

  it("offers a configured backend that has no route", () => {
    renderModal([existingRoute], vi.fn(), null, {
      configuration: {
        raw: "",
        global: {},
        defaults: [],
        frontends: [],
        backends: [
          { name: "be_app", mode: "http" },
          { name: "be_orphan", mode: "tcp" },
        ],
        reloads: [],
        configurationVersion: null,
      },
    });

    const backend = screen.getByLabelText("Backend") as HTMLSelectElement;
    const values = [...backend.options].map((option) => option.value);
    expect(values).toContain("be_orphan");
    expect(values).toContain("be_app");
  });

  it("submits the SSL bind attributes", async () => {
    const onApplied = renderModal([], vi.fn(), null, {
      certificates: [certificate],
    });

    fireEvent.change(screen.getByLabelText("Frontend name"), {
      target: { value: "fe_app" },
    });
    fireEvent.change(screen.getByLabelText("Backend name"), {
      target: { value: "be_app" },
    });
    fireEvent.change(screen.getByLabelText("Server address"), {
      target: { value: "10.0.0.5" },
    });
    fireEvent.change(screen.getByLabelText("Host"), {
      target: { value: "app.test" },
    });
    fireEvent.click(screen.getByLabelText("SSL"));
    await applyAndConfirm();

    await waitFor(() =>
      expect(screen.getByText("Configuration applied")).toBeTruthy(),
    );
    const body = JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body));
    expect(body.bindSsl).toBe(true);
    expect(body.sslCertificate).toBe("/etc/ssl/app.pem");
    expect(body.alpn).toBe("h2,http/1.1");
    expect(onApplied).toHaveBeenCalled();
  });
});
