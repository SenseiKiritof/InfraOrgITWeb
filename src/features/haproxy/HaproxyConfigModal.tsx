import { useState } from "react";
import {
  applyHaproxyChangePlan,
  confirmClusterDivergence,
  type HaproxyCertificate,
  type HaproxyChangePreview,
  type HaproxyConfigInput,
  type HaproxyConfigResult,
  type HaproxyConfiguration,
  type HaproxyDeployment,
  type HaproxyInstance,
  type HaproxyRoute,
  isConfigurationDrift,
  previewHaproxyChange,
  previewHaproxyClusterChange,
  updateHaproxyRoute,
} from "../../lib/haproxy";
import { type TranslationKey, useI18n } from "../../lib/i18n";
import { HaproxyDefaultRouteDetails } from "./HaproxyDefaultRouteDetails";

const NEW = "__new__";
const WILDCARD_ADDRESSES = new Set(["", "0.0.0.0", "::", "*"]);
const LOOPBACK_ADDRESSES = new Set([
  "127.0.0.1",
  "localhost",
  "::1",
  "0:0:0:0:0:0:0:1",
]);

function parseBind(value: string): { address: string; port: number | null } {
  const trimmed = value.trim();
  const index = trimmed.lastIndexOf(":");
  if (index < 0) return { address: trimmed.toLowerCase(), port: null };
  const address = trimmed
    .slice(0, index)
    .replace(/^\[|\]$/g, "")
    .toLowerCase();
  const port = Number(trimmed.slice(index + 1));
  return { address, port: Number.isFinite(port) ? port : null };
}

