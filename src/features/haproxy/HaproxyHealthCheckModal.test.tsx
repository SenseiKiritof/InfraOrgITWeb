import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "../../lib/i18n";
import { HaproxyHealthCheckModal } from "./HaproxyHealthCheckModal";

function renderModal(
  props: Partial<Parameters<typeof HaproxyHealthCheckModal>[0]> = {},
) {
  const onApplied = vi.fn();
  const onClose = vi.fn();
  render(
    <LanguageProvider initialLanguage="en">
      <HaproxyHealthCheckModal
        instanceId={5}
        backend="be_main"
        current={{ type: "none" }}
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

describe("HaproxyHealthCheckModal", () => {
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

  it("saves an HTTP health check", async () => {
    const { onApplied, onClose } = renderModal();

    fireEvent.change(screen.getByLabelText("Type"), {
      target: { value: "http" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onApplied).toHaveBeenCalled());
    const call = vi.mocked(fetch).mock.calls[0];
    expect(String(call[0])).toBe(
      "/api/haproxy/instances/5/backends/be_main/health-check",
    );
    expect(call[1]?.method).toBe("PUT");
    expect(JSON.parse(String(call[1]?.body))).toEqual({
      type: "http",
      method: "GET",
      uri: "/health",
      host: null,
      expectedStatus: "200",
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("saves a disabled health check", async () => {
    const { onApplied } = renderModal();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onApplied).toHaveBeenCalled());
    const call = vi.mocked(fetch).mock.calls[0];
    expect(JSON.parse(String(call[1]?.body))).toEqual({
      type: "none",
      method: null,
      uri: null,
      host: null,
      expectedStatus: null,
    });
  });

  it("rejects an invalid expected status", () => {
    renderModal({
      current: {
        type: "http",
        method: "GET",
        uri: "/health",
        host: null,
        expectedStatus: "200",
      },
    });

    fireEvent.change(screen.getByLabelText("Expected status"), {
      target: { value: "20" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByRole("alert").textContent).toContain(
      "Status must be three digits.",
    );
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });

  it("rejects a URI without a leading slash", () => {
    renderModal({
      current: { type: "http", method: "GET", uri: "/health" },
    });

    fireEvent.change(screen.getByLabelText("URI"), {
      target: { value: "health" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByRole("alert").textContent).toContain(
      "URI must start with /.",
    );
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });
});
