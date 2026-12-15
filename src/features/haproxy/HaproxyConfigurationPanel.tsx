import { useState } from "react";
import { ApiError } from "../../lib/api";
import { formatDateTime } from "../../lib/format";
import {
  confirmClusterDivergence,
  deleteHaproxyBackend,
  deleteHaproxyBind,
  deleteHaproxyServer,
  deleteHaproxyServers,
  type HaproxyCertificate,
  type HaproxyConfiguration,
  type HaproxyHealthCheckInput,
  type HaproxyReload,
  type HaproxyServerDeleteTarget,
  type HaproxyServerInput,
  isConfigurationDrift,
} from "../../lib/haproxy";
import { type Language, type TranslationKey, useI18n } from "../../lib/i18n";
import { HaproxyBackendEditModal } from "./HaproxyBackendEditModal";
import { HaproxyBindModal, type HaproxyBindValue } from "./HaproxyBindModal";
import { HaproxyFrontendEditModal } from "./HaproxyFrontendEditModal";
import { HaproxyHealthCheckModal } from "./HaproxyHealthCheckModal";
import { HaproxyRawEditorModal } from "./HaproxyRawEditorModal";
import { HaproxyServerModal } from "./HaproxyServerModal";

interface HaproxyConfigurationPanelProps {
  instanceId: number;
  instanceName: string;
  configuration: HaproxyConfiguration;
  loading: boolean;
  error: string | null;
  canManage: boolean;
  certificates: HaproxyCertificate[];
  csrf: string;
  onApplied: () => void;
}

interface FrontendEditorState {
  name: string;
  mode: "http" | "tcp";
  defaultBackend: string | null;
}

interface BindEditorState {
  frontend: string;
  bind?: HaproxyBindValue;
}

interface BackendEditorState {
  backend?: string;
  mode?: "http" | "tcp";
  connectTimeoutMs?: number | null;
  serverTimeoutMs?: number | null;
  tunnelTimeoutMs?: number | null;
  forwardFor?: boolean;
}

interface ServerEditorState {
  backend: string;
  server?: HaproxyServerInput;
}

