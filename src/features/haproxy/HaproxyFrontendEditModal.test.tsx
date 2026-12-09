import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "../../lib/i18n";
import { HaproxyFrontendEditModal } from "./HaproxyFrontendEditModal";

function renderModal() {
  const onApplied = vi.fn();
  const onClose = vi.fn();
  render(
    <LanguageProvider initialLanguage="en">
      <HaproxyFrontendEditModal
        instanceId={5}
        frontend="fe_main"
        mode="http"
        defaultBackend="be_app"
        backends={["be_app", "be_other"]}
        csrf="csrf"
        configurationVersion={null}
        onClose={onClose}
        onApplied={onApplied}
      />
    </LanguageProvider>,
  );
  return { onApplied, onClose };
}

describe("HaproxyFrontendEditModal", () => {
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

  it("submits mode and default backend", async () => {
    const { onApplied, onClose } = renderModal();

    fireEvent.change(screen.getByLabelText("Mode"), {
      target: { value: "tcp" },
    });
    fireEvent.change(screen.getByLabelText("Default backend"), {
      target: { value: "be_other" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onApplied).toHaveBeenCalled());
    const call = vi.mocked(fetch).mock.calls[0];
    expect(String(call[0])).toBe("/api/haproxy/instances/5/frontends/fe_main");
    expect(call[1]?.method).toBe("PUT");
    expect(JSON.parse(String(call[1]?.body))).toEqual({
      mode: "tcp",
      defaultBackend: "be_other",
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("clears the default backend when none is selected", async () => {
    const { onApplied } = renderModal();

    fireEvent.change(screen.getByLabelText("Default backend"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onApplied).toHaveBeenCalled());
    const body = JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body));
    expect(body.defaultBackend).toBeNull();
  });
});
