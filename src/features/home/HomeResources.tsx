import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { Language, TranslationKey } from "../../lib/i18n";
import { localeFor, useI18n } from "../../lib/i18n";
import type {
  MonitoringIssue,
  MonitoringMinutes,
  MonitoringSeriesPoint,
  MonitoringServer,
  MonitoringStatus,
} from "../../lib/monitoring";
import {
  getMonitoringOverview,
  getMonitoringSeries,
} from "../../lib/monitoring";

const STATUS_ORDER: Record<MonitoringStatus, number> = {
  Critical: 0,
  Warning: 1,
  Offline: 2,
  Unknown: 3,
  Ok: 4,
};

const STATUS_BADGE: Record<MonitoringStatus, string> = {
  Ok: "bg-emerald-100 text-emerald-950",
  Warning: "bg-amber-100 text-amber-950",
  Critical: "bg-red-100 text-red-950",
  Offline: "bg-slate-700 text-white",
  Unknown: "bg-slate-100 text-slate-600",
};

const RANGES: { minutes: MonitoringMinutes; key: TranslationKey }[] = [
  { minutes: 60, key: "home.resources.range.1h" },
  { minutes: 1440, key: "home.resources.range.24h" },
  { minutes: 10080, key: "home.resources.range.7d" },
];

const REFRESH_MS = 30000;

type ColumnKey =
  | "name"
  | "ip"
  | "environment"
  | "status"
  | "cpu"
  | "memory"
  | "swap"
  | "disk"
  | "load"
  | "uptime"
  | "updated";

const COLUMNS: { key: ColumnKey; label: TranslationKey }[] = [
  { key: "name", label: "home.resources.table.server" },
  { key: "ip", label: "home.resources.table.ip" },
  { key: "environment", label: "home.resources.table.environment" },
  { key: "status", label: "home.resources.table.status" },
  { key: "cpu", label: "home.resources.table.cpu" },
  { key: "memory", label: "home.resources.table.memory" },
  { key: "swap", label: "home.resources.table.swap" },
  { key: "disk", label: "home.resources.table.disk" },
  { key: "load", label: "home.resources.table.load" },
  { key: "uptime", label: "home.resources.table.uptime" },
  { key: "updated", label: "home.resources.table.updated" },
];

const STATUSES: MonitoringStatus[] = [
  "Ok",
  "Warning",
  "Critical",
  "Offline",
  "Unknown",
];

const EMPTY_FILTERS: Record<ColumnKey, string> = {
  name: "",
  ip: "",
  environment: "",
  status: "",
  cpu: "",
  memory: "",
  swap: "",
  disk: "",
  load: "",
  uptime: "",
  updated: "",
};

type SortState = { key: ColumnKey; dir: "asc" | "desc" };

const ipSortKey = (value: string) => {
  const parts = value.split(".").map(Number);
  if (
    parts.length !== 4 ||
    parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)
  )
    return Number.MAX_SAFE_INTEGER;
  return ((parts[0] * 256 + parts[1]) * 256 + parts[2]) * 256 + parts[3];
};

type NumericOp = ">" | ">=" | "<" | "<=" | "=";
type NumericFilter = { op: NumericOp; value: number };
const NUMERIC_COLUMNS = new Set<ColumnKey>([
  "cpu",
  "memory",
  "swap",
  "disk",
  "load",
]);
function parseNumericFilter(raw: string): NumericFilter | "invalid" | null {
  const text = raw.trim().replace(",", ".");
  if (!text) return null;
  const match = /^(>=|<=|>|<|=)?\s*(-?\d+(?:\.\d+)?)$/.exec(text);
  if (!match) return "invalid";
  return {
    op: (match[1] as NumericOp | undefined) ?? ">",
    value: Number(match[2]),
  };
}

