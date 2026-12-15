import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../lib/api";
import type { HaproxyConfiguration } from "../../lib/haproxy";
import { LanguageProvider } from "../../lib/i18n";
import {
  backendDeleteError,
  HaproxyConfigurationPanel,
} from "./HaproxyConfigurationPanel";

const configuration: HaproxyConfiguration = {
  raw: "global\n  maxconn 1024\n",
  global: { maxconn: 1024, nbthread: 4 },
  defaults: [{ mode: "http", timeout_connect: "5s" }],
  frontends: [
    {
      name: "fe_onestep_https",
      default_backend: "be_onestep_portal",
      binds: {
        ":8443": {
          name: ":8443",
          address: null,
          port: 8443,
          ssl: true,
          ssl_certificate: "/etc/haproxy/certs/onestep.pem",
          alpn: "h2,http/1.1",
        },
      },
      acl_list: [],
      backend_switching_rule_list: [],
      http_request_rule_list: [{ type: "set-header" }],
      http_after_response_rule_list: [],
    },
  ],
  backends: [
    {
      name: "be_onestep_portal",
      mode: "http",
      adv_check: "httpchk",
      servers: {
        srv: {
          name: "srv",
          address: "127.0.0.1",
          port: 51010,
          check: "enabled",
          weight: 1,
          backup: false,
        },
      },
      http_check_list: [{ type: "expect", match: "status", pattern: "200" }],
    },
  ],
  reloads: [
    {
      id: "2026-12-07-1",
      reloadTimestamp: 1796652000,
      status: "failed",
      response: "config validation error",
    },
  ],
  configurationVersion: null,
};

const renderPanel = (
  props: Partial<Parameters<typeof HaproxyConfigurationPanel>[0]> = {},
) =>
  render(
    <LanguageProvider initialLanguage="it">
      <HaproxyConfigurationPanel
        instanceId={1}
        instanceName="haproxy-test"
        configuration={configuration}
        loading={false}
        error={null}
        canManage={false}
        certificates={[]}
        csrf="csrf"
        onApplied={() => {}}
        {...props}
      />
    </LanguageProvider>,
  );

