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

  it("validates then applies the edited configuration", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).endsWith("/raw/validate"))
          return jsonResponse({ valid: true });
        if (init?.method === "PUT")
          return jsonResponse({ reloadId: "rl-1", status: "Applied" });
        return jsonResponse({}, 404);
      }),
    );
    const { onApplied, onClose } = renderModal();

    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "global\n  daemon\n  maxconn 100" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Applica" }));

    await waitFor(() => expect(onApplied).toHaveBeenCalled());
    expect(onClose).toHaveBeenCalled();
    const calls = vi.mocked(fetch).mock.calls;
    const put = calls.find((call) => call[1]?.method === "PUT");
    expect(put).toBeDefined();
    expect(String(put?.[0])).toBe("/api/haproxy/instances/5/raw");
    expect(JSON.parse(String(put?.[1]?.body))).toEqual({
      raw: "global\n  daemon\n  maxconn 100",
    });
  });
});
