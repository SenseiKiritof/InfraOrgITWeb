import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "../../lib/i18n";
import { HaproxyRawEditorModal } from "./HaproxyRawEditorModal";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function renderModal(
  props: Partial<Parameters<typeof HaproxyRawEditorModal>[0]> = {},
) {
  const onApplied = vi.fn();
  const onClose = vi.fn();
  render(
    <LanguageProvider initialLanguage="it">
      <HaproxyRawEditorModal
        instanceId={5}
        instanceName="lb1"
        initialRaw={"global\n  daemon"}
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

describe("HaproxyRawEditorModal", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("validates the configuration", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ valid: true })),
    );
    renderModal();

    fireEvent.click(screen.getByRole("button", { name: "Valida" }));

    await waitFor(() =>
      expect(screen.getByText("Configurazione valida.")).toBeInTheDocument(),
    );
    const call = vi.mocked(fetch).mock.calls[0];
    expect(String(call[0])).toBe("/api/haproxy/instances/5/raw/validate");
    expect(call[1]?.method).toBe("POST");
  });

  it("shows the HAProxy error when validation fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({ detail: "line 3: unknown keyword 'foo'" }, 422),
      ),
    );
    renderModal();

    fireEvent.click(screen.getByRole("button", { name: "Valida" }));

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain(
        "line 3: unknown keyword 'foo'",
      ),
    );
  });

  it("previews then applies the plan without a direct raw write", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).endsWith("/raw/validate"))
          return jsonResponse({ valid: true });
        if (String(input).endsWith("/raw/changes/preview"))
          return jsonResponse({
            planId: 12,
            expiresAt: "2026-01-01T00:00:00Z",
            diff: [{ type: "add", text: "maxconn 100" }],
            warnings: ["listen section replaced"],
          });
        if (String(input).endsWith("/changes/12/apply"))
          return jsonResponse({ planId: 12, status: "Applied" });
        return jsonResponse({}, 404);
      }),
    );
    const { onApplied, onClose } = renderModal();

    fireEvent.change(screen.getAllByRole("textbox")[0], {
      target: { value: "global\n  daemon\n  maxconn 100" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Applica" }));

    await waitFor(() =>
      expect(screen.getByText(/maxconn 100/)).toBeInTheDocument(),
    );
    expect(screen.getByText("listen section replaced")).toBeInTheDocument();
    expect(onApplied).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Applica" }));

    await waitFor(() => expect(onApplied).toHaveBeenCalled());
    expect(onClose).toHaveBeenCalled();
    const calls = vi.mocked(fetch).mock.calls;
    const preview = calls.find((call) =>
      String(call[0]).endsWith("/raw/changes/preview"),
    );
    expect(preview?.[1]?.method).toBe("POST");
    expect(JSON.parse(String(preview?.[1]?.body))).toEqual({
      raw: "global\n  daemon\n  maxconn 100",
    });
    const apply = calls.find((call) =>
      String(call[0]).endsWith("/changes/12/apply"),
    );
    expect(apply?.[1]?.method).toBe("POST");
    expect(calls.some((call) => call[1]?.method === "PUT")).toBe(false);
  });
});
