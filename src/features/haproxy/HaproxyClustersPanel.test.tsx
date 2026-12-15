import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getHaproxyClusters, type HaproxyCluster } from "../../lib/haproxy";
import { LanguageProvider } from "../../lib/i18n";
import { HaproxyClustersPanel } from "./HaproxyClustersPanel";

vi.mock("../../app/AuthProvider", () => ({
  useAuth: () => ({ session: { csrfToken: "csrf" } }),
}));

const cluster = (overrides: Partial<HaproxyCluster> = {}): HaproxyCluster => ({
  id: 7,
  providerEnvironmentId: 1,
  name: "prod-haproxy",
  mode: "active-passive",
  vip: "10.0.0.10",
  notes: "VIP condiviso",
  instanceCount: 2,
  divergent: false,
  lastPlanId: null,
  ...overrides,
});

vi.mock("../../lib/haproxy", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/haproxy")>();
  return {
    ...actual,
    getHaproxyClusters: vi.fn(async () => [cluster()]),
    getHaproxyClusterConsistency: vi.fn(async () => ({
      clusterId: 7,
      consistent: true as boolean | null,
      nodes: [],
    })),
    updateHaproxyCluster: vi.fn(async () => cluster()),
    deleteHaproxyCluster: vi.fn(async () => undefined),
    runHaproxyClusterAction: vi.fn(async () => ({
      clusterId: 7,
      activeInstanceId: 1,
      nodes: [],
    })),
  };
});

function instance(
  overrides: Partial<import("../../lib/haproxy").HaproxyInstance>,
): import("../../lib/haproxy").HaproxyInstance {
  return {
    id: 1,
    serverId: 1,
    serverName: "srv-1",
    providerEnvironmentId: 1,
    environmentLabel: "Prod / IT",
    serverApplicationId: null,
    clusterId: 7,
    clusterName: "prod-haproxy",
    haRole: "Primary",
    name: "haproxy-1",
    baseUrl: "https://127.0.0.1:5555",
    transport: "SshForward",
    apiHost: "127.0.0.1",
    apiPort: 5555,
    apiVersion: "v3",
    effectiveApiVersion: "v3",
    monitoringChoice: "Enabled",
    discoveryStatus: "Found",
    detectedVersion: "3.2",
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
    username: "admin",
    statsUsername: null,
    statsBaseUrl: null,
    caPem: null,
    hasCredentials: true,
    allowSelfSigned: false,
    configurationVersion: 3,
    monitoringChangedAt: null,
    ...overrides,
  };
}

function renderPanel(
  overrides: { canOperate?: boolean; clusters?: HaproxyCluster[] } = {},
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  if (overrides.clusters) {
    vi.mocked(getHaproxyClusters).mockResolvedValueOnce(overrides.clusters);
  }
  return render(
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <HaproxyClustersPanel
          instances={[instance({})]}
          canOperate={overrides.canOperate ?? true}
          latestPlanId={null}
          planNodes={null}
          onApplyPlan={() => undefined}
        />
      </LanguageProvider>
    </QueryClientProvider>,
  );
}

describe("HaproxyClustersPanel", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows mode, VIP, notes and the node count of a cluster", async () => {
    renderPanel();

    expect(await screen.findByText("prod-haproxy")).toBeTruthy();
    expect(screen.getByText("Active-passive")).toBeTruthy();
    expect(screen.getByText("VIP 10.0.0.10")).toBeTruthy();
    expect(screen.getByText("VIP condiviso")).toBeTruthy();
    expect(screen.getByText("2 nodes")).toBeTruthy();
    expect(screen.getByText("haproxy-1")).toBeTruthy();
  });

  it("marks a divergent cluster and explains why", async () => {
    renderPanel({ clusters: [cluster({ divergent: true })] });

    const badge = await screen.findByText("Divergent");
    expect(badge).toBeTruthy();
    expect(badge.getAttribute("title")).toContain("rollback did not succeed");
  });

  it("hides the write actions without the operate permission", async () => {
    renderPanel({ canOperate: false });

    await screen.findByText("prod-haproxy");
    expect(screen.queryByText("Edit")).toBeNull();
    expect(screen.queryByText("Apply to cluster")).toBeNull();
    expect(screen.getByText("ServerAdmin permission required")).toBeTruthy();
  });

  it("opens the edit dialog with the current values", async () => {
    renderPanel();

    await screen.findByText("prod-haproxy");
    fireEvent.click(screen.getByText("Edit"));
    expect(screen.getByText("Edit cluster")).toBeTruthy();
    expect(
      (screen.getByDisplayValue("prod-haproxy") as HTMLInputElement).value,
    ).toBe("prod-haproxy");
    expect(
      (screen.getByDisplayValue("10.0.0.10") as HTMLInputElement).value,
    ).toBe("10.0.0.10");
  });

  it("shows a consistent configuration badge when the nodes match", async () => {
    renderPanel();

    expect(
      await screen.findByText("Configuration consistent"),
    ).toBeInTheDocument();
  });

  it("lists the nodes when the configuration differs", async () => {
    vi.mocked(
      (await import("../../lib/haproxy")).getHaproxyClusterConsistency,
    ).mockResolvedValueOnce({
      clusterId: 7,
      consistent: false,
      nodes: [
        { instanceId: 1, name: "haproxy-1", configHash: "aaa", reason: null },
        { instanceId: 2, name: "haproxy-2", configHash: "bbb", reason: null },
      ],
    });
    renderPanel();

    expect(
      await screen.findByText("Configuration differs between nodes"),
    ).toBeInTheDocument();
    expect(screen.getByText("haproxy-1: aaa")).toBeInTheDocument();
    expect(screen.getByText("haproxy-2: bbb")).toBeInTheDocument();
  });

  it("reports an unavailable node instead of a verdict", async () => {
    vi.mocked(
      (await import("../../lib/haproxy")).getHaproxyClusterConsistency,
    ).mockResolvedValueOnce({
      clusterId: 7,
      consistent: null,
      nodes: [
        { instanceId: 1, name: "haproxy-1", configHash: "aaa", reason: null },
        {
          instanceId: 2,
          name: "haproxy-2",
          configHash: null,
          reason: "Data Plane API non raggiungibile.",
        },
      ],
    });
    renderPanel();

    expect(await screen.findByText("Consistency unknown")).toBeInTheDocument();
    expect(
      screen.getByText("haproxy-2: Data Plane API non raggiungibile."),
    ).toBeInTheDocument();
  });
});
