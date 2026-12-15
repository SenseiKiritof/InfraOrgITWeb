import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./api";
import {
  adoptHaproxyCertificate,
  applyHaproxyChangePlan,
  applyHaproxyRaw,
  confirmClusterDivergence,
  createHaproxyInstance,
  deleteHaproxyInstance,
  deleteHaproxyRoute,
  getHaproxyClusterConsistency,
  getHaproxyDiscovery,
  getHaproxyGlobalServers,
  getHaproxyOverview,
  getHaproxyOverviewLive,
  getHaproxyProtocolLive,
  getHaproxySnapshots,
  type HaproxyConfigInput,
  isConfigurationDrift,
  previewHaproxyChange,
  previewHaproxyListenChange,
  previewHaproxyRawChange,
  rollbackHaproxySnapshot,
  runHaproxyDiscovery,
  setHaproxyServerState,
  updateHaproxyRoute,
} from "./haproxy";

const routeKey = {
  frontend: "fe_main",
  bind: ":443",
  mode: "http",
  host: "app.example.com",
  path: "/",
  backend: "be_app",
  isDefault: false,
  rawCondition: null as string | null,
};

const stub = () =>
  vi.fn(
    async (_input: RequestInfo | URL, _init?: RequestInit) =>
      new Response(JSON.stringify({ reloadId: null, status: "applied" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
  );

describe("HAProxy configuration writes", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends the configuration version in If-Match", async () => {
    const fetchMock = stub();
    vi.stubGlobal("fetch", fetchMock);

    await applyHaproxyRaw(7, "global\n", "csrf", 42);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toContain("/api/haproxy/instances/7/raw");
    expect(new Headers(init.headers).get("If-Match")).toBe("42");
    expect(JSON.parse(String(init.body))).toEqual({ raw: "global\n" });
  });

  it("sends If-Match for structured writes and omits it when unknown", async () => {
    const fetchMock = stub();
    vi.stubGlobal("fetch", fetchMock);

    await updateHaproxyRoute(
      7,
      routeKey,
      { host: "shop.example", path: "/", backendName: "be_shop" },
      "csrf",
      5,
    );
    await applyHaproxyRaw(7, "global\n", "csrf", null);

    const first = fetchMock.mock.calls[0] as [string, RequestInit];
    const second = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(new Headers(first[1].headers).get("If-Match")).toBe("5");
    expect(new Headers(second[1].headers).get("If-Match")).toBeNull();
  });

  it("updates a route by natural key on the collection path", async () => {
    const fetchMock = stub();
    vi.stubGlobal("fetch", fetchMock);

    await updateHaproxyRoute(
      7,
      routeKey,
      { host: "shop.example", path: "/", backendName: "be_shop" },
      "csrf",
      5,
    );

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toBe("/api/haproxy/instances/7/routes");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(String(init.body))).toEqual({
      key: routeKey,
      input: { host: "shop.example", path: "/", backendName: "be_shop" },
    });
  });

  it("updates the default route with empty host and path", async () => {
    const fetchMock = stub();
    vi.stubGlobal("fetch", fetchMock);

    const defaultKey = {
      ...routeKey,
      host: "",
      path: "",
      isDefault: true,
      rawCondition: null,
    };
    await updateHaproxyRoute(
      7,
      defaultKey,
      { host: "", path: "/", backendName: "be_other" },
      "csrf",
      5,
    );

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toBe("/api/haproxy/instances/7/routes");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(String(init.body))).toEqual({
      key: defaultKey,
      input: { host: "", path: "/", backendName: "be_other" },
    });
  });

  it("deletes a route by posting the natural key body", async () => {
    const fetchMock = stub();
    vi.stubGlobal("fetch", fetchMock);

    await deleteHaproxyRoute(7, routeKey, "csrf", 5);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toBe("/api/haproxy/instances/7/routes");
    expect(init.method).toBe("DELETE");
    expect(new Headers(init.headers).get("If-Match")).toBe("5");
    expect(JSON.parse(String(init.body))).toEqual(routeKey);
  });
});

