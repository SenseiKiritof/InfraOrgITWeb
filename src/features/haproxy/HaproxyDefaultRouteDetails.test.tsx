import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { HaproxyConfiguration, HaproxyRoute } from "../../lib/haproxy";
import { LanguageProvider } from "../../lib/i18n";
import { HaproxyDefaultRouteDetails } from "./HaproxyDefaultRouteDetails";

const route: HaproxyRoute = {
  id: 1,
  frontend: "fe_main",
  bind: ":8443",
  mode: "http",
  host: "",
  path: "/",
  backend: "be_app",
  isDefault: true,
  rawCondition: "default_backend",
  configurationVersion: null,
  collectedAt: "2026-01-01T00:00:00Z",
  proxyRouteId: null,
  proxyRouteLabel: null,
  applicationName: null,
  hostPort: null,
};

const configuration: HaproxyConfiguration = {
  raw: "",
  global: null,
  defaults: [],
  frontends: [
    {
      name: "fe_main",
      binds: {
        ":8443": {
          name: ":8443",
          address: null,
          port: 8443,
          ssl: true,
          ssl_certificate: "/etc/haproxy/certs/test.pem",
          alpn: "h2,http/1.1",
        },
      },
      http_request_rule_list: [{ type: "deny", cond: "if" }],
    },
  ],
  backends: [
    {
      name: "be_app",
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
  reloads: [],
  configurationVersion: null,
};

function renderDetails() {
  render(
    <LanguageProvider initialLanguage="it">
      <HaproxyDefaultRouteDetails
        route={route}
        configuration={configuration}
        loading={false}
        error={null}
      />
    </LanguageProvider>,
  );
}

describe("HaproxyDefaultRouteDetails", () => {
  afterEach(cleanup);

  it("shows binds, servers and http-request rules", () => {
    renderDetails();
    expect(screen.getByText("Dettagli rotta default")).toBeTruthy();
    expect(screen.getAllByText(/8443/).length).toBeGreaterThan(0);
    expect(screen.getByText(/test\.pem/)).toBeTruthy();
    expect(screen.getByText("srv")).toBeTruthy();
    expect(screen.getByText("Regole http-request (1)")).toBeTruthy();
    expect(screen.getByText("Health check (1)")).toBeTruthy();
  });
});
