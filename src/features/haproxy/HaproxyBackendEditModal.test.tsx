import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "../../lib/i18n";
import { HaproxyBackendEditModal } from "./HaproxyBackendEditModal";

function renderModal(
  props: Partial<Parameters<typeof HaproxyBackendEditModal>[0]> = {},
) {
  const onApplied = vi.fn();
  const onClose = vi.fn();
  render(
    <LanguageProvider initialLanguage="en">
      <HaproxyBackendEditModal
        instanceId={5}
        csrf="csrf"
        configurationVersion={null}
        onClose={onClose}
        onApplied={onApplied}
        {...props}
      />
    </LanguageProvider>,
  );
  return { onApplied, onClose };
}

describe("HaproxyBackendEditModal", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ reloadId: "rl-1", status: "Applied" }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
      ),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("creates a backend with a name, mode and balance", async () => {
    const { onApplied, onClose } = renderModal();

    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "be_new" },
    });
    fireEvent.change(screen.getByLabelText("Mode"), {
      target: { value: "tcp" },
    });
    fireEvent.change(screen.getByLabelText("Balancing"), {
      target: { value: "leastconn" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onApplied).toHaveBeenCalled());
    const call = vi.mocked(fetch).mock.calls[0];
    expect(String(call[0])).toBe("/api/haproxy/instances/5/backends");
    expect(call[1]?.method).toBe("POST");
    expect(JSON.parse(String(call[1]?.body))).toEqual({
      name: "be_new",
      mode: "tcp",
      balance: "leastconn",
      connectTimeoutMs: null,
      serverTimeoutMs: null,
      tunnelTimeoutMs: null,
      forwardFor: false,
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("creates a backend without a balance when none is picked", async () => {
    const { onApplied } = renderModal();

    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "be_new" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onApplied).toHaveBeenCalled());
    expect(JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body))).toEqual(
      {
        name: "be_new",
        mode: "http",
        balance: null,
        connectTimeoutMs: null,
        serverTimeoutMs: null,
        tunnelTimeoutMs: null,
        forwardFor: false,
      },
    );
  });

  it("edits an existing backend without offering a name", async () => {
    const { onApplied } = renderModal({
      backend: "be_shop",
      mode: "http",
    });

    expect(screen.queryByLabelText("Name")).toBeNull();
    fireEvent.change(screen.getByLabelText("Balancing"), {
      target: { value: "source" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onApplied).toHaveBeenCalled());
    const call = vi.mocked(fetch).mock.calls[0];
    expect(String(call[0])).toBe("/api/haproxy/instances/5/backends/be_shop");
    expect(call[1]?.method).toBe("PUT");
    expect(JSON.parse(String(call[1]?.body))).toEqual({
      mode: "http",
      balance: "source",
      connectTimeoutMs: null,
      serverTimeoutMs: null,
      tunnelTimeoutMs: null,
      forwardFor: false,
    });
  });

  it("keeps the balance unchanged when the default option is left", async () => {
    const { onApplied } = renderModal({
      backend: "be_shop",
      mode: "http",
    });

    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onApplied).toHaveBeenCalled());
    expect(JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body))).toEqual(
      {
        mode: "http",
        balance: null,
        connectTimeoutMs: null,
        serverTimeoutMs: null,
        tunnelTimeoutMs: null,
        forwardFor: false,
      },
    );
  });

  it("sends advanced timeouts and forwardfor on an existing backend", async () => {
    const { onApplied } = renderModal({
      backend: "be_shop",
      mode: "http",
      connectTimeoutMs: 3000,
      serverTimeoutMs: null,
      forwardFor: true,
    });

    fireEvent.change(screen.getByLabelText("Server timeout (ms)"), {
      target: { value: "5000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onApplied).toHaveBeenCalled());
    expect(JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body))).toEqual(
      {
        mode: "http",
        balance: null,
        connectTimeoutMs: 3000,
        serverTimeoutMs: 5000,
        tunnelTimeoutMs: null,
        forwardFor: true,
      },
    );
  });

  it("clears a timeout by emptying its field", async () => {
    const { onApplied } = renderModal({
      backend: "be_shop",
      mode: "http",
      connectTimeoutMs: 3000,
    });

    fireEvent.change(screen.getByLabelText("Connect timeout (ms)"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onApplied).toHaveBeenCalled());
    expect(
      JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body)),
    ).toMatchObject({ connectTimeoutMs: 0 });
  });

  it("rejects an invalid timeout without calling the API", () => {
    renderModal({ backend: "be_shop", mode: "http" });

    fireEvent.change(screen.getByLabelText("Tunnel timeout (ms)"), {
      target: { value: "-5" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByRole("alert").textContent).toContain(
      "Invalid timeout: integer between 0 and 86400000",
    );
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });

  it("reports a configuration drift and reloads", async () => {
    const onApplied = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              code: "configuration_drift",
              detail: "La configurazione HAProxy è cambiata.",
            }),
            { status: 409, headers: { "Content-Type": "application/json" } },
          ),
      ),
    );
    const { onClose } = renderModal({
      backend: "be_shop",
      mode: "http",
      onApplied,
      onClose: vi.fn(),
    });

    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect((await screen.findByRole("alert")).textContent).toContain(
      "The HAProxy configuration changed",
    );
    expect(onApplied).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
