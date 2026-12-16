import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  HaproxyDiscoveryItem,
  HaproxyInstance,
  HaproxyServer,
} from "../../lib/haproxy";
import {
  getHaproxyDiscovery,
  getHaproxyInstances,
  getHaproxyMetricsSeries,
  getHaproxyServers,
  setHaproxyMonitoring,
  setHaproxyServerState,
} from "../../lib/haproxy";
import { LanguageProvider } from "../../lib/i18n";
import { HaproxyPage } from "./HaproxyPage";

vi.mock("../../app/AuthProvider", () => ({
  useAuth: () => ({ session: { csrfToken: "csrf" } }),
}));

vi.mock("../../lib/useServerAccess", () => ({
  useServerAccess: () => ({
    data: { adminEnvironmentIds: [1], operatorEnvironmentIds: [1] },
  }),
  useIsSystemAdmin: () => true,
}));

vi.mock("../../lib/haproxy", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/haproxy")>();
  return {
    ...actual,
    getHaproxyInstances: vi.fn(),
    getHaproxyServers: vi.fn(async () => []),
    getHaproxyRoutes: vi.fn(async () => []),
    getHaproxyLive: vi.fn(async () => ({
      at: "2026-12-09T10:00:00Z",
      series: [],
      process: null,
    })),
    getHaproxyMetrics: vi.fn(async () => []),
    getHaproxyMetricsSeries: vi.fn(async () => []),
    getHaproxyProtocol: vi.fn(async () => []),
    getHaproxyConfiguration: vi.fn(async () => ({
      raw: "",
      global: null,
      defaults: [],
      frontends: [],
      backends: [],
      reloads: [],
      configurationVersion: null,
    })),
    getHaproxyRaw: vi.fn(async () => ({
      raw: "",
      configurationVersion: null,
    })),
    getHaproxyCertificates: vi.fn(async () => []),
    getHaproxySnapshots: vi.fn(async () => []),
    rollbackHaproxySnapshot: vi.fn(),
    getHaproxyDeployments: vi.fn(async () => []),
    getHaproxyDiscovery: vi.fn(async () => []),
    runHaproxyDiscovery: vi.fn(async () => ({ started: true })),
    setHaproxyMonitoring: vi.fn(async () => undefined),
    setHaproxyServerState: vi.fn(async () => undefined),
    refreshHaproxyInstance: vi.fn(async () => undefined),
    uploadHaproxyCertificate: vi.fn(),
    replaceHaproxyCertificate: vi.fn(),
    deleteHaproxyCertificate: vi.fn(),
    deleteHaproxyRoute: vi.fn(),
  };
});

const instance: HaproxyInstance = {
  id: 1,
  serverId: 2,
  serverName: "lb-main",
  providerEnvironmentId: 1,
  environmentLabel: "Prod",
  serverApplicationId: null,
  clusterId: null,
  clusterName: null,
  name: "haproxy-main",
  baseUrl: "https://lb-main:9000",
  transport: "Direct",
  apiHost: "lb-main",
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
  serverCount: 1,
  certificateCount: 0,
  username: null,
  statsUsername: null,
  statsBaseUrl: "http://stats.local",
  caPem: null,
  hasCredentials: false,
  allowSelfSigned: false,
  configurationVersion: null,
};

const server: HaproxyServer = {
  id: 1,
  backend: "be_app",
  server: "srv-1",
  address: "10.0.0.11:8080",
  status: "UP",
  checkStatus: "UP",
  weight: 100,
  collectedAt: "2026-12-09T10:00:00Z",
  applicationNames: [],
  configured: true,
  runtime: true,
};

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <LanguageProvider initialLanguage="it">
        <MemoryRouter>
          <HaproxyPage />
        </MemoryRouter>
      </LanguageProvider>
    </QueryClientProvider>,
  );
}

async function openServerRow() {
  fireEvent.click(await screen.findByRole("button", { name: "Server" }));
  const cell = await screen.findByText("srv-1");
  const row = cell.closest("tr");
  if (!row) throw new Error("riga server non trovata");
  return row;
}

