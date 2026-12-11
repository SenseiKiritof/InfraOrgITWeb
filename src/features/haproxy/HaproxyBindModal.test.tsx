import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "../../lib/i18n";
import { HaproxyBindModal } from "./HaproxyBindModal";

function renderModal(
  props: Partial<Parameters<typeof HaproxyBindModal>[0]> = {},
) {
  const onApplied = vi.fn();
  const onClose = vi.fn();
  render(
    <LanguageProvider initialLanguage="en">
      <HaproxyBindModal
        instanceId={5}
        frontend="fe_main"
        certificates={[]}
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

describe("HaproxyBindModal", () => {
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

  it("requires a certificate when SSL is enabled", () => {
    const { onApplied } = renderModal();

    fireEvent.click(screen.getByLabelText("SSL"));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByRole("alert").textContent).toContain(
      "Select a certificate for the SSL bind.",
    );
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
    expect(onApplied).not.toHaveBeenCalled();
  });

  it("creates a bind", async () => {
    const { onApplied, onClose } = renderModal();

    fireEvent.change(screen.getByLabelText("Address"), {
      target: { value: "0.0.0.0" },
    });
    fireEvent.change(screen.getByLabelText("Port"), {
      target: { value: "8443" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onApplied).toHaveBeenCalled());
    const call = vi.mocked(fetch).mock.calls[0];
    expect(String(call[0])).toBe(
      "/api/haproxy/instances/5/frontends/fe_main/binds",
    );
    expect(call[1]?.method).toBe("POST");
    expect(JSON.parse(String(call[1]?.body))).toEqual({
      address: "0.0.0.0",
      port: 8443,
      ssl: false,
      sslCertificate: null,
      alpn: null,
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("updates an existing bind by name", async () => {
    const { onApplied } = renderModal({
      bind: {
        name: ":443",
        address: null,
        port: 443,
        ssl: false,
        sslCertificate: null,
        alpn: null,
      },
    });

    fireEvent.change(screen.getByLabelText("Port"), {
      target: { value: "444" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onApplied).toHaveBeenCalled());
    const call = vi.mocked(fetch).mock.calls[0];
    expect(String(call[0])).toBe(
      "/api/haproxy/instances/5/frontends/fe_main/binds/%3A443",
    );
    expect(call[1]?.method).toBe("PUT");
  });

  it("rejects an invalid port", () => {
    renderModal();

    fireEvent.change(screen.getByLabelText("Port"), {
      target: { value: "70000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByRole("alert").textContent).toContain(
      "Port must be between 1 and 65535.",
    );
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });
});
