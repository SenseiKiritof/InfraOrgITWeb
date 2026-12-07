import { formatDateTime } from "../../lib/format";
import type { HaproxyConfiguration, HaproxyReload } from "../../lib/haproxy";
import { type Language, useI18n } from "../../lib/i18n";

interface HaproxyConfigurationPanelProps {
  instanceName: string;
  configuration: HaproxyConfiguration;
  loading: boolean;
  error: string | null;
}

interface FlatRow {
  key: string;
  value: string;
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function text(value: unknown, fallback = "—"): string {
  if (value === null || value === undefined || value === "") return fallback;
  return String(value);
}

function flatten(input: unknown, prefix = ""): FlatRow[] {
  if (input === null || input === undefined) {
    return prefix ? [{ key: prefix, value: "—" }] : [];
  }
  if (Array.isArray(input)) {
    if (input.length === 0) return prefix ? [{ key: prefix, value: "—" }] : [];
    return input.flatMap((item, index) => flatten(item, `${prefix}[${index}]`));
  }
  if (typeof input === "object") {
    const entries = Object.entries(input as Record<string, unknown>);
    if (entries.length === 0)
      return prefix ? [{ key: prefix, value: "—" }] : [];
    return entries.flatMap(([key, value]) =>
      flatten(value, prefix ? `${prefix}.${key}` : key),
    );
  }
  return prefix ? [{ key: prefix, value: String(input) }] : [];
}

function reloadDate(reload: HaproxyReload, language: Language) {
  return formatDateTime(
    new Date(reload.reloadTimestamp * 1000).toISOString(),
    language,
  );
}

function JsonDetails({
  label,
  value,
  open = false,
}: {
  label: string;
  value: unknown;
  open?: boolean;
}) {
  return (
    <details open={open} className="text-xs">
      <summary className="cursor-pointer text-slate-600">{label}</summary>
      <pre className="mt-1 max-h-72 overflow-auto rounded bg-slate-50 p-2 text-[10px] text-slate-800">
        {JSON.stringify(value, null, 2)}
      </pre>
    </details>
  );
}

function KeyValueTable({ rows }: { rows: FlatRow[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="border-b border-slate-200 text-slate-500">
          <tr>
            <th className="px-2 py-1">Key</th>
            <th className="px-2 py-1">Value</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-b border-slate-100">
              <td className="px-2 py-1 font-mono">{row.key}</td>
              <td className="px-2 py-1 font-mono">{row.value}</td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={2} className="px-2 py-3 text-center text-slate-500">
                —
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export function HaproxyConfigurationPanel({
  instanceName,
  configuration,
  loading,
  error,
}: HaproxyConfigurationPanelProps) {
  const { t, language } = useI18n();

  if (loading) {
    return <p className="text-xs text-slate-500">{t("common.loading")}</p>;
  }
  if (error) {
    return (
      <div
        role="alert"
        className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
      >
        {error}
      </div>
    );
  }

  const reloads = [...configuration.reloads]
    .sort((a, b) => b.reloadTimestamp - a.reloadTimestamp)
    .slice(0, 5);
  const lastReload = reloads[0];
  const lastFailed = lastReload && lastReload.status !== "succeeded";

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold">{instanceName}</h3>
        <p className="text-xs text-slate-500">
          {t("haproxy.configurationHint")}
        </p>
      </div>

      <section className="space-y-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          {t("haproxy.reloads")}
        </h4>
        {lastReload && (
          <p className="text-xs text-slate-600">
            {t("haproxy.lastReload")}: {reloadDate(lastReload, language)}
          </p>
        )}
        {lastFailed && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
            <p className="font-medium">{t("haproxy.reloadFailed")}</p>
            {lastReload.response && (
              <pre className="mt-1 overflow-auto whitespace-pre-wrap">
                {lastReload.response}
              </pre>
            )}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {reloads.map((reload) => (
            <div
              key={reload.id}
              className="rounded-md border border-slate-200 px-2 py-1 text-xs"
            >
              <p className="font-mono text-[10px] text-slate-500">
                {reload.id}
              </p>
              <p>{reloadDate(reload, language)}</p>
              <span
                className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] ${
                  reload.status === "succeeded"
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-red-100 text-red-800"
                }`}
              >
                {reload.status}
              </span>
            </div>
          ))}
          {reloads.length === 0 && <p className="text-xs text-slate-500">—</p>}
        </div>
      </section>

      <section className="space-y-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          {t("haproxy.frontends")}
        </h4>
        {configuration.frontends.map((item) => {
          const frontend = asRecord(item);
          const binds = Object.values(asRecord(frontend.binds)).map(asRecord);
          const acls = asArray(frontend.acl_list);
          const rules = [
            ...asArray(frontend.backend_switching_rule_list),
            ...asArray(frontend.http_request_rule_list),
            ...asArray(frontend.http_after_response_rule_list),
          ];
          return (
            <div
              key={text(frontend.name)}
              className="space-y-2 rounded-md border border-slate-200 p-3"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-medium">
                  {text(frontend.name)}
                </span>
                <span className="text-xs text-slate-500">
                  {t("haproxy.defaultRoute")}:{" "}
                  <span className="font-mono">
                    {text(frontend.default_backend)}
                  </span>
                </span>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-700">
                  {t("haproxy.binds")}: {binds.length}
                </span>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-700">
                  {t("haproxy.acls")}: {acls.length}
                </span>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-700">
                  {t("haproxy.rules")}: {rules.length}
                </span>
              </div>
              <div className="space-y-1 text-xs">
                {binds.map((bind) => (
                  <p key={text(bind.name)}>
                    <span className="font-mono">
                      {text(bind.address, "*")}:{text(bind.port)}
                    </span>
                    {bind.ssl === true && (
                      <span className="ml-2 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] text-emerald-800">
                        ssl
                      </span>
                    )}
                    {bind.ssl_certificate ? (
                      <span className="ml-2 font-mono text-[10px] text-slate-600">
                        {String(bind.ssl_certificate)}
                      </span>
                    ) : null}
                    {bind.alpn ? (
                      <span className="ml-2 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] text-sky-800">
                        alpn {String(bind.alpn)}
                      </span>
                    ) : null}
                  </p>
                ))}
                {binds.length === 0 && <p className="text-slate-500">—</p>}
              </div>
              <div className="space-y-1">
                <JsonDetails
                  label={`${t("haproxy.acls")} (${acls.length})`}
                  value={frontend.acl_list ?? []}
                />
                <JsonDetails
                  label={`${t("haproxy.rules")} (${rules.length})`}
                  value={frontend.backend_switching_rule_list ?? []}
                />
                <JsonDetails
                  label={`${t("haproxy.rules")} · http_request (${asArray(frontend.http_request_rule_list).length})`}
                  value={frontend.http_request_rule_list ?? []}
                />
                <JsonDetails
                  label={`${t("haproxy.rules")} · http_after_response (${asArray(frontend.http_after_response_rule_list).length})`}
                  value={frontend.http_after_response_rule_list ?? []}
                />
              </div>
            </div>
          );
        })}
        {configuration.frontends.length === 0 && (
          <p className="text-xs text-slate-500">—</p>
        )}
      </section>

      <section className="space-y-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          {t("haproxy.backends")}
        </h4>
        {configuration.backends.map((item) => {
          const backend = asRecord(item);
          const servers = Object.values(asRecord(backend.servers)).map(
            asRecord,
          );
          return (
            <div
              key={text(backend.name)}
              className="space-y-2 rounded-md border border-slate-200 p-3"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-medium">
                  {text(backend.name)}
                </span>
                {backend.mode ? (
                  <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] text-sky-800">
                    {String(backend.mode)}
                  </span>
                ) : null}
                {backend.adv_check ? (
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-700">
                    {String(backend.adv_check)}
                  </span>
                ) : null}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="px-2 py-1">{t("haproxy.serverName")}</th>
                      <th className="px-2 py-1">{t("haproxy.address")}</th>
                      <th className="px-2 py-1">Port</th>
                      <th className="px-2 py-1">{t("haproxy.check")}</th>
                      <th className="px-2 py-1">{t("haproxy.weight")}</th>
                      <th className="px-2 py-1">Backup</th>
                    </tr>
                  </thead>
                  <tbody>
                    {servers.map((server) => (
                      <tr
                        key={text(server.name)}
                        className="border-b border-slate-100"
                      >
                        <td className="px-2 py-1 font-mono">
                          {text(server.name)}
                        </td>
                        <td className="px-2 py-1 font-mono">
                          {text(server.address)}
                        </td>
                        <td className="px-2 py-1 tabular-nums">
                          {text(server.port)}
                        </td>
                        <td className="px-2 py-1">{text(server.check)}</td>
                        <td className="px-2 py-1 tabular-nums">
                          {text(server.weight)}
                        </td>
                        <td className="px-2 py-1">
                          {server.backup === true ? "yes" : "no"}
                        </td>
                      </tr>
                    ))}
                    {servers.length === 0 && (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-2 py-3 text-center text-slate-500"
                        >
                          —
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="space-y-1">
                <JsonDetails
                  label={`${t("haproxy.healthChecks")} (${asArray(backend.http_check_list).length + asArray(backend.tcp_check_list).length})`}
                  value={{
                    http_check_list: backend.http_check_list ?? [],
                    tcp_check_list: backend.tcp_check_list ?? [],
                  }}
                />
              </div>
            </div>
          );
        })}
        {configuration.backends.length === 0 && (
          <p className="text-xs text-slate-500">—</p>
        )}
      </section>

      <section className="space-y-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          {t("haproxy.global")}
        </h4>
        <KeyValueTable rows={flatten(configuration.global ?? {})} />
      </section>

      <section className="space-y-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          {t("haproxy.defaults")}
        </h4>
        <KeyValueTable rows={flatten(configuration.defaults)} />
      </section>

      <section className="space-y-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          {t("haproxy.rawConfig")}
        </h4>
        <pre className="max-h-96 overflow-auto rounded bg-slate-900 p-3 text-[10px] text-slate-100">
          {configuration.raw}
        </pre>
      </section>
    </div>
  );
}
