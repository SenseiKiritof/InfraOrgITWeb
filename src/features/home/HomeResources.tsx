import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { TranslationKey } from "../../lib/i18n";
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

export function HomeResources() {
  const { language, t } = useI18n();
  const [minutes, setMinutes] = useState<MonitoringMinutes>(1440);
  const overview = useQuery({
    queryKey: ["monitoring", "overview"],
    queryFn: getMonitoringOverview,
    refetchInterval: 30000,
  });
  const series = useQuery({
    queryKey: ["monitoring", "series", minutes],
    queryFn: () => getMonitoringSeries(minutes),
    refetchInterval: 60000,
  });

  const formatTime = (value: string | null) => {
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
        {overview.data?.capturedAtUtc && (
          <p className="text-xs text-slate-500">
            {t("home.resources.updated", {
              time: formatTime(overview.data.capturedAtUtc),
            })}
          </p>
        )}
      </div>

      {overview.isLoading && (
        <p className="text-sm text-slate-500">{t("home.resources.loading")}</p>
      )}
      {overview.error && (
        <p role="alert" className="text-sm text-red-600">
          {t("home.resources.error")} {overview.error.message}
        </p>
      )}

      {overview.data && overview.data.servers.length === 0 && (
        <p className="text-sm text-slate-500">
          {t("home.resources.noServers")}
        </p>
      )}

      {overview.data && overview.data.servers.length > 0 && (
        <>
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
            <HistoryChart
              points={series.data?.points ?? []}
              label={t("home.resources.history")}
              emptyLabel={t("home.resources.historyEmpty")}
            />
            <div className="flex gap-3 text-xs text-slate-600">
              <Legend color="bg-sky-500" label="CPU" />
              <Legend color="bg-violet-500" label="RAM" />
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">
                    {t("home.resources.table.server")}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {t("home.resources.table.environment")}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {t("home.resources.table.status")}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {t("home.resources.table.cpu")}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {t("home.resources.table.memory")}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {t("home.resources.table.swap")}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {t("home.resources.table.disk")}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {t("home.resources.table.load")}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {t("home.resources.table.uptime")}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {t("home.resources.table.updated")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedServers.map((server) => (
                  <tr key={server.id}>
                    <td className="px-3 py-2 font-medium text-slate-900">
                      {server.name}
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
                      percent={server.cpuPercent}
                      color={barColor(
                        server.cpuPercent,
                        overview.data.thresholds.cpuWarningPercent,
                        overview.data.thresholds.cpuCriticalPercent,
                      )}
                    />
                    <MetricCell
                      value={percent(server.memoryPercent)}
                      percent={server.memoryPercent}
                      color={barColor(
                        server.memoryPercent,
                        overview.data.thresholds.memoryWarningPercent,
                        overview.data.thresholds.memoryCriticalPercent,
                      )}
                    />
                    <MetricCell
                      value={percent(server.swapPercent)}
                      percent={server.swapPercent}
                      color={barColor(
                        server.swapPercent,
                        overview.data.thresholds.swapWarningPercent,
                        overview.data.thresholds.swapCriticalPercent,
                      )}
                    />
                    <MetricCell
                      value={percent(server.diskPercent)}
                      percent={server.diskPercent}
                      color={barColor(
                        server.diskPercent,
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
        </>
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
  percent,
  color,
}: {
  value: string;
  percent: number | null;
  color: string;
}) {
  return (
    <td className="px-3 py-2 text-slate-600 tabular-nums">
      <span>{value}</span>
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

function HistoryChart({
  points,
  label,
  emptyLabel,
}: {
  points: MonitoringSeriesPoint[];
  label: string;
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
  );
}
