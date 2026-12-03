import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "../../lib/i18n";
import { CertificateImportWizard } from "./CertificateImportWizard";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const inspection = {
  subject: "CN=web.example",
  issuer: "Example CA",
  serialNumber: "01",
  thumbprint: "AAA",
  notBefore: "2026-01-01T00:00:00Z",
  notAfter: "2027-01-01T00:00:00Z",
  subjectAlternativeNames: "web.example",
  keyAlgorithm: "RSA 2048",
  suggestedName: "web.example",
  suggestedHost: "web.example",
  hasPrivateKey: false,
  privateKeyMatches: false,
  privateKeyError: null,
};

const detail = {
  id: 1,
  name: "web.example",
  source: "Imported",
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
  hasStoredKey: true,
  owner: null,
  notes: null,
  autoRenew: false,
  renewalDays: 30,
  environment: null,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  targets: [],
  versions: [],
  deployments: [],
};

const deployment = {
  id: 9,
  kind: "HaproxyStorage",
  haproxyInstanceId: 7,
  serverId: null,
  target: "haproxy-1",
  path: null,
  keyPath: null,
  storageName: "web.example",
  status: "Pending",
  lastError: null,
  lastDeployedAt: null,
  lastDeployedBy: null,
};

const renderWizard = () => {
  const onClose = vi.fn();
  const onChanged = vi.fn().mockResolvedValue(undefined);
  const onDone = vi.fn(async () => undefined);
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <LanguageProvider initialLanguage="en">
        <CertificateImportWizard
          csrf="csrf"
          onClose={onClose}
          onChanged={onChanged}
          onDone={onDone}
        />
      </LanguageProvider>
    </QueryClientProvider>,
  );
  return { onClose, onChanged, onDone };
};

const uploadPem = () => {
  const input = screen.getByLabelText("Public certificate (PEM)");
  fireEvent.change(input, {
    target: { files: [new File(["pem"], "fullchain.pem")] },
  });
};

const analyze = () => {
  fireEvent.click(screen.getByRole("button", { name: "Analyze certificate" }));
};

describe("CertificateImportWizard", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("analyses the PEM and prefills name and host on continue", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes("/api/certificates/inspect"))
        return json(inspection);
      throw new Error(`unexpected fetch ${String(input)}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderWizard();

    uploadPem();
    analyze();

    expect(await screen.findByText("CN=web.example")).toBeInTheDocument();
    expect(screen.getByText("Example CA")).toBeInTheDocument();
    expect(screen.getByText("AAA")).toBeInTheDocument();
    expect(screen.getByText("RSA 2048")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe(
      "web.example",
    );
    expect((screen.getByLabelText("Host") as HTMLInputElement).value).toBe(
      "web.example",
    );
  });

  it("blocks continue when the private key does not match", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).includes("/api/certificates/inspect"))
          return json({
            ...inspection,
            hasPrivateKey: true,
            privateKeyMatches: false,
            privateKeyError: "Key does not match",
          });
        throw new Error(`unexpected fetch ${String(input)}`);
      }),
    );
    renderWizard();

    uploadPem();
    analyze();

    expect(await screen.findByText("Key does not match")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
  });

  it("imports only when the destination is none", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/certificates/inspect")) return json(inspection);
      if (url.includes("/api/certificates/import")) return json(detail);
      throw new Error(`unexpected fetch ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    const { onDone } = renderWizard();

    uploadPem();
    analyze();
    await screen.findByText("CN=web.example");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Import" }));

    await vi.waitFor(() =>
      expect(onDone).toHaveBeenCalledWith("certificates.importSuccess"),
    );
    expect(
      fetchMock.mock.calls.some(([u]) =>
        String(u).includes("/api/certificates/import"),
      ),
    ).toBe(true);
  });

  it("imports and deploys to HAProxy storage", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/certificates/inspect"))
        return json({
          ...inspection,
          hasPrivateKey: true,
          privateKeyMatches: true,
        });
      if (url.includes("/api/certificates/import")) return json(detail);
      if (url.includes("/api/haproxy/instances"))
        return json([
          {
            id: 7,
            name: "haproxy-1",
            detectedConfigPath: "/etc/haproxy/haproxy.cfg",
          },
        ]);
      if (url.includes("/api/certificates/1/deployments/9/deploy"))
        return json(deployment);
      if (url.includes("/api/certificates/1/deployments"))
        return json(deployment);
      throw new Error(`unexpected fetch ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    const { onDone } = renderWizard();

    uploadPem();
    analyze();
    await screen.findByText("CN=web.example");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    fireEvent.change(screen.getByLabelText("Destination"), {
      target: { value: "HaproxyStorage" },
    });
    await screen.findByRole("option", { name: "haproxy-1" });
    expect(
      screen.getByRole("button", { name: "Import and deploy" }),
    ).toBeDisabled();
    fireEvent.change(screen.getByLabelText("HAProxy instance"), {
      target: { value: "7" },
    });
    expect(
      screen.getByRole("button", { name: "Import and deploy" }),
    ).not.toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Import and deploy" }));

    await vi.waitFor(() =>
      expect(onDone).toHaveBeenCalledWith("certificates.wizard.deploySuccess"),
    );
    expect(
      fetchMock.mock.calls.some(([u]) =>
        String(u).includes("/api/certificates/1/deployments/9/deploy"),
      ),
    ).toBe(true);
  });
});
