import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./api";
import {
  applyHaproxyRaw,
  deleteHaproxyRoute,
  isConfigurationDrift,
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
