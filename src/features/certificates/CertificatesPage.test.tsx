import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  HeaderSlotProvider,
  useHeaderSlotTargets,
} from "../../components/PageHeaderSlot";
import { LanguageProvider } from "../../lib/i18n";
import { CertificatesPage } from "./CertificatesPage";

vi.mock("../../app/AuthProvider", () => ({
  useAuth: () => ({ session: { csrfToken: "csrf" } }),
}));

vi.mock("../../lib/useServerAccess", () => ({
  useIsSystemAdmin: () => true,
}));

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const overview = {
  capturedAtUtc: "2026-11-30T10:00:00Z",
  totals: {
    targets: 2,
    ok: 1,
    expiring: 1,
    expired: 0,
    untrusted: 0,
    hostnameMismatch: 0,
    unreachable: 0,
    noCertificate: 0,
    unknown: 0,
    managed: 1,
    unmanaged: 1,
    mismatch: 0,
    expiring7: 0,
    expiring30: 1,
  },
  targets: [
    {
      id: 1,
      host: "web.example",
      port: 443,
      environment: "prod",
      source: "ProxyRoute",
      matchStatus: "Managed",
      checkStatus: "Ok",
      certificateId: 1,
      servedCertificateId: 1,
      subject: "CN=web.example",
      issuer: "Example CA",
      notBefore: "2026-01-01T00:00:00Z",
      notAfter: "2027-01-01T00:00:00Z",
      servedNotAfter: "2027-01-01T00:00:00Z",
      daysRemaining: 400,
      thumbprint: "AAA",
      sans: "web.example",
      lastCheckedAt: "2026-11-30T10:00:00Z",
      lastError: null,
      haproxyInstanceId: null,
    },
    {
      id: 2,
      host: "db.example",
      port: 5432,
      environment: "prod",
      source: "Manual",
      matchStatus: "Unmanaged",
      checkStatus: "Expiring",
      certificateId: null,
      servedCertificateId: 2,
      subject: "CN=db.example",
      issuer: "Example CA",
      notBefore: "2026-01-01T00:00:00Z",
      notAfter: "2026-12-10T00:00:00Z",
      servedNotAfter: "2026-12-10T00:00:00Z",
      daysRemaining: 10,
      thumbprint: "BBB",
      sans: "db.example",
      lastCheckedAt: "2026-11-30T10:00:00Z",
      lastError: null,
      haproxyInstanceId: null,
    },
  ],
};

function SlotTargets({ children }: { children: ReactNode }) {
  const { setTitle, setActions } = useHeaderSlotTargets();
  return (
    <>
      <div ref={setTitle} />
      <div ref={setActions} />
      {children}
    </>
  );
}

const renderPage = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <LanguageProvider initialLanguage="en">
        <HeaderSlotProvider>
          <SlotTargets>
            <CertificatesPage />
          </SlotTargets>
        </HeaderSlotProvider>
      </LanguageProvider>
    </QueryClientProvider>,
  );

