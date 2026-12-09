import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createHaproxyInstance,
  deleteHaproxyInstance,
  getHaproxyInstances,
  setHaproxyMonitoring,
} from "../../lib/haproxy";
import { LanguageProvider } from "../../lib/i18n";
import { HaproxyServerCard } from "./HaproxyServerCard";

vi.mock("../../app/AuthProvider", () => ({
  useAuth: () => ({ session: { csrfToken: "csrf" } }),
}));

vi.mock("../../lib/haproxy", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/haproxy")>();
  return {
    ...actual,
    getHaproxyInstances: vi.fn(async () => []),
    getHaproxyClusters: vi.fn(async () => []),
    setHaproxyMonitoring: vi.fn(async () => undefined),
    createHaproxyInstance: vi.fn(async () => undefined),
    deleteHaproxyInstance: vi.fn(async () => undefined),
    runHaproxyDiscovery: vi.fn(async () => ({ started: true })),
  };
});

function instance(
  overrides: Partial<import("../../lib/haproxy").HaproxyInstance>,
): import("../../lib/haproxy").HaproxyInstance {
  return {
    id: 1,
    serverId: 2,
    serverName: "lb-main",
    providerEnvironmentId: 1,
    environmentLabel: "Prod",
    serverApplicationId: null,
    clusterId: null,
    clusterName: null,
    name: "haproxy-1",
    baseUrl: "https://lb-main:9000",
    transport: "Direct",
    apiHost: "lb-main",
    apiPort: 9000,
    apiVersion: "v3",
    effectiveApiVersion: "v3",
    monitoringChoice: "Undecided",
    monitoringChangedAt: null,
    discoveryStatus: "Found",
    detectedVersion: "2.9",
    detectedConfigPath: null,
    lastSeenAt: null,
    lastTestAt: null,
    lastTestStatus: null,
    lastTestDetail: null,
    lastRefreshAt: null,
    lastRefreshStatus: null,
    lastRefreshDetail: null,
    routeCount: 3,
    serverCount: 2,
    certificateCount: 0,
    username: null,
    statsUsername: null,
    statsBaseUrl: null,
    caPem: null,
    hasCredentials: true,
    allowSelfSigned: false,
    configurationVersion: null,
    ...overrides,
  };
}

function renderCard() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <LanguageProvider initialLanguage="it">
        <HaproxyServerCard serverId={2} isSystemAdmin={false} />
      </LanguageProvider>
    </QueryClientProvider>,
  );
}

describe("HaproxyServerCard", () => {
  let confirm: ReturnType<typeof vi.spyOn>;
  let prompt: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    prompt = vi.spyOn(window, "prompt").mockReturnValue("nuova-istanza");
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("renders every instance of the server", async () => {
    vi.mocked(getHaproxyInstances).mockResolvedValue([
      instance({ id: 1, name: "haproxy-a" }),
      instance({ id: 2, name: "haproxy-b" }),
    ]);
    renderCard();

    expect(await screen.findByText("haproxy-a")).toBeInTheDocument();
    expect(screen.getByText("haproxy-b")).toBeInTheDocument();
  });

  it("records Non ora as a persistent Disabled choice", async () => {
    vi.mocked(getHaproxyInstances).mockResolvedValue([
      instance({ id: 7, name: "haproxy-a" }),
    ]);
    renderCard();

    fireEvent.click(await screen.findByRole("button", { name: "Non ora" }));

    await waitFor(() =>
      expect(setHaproxyMonitoring).toHaveBeenCalledWith(7, "Disabled", "csrf"),
    );
  });

  it("shows the disabled banner with the change date", async () => {
    vi.mocked(getHaproxyInstances).mockResolvedValue([
      instance({
        monitoringChoice: "Disabled",
        monitoringChangedAt: "2026-12-01T10:00:00Z",
      }),
    ]);
    renderCard();

    expect(
      await screen.findByText(/Monitoraggio disattivato il/),
    ).toBeInTheDocument();
  });

  it("deletes an instance after confirmation", async () => {
    vi.mocked(getHaproxyInstances).mockResolvedValue([
      instance({ id: 9, name: "haproxy-a" }),
    ]);
    renderCard();

    fireEvent.click(await screen.findByRole("button", { name: "Elimina" }));

    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(deleteHaproxyInstance).toHaveBeenCalledWith(9, "csrf"),
    );
  });

  it("creates a manual instance when none is detected", async () => {
    vi.mocked(getHaproxyInstances).mockResolvedValue([]);
    renderCard();

    fireEvent.click(
      await screen.findByRole("button", { name: "Aggiungi istanza" }),
    );

    await waitFor(() => expect(prompt).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(createHaproxyInstance).toHaveBeenCalledWith(
        expect.objectContaining({ serverId: 2, name: "nuova-istanza" }),
        "csrf",
      ),
    );
  });
});