describe("HAProxy change plans and snapshots", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const input: HaproxyConfigInput = {
    frontendName: "fe_app",
    newFrontend: true,
    frontendMode: "http",
    bind: ":443",
    backendName: "be_app",
    newBackend: true,
    backendMode: "http",
    serverName: null,
    serverAddress: "10.0.0.5",
    serverPort: 8080,
    host: "app.example.com",
    path: "/",
  };

  it("previews a change with the config body and If-Match", async () => {
    const fetchMock = stub();
    vi.stubGlobal("fetch", fetchMock);

    await previewHaproxyChange(7, input, "csrf", 9);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toBe("/api/haproxy/instances/7/changes/preview");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("If-Match")).toBe("9");
    expect(JSON.parse(String(init.body))).toEqual(input);
  });

  it("previews a raw change with the raw body and If-Match", async () => {
    const fetchMock = stub();
    vi.stubGlobal("fetch", fetchMock);

    await previewHaproxyRawChange(7, "global\n", "csrf", 9);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toBe("/api/haproxy/instances/7/raw/changes/preview");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("If-Match")).toBe("9");
    expect(JSON.parse(String(init.body))).toEqual({ raw: "global\n" });
  });

  it("previews a listen change with name and block", async () => {
    const fetchMock = stub();
    vi.stubGlobal("fetch", fetchMock);

    await previewHaproxyListenChange(
      7,
      "web",
      "listen web\n  bind :80",
      "csrf",
      null,
    );

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toBe("/api/haproxy/instances/7/listen/changes/preview");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("If-Match")).toBeNull();
    expect(JSON.parse(String(init.body))).toEqual({
      name: "web",
      block: "listen web\n  bind :80",
    });
  });

  it("applies a plan by id without a body", async () => {
    const fetchMock = stub();
    vi.stubGlobal("fetch", fetchMock);

    await applyHaproxyChangePlan(12, "csrf");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toBe("/api/haproxy/changes/12/apply");
    expect(init.method).toBe("POST");
    expect(init.body).toBeUndefined();
  });

  it("lists the snapshots of an instance", async () => {
    const fetchMock = stub();
    vi.stubGlobal("fetch", fetchMock);

    await getHaproxySnapshots(7);

    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toBe("/api/haproxy/snapshots?instanceId=7");
  });

  it("rolls back a snapshot with If-Match", async () => {
    const fetchMock = stub();
    vi.stubGlobal("fetch", fetchMock);

    await rollbackHaproxySnapshot(3, "csrf", 11);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toBe("/api/haproxy/snapshots/3/rollback");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("If-Match")).toBe("11");
  });
});

describe("isConfigurationDrift", () => {
  it("is true for a 409 configuration_drift ApiError", () => {
    expect(
      isConfigurationDrift(
        new ApiError(409, "configuration_drift", "version mismatch"),
      ),
    ).toBe(true);
  });

  it("is false for other codes and generic errors", () => {
    expect(
      isConfigurationDrift(new ApiError(409, "conflict", "conflict")),
    ).toBe(false);
    expect(isConfigurationDrift(new Error("configuration_drift"))).toBe(false);
    expect(isConfigurationDrift(null)).toBe(false);
  });
});

describe("HAProxy server actions", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const actionStub = () =>
    vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => {
      return new Response(null, { status: 204 });
    });

  it("posts the shutdown action", async () => {
    const fetchMock = actionStub();
    vi.stubGlobal("fetch", fetchMock);

    await setHaproxyServerState(7, "be_shop", "web01", "shutdown", "csrf");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toContain("/api/haproxy/instances/7/server-actions");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      backend: "be_shop",
      server: "web01",
      action: "shutdown",
    });
  });

  it("posts the check-on action", async () => {
    const fetchMock = actionStub();
    vi.stubGlobal("fetch", fetchMock);

    await setHaproxyServerState(7, "be_shop", "web01", "check-on", "csrf");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toContain("/api/haproxy/instances/7/server-actions");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      backend: "be_shop",
      server: "web01",
      action: "check-on",
    });
  });
});