export function HomeResources() {
  const { language, t } = useI18n();
  const [minutes, setMinutes] = useState<MonitoringMinutes>(1440);
  const [now, setNow] = useState(() => Date.now());
  const [filters, setFilters] =
    useState<Record<ColumnKey, string>>(EMPTY_FILTERS);
  const [sort, setSort] = useState<SortState | null>(null);
  const overview = useQuery({
    queryKey: ["monitoring", "overview"],
    queryFn: getMonitoringOverview,
    refetchInterval: REFRESH_MS,
  });
  const series = useQuery({
    queryKey: ["monitoring", "series", minutes],
    queryFn: () => getMonitoringSeries(minutes),
    refetchInterval: 60000,
  });
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const formatTime = (value: string | number | null) => {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return date.toLocaleTimeString(localeFor(language));
  };
  const number = (value: number | null, digits = 1) =>
    value == null || !Number.isFinite(value)
      ? t("home.resources.na")
      : value.toLocaleString(localeFor(language), {
          maximumFractionDigits: digits,
        });
  const percent = (value: number | null) =>
    value == null || !Number.isFinite(value)
      ? t("home.resources.na")
      : `${value.toLocaleString(localeFor(language), {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        })}%`;
  const percentOf = (used: number | null, total: number | null) =>
    used == null || total == null || total <= 0
      ? null
      : Math.round((1000 * used) / total) / 10;
  const gigabytes = (megabytes: number | null) =>
    megabytes == null ? t("home.resources.na") : number(megabytes / 1024);
  const barColor = (
    value: number | null,
    warning: number,
    critical: number,
  ) => {
    if (value == null) return "bg-slate-300";
    if (value >= critical) return "bg-red-500";
    if (value >= warning) return "bg-amber-500";
    return "bg-emerald-500";
  };
  const statusLabel = (status: MonitoringStatus) =>
    t(`home.resources.status.${status.toLowerCase()}` as TranslationKey);
  const issueLabel = (issue: MonitoringIssue) =>
    t(`home.resources.issue.${issue}` as TranslationKey);
  const uptime = (seconds: number | null) => {
    if (seconds == null) return t("home.resources.na");
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutesPart = Math.floor((seconds % 3600) / 60);
    if (days > 0) return t("home.resources.uptimeDays", { days, hours });
    if (hours > 0)
      return t("home.resources.uptimeHours", {
        hours,
        minutes: minutesPart,
      });
    return t("home.resources.uptimeMinutes", { minutes: minutesPart });
  };
  const loadTitle = (server: MonitoringServer) =>
    [server.load1, server.load5, server.load15]
      .map((value) => number(value, 2))
      .join(" / ");
  const sortedServers = [...(overview.data?.servers ?? [])].sort(
    (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      a.name.localeCompare(b.name),
  );
  const attention = sortedServers.filter(
    (server) =>
      server.status === "Warning" ||
      server.status === "Critical" ||
      server.status === "Offline",
  );
  const issueDetail = (server: MonitoringServer) => {
    if (server.issues.length > 0)
      return server.issues.map((issue) => issueLabel(issue)).join(", ");
    if (server.error) return server.error;
    if (server.status === "Offline") return t("home.resources.unreachable");
    return "";
  };
  const secondsLeft =
    overview.dataUpdatedAt > 0
      ? Math.max(
          0,
          Math.ceil((overview.dataUpdatedAt + REFRESH_MS - now) / 1000),
        )
      : null;
  const refreshing = overview.isFetching || series.isFetching;

  const cpuDetail = (server: MonitoringServer) => {
    const used =
      server.cpuPercent == null || server.cpuCores == null
        ? null
        : (server.cpuPercent / 100) * server.cpuCores;
    return t("home.resources.cpuDetail", {
      used: number(used, 1),
      total: number(server.cpuCores),
    });
  };
  const memoryDetail = (server: MonitoringServer) =>
    `${t("home.resources.gbDetail", {
      used: gigabytes(server.memoryUsedMb),
      total: gigabytes(server.memoryTotalMb),
    })} GB`;
  const swapDetail = (server: MonitoringServer) =>
    `${t("home.resources.gbDetail", {
      used: gigabytes(server.swapUsedMb),
      total: gigabytes(server.swapTotalMb),
    })} GB`;
  const diskDetail = (server: MonitoringServer) =>
    `${t("home.resources.gbDetail", {
      used: number(server.diskUsedGb),
      total: number(server.diskTotalGb),
    })} GB`;

  const cellText = (server: MonitoringServer, key: ColumnKey) => {
    switch (key) {
      case "name":
        return server.name;
      case "ip":
        return server.ipAddress;
      case "environment":
        return server.environment;
      case "status":
        return statusLabel(server.status);
      case "cpu":
        return `${percent(server.cpuPercent)} ${cpuDetail(server)}`;
      case "memory":
        return `${percent(server.memoryPercent)} ${memoryDetail(server)}`;
      case "swap":
        return `${percent(server.swapPercent)} ${swapDetail(server)}`;
      case "disk":
        return `${percent(percentOf(server.diskUsedGb, server.diskTotalGb))} ${diskDetail(server)}`;
      case "load":
        return number(server.load1, 2);
      case "uptime":
        return uptime(server.uptimeSeconds);
      case "updated":
        return formatTime(server.capturedAtUtc);
    }
  };
  const sortValue = (server: MonitoringServer, key: ColumnKey) => {
    switch (key) {
      case "name":
        return server.name;
      case "ip":
        return ipSortKey(server.ipAddress);
      case "environment":
        return server.environment;
      case "status":
        return STATUS_ORDER[server.status];
      case "cpu":
        return server.cpuPercent ?? -1;
      case "memory":
        return server.memoryPercent ?? -1;
      case "swap":
        return server.swapPercent ?? -1;
      case "disk":
        return percentOf(server.diskUsedGb, server.diskTotalGb) ?? -1;
      case "load":
        return server.load1 ?? -1;
      case "uptime":
        return server.uptimeSeconds ?? -1;
      case "updated":
        return server.capturedAtUtc
          ? Date.parse(server.capturedAtUtc) || -1
          : -1;
    }
  };
  const numericValue = (server: MonitoringServer, key: ColumnKey) => {
    switch (key) {
      case "cpu":
        return server.cpuPercent;
      case "memory":
        return server.memoryPercent;
      case "swap":
        return server.swapPercent;
      case "disk":
        return percentOf(server.diskUsedGb, server.diskTotalGb);
      case "load":
        return server.load1;
      default:
        return null;
    }
  };
  const hasFilters = Object.values(filters).some(
    (value) => value.trim() !== "",
  );
  const visibleServers = sortedServers.filter((server) =>
    COLUMNS.every(({ key }) => {
      const raw = filters[key];
      if (NUMERIC_COLUMNS.has(key)) {
        const filter = parseNumericFilter(raw);
        if (filter === null) return true;
        if (filter === "invalid") return false;
        const value = numericValue(server, key);
        if (value == null) return false;
        switch (filter.op) {
          case ">":
            return value > filter.value;
          case ">=":
            return value >= filter.value;
          case "<":
            return value < filter.value;
          case "<=":
            return value <= filter.value;
          case "=":
            return value === filter.value;
          default:
            return false;
        }
      }
      const needle = raw.trim().toLowerCase();
      if (!needle) return true;
      const haystack = key === "status" ? server.status : cellText(server, key);
      return haystack.toLowerCase().includes(needle);
    }),
  );
  if (sort) {
    const direction = sort.dir === "asc" ? 1 : -1;
    visibleServers.sort((a, b) => {
      const left = sortValue(a, sort.key);
      const right = sortValue(b, sort.key);
      const compared =
        typeof left === "number" && typeof right === "number"
          ? left - right
          : String(left).localeCompare(String(right), localeFor(language));
      return compared * direction || a.name.localeCompare(b.name);
    });
  }
  const toggleSort = (key: ColumnKey) =>
    setSort((current) =>
      current?.key === key
        ? { key, dir: current.dir === "asc" ? "desc" : "asc" }
        : { key, dir: "asc" },
    );

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-1">
        <div>
          <h2 className="text-base font-semibold">
            {t("home.resources.title")}
          </h2>
          <p className="text-xs text-slate-500">
            {t("home.resources.subtitle")}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <p className="text-xs text-slate-500">
            {t("home.resources.updated", {
              time: formatTime(overview.data?.capturedAtUtc ?? null),
            })}
          </p>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="tabular-nums">
              {overview.isFetching
                ? t("home.resources.updating")
                : secondsLeft == null
                  ? "—"
                  : t("home.resources.nextUpdate", { seconds: secondsLeft })}
            </span>
            <button
              type="button"
              onClick={() => {
                void overview.refetch();
                void series.refetch();
              }}
              disabled={refreshing}
              aria-label={t("home.resources.refresh")}
              className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              {t("home.resources.refresh")}
            </button>
          </div>
        </div>
      </div>

      {overview.isLoading && <HomeResourcesSkeleton />}
      {overview.error && (
        <p role="alert" className="text-sm text-red-600">
          {t("home.resources.error")} {overview.error.message}
        </p>
      )}

      {overview.data && overview.data.servers.length === 0 && (
        <p className="animate-fade-in text-sm text-slate-500">
          {t("home.resources.noServers")}
        </p>
      )}

      {overview.data && overview.data.servers.length > 0 && (
        <div className="animate-fade-in space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <Kpi
              label={t("home.resources.cpu")}
              value={percent(overview.data.totals.cpuPercent)}
              detail={t("home.resources.cpuDetail", {
                used: number(overview.data.totals.cpuCoresUsed),
                total: number(overview.data.totals.cpuCores, 0),
              })}
              percentBar={overview.data.totals.cpuPercent}
              color={barColor(
                overview.data.totals.cpuPercent,
                overview.data.thresholds.cpuWarningPercent,
                overview.data.thresholds.cpuCriticalPercent,
              )}
            />
            <Kpi
              label={t("home.resources.memory")}
              value={percent(overview.data.totals.memoryPercent)}
              detail={`${t("home.resources.gbDetail", {
                used: gigabytes(overview.data.totals.memoryUsedMb),
                total: gigabytes(overview.data.totals.memoryTotalMb),
              })} GB`}
              percentBar={overview.data.totals.memoryPercent}
              color={barColor(
                overview.data.totals.memoryPercent,
                overview.data.thresholds.memoryWarningPercent,
                overview.data.thresholds.memoryCriticalPercent,
              )}
            />
            <Kpi
              label={t("home.resources.disk")}
              value={percent(overview.data.totals.diskPercent)}
              detail={`${t("home.resources.gbDetail", {
                used: number(overview.data.totals.diskUsedGb),
                total: number(overview.data.totals.diskTotalGb),
              })} GB`}
              percentBar={overview.data.totals.diskPercent}
              color={barColor(
                overview.data.totals.diskPercent,
                overview.data.thresholds.diskWarningPercent,
                overview.data.thresholds.diskCriticalPercent,
              )}
            />
            <Kpi
              label={t("home.resources.swap")}
              value={percent(overview.data.totals.swapPercent)}
              detail={`${t("home.resources.gbDetail", {
                used: gigabytes(overview.data.totals.swapUsedMb),
                total: gigabytes(overview.data.totals.swapTotalMb),
              })} GB`}
              percentBar={overview.data.totals.swapPercent}
              color={barColor(
                overview.data.totals.swapPercent,
                overview.data.thresholds.swapWarningPercent,
                overview.data.thresholds.swapCriticalPercent,
              )}
            />
            <Kpi
              label={t("home.resources.servers")}
              value={`${overview.data.totals.online}/${overview.data.totals.servers}`}
              detail={t("home.resources.serverDetail", {
                warning: overview.data.totals.warning,
                critical: overview.data.totals.critical,
                offline: overview.data.totals.offline,
              })}
              percentBar={
                overview.data.totals.servers > 0
                  ? (overview.data.totals.online /
                      overview.data.totals.servers) *
                    100
                  : 0
              }
              color={
                overview.data.totals.critical > 0
                  ? "bg-red-500"
                  : overview.data.totals.warning > 0 ||
                      overview.data.totals.offline > 0
                    ? "bg-amber-500"
                    : "bg-emerald-500"
              }
            />
          </div>

          {attention.length > 0 && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3">
              <div className="flex flex-wrap items-baseline gap-1">
                <h3 className="text-sm font-semibold text-amber-900">
                  {t("home.resources.attention")} ({attention.length})
                </h3>
                <p className="text-xs text-amber-700">
                  {t("home.resources.attentionHint")}
                </p>
              </div>
              <ul className="mt-2 divide-y divide-amber-200">
                {attention.map((server) => (
                  <li
                    key={server.id}
                    className="flex flex-wrap items-center gap-2 py-1.5 text-sm"
                  >
                    <span className="font-medium text-amber-950">
                      {server.name}
                    </span>
                    <span className="text-xs text-amber-800">
                      {server.environment}
                    </span>
                    <StatusBadge
                      status={server.status}
                      label={statusLabel(server.status)}
                      title={server.error ?? undefined}
                    />
                    <span className="text-xs text-amber-900">
                      {issueDetail(server)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">
                {t("home.resources.history")}
              </h3>
              <div className="flex gap-1">
                {RANGES.map((range) => (
                  <button
                    key={range.minutes}
                    type="button"
                    onClick={() => setMinutes(range.minutes)}
                    aria-pressed={minutes === range.minutes}
                    className={`rounded-md border px-2 py-1 text-xs ${
                      minutes === range.minutes
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-300 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {t(range.key)}
                  </button>
                ))}
              </div>
            </div>
            {series.isLoading ? (
              <div
                aria-hidden="true"
                className="mt-2 h-[180px] w-full animate-pulse rounded bg-slate-100 motion-reduce:animate-none"
              />
            ) : (
              <HistoryChart
                points={series.data?.points ?? []}
                label={t("home.resources.history")}
                language={language}
                emptyLabel={t("home.resources.historyEmpty")}
              />
            )}
            <div className="flex gap-3 text-xs text-slate-600">
              <Legend color="bg-sky-500" label="CPU" />
              <Legend color="bg-violet-500" label="RAM" />
            </div>
          </div>

          {hasFilters && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setFilters(EMPTY_FILTERS)}
                className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-100"
              >
                {t("home.resources.clearFilters")}
              </button>
            </div>
          )}

          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  {COLUMNS.map((column) => {
                    const active = sort?.key === column.key;
                    return (
                      <th
                        key={column.key}
                        className="px-3 py-2 font-medium"
                        aria-sort={
                          active
                            ? sort.dir === "asc"
                              ? "ascending"
                              : "descending"
                            : "none"
                        }
                      >
                        <button
                          type="button"
                          onClick={() => toggleSort(column.key)}
                          aria-label={t("home.resources.sort", {
                            column: t(column.label),
                          })}
                          className="flex items-center gap-1 uppercase tracking-wide hover:text-slate-900"
                        >
                          {t(column.label)}
                          {active && (
                            <span aria-hidden="true">
                              {sort.dir === "asc" ? "↑" : "↓"}
                            </span>
                          )}
                        </button>
                      </th>
                    );
                  })}
                </tr>
                <tr>
                  {COLUMNS.map((column) => {
                    const numeric = NUMERIC_COLUMNS.has(column.key);
                    return (
                      <th key={column.key} className="px-3 pb-2 font-normal">
                        {column.key === "status" ? (
                          <select
                            value={filters.status}
                            onChange={(event) =>
                              setFilters((current) => ({
                                ...current,
                                status: event.target.value,
                              }))
                            }
                            aria-label={t("home.resources.filter", {
                              column: t(column.label),
                            })}
                            className="w-full rounded border border-slate-300 bg-white px-1 py-0.5 text-xs normal-case"
                          >
                            <option value="">
                              {t("home.resources.filterAll")}
                            </option>
                            {STATUSES.map((status) => (
                              <option key={status} value={status}>
                                {statusLabel(status)}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="search"
                            value={filters[column.key]}
                            onChange={(event) =>
                              setFilters((current) => ({
                                ...current,
                                [column.key]: event.target.value,
                              }))
                            }
                            inputMode={numeric ? "decimal" : undefined}
                            placeholder={
                              numeric
                                ? t(
                                    column.key === "load"
                                      ? "home.resources.filterLoadPlaceholder"
                                      : "home.resources.filterNumericPlaceholder",
                                  )
                                : undefined
                            }
                            title={
                              numeric
                                ? t("home.resources.filterNumericHint")
                                : undefined
                            }
                            aria-description={
                              numeric
                                ? t("home.resources.filterNumericHint")
                                : undefined
                            }
                            aria-label={t("home.resources.filter", {
                              column: t(column.label),
                            })}
                            className="w-full min-w-16 rounded border border-slate-300 px-1 py-0.5 text-xs normal-case"
                          />
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleServers.length === 0 && (
                  <tr>
                    <td
                      colSpan={COLUMNS.length}
                      className="px-3 py-4 text-sm text-slate-500"
                    >
                      {t("home.resources.noMatches")}
                    </td>
                  </tr>
                )}
                {visibleServers.map((server) => (
                  <tr key={server.id}>
                    <td className="px-3 py-2 font-medium text-slate-900">
                      {server.name}
                    </td>
                    <td className="px-3 py-2 text-slate-600 font-mono">
                      {server.ipAddress || t("home.resources.na")}
                    </td>
                    <td className="px-3 py-2 text-slate-600">
                      {server.environment}
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge
                        status={server.status}
                        label={statusLabel(server.status)}
                        title={server.error ?? undefined}
                      />
                    </td>
                    <MetricCell
                      value={percent(server.cpuPercent)}
                      detail={cpuDetail(server)}
                      percent={server.cpuPercent}
                      color={barColor(
                        server.cpuPercent,
                        overview.data.thresholds.cpuWarningPercent,
                        overview.data.thresholds.cpuCriticalPercent,
                      )}
                    />
                    <MetricCell
                      value={percent(server.memoryPercent)}
                      detail={memoryDetail(server)}
                      percent={server.memoryPercent}
                      color={barColor(
                        server.memoryPercent,
                        overview.data.thresholds.memoryWarningPercent,
                        overview.data.thresholds.memoryCriticalPercent,
                      )}
                    />
                    <MetricCell
                      value={percent(server.swapPercent)}
                      detail={swapDetail(server)}
                      percent={server.swapPercent}
                      color={barColor(
                        server.swapPercent,
                        overview.data.thresholds.swapWarningPercent,
                        overview.data.thresholds.swapCriticalPercent,
                      )}
                    />
                    <MetricCell
                      value={percent(
                        percentOf(server.diskUsedGb, server.diskTotalGb),
                      )}
                      detail={diskDetail(server)}
                      percent={percentOf(server.diskUsedGb, server.diskTotalGb)}
                      color={barColor(
                        percentOf(server.diskUsedGb, server.diskTotalGb),
                        overview.data.thresholds.diskWarningPercent,
                        overview.data.thresholds.diskCriticalPercent,
                      )}
                    />
                    <td
                      className="px-3 py-2 text-slate-600 tabular-nums"
                      title={loadTitle(server)}
                    >
                      {number(server.load1, 2)}
                    </td>
                    <td className="px-3 py-2 text-slate-600 tabular-nums">
                      {uptime(server.uptimeSeconds)}
                    </td>
                    <td className="px-3 py-2 text-slate-600 tabular-nums">
                      {formatTime(server.capturedAtUtc)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}

function Kpi({
  label,
  value,
  detail,
  percentBar,
  color,
}: {
  label: string;
  value: string;
  detail: string;
  percentBar: number | null;
  color: string;
}) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <p className="text-xs uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
        {value}
      </p>
      <p className="text-xs text-slate-500 tabular-nums">{detail}</p>
      <Bar percent={percentBar} color={color} />
    </div>
  );
}

function Bar({ percent, color }: { percent: number | null; color: string }) {
  const width = percent == null ? 0 : Math.min(100, Math.max(0, percent));
  return (
    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
      <div
        className={`h-full rounded-full ${color}`}
        style={{ width: `${width}%` }}
      />
    </div>
  );
}

function MetricCell({
  value,
  detail,
  percent,
  color,
}: {
  value: string;
  detail?: string;
  percent: number | null;
  color: string;
}) {
  return (
    <td className="px-3 py-2 text-slate-600 tabular-nums">
      <span>{value}</span>
      {detail && (
        <span className="block text-[11px] text-slate-500 tabular-nums">
          {detail}
        </span>
      )}
      <Bar percent={percent} color={color} />
    </td>
  );
}

function StatusBadge({
  status,
  label,
  title,
}: {
  status: MonitoringStatus;
  label: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_BADGE[status]}`}
    >
      {label}
    </span>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1">
      <span className={`h-2 w-2 rounded-full ${color}`} />
      {label}
    </span>
  );
}

function buildTimeTicks(
  points: MonitoringSeriesPoint[],
  language: Language,
  count = 5,
): { index: number; label: string }[] {
  if (points.length === 0) return [];
  const format = new Intl.DateTimeFormat(localeFor(language), {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const indices = Array.from({ length: count }, (_, index) =>
    Math.round((index * (points.length - 1)) / Math.max(1, count - 1)),
  );
  const seen = new Set<number>();
  return indices
    .filter((index) => {
      if (seen.has(index)) return false;
      seen.add(index);
      return true;
    })
    .map((index) => ({
      index,
      label: format.format(new Date(points[index].bucket)),
    }));
}

function HistoryChart({
  points,
  label,
  language,
  emptyLabel,
}: {
  points: MonitoringSeriesPoint[];
  label: string;
  language: Language;
  emptyLabel: string;
}) {
  if (points.length === 0)
    return <p className="py-4 text-sm text-slate-500">{emptyLabel}</p>;

  const width = 600;
  const height = 180;
  const x = (index: number) =>
    points.length === 1 ? width / 2 : (index / (points.length - 1)) * width;
  const y = (value: number | null) => {
    const clamped = Math.min(100, Math.max(0, value ?? 0));
    return height - (clamped / 100) * height;
  };
  const line = (key: "cpuPercent" | "memoryPercent") =>
    points
      .map(
        (point, index) => `${x(index).toFixed(1)},${y(point[key]).toFixed(1)}`,
      )
      .join(" ");

  return (
    <div>
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="mt-2 h-[180px] w-full"
      >
        <line
          x1="0"
          y1={height / 2}
          x2={width}
          y2={height / 2}
          className="stroke-slate-200"
          strokeWidth="1"
        />
        <polyline
          points={line("cpuPercent")}
          fill="none"
          className="stroke-sky-500"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
        <polyline
          points={line("memoryPercent")}
          fill="none"
          className="stroke-violet-500"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
        {points.length === 1 && (
          <>
            <circle
              cx={x(0)}
              cy={y(points[0].cpuPercent)}
              r="3"
              className="fill-sky-500"
            />
            <circle
              cx={x(0)}
              cy={y(points[0].memoryPercent)}
              r="3"
              className="fill-violet-500"
            />
          </>
        )}
      </svg>
      <div className="relative mt-1 h-3 text-[10px] text-slate-500">
        {buildTimeTicks(points, language).map((tick, tickIndex, ticks) => (
          <span
            key={tick.index}
            className="absolute top-0 whitespace-nowrap"
            style={{
              left: `${
                points.length === 1
                  ? 50
                  : (tick.index / Math.max(1, points.length - 1)) * 100
              }%`,
              transform:
                points.length === 1 || ticks.length === 1
                  ? "translateX(-50%)"
                  : tickIndex === 0
                    ? undefined
                    : tickIndex === ticks.length - 1
                      ? "translateX(-100%)"
                      : "translateX(-50%)",
            }}
          >
            {tick.label}
          </span>
        ))}
      </div>
    </div>
  );
}

const SKELETON_KPIS = ["cpu", "memory", "disk", "swap", "servers"];
const SKELETON_ROWS = ["r1", "r2", "r3", "r4", "r5", "r6", "r7", "r8"];

function HomeResourcesSkeleton() {
  const { t } = useI18n();
  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      className="space-y-3"
    >
      <span className="sr-only">{t("home.resources.loading")}</span>
      <div
        aria-hidden="true"
        className="animate-pulse space-y-3 motion-reduce:animate-none"
      >
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {SKELETON_KPIS.map((key) => (
            <div
              key={key}
              className="rounded-lg border border-slate-200 bg-white p-3"
            >
              <div className="h-3 w-16 rounded bg-slate-200" />
              <div className="mt-2 h-7 w-20 rounded bg-slate-200" />
              <div className="mt-1 h-3 w-24 rounded bg-slate-200" />
              <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100" />
            </div>
          ))}
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="h-4 w-32 rounded bg-slate-200" />
          <div className="mt-3 h-[180px] w-full rounded bg-slate-100" />
        </div>
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="h-9 bg-slate-50" />
          <div className="space-y-2 p-3">
            {SKELETON_ROWS.map((key) => (
              <div key={key} className="h-4 w-full rounded bg-slate-100" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
