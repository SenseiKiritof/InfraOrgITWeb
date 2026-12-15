import { useState } from "react";
import {
  confirmClusterDivergence,
  type HaproxyHealthCheckInput,
  isConfigurationDrift,
  updateHaproxyHealthCheck,
} from "../../lib/haproxy";
import { useI18n } from "../../lib/i18n";

type HealthCheckType = HaproxyHealthCheckInput["type"];

export function HaproxyHealthCheckModal({
  instanceId,
  backend,
  current,
  csrf,
  configurationVersion,
  onClose,
  onApplied,
  onDrift,
}: {
  instanceId: number;
  backend: string;
  current: HaproxyHealthCheckInput;
  csrf: string;
  configurationVersion: number | null;
  onClose: () => void;
  onApplied: () => void;
  onDrift?: () => void;
}) {
  const { t } = useI18n();
  const refreshAfterDrift = onDrift ?? onApplied;
  const [type, setType] = useState<HealthCheckType>(current.type);
  const [method, setMethod] = useState(current.method ?? "GET");
  const [uri, setUri] = useState(current.uri ?? "/health");
  const [host, setHost] = useState(current.host ?? "");
  const [expectedStatus, setExpectedStatus] = useState(
    current.expectedStatus ?? "200",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (type === "http") {
      if (!uri.trim().startsWith("/")) {
        setError(t("haproxy.healthCheckUriInvalid"));
        return;
      }
      if (!/^\d{3}$/.test(expectedStatus.trim())) {
        setError(t("haproxy.healthCheckStatusInvalid"));
        return;
      }
    }
    setBusy(true);
    setError(null);
    try {
      const input: HaproxyHealthCheckInput =
        type === "http"
          ? {
              type,
              method: method || "GET",
              uri: uri.trim(),
              host: host.trim() || null,
              expectedStatus: expectedStatus.trim(),
            }
          : { type, method: null, uri: null, host: null, expectedStatus: null };
      await confirmClusterDivergence(
        window.confirm,
        t("haproxy.clusterMemberConfirm"),
        (allowDivergence) =>
          updateHaproxyHealthCheck(
            instanceId,
            backend,
            input,
            csrf,
            configurationVersion,
            allowDivergence,
          ),
      );
      onApplied();
      onClose();
    } catch (cause) {
      if (isConfigurationDrift(cause)) {
        setError(t("haproxy.configurationDrift"));
        refreshAfterDrift();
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
        aria-label={t("haproxy.healthCheckEdit")}
        className="flex max-h-[calc(100vh-2rem)] w-full max-w-lg flex-col overflow-hidden rounded-lg bg-white shadow-xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              {t("haproxy.healthCheckEdit")}
            </h2>
            <p className="mt-1 font-mono text-xs text-slate-600">{backend}</p>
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
          <label className="flex flex-col gap-1 text-xs text-slate-500">
            {t("haproxy.healthCheckType")}
            <select
              value={type}
              onChange={(event) =>
                setType(event.target.value as HealthCheckType)
              }
              className={fieldClass}
            >
              <option value="http">{t("haproxy.healthCheckHttp")}</option>
              <option value="tcp">{t("haproxy.healthCheckTcp")}</option>
              <option value="none">{t("haproxy.healthCheckNone")}</option>
            </select>
          </label>

          {type === "http" && (
            <>
              <label className="flex flex-col gap-1 text-xs text-slate-500">
                {t("haproxy.healthCheckMethod")}
                <select
                  value={method}
                  onChange={(event) => setMethod(event.target.value)}
                  className={fieldClass}
                >
                  <option value="GET">GET</option>
                  <option value="HEAD">HEAD</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs text-slate-500">
                {t("haproxy.healthCheckUri")}
                <input
                  value={uri}
                  onChange={(event) => setUri(event.target.value)}
                  className={fieldClass}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs text-slate-500">
                {t("haproxy.healthCheckHost")}
                <input
                  value={host}
                  onChange={(event) => setHost(event.target.value)}
                  className={fieldClass}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs text-slate-500">
                {t("haproxy.healthCheckStatus")}
                <input
                  value={expectedStatus}
                  onChange={(event) => setExpectedStatus(event.target.value)}
                  className={fieldClass}
                />
              </label>
            </>
          )}

          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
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
            <button
              type="button"
              onClick={() => void submit()}
              disabled={busy}
              className="rounded-md bg-slate-900 px-3 py-1 text-sm font-medium text-white disabled:opacity-50"
            >
              {busy ? t("haproxy.configApplying") : t("common.save")}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
