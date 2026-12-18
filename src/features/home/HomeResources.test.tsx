import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "../../lib/i18n";
import type {
  MonitoringOverview,
  MonitoringSeries,
} from "../../lib/monitoring";
import { HomeResources } from "./HomeResources";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const series: MonitoringSeries = {
  resolutionMinutes: 5,
  points: [
    {
      bucket: "2026-11-30T10:00:00Z",
      cpuPercent: 20,
      memoryUsedMb: 32000,
      memoryTotalMb: 65536,
      memoryPercent: 49,
      diskUsedGb: 40,
      diskTotalGb: 100,
      diskPercent: 40,
      servers: 2,
    },
    {
      bucket: "2026-11-30T10:05:00Z",
      cpuPercent: 30,
      memoryUsedMb: 33000,
      memoryTotalMb: 65536,
      memoryPercent: 50,
      diskUsedGb: 40,
      diskTotalGb: 100,
      diskPercent: 40,
      servers: 2,
    },
  ],
};

const overview: MonitoringOverview = {
  capturedAtUtc: "2026-11-30T10:05:00Z",
  thresholds: {
    cpuWarningPercent: 70,
    cpuCriticalPercent: 90,
    memoryWarningPercent: 80,
    memoryCriticalPercent: 95,
    swapWarningPercent: 50,
    swapCriticalPercent: 80,
    diskWarningPercent: 80,
    diskCriticalPercent: 90,
    loadWarningPerCore: 1,
    loadCriticalPerCore: 2,
  },
  totals: {
    cpuCores: 48,
    cpuCoresUsed: 12.4,
    cpuPercent: 25.8,
    memoryTotalMb: 65536,
    memoryUsedMb: 32768,
    memoryPercent: 50,
    swapTotalMb: 8192,
    swapUsedMb: 1024,
    swapPercent: 12.5,
    diskTotalGb: 100,
    diskUsedGb: 40,
    diskPercent: 40,
    servers: 2,
    online: 1,
    warning: 0,
    critical: 1,
    offline: 0,
    unknown: 0,
  },
  servers: [
    {
      id: 1,
      name: "web-1",
      ipAddress: "10.253.195.34",
      environment: "Prod",
      status: "Critical",
      issues: ["cpu"],
      error: null,
      cpuPercent: 95,
      cpuCores: 8,
      memoryUsedMb: 4096,
      memoryTotalMb: 8192,
      memoryPercent: 50,
      swapUsedMb: 0,
      swapTotalMb: 2048,
      swapPercent: 0,
      diskUsedGb: 40,
      diskTotalGb: 100,
      diskPercent: 40,
      load1: 4.2,
      load5: 3.1,
      load15: 2.5,
      uptimeSeconds: 90000,
      processCount: 120,
      capturedAtUtc: "2026-11-30T10:05:00Z",
    },
    {
      id: 2,
      name: "db-1",
      ipAddress: "10.31.184.171",
      environment: "Test",
      status: "Ok",
      issues: [],
      error: null,
      cpuPercent: 10,
      cpuCores: 4,
      memoryUsedMb: 1024,
      memoryTotalMb: 4096,
      memoryPercent: 25,
      swapUsedMb: 0,
      swapTotalMb: 1024,
      swapPercent: 0,
      diskUsedGb: 20,
      diskTotalGb: 50,
      diskPercent: 40,
      load1: 0.4,
      load5: 0.3,
      load15: 0.2,
      uptimeSeconds: 7200,
      processCount: 80,
      capturedAtUtc: "2026-11-30T10:05:00Z",
    },
  ],
};

function stubApi(overviewBody: MonitoringOverview | null) {
  const mock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/api/monitoring/overview")) {
      if (!overviewBody) return json({ detail: "boom" }, 500);
      return json(overviewBody);
    }
    if (url.includes("/api/monitoring/series")) return json(series);
    return json({}, 404);
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}

const callsTo = (mock: ReturnType<typeof stubApi>, fragment: string): number =>
  mock.mock.calls.filter(([input]) => String(input).includes(fragment)).length;

const tableRows = () =>
  within(screen.getByRole("table")).getAllByRole("row").slice(2);

const rowNames = () =>
  tableRows().map((row) => row.querySelector("td")?.textContent ?? "");

const sortHeader = (label: string) =>
  screen
    .getAllByRole("columnheader")
    .find((header) => (header.textContent ?? "").includes(label));

function renderResources() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <LanguageProvider initialLanguage="en">
        <HomeResources />
      </LanguageProvider>
    </QueryClientProvider>,
  );
}