function slug(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function distinct(values: string[]) {
  return [...new Set(values.filter((value) => value !== ""))].sort((a, b) =>
    a.localeCompare(b),
  );
}

export function HaproxyConfigModal({
  instance,
  routes,
  route,
  configuration,
  configurationLoading = false,
  configurationError = null,
  certificates,
  deployments,
  deploymentsLoading = false,
  csrf,
  configurationVersion,
  onClose,
  onApplied,
  onClusterPlan,
}: {
  instance: HaproxyInstance;
  routes: HaproxyRoute[];
  route?: HaproxyRoute | null;
  configuration?: HaproxyConfiguration | null;
  configurationLoading?: boolean;
  configurationError?: string | null;
  certificates: HaproxyCertificate[];
  deployments: HaproxyDeployment[];
  deploymentsLoading?: boolean;
  csrf: string;
  configurationVersion: number | null;
  onClose: () => void;
  onApplied: () => void;
  onClusterPlan?: (planId: number | null) => void;
}) {
  const { t } = useI18n();
  const isEdit = Boolean(route);
  const isDefault = Boolean(route?.isDefault);
  const titleKey: TranslationKey = isDefault
    ? "haproxy.configDefaultTitle"
    : isEdit
      ? "haproxy.configEditTitle"
      : "haproxy.configTitle";
  const hintKey: TranslationKey = isDefault
    ? "haproxy.configDefaultHint"
    : isEdit
      ? "haproxy.configEditHint"
      : "haproxy.configHint";
  const frontends = distinct(routes.map((item) => item.frontend));
  // A backend with no route is still real: the configuration is the source of
  // truth, and the routes only add the ones this modal can bind to.
  const configuredBackends = (configuration?.backends ?? [])
    .map((item) =>
      typeof item === "object" && item !== null
        ? (item as { name?: unknown }).name
        : null,
    )
    .filter((name): name is string => typeof name === "string" && name !== "");
  const backends = distinct([
    ...routes.map((item) => item.backend),
    ...configuredBackends,
  ]);
  const frontendModeOf = (name: string) =>
    routes.find((item) => item.frontend === name)?.mode ?? "http";
  const backendModeOf = (name: string) => {
    const fromRoutes = routes.find((item) => item.backend === name)?.mode;
    if (fromRoutes) return fromRoutes;
    const configured = (configuration?.backends ?? []).find(
      (item) =>
        typeof item === "object" &&
        item !== null &&
        (item as { name?: unknown }).name === name,
    ) as { mode?: unknown } | undefined;
    return configured?.mode === "tcp" ? "tcp" : "http";
  };

  const [frontendPick, setFrontendPick] = useState(
    route ? route.frontend : (frontends[0] ?? NEW),
  );
  const [backendPick, setBackendPick] = useState(route ? route.backend : NEW);
  const [createNewFrontend, setCreateNewFrontend] = useState(false);
  const [createNewBackend, setCreateNewBackend] = useState(!route);
  const [frontendName, setFrontendName] = useState("");
  const [frontendMode, setFrontendMode] = useState<"http" | "tcp">("http");
  const [bind, setBind] = useState(":443");
  const [bindSsl, setBindSsl] = useState(false);
  const [sslCertificate, setSslCertificate] = useState("");
  const [alpn, setAlpn] = useState("");
  const [backendName, setBackendName] = useState("");
  const [backendMode, setBackendMode] = useState<"http" | "tcp">("http");
  const [serverName, setServerName] = useState("");
  const [serverAddress, setServerAddress] = useState("");
  const [serverPort, setServerPort] = useState("8080");
  const [host, setHost] = useState(route ? route.host : "");
  const [path, setPath] = useState(route ? route.path : "/");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<HaproxyConfigResult | null>(null);
  const [plan, setPlan] = useState<HaproxyChangePreview | null>(null);

  const newFrontend = isEdit
    ? false
    : frontends.length >= 2
      ? frontendPick === NEW
      : frontends.length === 1
        ? createNewFrontend
        : true;
  const newBackend = isEdit
    ? false
    : backends.length >= 2
      ? backendPick === NEW
      : backends.length === 1
        ? createNewBackend
        : true;
  const hostSlug = slug(host);
  const suggestedFrontend = hostSlug ? `fe_${hostSlug}` : "";
  const suggestedBackend = hostSlug ? `be_${hostSlug}` : "";
  const frontendNameValue = newFrontend
    ? frontendName.trim() || suggestedFrontend
    : frontendPick;
  const backendNameValue = newBackend
    ? backendName.trim() || suggestedBackend
    : backendPick;

  const bindConflict = (value: string): boolean => {
    const candidate = parseBind(value);
    if (candidate.port === null) return false;
    for (const frontend of configuration?.frontends ?? []) {
      const binds = (frontend as Record<string, unknown>).binds;
      if (!binds || typeof binds !== "object") continue;
      for (const bindEntry of Object.values(binds as Record<string, unknown>)) {
        const record = (bindEntry ?? {}) as Record<string, unknown>;
        const address =
          typeof record.address === "string"
            ? record.address.toLowerCase()
            : "*";
        const port =
          typeof record.port === "number" ? record.port : Number(record.port);
        if (port !== candidate.port) continue;
        if (
          address === candidate.address ||
          WILDCARD_ADDRESSES.has(address) ||
          WILDCARD_ADDRESSES.has(candidate.address)
        )
          return true;
      }
    }
    return false;
  };

  const serverPortNumber = Number(serverPort);
  const serverFilled =
    newBackend &&
    serverAddress.trim() !== "" &&
    !Number.isNaN(serverPortNumber) &&
    serverPortNumber > 0;
  const serverInInventory =
    !serverFilled ||
    deployments.some((deployment) => {
      if (deployment.hostPort !== serverPortNumber) return false;
      if (LOOPBACK_ADDRESSES.has(serverAddress.trim().toLowerCase()))
        return deployment.serverId === instance.serverId;
      return (
        deployment.serverAddress.toLowerCase() ===
        serverAddress.trim().toLowerCase()
      );
    });
  const showInventoryWarning =
    serverFilled && !deploymentsLoading && !serverInInventory;

  const validate = (): TranslationKey | null => {
    if (isEdit) {
      if (isDefault) return backendPick ? null : "haproxy.configInvalidName";
      if (!host.trim()) return "haproxy.configHostRequired";
      if (!path.trim().startsWith("/")) return "haproxy.configPathInvalid";
      if (!backendPick) return "haproxy.configInvalidName";
      return null;
    }
    if (!frontendNameValue) return "haproxy.configInvalidName";
    if (!backendNameValue) return "haproxy.configInvalidName";
    if (newFrontend && !bind.trim()) return "haproxy.configBindRequired";
    if (newFrontend && bindSsl && !sslCertificate)
      return "haproxy.configSslCertificateRequired";
    if (newFrontend && bind.trim() && bindConflict(bind))
      return "haproxy.configBindInUse";
    if (!newFrontend && !host.trim()) return "haproxy.configHostRequired";
    if (newFrontend && newBackend && frontendMode !== backendMode)
      return "haproxy.configModeMismatch";
    if (newBackend) {
      if (!serverAddress.trim()) return "haproxy.configServerRequired";
      const port = Number(serverPort);
      if (!serverPort.trim() || Number.isNaN(port) || port <= 0)
        return "haproxy.configServerRequired";
    }
    if (!path.trim().startsWith("/")) return "haproxy.configPathInvalid";
    return null;
  };

  const submit = async () => {
    const failure = validate();
    if (failure) {
      setError(t(failure));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (isEdit && route) {
        const applied = await confirmClusterDivergence(
          window.confirm,
          t("haproxy.clusterMemberConfirm"),
          (allowDivergence) =>
            updateHaproxyRoute(
              instance.id,
              {
                frontend: route.frontend,
                bind: route.bind,
                mode: route.mode,
                host: route.host,
                path: route.path,
                backend: route.backend,
                isDefault: route.isDefault,
                rawCondition: route.rawCondition,
              },
              {
                host: isDefault ? "" : host.trim(),
                path: isDefault ? "/" : path.trim() || "/",
                backendName: backendPick,
              },
              csrf,
              configurationVersion,
              allowDivergence,
            ),
        );
        setResult(applied);
        onApplied();
        return;
      }
      const input: HaproxyConfigInput = {
        frontendName: frontendNameValue,
        newFrontend,
        frontendMode: newFrontend ? frontendMode : null,
        bind: newFrontend ? bind.trim() : null,
        backendName: backendNameValue,
        newBackend,
        backendMode: newBackend ? backendMode : null,
        serverName: newBackend ? serverName.trim() || null : null,
        serverAddress: newBackend ? serverAddress.trim() : null,
        serverPort: newBackend ? Number(serverPort) : null,
        host: host.trim() || null,
        path: host.trim() ? path.trim() || null : null,
        bindSsl: newFrontend ? bindSsl : false,
        sslCertificate: newFrontend && bindSsl ? sslCertificate : null,
        alpn: newFrontend && bindSsl ? alpn || null : null,
      };
      const preview =
        instance.clusterId !== null
          ? await previewHaproxyClusterChange(
              instance.id,
              instance.clusterId,
              input,
              csrf,
              configurationVersion,
            )
          : await previewHaproxyChange(
              instance.id,
              input,
              csrf,
              configurationVersion,
            );
      if ("nodes" in preview) {
        const first = preview.nodes[0];
        setPlan({
          planId: preview.planId,
          expiresAt: preview.expiresAt,
          diff: first?.diff ?? [],
          warnings: preview.nodes.flatMap((node) => node.warnings),
        });
        onClusterPlan?.(preview.planId);
      } else {
        setPlan(preview);
        onClusterPlan?.(null);
      }
    } catch (cause) {
      if (isConfigurationDrift(cause)) {
        setError(t("haproxy.configurationDrift"));
        onApplied();
      } else {
        setError(
          cause instanceof Error ? cause.message : t("haproxy.configFailed"),
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const applyPlan = async () => {
    if (!plan) return;
    setBusy(true);
    setError(null);
    try {
      const applied = await applyHaproxyChangePlan(plan.planId, csrf);
      setPlan(null);
      setResult({ reloadId: null, status: applied.status });
      onApplied();
    } catch (cause) {
      if (isConfigurationDrift(cause)) {
        setError(t("haproxy.configurationDrift"));
        onApplied();
      } else {
        setError(
          cause instanceof Error ? cause.message : t("haproxy.configFailed"),
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const fieldClass =
    "rounded border border-slate-300 px-2 py-1 text-sm text-slate-900";

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-label={t(titleKey)}
        className="flex max-h-[calc(100vh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-lg bg-white shadow-xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              {t(titleKey)}
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              {instance.name} · {instance.environmentLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 px-2 py-1 text-sm"
          >
            {t("common.close")}
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 text-sm">
          {result ? (
            <div className="space-y-2">
              <p className="font-medium text-emerald-700">
                {t("haproxy.configSuccess")}
              </p>
              {result.reloadId && (
                <p className="text-xs text-slate-600">
                  {t("haproxy.configReload", {
                    id: result.reloadId,
                    status: result.status,
                  })}
                </p>
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded-md border border-slate-300 px-3 py-1 text-sm"
              >
                {t("haproxy.configClose")}
              </button>
            </div>
          ) : (
            <>
              <p className="text-xs text-slate-500">{t(hintKey)}</p>

              <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3">
                {isEdit ? (
                  <>
                    <p className="text-xs text-slate-500">
                      {t("haproxy.configFrontend")}
                    </p>
                    <p className="text-xs text-slate-600">
                      {route?.frontend} ·{" "}
                      {(route
                        ? frontendModeOf(route.frontend)
                        : "http"
                      ).toUpperCase()}
                    </p>
                  </>
                ) : (
                  <>
                    {frontends.length >= 2 ? (
                      <label className="flex flex-col gap-1 text-xs text-slate-500">
                        {t("haproxy.configFrontend")}
                        <select
                          value={frontendPick}
                          onChange={(event) =>
                            setFrontendPick(event.target.value)
                          }
                          className={fieldClass}
                        >
                          {frontends.map((name) => (
                            <option key={name} value={name}>
                              {name}
                            </option>
                          ))}
                          <option value={NEW}>
                            {t("haproxy.configNewFrontend")}
                          </option>
                        </select>
                      </label>
                    ) : frontends.length === 1 ? (
                      <div className="space-y-1">
                        {!createNewFrontend && (
                          <p className="text-xs text-slate-600">
                            {frontends[0]} ·{" "}
                            {frontendModeOf(frontends[0]).toUpperCase()}
                          </p>
                        )}
                        <label className="flex items-center gap-1 text-xs text-slate-500">
                          <input
                            type="checkbox"
                            checked={createNewFrontend}
                            onChange={(event) =>
                              setCreateNewFrontend(event.target.checked)
                            }
                          />
                          {t("haproxy.configCreateNewFrontend")}
                        </label>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">
                        {t("haproxy.configNoFrontends")}
                      </p>
                    )}
                    {newFrontend && (
                      <>
                        <label className="flex flex-col gap-1 text-xs text-slate-500">
                          {t("haproxy.configFrontendName")}
                          <input
                            value={frontendName}
                            placeholder={suggestedFrontend}
                            onChange={(event) =>
                              setFrontendName(event.target.value)
                            }
                            className={fieldClass}
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-xs text-slate-500">
                          {t("haproxy.configFrontendMode")}
                          <select
                            value={frontendMode}
                            onChange={(event) =>
                              setFrontendMode(
                                event.target.value as "http" | "tcp",
                              )
                            }
                            className={fieldClass}
                          >
                            <option value="http">HTTP</option>
                            <option value="tcp">TCP</option>
                          </select>
                        </label>
                        <label className="flex flex-col gap-1 text-xs text-slate-500">
                          {t("haproxy.configBind")}
                          <input
                            value={bind}
                            onChange={(event) => setBind(event.target.value)}
                            className={fieldClass}
                          />
                        </label>
                        <p className="text-[11px] text-slate-400">
                          {t("haproxy.configBindHint")}
                        </p>
                        <label className="flex items-center gap-1 text-xs text-slate-500">
                          <input
                            type="checkbox"
                            checked={bindSsl}
                            onChange={(event) => {
                              const checked = event.target.checked;
                              setBindSsl(checked);
                              if (checked) {
                                if (certificates.length > 0 && !sslCertificate)
                                  setSslCertificate(certificates[0].path);
                                if (!alpn) setAlpn("h2,http/1.1");
                              }
                            }}
                          />
                          {t("haproxy.configSsl")}
                        </label>
                        {bindSsl &&
                          (certificates.length === 0 ? (
                            <p className="text-[11px] text-amber-600">
                              {t("haproxy.configNoCertificates")}
                            </p>
                          ) : (
                            <>
                              <label className="flex flex-col gap-1 text-xs text-slate-500">
                                {t("haproxy.configCertificate")}
                                <select
                                  value={sslCertificate}
                                  onChange={(event) =>
                                    setSslCertificate(event.target.value)
                                  }
                                  className={fieldClass}
                                >
                                  {certificates.map((certificate) => (
                                    <option
                                      key={certificate.path}
                                      value={certificate.path}
                                    >
                                      {certificate.storageName}
                                      {certificate.domains
                                        ? ` · ${certificate.domains}`
                                        : ""}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <label className="flex flex-col gap-1 text-xs text-slate-500">
                                {t("haproxy.configAlpn")}
                                <input
                                  value={alpn}
                                  list="haproxy-alpn-options"
                                  onChange={(event) =>
                                    setAlpn(event.target.value)
                                  }
                                  className={fieldClass}
                                />
                                <datalist id="haproxy-alpn-options">
                                  <option value="h2,http/1.1" />
                                  <option value="http/1.1" />
                                </datalist>
                              </label>
                            </>
                          ))}
                      </>
                    )}
                    {!newFrontend && frontends.length >= 2 && (
                      <p className="text-xs text-slate-600">
                        {frontendPick} ·{" "}
                        {frontendModeOf(frontendPick).toUpperCase()}
                      </p>
                    )}
                  </>
                )}
              </div>

              <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3">
                {isEdit ? (
                  backends.length >= 2 ? (
                    <label className="flex flex-col gap-1 text-xs text-slate-500">
                      {t("haproxy.configBackend")}
                      <select
                        value={backendPick}
                        onChange={(event) => setBackendPick(event.target.value)}
                        className={fieldClass}
                      >
                        {backends.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <>
                      <p className="text-xs text-slate-500">
                        {t("haproxy.configBackend")}
                      </p>
                      <p className="text-xs text-slate-600">
                        {route?.backend} ·{" "}
                        {(route
                          ? backendModeOf(route.backend)
                          : "http"
                        ).toUpperCase()}
                      </p>
                    </>
                  )
                ) : (
                  <>
                    {backends.length >= 2 ? (
                      <label className="flex flex-col gap-1 text-xs text-slate-500">
                        {t("haproxy.configBackend")}
                        <select
                          value={backendPick}
                          onChange={(event) =>
                            setBackendPick(event.target.value)
                          }
                          className={fieldClass}
                        >
                          {backends.map((name) => (
                            <option key={name} value={name}>
                              {name}
                            </option>
                          ))}
                          <option value={NEW}>
                            {t("haproxy.configNewBackend")}
                          </option>
                        </select>
                      </label>
                    ) : backends.length === 1 ? (
                      <div className="space-y-1">
                        {!createNewBackend && (
                          <p className="text-xs text-slate-600">
                            {backends[0]} ·{" "}
                            {backendModeOf(backends[0]).toUpperCase()}
                          </p>
                        )}
                        <label className="flex items-center gap-1 text-xs text-slate-500">
                          <input
                            type="checkbox"
                            checked={createNewBackend}
                            onChange={(event) => {
                              setCreateNewBackend(event.target.checked);
                              if (
                                !event.target.checked &&
                                backends.length === 1
                              )
                                setBackendPick(backends[0]);
                            }}
                          />
                          {t("haproxy.configCreateNewBackend")}
                        </label>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">
                        {t("haproxy.configNoBackends")}
                      </p>
                    )}
                    {newBackend && (
                      <>
                        <label className="flex flex-col gap-1 text-xs text-slate-500">
                          {t("haproxy.configBackendName")}
                          <input
                            value={backendName}
                            placeholder={suggestedBackend}
                            onChange={(event) =>
                              setBackendName(event.target.value)
                            }
                            className={fieldClass}
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-xs text-slate-500">
                          {t("haproxy.configBackendMode")}
                          <select
                            value={backendMode}
                            onChange={(event) =>
                              setBackendMode(
                                event.target.value as "http" | "tcp",
                              )
                            }
                            className={fieldClass}
                          >
                            <option value="http">HTTP</option>
                            <option value="tcp">TCP</option>
                          </select>
                        </label>
                        <label className="flex flex-col gap-1 text-xs text-slate-500">
                          {t("haproxy.configServerName")}
                          <input
                            value={serverName}
                            onChange={(event) =>
                              setServerName(event.target.value)
                            }
                            className={fieldClass}
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-xs text-slate-500">
                          {t("haproxy.configServerAddress")}
                          <input
                            value={serverAddress}
                            onChange={(event) =>
                              setServerAddress(event.target.value)
                            }
                            className={fieldClass}
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-xs text-slate-500">
                          {t("haproxy.configServerPort")}
                          <input
                            type="number"
                            value={serverPort}
                            onChange={(event) =>
                              setServerPort(event.target.value)
                            }
                            className={fieldClass}
                          />
                        </label>
                        {showInventoryWarning && (
                          <p className="text-[11px] text-amber-700">
                            {t("haproxy.configServerNotInInventory", {
                              address: serverAddress.trim(),
                              port: serverPort,
                            })}
                          </p>
                        )}
                      </>
                    )}
                    {!newBackend && backends.length >= 2 && (
                      <p className="text-xs text-slate-600">
                        {backendPick} ·{" "}
                        {backendModeOf(backendPick).toUpperCase()}
                      </p>
                    )}
                  </>
                )}
              </div>

              {isDefault && route && (
                <HaproxyDefaultRouteDetails
                  route={route}
                  configuration={configuration ?? null}
                  loading={configurationLoading}
                  error={configurationError}
                />
              )}

              {!isDefault && (
                <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3">
                  <label className="flex flex-col gap-1 text-xs text-slate-500">
                    {t("haproxy.configHost")}
                    <input
                      value={host}
                      onChange={(event) => setHost(event.target.value)}
                      className={fieldClass}
                    />
                  </label>
                  {!isEdit && !newFrontend && (
                    <p className="text-[11px] text-amber-600">
                      {t("haproxy.configHostRequired")}
                    </p>
                  )}
                  <label className="flex flex-col gap-1 text-xs text-slate-500">
                    {t("haproxy.configPath")}
                    <input
                      value={path}
                      onChange={(event) => setPath(event.target.value)}
                      className={fieldClass}
                    />
                  </label>
                  <p className="text-[11px] text-slate-400">
                    {t("haproxy.configRouteHint")}
                  </p>
                </div>
              )}

              {error && (
                <p role="alert" className="text-sm text-red-700">
                  {error}
                </p>
              )}

              {plan && (
                <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs font-medium text-slate-600">
                    {t("haproxy.changePreview")}
                  </p>
                  <div className="max-h-64 overflow-auto rounded bg-white p-2 font-mono text-[11px] leading-4">
                    {plan.diff.map((line, index) => (
                      <div
                        // biome-ignore lint/suspicious/noArrayIndexKey: righe di diff duplicate ammesse
                        key={`${index}-${line.type}`}
                        className={
                          line.type === "add"
                            ? "bg-emerald-50 text-emerald-800"
                            : line.type === "remove"
                              ? "bg-red-50 text-red-700"
                              : "text-slate-600"
                        }
                      >
                        {line.type === "add"
                          ? "+ "
                          : line.type === "remove"
                            ? "- "
                            : "  "}
                        {line.text}
                      </div>
                    ))}
                  </div>
                  {plan.warnings.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-xs font-medium text-amber-700">
                        {t("haproxy.changeWarnings")}
                      </p>
                      <ul className="list-inside list-disc text-[11px] text-amber-700">
                        {plan.warnings.map((warning) => (
                          <li key={warning}>{warning}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={busy}
                  className="rounded-md border border-slate-300 px-3 py-1 text-sm disabled:opacity-50"
                >
                  {t("common.close")}
                </button>
                {plan ? (
                  <button
                    type="button"
                    onClick={() => void applyPlan()}
                    disabled={busy}
                    className="rounded-md bg-slate-900 px-3 py-1 text-sm font-medium text-white disabled:opacity-50"
                  >
                    {busy
                      ? t("haproxy.configApplying")
                      : t("haproxy.applyPlan")}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void submit()}
                    disabled={busy}
                    className="rounded-md bg-slate-900 px-3 py-1 text-sm font-medium text-white disabled:opacity-50"
                  >
                    {busy
                      ? t("haproxy.configApplying")
                      : t(isEdit ? "common.save" : "haproxy.configApply")}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