interface HealthEditorState {
  backend: string;
  current: HaproxyHealthCheckInput;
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

/**
 * A backend delete can be refused because a frontend still points at it. The
 * API answers 409 backend_in_use with the reference list as the detail, so the
 * translated sentence is composed here; every other failure keeps the API
 * message.
 */
export function backendDeleteError(
  cause: unknown,
  t: (key: TranslationKey, params?: Record<string, string | number>) => string,
): string {
  if (cause instanceof ApiError && cause.code === "backend_in_use")
    return t("haproxy.backendInUse", { references: cause.message });
  return cause instanceof Error
    ? cause.message
    : t("haproxy.backendDeleteFailed");
}

function bindValue(bind: Record<string, unknown>): HaproxyBindValue {
  const port = typeof bind.port === "number" ? bind.port : Number(bind.port);
  return {
    name: text(bind.name, ""),
    address: typeof bind.address === "string" ? bind.address : null,
    port: Number.isFinite(port) ? port : 0,
    ssl: bind.ssl === true,
    sslCertificate:
      typeof bind.ssl_certificate === "string" ? bind.ssl_certificate : null,
    alpn: typeof bind.alpn === "string" ? bind.alpn : null,
  };
}

function serverValue(server: Record<string, unknown>): HaproxyServerInput {
  const port =
    typeof server.port === "number" ? server.port : Number(server.port);
  const weight = typeof server.weight === "number" ? server.weight : null;
  return {
    name: text(server.name, ""),
    address: typeof server.address === "string" ? server.address : "",
    port: Number.isFinite(port) ? port : 0,
    checkEnabled: server.check === "enabled" || server.check === true,
    weight,
    backup: server.backup === true || server.backup === "enabled",
    ssl: server.ssl === "enabled" || server.ssl === true,
    verify:
      server.verify === "none" || server.verify === "required"
        ? server.verify
        : "",
    sni: typeof server.sni === "string" ? server.sni : "",
  };
}

function parseHealthCheck(
  backend: Record<string, unknown>,
): HaproxyHealthCheckInput {
  const advCheck =
    typeof backend.adv_check === "string" ? backend.adv_check : "";
  if (advCheck === "httpchk") {
    const checks = asArray(backend.http_check_list).map(asRecord);
    const send = checks.find((check) => check.type === "send");
    const expect = checks.find((check) => check.type === "expect");
    const hostHeader = asArray(send?.headers)
      .map(asRecord)
      .find((header) => String(header.name).toLowerCase() === "host");
    return {
      type: "http",
      method: typeof send?.method === "string" ? send.method : null,
      uri: typeof send?.uri === "string" ? send.uri : null,
      host:
        typeof hostHeader?.fmt === "string"
          ? hostHeader.fmt
          : typeof hostHeader?.value === "string"
            ? hostHeader.value
            : null,
      expectedStatus:
        expect?.match === "status" && typeof expect.pattern === "string"
          ? expect.pattern
          : null,
    };
  }
  if (advCheck === "tcp-check") return { type: "tcp" };
  return { type: "none" };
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
  instanceId,
  instanceName,
  configuration,
  loading,
  error,
  canManage,
  certificates,
  csrf,
  onApplied,
}: HaproxyConfigurationPanelProps) {
  const { t, language } = useI18n();
  const [editFrontend, setEditFrontend] = useState<FrontendEditorState | null>(
    null,
  );
  const [bindEditor, setBindEditor] = useState<BindEditorState | null>(null);
  const [backendEditor, setBackendEditor] = useState<BackendEditorState | null>(
    null,
  );
  const [serverEditor, setServerEditor] = useState<ServerEditorState | null>(
    null,
  );
  const [healthEditor, setHealthEditor] = useState<HealthEditorState | null>(
    null,
  );
  const [showRawEditor, setShowRawEditor] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [selectedServers, setSelectedServers] = useState<string[]>([]);

  const serverKey = (backend: string, server: string) =>
    `${backend}\u0000${server}`;
  const selectedTargets = (): HaproxyServerDeleteTarget[] =>
    selectedServers.map((key) => {
      const [backend, server] = key.split("\u0000");
      return { backend, server };
    });
  const toggleServer = (key: string, checked: boolean) =>
    setSelectedServers((current) =>
      checked ? [...current, key] : current.filter((item) => item !== key),
    );

  const removeSelectedServers = async () => {
    const targets = selectedTargets();
    if (targets.length === 0) return;
    if (
      !window.confirm(
        t("haproxy.serversDeleteConfirm", { count: String(targets.length) }),
      )
    )
      return;
    setBusy(true);
    setMessage(null);
    setActionError(null);
    try {
      await confirmClusterDivergence(
        window.confirm,
        t("haproxy.clusterMemberConfirm"),
        (allowDivergence) =>
          deleteHaproxyServers(
            instanceId,
            targets,
            csrf,
            configuration.configurationVersion,
            allowDivergence,
          ),
      );
      setSelectedServers([]);
      setMessage(
        t("haproxy.serversDeleted", { count: String(targets.length) }),
      );
      onApplied();
    } catch (cause) {
      if (isConfigurationDrift(cause)) {
        setActionError(t("haproxy.configurationDrift"));
        onApplied();
      } else {
        setActionError(
          cause instanceof Error
            ? cause.message
            : t("haproxy.serversDeleteFailed"),
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const removeBind = async (frontend: string, bindName: string) => {
    if (!window.confirm(t("haproxy.bindDeleteConfirm", { name: bindName })))
      return;
    setBusy(true);
    setMessage(null);
    setActionError(null);
    try {
      await confirmClusterDivergence(
        window.confirm,
        t("haproxy.clusterMemberConfirm"),
        (allowDivergence) =>
          deleteHaproxyBind(
            instanceId,
            frontend,
            bindName,
            csrf,
            configuration.configurationVersion,
            allowDivergence,
          ),
      );
      setMessage(t("haproxy.bindDeleted"));
      onApplied();
    } catch (cause) {
      if (isConfigurationDrift(cause)) {
        setActionError(t("haproxy.configurationDrift"));
        onApplied();
      } else {
        setActionError(
          cause instanceof Error
            ? cause.message
            : t("haproxy.deleteBindFailed"),
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const removeServer = async (backend: string, serverName: string) => {
    if (!window.confirm(t("haproxy.serverDeleteConfirm", { name: serverName })))
      return;
    setBusy(true);
    setMessage(null);
    setActionError(null);
    try {
      await confirmClusterDivergence(
        window.confirm,
        t("haproxy.clusterMemberConfirm"),
        (allowDivergence) =>
          deleteHaproxyServer(
            instanceId,
            backend,
            serverName,
            csrf,
            configuration.configurationVersion,
            allowDivergence,
          ),
      );
      setMessage(t("haproxy.serverDeleted"));
      setSelectedServers((current) =>
        current.filter((key) => key !== serverKey(backend, serverName)),
      );
      onApplied();
    } catch (cause) {
      if (isConfigurationDrift(cause)) {
        setActionError(t("haproxy.configurationDrift"));
        onApplied();
      } else {
        setActionError(
          cause instanceof Error
            ? cause.message
            : t("haproxy.serverDeleteFailed"),
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const removeBackend = async (backend: string) => {
    if (!window.confirm(t("haproxy.backendDeleteConfirm", { name: backend })))
      return;
    setBusy(true);
    setMessage(null);
    setActionError(null);
    try {
      await confirmClusterDivergence(
        window.confirm,
        t("haproxy.clusterMemberConfirm"),
        (allowDivergence) =>
          deleteHaproxyBackend(
            instanceId,
            backend,
            csrf,
            configuration.configurationVersion,
            allowDivergence,
          ),
      );
      setMessage(t("haproxy.backendDeleted"));
      onApplied();
    } catch (cause) {
      if (isConfigurationDrift(cause)) {
        // A drift is not a success: reload, but never leave a green banner.
        setMessage(null);
        setActionError(t("haproxy.configurationDrift"));
        onApplied();
      } else {
        setActionError(backendDeleteError(cause, t));
      }
    } finally {
      setBusy(false);
    }
  };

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
  const backendNames = configuration.backends
    .map((item) => asRecord(item).name)
    .filter((name): name is string => typeof name === "string" && name !== "");

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold">{instanceName}</h3>
        <p className="text-xs text-slate-500">
          {t("haproxy.configurationHint")}
        </p>
      </div>

      {message && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          {message}
        </div>
      )}
      {actionError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
        >
          {actionError}
        </div>
      )}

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
        <p className="text-xs text-slate-500">{t("haproxy.rulesInRoutes")}</p>
        {configuration.frontends.map((item) => {
          const frontend = asRecord(item);
          const frontendName = text(frontend.name);
          const frontendMode = frontend.mode === "tcp" ? "tcp" : "http";
          const defaultBackend =
            typeof frontend.default_backend === "string"
              ? frontend.default_backend
              : null;
          const binds = Object.values(asRecord(frontend.binds)).map(asRecord);
          const acls = asArray(frontend.acl_list);
          const rules = [
            ...asArray(frontend.backend_switching_rule_list),
            ...asArray(frontend.http_request_rule_list),
            ...asArray(frontend.http_after_response_rule_list),
          ];
          return (
            <div
              key={frontendName}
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
                {canManage && (
                  <span className="ml-auto flex items-center gap-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        setEditFrontend({
                          name: frontendName,
                          mode: frontendMode,
                          defaultBackend,
                        })
                      }
                      className="rounded border border-slate-300 px-2 py-0.5 text-[10px] disabled:opacity-40"
                    >
                      {t("haproxy.editFrontend")}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setBindEditor({ frontend: frontendName })}
                      className="rounded border border-slate-300 px-2 py-0.5 text-[10px] disabled:opacity-40"
                    >
                      {t("haproxy.addBind")}
                    </button>
                  </span>
                )}
              </div>
              <div className="space-y-1 text-xs">
                {binds.map((bind) => (
                  <div
                    key={text(bind.name)}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <span className="font-mono">
                      {text(bind.address, "*")}:{text(bind.port)}
                    </span>
                    {bind.ssl === true && (
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] text-emerald-800">
                        ssl
                      </span>
                    )}
                    {bind.ssl_certificate ? (
                      <span className="font-mono text-[10px] text-slate-600">
                        {String(bind.ssl_certificate)}
                      </span>
                    ) : null}
                    {bind.alpn ? (
                      <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] text-sky-800">
                        alpn {String(bind.alpn)}
                      </span>
                    ) : null}
                    {canManage && (
                      <span className="ml-auto flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            setBindEditor({
                              frontend: frontendName,
                              bind: bindValue(bind),
                            })
                          }
                          className="rounded border border-slate-300 px-2 py-0.5 text-[10px] disabled:opacity-40"
                        >
                          {t("haproxy.editBind")}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void removeBind(frontendName, text(bind.name))
                          }
                          className="rounded border border-red-300 px-2 py-0.5 text-[10px] text-red-700 disabled:opacity-40"
                        >
                          {t("haproxy.deleteBind")}
                        </button>
                      </span>
                    )}
                  </div>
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
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            {t("haproxy.backends")}
          </h4>
          {canManage && (
            <span className="flex items-center gap-1">
              {selectedServers.length > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void removeSelectedServers()}
                  className="rounded border border-red-300 px-2 py-0.5 text-[10px] text-red-700 disabled:opacity-40"
                >
                  {t("haproxy.deleteSelectedServers", {
                    count: String(selectedServers.length),
                  })}
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => setBackendEditor({})}
                className="rounded border border-slate-300 px-2 py-0.5 text-[10px] disabled:opacity-40"
              >
                {t("haproxy.addBackend")}
              </button>
            </span>
          )}
        </div>
        {configuration.backends.map((item) => {
          const backend = asRecord(item);
          const backendName = text(backend.name);
          const backendMode = backend.mode === "tcp" ? "tcp" : "http";
          const hasHealthCheck =
            Boolean(backend.adv_check) ||
            asArray(backend.http_check_list).length > 0 ||
            asArray(backend.tcp_check_list).length > 0;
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
                {canManage && (
                  <span className="ml-auto flex items-center gap-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        setBackendEditor({
                          backend: backendName,
                          mode: backendMode,
                          connectTimeoutMs:
                            typeof backend.connect_timeout === "number"
                              ? backend.connect_timeout
                              : null,
                          serverTimeoutMs:
                            typeof backend.server_timeout === "number"
                              ? backend.server_timeout
                              : null,
                          tunnelTimeoutMs:
                            typeof backend.tunnel_timeout === "number"
                              ? backend.tunnel_timeout
                              : null,
                          forwardFor: Boolean(backend.forwardfor),
                        })
                      }
                      className="rounded border border-slate-300 px-2 py-0.5 text-[10px] disabled:opacity-40"
                    >
                      {t("haproxy.editBackend")}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setServerEditor({ backend: backendName })}
                      className="rounded border border-slate-300 px-2 py-0.5 text-[10px] disabled:opacity-40"
                    >
                      {t("haproxy.addServer")}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void removeBackend(backendName)}
                      className="rounded border border-red-300 px-2 py-0.5 text-[10px] text-red-700 disabled:opacity-40"
                    >
                      {t("haproxy.deleteBackend")}
                    </button>
                  </span>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      {canManage && (
                        <th className="px-2 py-1">
                          <input
                            type="checkbox"
                            aria-label={t("haproxy.selectAllServers", {
                              backend: backendName,
                            })}
                            checked={
                              servers.length > 0 &&
                              servers.every((server) =>
                                selectedServers.includes(
                                  serverKey(backendName, text(server.name)),
                                ),
                              )
                            }
                            onChange={(event) => {
                              const keys = servers.map((server) =>
                                serverKey(backendName, text(server.name)),
                              );
                              setSelectedServers((current) =>
                                event.target.checked
                                  ? [...new Set([...current, ...keys])]
                                  : current.filter(
                                      (key) => !keys.includes(key),
                                    ),
                              );
                            }}
                          />
                        </th>
                      )}
                      <th className="px-2 py-1">{t("haproxy.serverName")}</th>
                      <th className="px-2 py-1">{t("haproxy.address")}</th>
                      <th className="px-2 py-1">Port</th>
                      <th className="px-2 py-1">{t("haproxy.check")}</th>
                      <th className="px-2 py-1">{t("haproxy.weight")}</th>
                      <th className="px-2 py-1">Backup</th>
                      {canManage && (
                        <th className="px-2 py-1">{t("common.actions")}</th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {servers.map((server) => (
                      <tr
                        key={text(server.name)}
                        className="border-b border-slate-100"
                      >
                        {canManage && (
                          <td className="px-2 py-1">
                            <input
                              type="checkbox"
                              aria-label={t("haproxy.selectServer", {
                                name: text(server.name),
                              })}
                              checked={selectedServers.includes(
                                serverKey(backendName, text(server.name)),
                              )}
                              onChange={(event) =>
                                toggleServer(
                                  serverKey(backendName, text(server.name)),
                                  event.target.checked,
                                )
                              }
                            />
                          </td>
                        )}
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
                        {canManage && (
                          <td className="px-2 py-1">
                            <span className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  setServerEditor({
                                    backend: backendName,
                                    server: serverValue(server),
                                  })
                                }
                                className="rounded border border-slate-300 px-2 py-0.5 text-[10px] disabled:opacity-40"
                              >
                                {t("haproxy.editServer")}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void removeServer(
                                    backendName,
                                    text(server.name),
                                  )
                                }
                                className="rounded border border-red-300 px-2 py-0.5 text-[10px] text-red-700 disabled:opacity-40"
                              >
                                {t("haproxy.deleteServer")}
                              </button>
                            </span>
                          </td>
                        )}
                      </tr>
                    ))}
                    {servers.length === 0 && (
                      <tr>
                        <td
                          colSpan={canManage ? 8 : 6}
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
                <div className="flex flex-wrap items-center gap-2">
                  <JsonDetails
                    label={`${t("haproxy.healthChecks")} (${asArray(backend.http_check_list).length + asArray(backend.tcp_check_list).length})`}
                    value={{
                      http_check_list: backend.http_check_list ?? [],
                      tcp_check_list: backend.tcp_check_list ?? [],
                    }}
                  />
                  {canManage && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        setHealthEditor({
                          backend: backendName,
                          current: parseHealthCheck(backend),
                        })
                      }
                      className="rounded border border-slate-300 px-2 py-0.5 text-[10px] disabled:opacity-40"
                    >
                      {t(
                        hasHealthCheck
                          ? "haproxy.healthCheckEdit"
                          : "haproxy.healthCheckAdd",
                      )}
                    </button>
                  )}
                </div>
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

      {canManage && (
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {t("haproxy.rawConfig")}
            </h4>
            <button
              type="button"
              disabled={busy}
              onClick={() => setShowRawEditor(true)}
              className="rounded border border-slate-300 px-2 py-0.5 text-[10px] disabled:opacity-40"
            >
              {t("haproxy.rawEdit")}
            </button>
          </div>
          <pre className="max-h-96 overflow-auto rounded bg-slate-900 p-3 text-[10px] text-slate-100">
            {configuration.raw}
          </pre>
        </section>
      )}

      {editFrontend && (
        <HaproxyFrontendEditModal
          instanceId={instanceId}
          frontend={editFrontend.name}
          mode={editFrontend.mode}
          defaultBackend={editFrontend.defaultBackend}
          backends={backendNames}
          csrf={csrf}
          configurationVersion={configuration.configurationVersion}
          onClose={() => setEditFrontend(null)}
          onApplied={() => {
            onApplied();
            setMessage(t("haproxy.frontendSaved"));
          }}
        />
      )}
      {bindEditor && (
        <HaproxyBindModal
          instanceId={instanceId}
          frontend={bindEditor.frontend}
          bind={bindEditor.bind}
          certificates={certificates}
          csrf={csrf}
          configurationVersion={configuration.configurationVersion}
          onClose={() => setBindEditor(null)}
          onApplied={() => {
            onApplied();
            setMessage(t("haproxy.bindSaved"));
          }}
        />
      )}
      {backendEditor && (
        <HaproxyBackendEditModal
          instanceId={instanceId}
          backend={backendEditor.backend}
          mode={backendEditor.mode}
          connectTimeoutMs={backendEditor.connectTimeoutMs}
          serverTimeoutMs={backendEditor.serverTimeoutMs}
          tunnelTimeoutMs={backendEditor.tunnelTimeoutMs}
          forwardFor={backendEditor.forwardFor}
          csrf={csrf}
          configurationVersion={configuration.configurationVersion}
          onClose={() => setBackendEditor(null)}
          onApplied={() => {
            onApplied();
            setMessage(
              t(
                backendEditor.backend
                  ? "haproxy.backendSaved"
                  : "haproxy.backendCreated",
              ),
            );
          }}
          onDrift={() => {
            setMessage(null);
            setActionError(null);
            onApplied();
          }}
        />
      )}
      {serverEditor && (
        <HaproxyServerModal
          instanceId={instanceId}
          backend={serverEditor.backend}
          server={serverEditor.server}
          csrf={csrf}
          configurationVersion={configuration.configurationVersion}
          onClose={() => setServerEditor(null)}
          onApplied={() => {
            onApplied();
            setMessage(t("haproxy.serverSaved"));
          }}
          onDrift={() => {
            setMessage(null);
            setActionError(null);
            onApplied();
          }}
        />
      )}
      {healthEditor && (
        <HaproxyHealthCheckModal
          instanceId={instanceId}
          backend={healthEditor.backend}
          current={healthEditor.current}
          csrf={csrf}
          configurationVersion={configuration.configurationVersion}
          onClose={() => setHealthEditor(null)}
          onApplied={() => {
            onApplied();
            setMessage(t("haproxy.healthCheckSaved"));
          }}
          onDrift={() => {
            setMessage(null);
            setActionError(null);
            onApplied();
          }}
        />
      )}
      {showRawEditor && (
        <HaproxyRawEditorModal
          instanceId={instanceId}
          instanceName={instanceName}
          initialRaw={configuration.raw}
          csrf={csrf}
          configurationVersion={configuration.configurationVersion}
          onClose={() => setShowRawEditor(false)}
          onApplied={() => {
            onApplied();
            setMessage(t("haproxy.rawSaved"));
          }}
        />
      )}
    </div>
  );
}
