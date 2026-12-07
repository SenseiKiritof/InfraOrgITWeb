import { afterEach, describe, expect, it, vi } from "vitest";
import { apiFetch, getSession } from "./api";

const payload = {
  user: { username: "mario", name: "Mario", surname: "Rossi" },
  expiresIn: 300,
  refreshExpiresIn: 1800,
  csrfToken: "csrf",
};

describe("getSession", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns null on 401", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 401 })),
    );
    await expect(getSession()).resolves.toBeNull();
  });

  it("parses the session body", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify(payload), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    );

    await expect(getSession()).resolves.toEqual(payload);
  });
});

describe("apiFetch", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rinnova la sessione e ripete la richiesta dopo 401", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: "unauthorized" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ...payload, csrfToken: "fresh" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 1 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      apiFetch<{ id: number }>("/api/servers", { method: "POST" }, "stale"),
    ).resolves.toEqual({ id: 1 });

    expect(fetchMock.mock.calls[1][0]).toBe("/api/session");
    const headers = new Headers(fetchMock.mock.calls[2][1]?.headers);
    expect(headers.get("X-CSRF-Token")).toBe("fresh");
  });

  it("keeps the original problem message on a 502", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              code: "haproxy_config_failed",
              message: "Data Plane API HTTP 400: config validation error",
            }),
            { status: 502, headers: { "Content-Type": "application/json" } },
          ),
      ),
    );

    await expect(
      apiFetch("/api/haproxy/instances/1/config"),
    ).rejects.toMatchObject({
      status: 502,
      code: "haproxy_config_failed",
      message: "Data Plane API HTTP 400: config validation error",
    });
  });

  it("retries once with a fresh CSRF token", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: "csrf_failed" }), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ...payload, csrfToken: "fresh" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 1 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      apiFetch<{ id: number }>("/api/diagrams", { method: "POST" }, "stale"),
    ).resolves.toEqual({ id: 1 });

    const headers = new Headers(fetchMock.mock.calls[2][1]?.headers);
    expect(headers.get("X-CSRF-Token")).toBe("fresh");
  });
});