describe("HAProxy discovery and instance lifecycle", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const jsonStub = (body: unknown) =>
    vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );

  it("reads the discovery candidates", async () => {
    const fetchMock = jsonStub([]);
    vi.stubGlobal("fetch", fetchMock);

    await getHaproxyDiscovery();

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toBe("/api/haproxy/discovery");
    expect(init.method ?? "GET").toBe("GET");
  });

  it("runs discovery for every server without a serverId query", async () => {
    const fetchMock = jsonStub({ started: true });
    vi.stubGlobal("fetch", fetchMock);

    await runHaproxyDiscovery(null, "csrf");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toBe("/api/haproxy/discovery/run");
    expect(init.method).toBe("POST");
  });

  it("runs discovery for one server with the serverId query", async () => {
    const fetchMock = jsonStub({ started: true });
    vi.stubGlobal("fetch", fetchMock);

    await runHaproxyDiscovery(12, "csrf");

    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toBe("/api/haproxy/discovery/run?serverId=12");
  });

  it("creates an instance with the settings payload", async () => {
    const fetchMock = jsonStub(null);
    vi.stubGlobal("fetch", fetchMock);

    await createHaproxyInstance(
      {
        serverId: 3,
        name: "haproxy-3",
        baseUrl: "https://127.0.0.1:5555",
        transport: "SshForward",
        apiHost: "127.0.0.1",
        apiPort: 5555,
        apiVersion: "auto",
        username: "",
        statsUsername: "",
        statsBaseUrl: "",
        caPem: "",
        allowSelfSigned: false,
        serverApplicationId: null,
        clusterId: null,
      },
      "csrf",
    );

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toBe("/api/haproxy/instances");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual(
      expect.objectContaining({ serverId: 3, name: "haproxy-3" }),
    );
  });

  it("deletes an instance", async () => {
    const fetchMock = jsonStub(null);
    vi.stubGlobal("fetch", fetchMock);

    await deleteHaproxyInstance(4, "csrf");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toBe("/api/haproxy/instances/4");
    expect(init.method).toBe("DELETE");
  });
});

describe("HAProxy global metrics endpoints", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const jsonStub = (body: unknown) =>
    vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );

  it("reads the global overview with the range", async () => {
    const fetchMock = jsonStub([]);
    vi.stubGlobal("fetch", fetchMock);
    await getHaproxyOverview(60);
    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toBe("/api/haproxy/overview?range=60");
  });

  it("reads the live overview", async () => {
    const fetchMock = jsonStub([]);
    vi.stubGlobal("fetch", fetchMock);
    await getHaproxyOverviewLive();
    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toBe("/api/haproxy/overview/live");
  });

  it("reads global servers with the server filter", async () => {
    const fetchMock = jsonStub([]);
    vi.stubGlobal("fetch", fetchMock);
    await getHaproxyGlobalServers(5);
    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toBe("/api/haproxy/servers?serverId=5");
  });

  it("reads the live protocol CSV for one instance", async () => {
    const fetchMock = jsonStub({ at: "", columns: [], rows: [] });
    vi.stubGlobal("fetch", fetchMock);
    await getHaproxyProtocolLive(7);
    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toBe("/api/haproxy/instances/7/protocol/live");
  });
});

describe("HAProxy certificate adoption", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("posts the adoption for one storage certificate", async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(
          JSON.stringify({
            certificateId: 5,
            thumbprint: "abc",
            created: true,
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await adoptHaproxyCertificate(7, "app cert.pem", "csrf");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toBe(
      "/api/haproxy/instances/7/certificates/app%20cert.pem/adopt",
    );
    expect(init.method).toBe("POST");
  });
});

describe("confirmClusterDivergence", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("retries once with allowClusterDivergence when the caller confirms", async () => {
    const seen: boolean[] = [];
    const write = vi.fn(async (allow: boolean) => {
      seen.push(allow);
      if (!allow) throw new ApiError(409, "cluster_member", "cluster member");
      return "saved";
    });

    const result = await confirmClusterDivergence(
      () => true,
      "confirm?",
      write,
    );

    expect(result).toBe("saved");
    expect(seen).toEqual([false, true]);
  });

  it("rethrows when the caller declines", async () => {
    const write = vi.fn(async (_allow: boolean) => {
      throw new ApiError(409, "cluster_member", "cluster member");
    });

    await expect(
      confirmClusterDivergence(() => false, "confirm?", write),
    ).rejects.toMatchObject({ code: "cluster_member" });
    expect(write).toHaveBeenCalledTimes(1);
  });

  it("does not retry other errors", async () => {
    const write = vi.fn(async (_allow: boolean) => {
      throw new ApiError(409, "configuration_drift", "drift");
    });

    await expect(
      confirmClusterDivergence(() => true, "confirm?", write),
    ).rejects.toMatchObject({ code: "configuration_drift" });
    expect(write).toHaveBeenCalledTimes(1);
  });
});

describe("getHaproxyClusterConsistency", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads the consistency endpoint of a cluster", async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL) =>
        new Response(
          JSON.stringify({ clusterId: 7, consistent: false, nodes: [] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await getHaproxyClusterConsistency(7);

    expect(result.consistent).toBe(false);
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "/api/haproxy/clusters/7/consistency",
    );
  });
});
