import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { HaproxyConfiguration } from "../../lib/haproxy";
import { LanguageProvider } from "../../lib/i18n";
import { HaproxyConfigurationPanel } from "./HaproxyConfigurationPanel";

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

afterEach(cleanup);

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
});
