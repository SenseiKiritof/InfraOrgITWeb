import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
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
    vi.unstubAllGlobals();
  });

  it("shows totals and target rows", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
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
    versions: [],
    deployments: [],
  });

  const stubDetail = (hasStoredKey: boolean) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/certificates/overview")) return json(overview);
        if (url.includes("/api/certificates/acme/orders")) return json([]);
        if (url.endsWith("/api/certificates/1"))
          return json(detailFixture(hasStoredKey));
        if (url.endsWith("/api/haproxy/instances")) return json([]);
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

    expect(screen.getByText("Certificate path")).toBeInTheDocument();
    expect(screen.getByText("Configuration path")).toBeInTheDocument();
  });
});
