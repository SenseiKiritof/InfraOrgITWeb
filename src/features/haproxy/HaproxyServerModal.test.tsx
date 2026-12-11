import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "../../lib/i18n";
import { HaproxyServerModal } from "./HaproxyServerModal";

function renderModal(
  props: Partial<Parameters<typeof HaproxyServerModal>[0]> = {},
) {
  const onApplied = vi.fn();
  const onClose = vi.fn();
  render(
    <LanguageProvider initialLanguage="en">
      <HaproxyServerModal
        instanceId={5}
        backend="be_main"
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

describe("HaproxyServerModal", () => {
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

  it("creates a server", async () => {
    const { onApplied, onClose } = renderModal();

    fireEvent.change(screen.getByLabelText("Server"), {
      target: { value: "srv1" },
    });
    fireEvent.change(screen.getByLabelText("Address"), {
      target: { value: "10.0.0.1" },
    });
    fireEvent.change(screen.getByLabelText("Port"), {
      target: { value: "8080" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onApplied).toHaveBeenCalled());
    const call = vi.mocked(fetch).mock.calls[0];
    expect(String(call[0])).toBe(
      "/api/haproxy/instances/5/backends/be_main/servers",
    );
    expect(call[1]?.method).toBe("POST");
    expect(JSON.parse(String(call[1]?.body))).toEqual({
      name: "srv1",
      address: "10.0.0.1",
      port: 8080,
      checkEnabled: true,
      weight: null,
      backup: false,
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("updates an existing server by its original name", async () => {
    const { onApplied } = renderModal({
      server: {
        name: "srv1",
        address: "10.0.0.1",
        port: 8080,
        checkEnabled: true,
        weight: 10,
        backup: false,
      },
    });

    fireEvent.change(screen.getByLabelText("Port"), {
      target: { value: "9090" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onApplied).toHaveBeenCalled());
    const call = vi.mocked(fetch).mock.calls[0];
    expect(String(call[0])).toBe(
      "/api/haproxy/instances/5/backends/be_main/servers/srv1",
    );
    expect(call[1]?.method).toBe("PUT");
  });

  it("rejects an invalid port", () => {
    renderModal();

    fireEvent.change(screen.getByLabelText("Server"), {
      target: { value: "srv1" },
    });
    fireEvent.change(screen.getByLabelText("Address"), {
      target: { value: "10.0.0.1" },
    });
    fireEvent.change(screen.getByLabelText("Port"), {
      target: { value: "70000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByRole("alert").textContent).toContain(
      "Port must be between 1 and 65535.",
    );
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });

  it("rejects an empty address", () => {
    renderModal();

    fireEvent.change(screen.getByLabelText("Server"), {
      target: { value: "srv1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByRole("alert").textContent).toContain(
      "Address is required.",
    );
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });
});
