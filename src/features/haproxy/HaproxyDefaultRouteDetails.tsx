import type { HaproxyConfiguration, HaproxyRoute } from "../../lib/haproxy";
import { useI18n } from "../../lib/i18n";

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

export function HaproxyDefaultRouteDetails({
  route,
  configuration,
  loading,
  error,
}: {
  route: HaproxyRoute;
  configuration: HaproxyConfiguration | null;
  loading: boolean;
  error: string | null;
}) {
  const { t } = useI18n();

  if (loading) {
    return <p className="text-xs text-slate-500">{t("common.loading")}</p>;
  }
  if (error) {
    return (
      <p role="alert" className="text-xs text-red-700">
        {error}
      </p>
    );
  }
  if (!configuration) return null;

  const frontend = configuration.frontends
    .map(asRecord)
    .find((item) => text(item.name, "") === route.frontend);
  const backend = configuration.backends
    .map(asRecord)
    .find((item) => text(item.name, "") === route.backend);
  const binds = Object.values(asRecord(frontend?.binds)).map(asRecord);
  const servers = Object.values(asRecord(backend?.servers)).map(asRecord);
  const httpChecks = asArray(backend?.http_check_list);
  const tcpChecks = asArray(backend?.tcp_check_list);
  const requestRules = asArray(frontend?.http_request_rule_list);

  return (
    <section className="space-y-3 rounded-md border border-slate-200 bg-slate-50 p-3">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        {t("haproxy.defaultDetails")}
      </h3>

      <div className="space-y-1">
        <p className="text-xs font-medium text-slate-600">
          {t("haproxy.binds")}
        </p>
        {binds.length === 0 ? (
          <p className="text-xs text-slate-500">—</p>
        ) : (
          <ul className="space-y-1 text-xs">
            {binds.map((bind) => (
              <li key={text(bind.name)} className="font-mono">
                {text(bind.address, "*")}:{text(bind.port)}
                {bind.ssl === true && (
                  <span className="ml-2 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] text-emerald-800">
                    ssl
                  </span>
                )}
                {bind.ssl_certificate ? (
                  <span className="ml-2 text-[10px] text-slate-600">
                    {t("haproxy.sslCertificate")}:{" "}
                    {String(bind.ssl_certificate)}
                  </span>
                ) : null}
                {bind.alpn ? (
                  <span className="ml-2 text-[10px] text-slate-600">
                    {t("haproxy.alpn")}: {String(bind.alpn)}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-1">
        <p className="text-xs font-medium text-slate-600">
          {t("haproxy.servers")}
        </p>
        {servers.length === 0 ? (
          <p className="text-xs text-slate-500">—</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="px-1 py-1">Server</th>
                  <th className="px-1 py-1">{t("haproxy.address")}</th>
                  <th className="px-1 py-1">Port</th>
                  <th className="px-1 py-1">{t("haproxy.check")}</th>
                  <th className="px-1 py-1">{t("haproxy.weight")}</th>
                  <th className="px-1 py-1">{t("haproxy.backup")}</th>
                </tr>
              </thead>
              <tbody>
                {servers.map((server) => (
                  <tr
                    key={text(server.name)}
                    className="border-b border-slate-100"
                  >
                    <td className="px-1 py-1 font-mono">{text(server.name)}</td>
                    <td className="px-1 py-1 font-mono">
                      {text(server.address)}
                    </td>
                    <td className="px-1 py-1">{text(server.port)}</td>
                    <td className="px-1 py-1">{text(server.check)}</td>
                    <td className="px-1 py-1">{text(server.weight)}</td>
                    <td className="px-1 py-1">
                      {server.backup === true ? "yes" : "no"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <details className="text-xs">
        <summary className="cursor-pointer text-slate-600">
          {t("haproxy.healthChecks")} ({httpChecks.length + tcpChecks.length})
        </summary>
        <pre className="mt-1 max-h-56 overflow-auto rounded bg-white p-2 text-[10px] text-slate-800">
          {JSON.stringify({ http: httpChecks, tcp: tcpChecks }, null, 2)}
        </pre>
      </details>

      <details className="text-xs">
        <summary className="cursor-pointer text-slate-600">
          {t("haproxy.httpRequestRules")} ({requestRules.length})
        </summary>
        <pre className="mt-1 max-h-56 overflow-auto rounded bg-white p-2 text-[10px] text-slate-800">
          {JSON.stringify(requestRules, null, 2)}
        </pre>
      </details>
    </section>
  );
}