const confirmSpy = () => {
  const spy = vi.fn(() => true);
  vi.stubGlobal("confirm", spy);
  return spy;
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("HaproxyConfigurationPanel", () => {
  it("shows the loading state", () => {
    renderPanel({ loading: true });
    expect(screen.getByText("Caricamento…")).toBeTruthy();
  });

  it("shows the error state as an alert", () => {
    renderPanel({ error: "boom" });
    expect(screen.getByRole("alert").textContent).toContain("boom");
  });

  it("renders frontend, backend and server configuration", () => {
    renderPanel();
    expect(screen.getByText("fe_onestep_https")).toBeTruthy();
    expect(screen.getAllByText("be_onestep_portal").length).toBeGreaterThan(0);
    expect(screen.getAllByText("srv").length).toBeGreaterThan(0);
    expect(screen.getByText("maxconn")).toBeTruthy();
  });

  it("flags a failed reload with its response", () => {
    renderPanel();
    expect(screen.getByText("L'ultimo reload non è riuscito.")).toBeTruthy();
    expect(screen.getByText("config validation error")).toBeTruthy();
  });

  it("offers the backend actions only with canManage", () => {
    const { rerender } = render(
      <LanguageProvider initialLanguage="it">
        <HaproxyConfigurationPanel
          instanceId={1}
          instanceName="haproxy-test"
          configuration={configuration}
          loading={false}
          error={null}
          canManage={false}
          certificates={[]}
          csrf="csrf"
          onApplied={() => {}}
        />
      </LanguageProvider>,
    );
    expect(screen.queryByRole("button", { name: "Nuovo backend" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Elimina backend" }),
    ).toBeNull();

    rerender(
      <LanguageProvider initialLanguage="it">
        <HaproxyConfigurationPanel
          instanceId={1}
          instanceName="haproxy-test"
          configuration={configuration}
          loading={false}
          error={null}
          canManage={true}
          certificates={[]}
          csrf="csrf"
          onApplied={() => {}}
        />
      </LanguageProvider>,
    );
    expect(screen.getByRole("button", { name: "Nuovo backend" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Elimina backend" }),
    ).toBeTruthy();
  });

  it("deletes a backend after the confirmation and reports it", async () => {
    const confirm = confirmSpy();
    const onApplied = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ reloadId: "rl-1", status: "succeeded" }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
      ),
    );

    renderPanel({ canManage: true, onApplied });
    fireEvent.click(screen.getByRole("button", { name: "Elimina backend" }));

    await waitFor(() => expect(onApplied).toHaveBeenCalled());
    expect(confirm).toHaveBeenCalledWith(
      expect.stringContaining("viene salvato uno snapshot"),
    );
    const call = vi.mocked(fetch).mock.calls[0];
    expect(String(call[0])).toBe(
      "/api/haproxy/instances/1/backends/be_onestep_portal",
    );
    expect(call[1]?.method).toBe("DELETE");
    expect(screen.getByText("Backend eliminato.")).toBeTruthy();
  });

  it("deletes the selected servers in one request", async () => {
    const confirm = confirmSpy();
    const onApplied = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async (_input: RequestInfo | URL, _init?: RequestInit) =>
          new Response(
            JSON.stringify({ reloadId: "rl-bulk", status: "succeeded" }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
      ),
    );

    renderPanel({ canManage: true, onApplied });
    fireEvent.click(screen.getByLabelText("Seleziona server srv"));
    fireEvent.click(
      await screen.findByRole("button", { name: "Elimina selezionati (1)" }),
    );

    await waitFor(() => expect(onApplied).toHaveBeenCalled());
    const call = vi.mocked(fetch).mock.calls[0];
    expect(String(call[0])).toBe("/api/haproxy/instances/1/servers/delete");
    expect(call[1]?.method).toBe("POST");
    expect(JSON.parse(String(call[1]?.body))).toEqual([
      { backend: "be_onestep_portal", server: "srv" },
    ]);
    expect(confirm).toHaveBeenCalledWith(
      expect.stringContaining("Eliminare 1 server selezionati"),
    );
    expect(screen.getByText("1 server eliminati.")).toBeTruthy();
  });

  it("opens the create dialog from Nuovo backend", () => {
    renderPanel({ canManage: true });
    fireEvent.click(screen.getByRole("button", { name: "Nuovo backend" }));

    const dialog = screen.getByRole("dialog", { name: "Nuovo backend" });
    expect(dialog).toBeTruthy();
    expect(screen.getByLabelText("Nome")).toBeTruthy();
  });

  it("does not show a success banner when the save drifts", async () => {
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
    const onApplied = vi.fn();
    renderPanel({ canManage: true, onApplied });
    fireEvent.click(screen.getByRole("button", { name: "Nuovo backend" }));

    const dialog = screen.getByRole("dialog", { name: "Nuovo backend" });
    fireEvent.change(screen.getByLabelText("Nome"), {
      target: { value: "be_new" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salva" }));

    await waitFor(() =>
      expect(
        within(dialog).getByText(
          "La configurazione HAProxy è cambiata. Ricarica i dati e riprova.",
        ),
      ).toBeTruthy(),
    );
    expect(screen.queryByText("Backend creato.")).toBeNull();
    expect(onApplied).toHaveBeenCalled();
  });

  it("reloads and confirms after a successful backend save", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ reloadId: "rl-1", status: "succeeded" }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
      ),
    );
    const onApplied = vi.fn();
    renderPanel({ canManage: true, onApplied });
    fireEvent.click(screen.getByRole("button", { name: "Nuovo backend" }));

    const dialog = screen.getByRole("dialog", { name: "Nuovo backend" });
    fireEvent.change(screen.getByLabelText("Nome"), {
      target: { value: "be_new" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salva" }));

    await waitFor(() => expect(onApplied).toHaveBeenCalled());
    expect(screen.getByText("Backend creato.")).toBeTruthy();
  });

  it("reloads and confirms after a successful server save", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ reloadId: "rl-1", status: "succeeded" }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
      ),
    );
    const onApplied = vi.fn();
    renderPanel({ canManage: true, onApplied });
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi server" }));

    const dialog = screen.getByRole("dialog", { name: "Aggiungi server" });
    fireEvent.change(screen.getByLabelText("Server"), {
      target: { value: "srv2" },
    });
    fireEvent.change(screen.getByLabelText("Indirizzo"), {
      target: { value: "127.0.0.1" },
    });
    fireEvent.change(screen.getByLabelText("Porta"), {
      target: { value: "8081" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salva" }));

    await waitFor(() => expect(onApplied).toHaveBeenCalled());
    expect(screen.getByText("Server salvato.")).toBeTruthy();
  });

  it("reloads and confirms after a successful health check save", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ reloadId: "rl-1", status: "succeeded" }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
      ),
    );
    const onApplied = vi.fn();
    renderPanel({ canManage: true, onApplied });
    fireEvent.click(
      screen.getByRole("button", { name: "Modifica health check" }),
    );

    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Salva" }));

    await waitFor(() => expect(onApplied).toHaveBeenCalled());
    expect(screen.getByText("Health check aggiornato.")).toBeTruthy();
  });

  it("shows the backend_in_use refusal on screen", async () => {
    const confirm = confirmSpy();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              code: "backend_in_use",
              detail: "frontend fe_main (default_backend)",
            }),
            { status: 409, headers: { "Content-Type": "application/json" } },
          ),
      ),
    );
    renderPanel({ canManage: true });
    fireEvent.click(screen.getByRole("button", { name: "Elimina backend" }));

    expect(confirm).toHaveBeenCalled();
    await waitFor(() =>
      expect(
        screen.getByText(
          "Il backend è in uso: rimuovere prima questi riferimenti. frontend fe_main (default_backend)",
        ),
      ).toBeTruthy(),
    );
  });

  it("explains why a backend in use cannot be deleted", () => {
    const t = (key: string, params?: Record<string, string | number>) =>
      params?.references ? `${key}:${params.references}` : key;

    expect(
      backendDeleteError(
        new ApiError(
          409,
          "backend_in_use",
          "frontend fe_main (default_backend)",
        ),
        t,
      ),
    ).toBe("haproxy.backendInUse:frontend fe_main (default_backend)");
  });

  it("keeps the API message when the delete fails for another reason", () => {
    const t = (key: string) => key;

    expect(
      backendDeleteError(new ApiError(502, "haproxy_config_failed", "boom"), t),
    ).toBe("boom");
  });
});
