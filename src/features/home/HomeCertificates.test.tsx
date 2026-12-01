import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "../../lib/i18n";
import { HomeCertificates } from "./HomeCertificates";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const totals = {
  targets: 3,
  ok: 1,
  expiring: 1,
  expired: 0,
  untrusted: 0,
  hostnameMismatch: 0,
  unreachable: 1,
  noCertificate: 0,
  unknown: 0,
  managed: 1,
  unmanaged: 0,
  mismatch: 0,
  expiring7: 0,
  expiring30: 1,
};

const renderCard = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <LanguageProvider initialLanguage="en">
        <MemoryRouter>
          <HomeCertificates />
        </MemoryRouter>
      </LanguageProvider>
    </QueryClientProvider>,
  );

describe("HomeCertificates", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows the summary and links to the certificates page", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).includes("/api/certificates/overview"))
          return json({ capturedAtUtc: null, totals, targets: [] });
        throw new Error(`unexpected fetch ${String(input)}`);
      }),
    );

    renderCard();

    expect(await screen.findByText("Certificates")).toBeInTheDocument();
    expect(
      screen.getByText("1 expiring · 0 expired · 1 unreachable"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Open certificates/ }),
    ).toHaveAttribute("href", "/certificates");
  });

  it("renders nothing when no target is monitored", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        json({
          capturedAtUtc: null,
          totals: { ...totals, targets: 0, ok: 0, expiring: 0, unreachable: 0 },
          targets: [],
        }),
      ),
    );

    const { container } = renderCard();

    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