describe("CertificatesPage", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("shows totals and target rows", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).endsWith("/api/certificates")) return json([]);
        if (String(input).includes("/api/certificates/overview"))
          return json(overview);
        if (String(input).includes("/api/certificates/acme/orders"))
          return json([]);
        throw new Error(`unexpected fetch ${String(input)}`);
      }),
    );

    renderPage();

    expect(await screen.findByText("web.example")).toBeInTheDocument();
    const kpi = screen.getByText("Total hosts").parentElement;
    expect(kpi?.textContent).toContain("2");

    const row = screen.getByText("web.example").closest("tr");
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByText("Ok")).toBeInTheDocument();
    expect(within(row as HTMLElement).getByText("Managed")).toBeInTheDocument();

    const dbRow = screen.getByText("db.example").closest("tr");
    expect(
      within(dbRow as HTMLElement).getByText("Expiring"),
    ).toBeInTheDocument();
    expect(
      within(dbRow as HTMLElement).getByText("Unmanaged"),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("button", { name: "Import certificate" }),
    ).toBeInTheDocument();
  });

  it("shows the empty state when no target is monitored", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).endsWith("/api/certificates")) return json([]);
        if (String(input).includes("/api/certificates/acme/orders"))
          return json([]);
        return json({
          ...overview,
          targets: [],
          totals: {
            ...overview.totals,
            targets: 0,
            ok: 0,
            expiring: 0,
            managed: 0,
            unmanaged: 0,
            expiring30: 0,
          },
        });
      }),
    );

    renderPage();

    expect(await screen.findByText(/No monitored hosts/)).toBeInTheDocument();
  });

  it("alerts when the overview fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).endsWith("/api/certificates")) return json([]);
        if (String(input).includes("/api/certificates/acme/orders"))
          return json([]);
        return json({ detail: "boom" }, 500);
      }),
    );

    renderPage();

    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("opens the generate modal with the common name field", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).endsWith("/api/certificates")) return json([]);
        if (String(input).includes("/api/certificates/overview"))
          return json(overview);
        if (String(input).includes("/api/certificates/acme/orders"))
          return json([]);
        throw new Error(`unexpected fetch ${String(input)}`);
      }),
    );

    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Generate" }));

    const dialog = screen.getByRole("form", {
      name: "Generate self-signed certificate",
    });
    expect(within(dialog).getByText("Common name")).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: "Generate certificate" }),
    ).toBeInTheDocument();
  });

  it("opens the ACME request modal with domains and create order", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).endsWith("/api/certificates")) return json([]);
        if (String(input).includes("/api/certificates/overview"))
          return json(overview);
        if (String(input).includes("/api/certificates/acme/orders"))
          return json([]);
        throw new Error(`unexpected fetch ${String(input)}`);
      }),
    );

    renderPage();

    fireEvent.click(
      await screen.findByRole("button", { name: "Request ACME" }),
    );

    const dialog = screen.getByRole("form", { name: "New ACME order" });
    expect(within(dialog).getByText("Domains")).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: "Create order" }),
    ).toBeInTheDocument();
  });

  const detailFixture = (hasStoredKey: boolean) => ({
    id: 1,
    name: "web.example",
    source: "ProxyRoute",
    status: "Valid",
    subject: "CN=web.example",
    issuer: "Example CA",
    serialNumber: "01",
    thumbprint: "AAA",
    notBefore: "2026-01-01T00:00:00Z",
    notAfter: "2027-01-01T00:00:00Z",
    subjectAlternativeNames: "web.example",
    keyAlgorithm: "RSA 2048",
    hasPrivateKey: true,
    hasStoredKey,
    owner: null,
    notes: null,
    autoRenew: false,
    renewalDays: 30,
    environment: "prod",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    targets: [],
    versions: [
      {
        id: 1,
        thumbprint: "AAA",
        notBefore: "2026-01-01T00:00:00Z",
        notAfter: "2027-01-01T00:00:00Z",
        issuer: "Example CA",
        subject: "CN=web.example",
        source: "ProxyRoute",
        createdAt: "2026-01-01T00:00:00Z",
      },
    ],
    deployments: [],
  });

  const stubDetail = (
    hasStoredKey: boolean,
    haproxyInstances: unknown[] = [],
    servers: unknown[] = [],
  ) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/api/certificates")) return json([]);
        if (url.endsWith("/api/certificates/overview")) return json(overview);
        if (url.includes("/api/certificates/acme/orders")) return json([]);
        if (url.endsWith("/api/certificates/1")) {
          if (init?.method === "DELETE") {
            return new Response(null, { status: 204 });
          }
          return json(detailFixture(hasStoredKey));
        }
        if (url.endsWith("/api/haproxy/instances"))
          return json(haproxyInstances);
        if (url.includes("/api/servers"))
          return json({
            items: servers,
            total: servers.length,
            page: 1,
            pageSize: 20,
          });
        throw new Error(`unexpected fetch ${url}`);
      }),
    );

  const openDetails = async () => {
    const buttons = await screen.findAllByRole("button", { name: "Details" });
    fireEvent.click(buttons[0]);
    expect(await screen.findByText("CN=web.example")).toBeInTheDocument();
  };

  it("hides the private key download when no key is stored", async () => {
    stubDetail(false);
    renderPage();
    await openDetails();

    expect(
      screen.queryByRole("button", { name: "Download private key" }),
    ).toBeNull();
  });

  it("shows the private key download when a key is stored", async () => {
    stubDetail(true);
    renderPage();
    await openDetails();

    expect(
      screen.getByRole("button", { name: "Download private key" }),
    ).toBeInTheDocument();
  });

  it("shows the deployments section with no configured deployments", async () => {
    stubDetail(false);
    renderPage();
    await openDetails();

    expect(
      await screen.findByText("No deployments configured."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Deploy" })).toBeInTheDocument();
  });

  it("shows path fields when the HAProxy file kind is selected", async () => {
    stubDetail(false);
    renderPage();
    await openDetails();

    fireEvent.change(screen.getByLabelText("Deployment type"), {
      target: { value: "HaproxyPath" },
    });

    expect(screen.getByText("PEM file path")).toBeInTheDocument();
    expect(screen.getByText("Configuration path")).toBeInTheDocument();
  });

  it("shows the material section in the details", async () => {
    stubDetail(true);
    renderPage();
    await openDetails();

    expect(screen.getByText("Material")).toBeInTheDocument();
    expect(screen.getByText("Public certificate")).toBeInTheDocument();
    expect(screen.getByText("Private key")).toBeInTheDocument();
    expect(
      screen.getByText("Present and encrypted; downloadable"),
    ).toBeInTheDocument();
    expect(screen.getByText("SHA-256 fingerprint")).toBeInTheDocument();
    expect(screen.getByText("1 version")).toBeInTheDocument();
  });

  it("previews what an HAProxy file deployment will write", async () => {
    stubDetail(false, [
      {
        id: 7,
        name: "haproxy-1",
        detectedConfigPath: "/etc/haproxy/haproxy.cfg",
      },
    ]);
    renderPage();
    await openDetails();

    fireEvent.change(screen.getByLabelText("Deployment type"), {
      target: { value: "HaproxyPath" },
    });
    fireEvent.change(screen.getByLabelText("HAProxy instance"), {
      target: { value: "7" },
    });
    fireEvent.change(screen.getByLabelText("PEM file path"), {
      target: { value: "/etc/haproxy/certs/web.pem" },
    });

    expect(screen.getByText("What will be written")).toBeInTheDocument();
    expect(screen.getByText("0600 (single file)")).toBeInTheDocument();
    expect(
      screen.getByText(
        "haproxy -c -f /etc/haproxy/haproxy.cfg && systemctl reload haproxy",
      ),
    ).toBeInTheDocument();
  });

  it("previews an HAProxy storage deployment", async () => {
    stubDetail(false, [
      {
        id: 7,
        name: "haproxy-1",
        detectedConfigPath: "/etc/haproxy/haproxy.cfg",
      },
    ]);
    renderPage();
    await openDetails();
    await screen.findByRole("option", { name: "haproxy-1" });

    fireEvent.change(screen.getByLabelText("HAProxy instance"), {
      target: { value: "7" },
    });

    const preview = screen
      .getByText("What will be written")
      .closest("div") as HTMLElement;
    expect(preview).not.toBeNull();
    expect(screen.getByText("Managed by HAProxy")).toBeInTheDocument();
    expect(screen.getByText("No local reload")).toBeInTheDocument();
    expect(within(preview).getByText("web.example")).toBeInTheDocument();
  });

  it("previews an nginx deployment", async () => {
    stubDetail(false, [], [{ id: 3, name: "nginx-1" }]);
    renderPage();
    await openDetails();

    fireEvent.change(screen.getByLabelText("Deployment type"), {
      target: { value: "NginxPath" },
    });
    await screen.findByRole("option", { name: "nginx-1" });
    fireEvent.change(screen.getByLabelText("Server"), {
      target: { value: "3" },
    });
    fireEvent.change(screen.getByLabelText("Certificate path"), {
      target: { value: "/etc/nginx/ssl/web.crt" },
    });
    fireEvent.change(screen.getByLabelText("Key path"), {
      target: { value: "/etc/nginx/ssl/web.key" },
    });

    const preview = screen
      .getByText("What will be written")
      .closest("div") as HTMLElement;
    expect(preview).not.toBeNull();
    expect(
      within(preview).getByText(/0644, Certificate \+ chain/),
    ).toBeInTheDocument();
    expect(within(preview).getByText(/0600, Private key/)).toBeInTheDocument();
    expect(
      screen.getByText("nginx -t && systemctl reload nginx"),
    ).toBeInTheDocument();
  });

  it("lists managed certificates and deletes one from the catalog", async () => {
    const summary = {
      id: 20,
      name: "orphan.example",
      source: "Generated",
      status: "Valid",
      subject: "CN=orphan.example",
      issuer: "Internal CA",
      notBefore: "2026-01-01T00:00:00Z",
      notAfter: "2027-01-01T00:00:00Z",
      subjectAlternativeNames: "orphan.example",
      hasPrivateKey: true,
      owner: "team",
      autoRenew: false,
      renewalDays: 30,
      environment: "prod",
      targetCount: 0,
      updatedAt: "2026-01-01T00:00:00Z",
    };
    let deleted = false;
    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        if (url === "/api/certificates/20" && method === "DELETE") {
          deleted = true;
          return new Response(null, { status: 204 });
        }
        if (url === "/api/certificates") {
          return json(deleted ? [] : [summary]);
        }
        if (url.endsWith("/api/certificates/overview")) return json(overview);
        if (url.includes("/api/certificates/acme/orders")) return json([]);
        throw new Error(`unexpected fetch ${url}`);
      }),
    );

    renderPage();

    expect(await screen.findByText("orphan.example")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    expect(
      await screen.findByText('Certificate "orphan.example" deleted.'),
    ).toBeInTheDocument();
    expect(screen.queryByText("orphan.example")).toBeNull();
  });

  it("deletes the certificate from the detail modal", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    stubDetail(false);
    renderPage();
    await openDetails();

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    expect(
      await screen.findByText('Certificate "web.example" deleted.'),
    ).toBeInTheDocument();
  });

  it("collects owner and notes when adopting a target", async () => {
    let adoptedBody: unknown = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/api/certificates")) return json([]);
        if (url.endsWith("/api/certificates/overview")) return json(overview);
        if (url.includes("/api/certificates/acme/orders")) return json([]);
        if (url.endsWith("/api/certificates/targets/2/adopt")) {
          adoptedBody = JSON.parse(String(init?.body ?? "{}"));
          return json(overview.targets[1]);
        }
        throw new Error(`unexpected fetch ${url}`);
      }),
    );

    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Adopt" }));
    const dialog = screen.getByRole("form", { name: "Adopt certificate" });
    fireEvent.change(within(dialog).getByLabelText("Owner"), {
      target: { value: "Team DB" },
    });
    fireEvent.change(within(dialog).getByLabelText("Notes"), {
      target: { value: "Adopted from probe" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Adopt" }));

    expect(
      await screen.findByText("Certificate adopted for db.example."),
    ).toBeInTheDocument();
    expect(adoptedBody).toEqual({
      owner: "Team DB",
      notes: "Adopted from probe",
    });
  });

  it("edits certificate metadata from the detail modal", async () => {
    let putMethod = "";
    let putBody: unknown = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        if (url.endsWith("/api/certificates")) return json([]);
        if (url.endsWith("/api/certificates/overview")) return json(overview);
        if (url.includes("/api/certificates/acme/orders")) return json([]);
        if (url.endsWith("/api/certificates/1") && method === "PUT") {
          putMethod = method;
          putBody = JSON.parse(String(init?.body ?? "{}"));
          return json({
            ...detailFixture(false),
            owner: "Team TLS",
            notes: "renewal",
          });
        }
        if (url.endsWith("/api/certificates/1"))
          return json({
            ...detailFixture(false),
            owner: putBody ? "Team TLS" : null,
            notes: putBody ? "renewal" : null,
          });
        if (url.endsWith("/api/haproxy/instances")) return json([]);
        throw new Error(`unexpected fetch ${url}`);
      }),
    );

    renderPage();
    await openDetails();

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = screen.getByRole("dialog", {
      name: "Certificate metadata",
    });
    fireEvent.change(within(dialog).getByLabelText("Owner"), {
      target: { value: "Team TLS" },
    });
    fireEvent.change(within(dialog).getByLabelText("Notes"), {
      target: { value: "renewal" },
    });
    expect(
      within(dialog).queryByLabelText("Auto renew"),
    ).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Certificate metadata" }),
      ).toBeNull(),
    );
    expect(putMethod).toBe("PUT");
    expect(putBody).toEqual({ owner: "Team TLS", notes: "renewal" });
  });

  it("shows auto renew fields only for ACME certificates", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/certificates")) return json([]);
        if (url.endsWith("/api/certificates/overview")) return json(overview);
        if (url.includes("/api/certificates/acme/orders")) return json([]);
        if (url.endsWith("/api/certificates/1"))
          return json({ ...detailFixture(false), source: "Acme" });
        if (url.endsWith("/api/haproxy/instances")) return json([]);
        throw new Error(`unexpected fetch ${url}`);
      }),
    );

    renderPage();
    await openDetails();

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = screen.getByRole("dialog", {
      name: "Certificate metadata",
    });
    expect(within(dialog).getByLabelText("Auto renew")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Renewal days")).toBeInTheDocument();
  });

  it("filters targets from a KPI card", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).endsWith("/api/certificates")) return json([]);
        if (String(input).includes("/api/certificates/overview"))
          return json(overview);
        if (String(input).includes("/api/certificates/acme/orders"))
          return json([]);
        throw new Error(`unexpected fetch ${String(input)}`);
      }),
    );

    renderPage();
    expect(await screen.findByText("web.example")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Expiring/ }));

    expect(screen.queryByText("web.example")).toBeNull();
    expect(screen.getByText("db.example")).toBeInTheDocument();
  });
});