describe("HomeResources", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("mostra KPI, pannello attenzione e tabella", async () => {
    stubApi(overview);
    renderResources();

    expect(await screen.findByText("25.8%")).toBeTruthy();
    expect(screen.getByText("12.4 / 48 core")).toBeTruthy();
    expect(screen.getByText("32 / 64 GB")).toBeTruthy();
    expect(screen.getByText(/Servers to check/)).toBeTruthy();
    expect(screen.getAllByText("web-1").length).toBeGreaterThan(0);
    const table = screen.getByRole("table");
    expect(within(table).getByText("10.253.195.34")).toBeTruthy();
    expect(within(table).getByText("10.31.184.171")).toBeTruthy();
    expect(screen.getByText("Uptime")).toBeTruthy();
    expect(screen.getAllByText("Swap").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("12.5%")).toBeTruthy();
    expect(screen.getByText("1 / 8 GB")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("mostra lo scheletro durante il primo caricamento", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => {})),
    );
    renderResources();

    const status = await screen.findByRole("status");
    expect(status.getAttribute("aria-busy")).toBe("true");
    expect(within(status).getByText("Loading resources...")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("mostra i valori reali nelle celle delle metriche", async () => {
    stubApi(overview);
    renderResources();
    await screen.findByText("25.8%");

    const table = screen.getByRole("table");
    expect(within(table).getByText("7.6 / 8 core")).toBeTruthy();
    expect(within(table).getByText("0.4 / 4 core")).toBeTruthy();
    expect(within(table).getByText("4 / 8 GB")).toBeTruthy();
    expect(within(table).getByText("1 / 4 GB")).toBeTruthy();
    expect(within(table).getByText("0 / 2 GB")).toBeTruthy();
    expect(within(table).getByText("0 / 1 GB")).toBeTruthy();
    expect(within(table).getByText("40 / 100 GB")).toBeTruthy();
    expect(within(table).getByText("20 / 50 GB")).toBeTruthy();
  });

  it("ordina gli IP per ottetti numerici", async () => {
    stubApi(overview);
    renderResources();
    await screen.findByText("25.8%");

    fireEvent.click(screen.getByRole("button", { name: "Sort by IP" }));

    expect(rowNames()).toEqual(["db-1", "web-1"]);
  });

  it("filtra per il valore reale mostrato", async () => {
    stubApi(overview);
    renderResources();
    await screen.findByText("25.8%");

    const cpu = screen.getByLabelText("Filter CPU");
    fireEvent.change(cpu, { target: { value: "> 90" } });
    expect(rowNames()).toEqual(["web-1"]);

    fireEvent.change(cpu, { target: { value: ">= 95" } });
    expect(rowNames()).toEqual(["web-1"]);

    fireEvent.change(cpu, { target: { value: "< 50" } });
    expect(rowNames()).toEqual(["db-1"]);

    fireEvent.change(cpu, { target: { value: "<= 10" } });
    expect(rowNames()).toEqual(["db-1"]);

    fireEvent.change(cpu, { target: { value: "= 10" } });
    expect(rowNames()).toEqual(["db-1"]);

    fireEvent.change(cpu, { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Filter Load"), {
      target: { value: "> 1" },
    });
    expect(rowNames()).toEqual(["web-1"]);
  });

  it("non corrisponde nulla con un filtro numerico non valido", async () => {
    stubApi(overview);
    renderResources();
    await screen.findByText("25.8%");

    fireEvent.change(screen.getByLabelText("Filter CPU"), {
      target: { value: "> abc" },
    });

    expect(screen.getByText("No servers match the filters.")).toBeTruthy();
  });

  it("mostra aggiornamento, countdown e pulsante manuale", async () => {
    const mock = stubApi(overview);
    renderResources();

    expect(
      await screen.findByText(/^Updated at \d{1,2}:\d{2}:\d{2}/),
    ).toBeTruthy();
    const captured = new Date(overview.capturedAtUtc ?? "").toLocaleTimeString(
      "en-GB",
    );
    expect(await screen.findByText(`Updated at ${captured}`)).toBeTruthy();
    expect(screen.getByText(/^Next update in \d+s$/)).toBeTruthy();
    const refresh = screen.getByRole("button", { name: "Refresh" });
    expect(refresh.hasAttribute("disabled")).toBe(false);

    fireEvent.click(refresh);
    await waitFor(() => {
      expect(callsTo(mock, "/api/monitoring/overview")).toBe(2);
      expect(callsTo(mock, "/api/monitoring/series")).toBe(2);
    });
  });

  it("allinea la percentuale disco ai valori mostrati", async () => {
    stubApi({
      ...overview,
      servers: [
        {
          ...overview.servers[0],
          diskUsedGb: 4.2,
          diskTotalGb: 9.7,
          diskPercent: 42.8,
        },
      ],
      totals: { ...overview.totals, servers: 1, online: 1 },
    });
    renderResources();
    await screen.findByText("25.8%");

    const table = screen.getByRole("table");
    expect(within(table).getByText(/^43.3%/)).toBeTruthy();
    expect(table.textContent).toContain("4.2 / 9.7 GB");

    fireEvent.change(screen.getByLabelText("Filter Disk"), {
      target: { value: "> 43" },
    });
    expect(rowNames()).toEqual(["web-1"]);

    fireEvent.change(screen.getByLabelText("Filter Disk"), {
      target: { value: "> 44" },
    });
    expect(screen.getByText("No servers match the filters.")).toBeTruthy();
  });

  it("fa scendere il countdown ogni secondo", async () => {
    stubApi(overview);
    renderResources();

    const initial = Number(
      /(\d+)s/.exec(
        (await screen.findByText(/^Next update in \d+s$/)).textContent ?? "",
      )?.[1],
    );
    await waitFor(
      () => {
        const current = Number(
          /(\d+)s/.exec(
            screen.getByText(/^Next update in \d+s$/).textContent ?? "",
          )?.[1],
        );
        expect(current).toBeLessThan(initial);
      },
      { timeout: 3000 },
    );
  });

  it("mostra il vuoto quando non ci sono server", async () => {
    stubApi({ ...overview, servers: [] });
    renderResources();

    expect(
      await screen.findByText("No servers with an SSH credential configured."),
    ).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("filtra per server e mantiene globale il pannello attenzione", async () => {
    stubApi(overview);
    renderResources();
    await screen.findByText("25.8%");

    fireEvent.change(screen.getByLabelText("Filter Server"), {
      target: { value: "DB" },
    });

    expect(rowNames()).toEqual(["db-1"]);
    const table = screen.getByRole("table");
    expect(within(table).queryByText("web-1")).toBeNull();
    expect(screen.getByText("web-1")).toBeTruthy();
  });

  it("filtra per stato con la select", async () => {
    stubApi(overview);
    renderResources();
    await screen.findByText("25.8%");

    const status = screen.getByLabelText("Filter Status");
    fireEvent.change(status, { target: { value: "Ok" } });
    expect(rowNames()).toEqual(["db-1"]);

    fireEvent.change(status, { target: { value: "Critical" } });
    expect(rowNames()).toEqual(["web-1"]);
  });

  it("ordina per CPU e inverte la direzione", async () => {
    stubApi(overview);
    renderResources();
    await screen.findByText("25.8%");

    expect(rowNames()).toEqual(["web-1", "db-1"]);

    fireEvent.click(screen.getByRole("button", { name: "Sort by CPU" }));
    expect(rowNames()).toEqual(["db-1", "web-1"]);
    expect(sortHeader("CPU")?.getAttribute("aria-sort")).toBe("ascending");

    fireEvent.click(screen.getByRole("button", { name: "Sort by CPU" }));
    expect(rowNames()).toEqual(["web-1", "db-1"]);
    expect(sortHeader("CPU")?.getAttribute("aria-sort")).toBe("descending");
  });

  it("azzera i filtri e torna a tutte le righe", async () => {
    stubApi(overview);
    renderResources();
    await screen.findByText("25.8%");

    expect(screen.queryByRole("button", { name: "Clear filters" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Filter Server"), {
      target: { value: "db" },
    });
    expect(rowNames()).toEqual(["db-1"]);

    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(rowNames()).toEqual(["web-1", "db-1"]);
    expect(screen.queryByRole("button", { name: "Clear filters" })).toBeNull();
  });

  it("mostra il messaggio quando nessuna riga corrisponde", async () => {
    stubApi(overview);
    renderResources();
    await screen.findByText("25.8%");

    fireEvent.change(screen.getByLabelText("Filter Server"), {
      target: { value: "zzz" },
    });

    expect(screen.getByText("No servers match the filters.")).toBeTruthy();
  });

  it("mostra l'asse dei tempi nello storico CPU e RAM", async () => {
    stubApi(overview);
    renderResources();
    const format = new Intl.DateTimeFormat("en-GB", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
    const start = format.format(new Date(series.points[0].bucket));
    const end = format.format(
      new Date(series.points[series.points.length - 1].bucket),
    );

    expect(await screen.findByText(start)).toBeTruthy();
    expect(screen.getByText(end)).toBeTruthy();
  });

  it("mostra l'errore API", async () => {
    stubApi(null);
    renderResources();

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Unable to load resources.");
  });
});