describe("HaproxyPage server actions", () => {
  let confirm: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.mocked(getHaproxyInstances).mockResolvedValue([instance]);
    vi.mocked(getHaproxyServers).mockResolvedValue([server]);
    confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("runs drain after confirmation", async () => {
    const consoleError = vi.spyOn(console, "error");
    renderPage();
    const row = await openServerRow();

    const select = within(row).getByRole("combobox", { name: "Azioni" });
    expect(select).toBeInTheDocument();

    fireEvent.change(select, { target: { value: "drain" } });

    await waitFor(() =>
      expect(setHaproxyServerState).toHaveBeenCalledWith(
        1,
        "be_app",
        "srv-1",
        "drain",
        "csrf",
      ),
    );
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("skips the call when the confirmation is refused", async () => {
    confirm.mockReturnValue(false);
    renderPage();
    const row = await openServerRow();

    fireEvent.change(within(row).getByRole("combobox", { name: "Azioni" }), {
      target: { value: "drain" },
    });

    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(setHaproxyServerState).not.toHaveBeenCalled();
  });

  it("disables stats-only actions when stats are unavailable", async () => {
    vi.mocked(getHaproxyInstances).mockResolvedValue([
      { ...instance, statsBaseUrl: null },
    ]);
    renderPage();
    const row = await openServerRow();

    const option = within(row).getByRole("option", {
      name: "check-on",
    }) as HTMLOptionElement;
    expect(option.disabled).toBe(true);
  });
});

const discoveredItem: HaproxyDiscoveryItem = {
  id: 9,
  serverId: 2,
  serverName: "lb-main",
  providerEnvironmentId: 1,
  environmentLabel: "Prod",
  name: "haproxy-nuovo",
  baseUrl: "https://lb-main:9000",
  transport: "Direct",
  apiVersion: "v3",
  monitoringChoice: "Undecided",
  discoveryStatus: "Found",
  detectedVersion: "2.9",
  detectedConfigPath: null,
  lastSeenAt: null,
  monitoringChangedAt: null,
};

describe("HaproxyPage discovery panel", () => {
  beforeEach(() => {
    vi.mocked(getHaproxyInstances).mockResolvedValue([]);
    vi.mocked(getHaproxyDiscovery).mockResolvedValue([discoveredItem]);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("shows the pending banner and enables a candidate from the panel", async () => {
    renderPage();

    expect(await screen.findByText("1 istanze rilevate")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Rilevati" }));
    expect(await screen.findByText("haproxy-nuovo")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Abilita" }));

    await waitFor(() =>
      expect(setHaproxyMonitoring).toHaveBeenCalledWith(9, "Enabled", "csrf"),
    );
  });
});

describe("HaproxyPage historical series", () => {
  beforeEach(() => {
    vi.mocked(getHaproxyInstances).mockResolvedValue([instance]);
    vi.mocked(getHaproxyServers).mockResolvedValue([]);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("marks backends no longer in configuration", async () => {
    vi.mocked(getHaproxyMetricsSeries).mockImplementation(
      async (_id, _minutes, kind, summary) =>
        kind === "backend" && summary
          ? [
              {
                proxy: "be_old",
                server: "",
                points: [],
                inConfiguration: false,
              },
            ]
          : [],
    );
    renderPage();

    expect(await screen.findByText("be_old")).toBeInTheDocument();
    expect(screen.getByText("non più in configurazione")).toBeInTheDocument();
    await waitFor(() =>
      expect(getHaproxyMetricsSeries).toHaveBeenCalledWith(
        1,
        129600,
        "backend",
        true,
      ),
    );
  });

  it("does not duplicate historical backends still in configuration", async () => {
    vi.mocked(getHaproxyMetricsSeries).mockResolvedValue([
      { proxy: "be_old", server: "", points: [], inConfiguration: true },
    ]);
    renderPage();

    await waitFor(() =>
      expect(getHaproxyMetricsSeries).toHaveBeenCalledWith(
        1,
        129600,
        "backend",
        true,
      ),
    );
    expect(screen.queryByText("be_old")).not.toBeInTheDocument();
  });
});
