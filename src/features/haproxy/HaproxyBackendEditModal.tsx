import { useState } from "react";
import {
  confirmClusterDivergence,
  createHaproxyBackend,
  type HaproxyBackendBalance,
  isConfigurationDrift,
  updateHaproxyBackend,
} from "../../lib/haproxy";
import { useI18n } from "../../lib/i18n";

const balances: HaproxyBackendBalance[] = [
  "roundrobin",
  "static-rr",
  "leastconn",
  "first",
  "source",
  "random",
];

export function HaproxyBackendEditModal({
  instanceId,
  backend,
  mode,
  connectTimeoutMs,
  serverTimeoutMs,
  tunnelTimeoutMs,
  forwardFor,
  csrf,
  configurationVersion,
  onClose,
  onApplied,
  onDrift,
}: {
  instanceId: number;
  backend?: string;
  mode?: "http" | "tcp";
  connectTimeoutMs?: number | null;
  serverTimeoutMs?: number | null;
  tunnelTimeoutMs?: number | null;
  forwardFor?: boolean;
  csrf: string;
  configurationVersion: number | null;
  onClose: () => void;
  onApplied: () => void;
  onDrift?: () => void;
}) {
  const { t } = useI18n();
  const refreshAfterDrift = onDrift ?? onApplied;
  const [backendName, setBackendName] = useState(backend ?? "");
  const [backendMode, setBackendMode] = useState<"http" | "tcp">(
    mode ?? "http",
  );
  // Empty means "invariato": a backend that already has a balance keeps it
  // unless the operator picks another algorithm.
  const [backendBalance, setBackendBalance] = useState<
    HaproxyBackendBalance | ""
  >("");
  const initialConnect = connectTimeoutMs ?? null;
  const initialServer = serverTimeoutMs ?? null;
  const initialTunnel = tunnelTimeoutMs ?? null;
  const [connectTimeout, setConnectTimeout] = useState(
    initialConnect === null ? "" : String(initialConnect),
  );
  const [serverTimeout, setServerTimeout] = useState(
    initialServer === null ? "" : String(initialServer),
  );
  const [tunnelTimeout, setTunnelTimeout] = useState(
    initialTunnel === null ? "" : String(initialTunnel),
  );
  const [forwardForEnabled, setForwardForEnabled] = useState(
    forwardFor ?? false,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parseTimeout = (raw: string, initial: number | null): number | null => {
    const value = raw.trim();
    if (value === "") return backend && initial !== null ? 0 : null;
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 86_400_000)
      throw new Error(t("haproxy.timeoutInvalid"));
    return parsed;
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const advanced = {
        connectTimeoutMs: parseTimeout(connectTimeout, initialConnect),
        serverTimeoutMs: parseTimeout(serverTimeout, initialServer),
        tunnelTimeoutMs: parseTimeout(tunnelTimeout, initialTunnel),
        forwardFor: backendMode === "http" ? forwardForEnabled : false,
      };
      const write = backend
        ? (allowDivergence: boolean) =>
            updateHaproxyBackend(
              instanceId,
              backend,
              {
                mode: backendMode,
                balance: backendBalance || null,
                ...advanced,
              },
              csrf,
              configurationVersion,
              allowDivergence,
            )
        : (allowDivergence: boolean) =>
            createHaproxyBackend(
              instanceId,
              {
                name: backendName.trim(),
                mode: backendMode,
                balance: backendBalance || null,
                ...advanced,
              },
              csrf,
              configurationVersion,
              allowDivergence,
            );
      await confirmClusterDivergence(
        window.confirm,
        t("haproxy.clusterMemberConfirm"),
        write,
      );
      onApplied();
      onClose();
    } catch (cause) {
      if (isConfigurationDrift(cause)) {
        // The panel must reload, but showing "saved" would be a lie: this
        // callback exists so it can refresh without the green banner.
        setError(t("haproxy.configurationDrift"));
        refreshAfterDrift();
      } else {
        setError(
          cause instanceof Error
            ? cause.message
            : t(
                backend
                  ? "haproxy.backendSaveFailed"
                  : "haproxy.backendCreateFailed",
              ),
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
        aria-label={t(backend ? "haproxy.editBackend" : "haproxy.newBackend")}
        className="flex max-h-[calc(100vh-2rem)] w-full max-w-lg flex-col overflow-hidden rounded-lg bg-white shadow-xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              {t(backend ? "haproxy.editBackend" : "haproxy.newBackend")}
            </h2>
            {backend ? (
              <p className="mt-1 font-mono text-xs text-slate-600">{backend}</p>
            ) : null}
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
          {backend ? null : (
            <label className="flex flex-col gap-1 text-xs text-slate-500">
              {t("haproxy.backendName")}
              <input
                value={backendName}
                onChange={(event) => setBackendName(event.target.value)}
                className={`${fieldClass} font-mono`}
              />
            </label>
          )}

          <label className="flex flex-col gap-1 text-xs text-slate-500">
            {t("haproxy.backendMode")}
            <select
              value={backendMode}
              onChange={(event) =>
                setBackendMode(event.target.value as "http" | "tcp")
              }
              className={fieldClass}
            >
              <option value="http">HTTP</option>
              <option value="tcp">TCP</option>
            </select>
          </label>

          <label className="flex flex-col gap-1 text-xs text-slate-500">
            {t("haproxy.backendBalance")}
            <select
              value={backendBalance}
              onChange={(event) =>
                setBackendBalance(
                  event.target.value as HaproxyBackendBalance | "",
                )
              }
              className={fieldClass}
            >
              <option value="">{t("haproxy.backendBalanceUnchanged")}</option>
              {balances.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>

          <details className="rounded border border-slate-200 px-3 py-2">
            <summary className="cursor-pointer text-xs font-medium text-slate-600">
              {t("haproxy.advanced")}
            </summary>
            <div className="mt-3 space-y-3">
              <label className="flex flex-col gap-1 text-xs text-slate-500">
                {t("haproxy.backendConnectTimeout")}
                <input
                  type="number"
                  min={0}
                  value={connectTimeout}
                  onChange={(event) => setConnectTimeout(event.target.value)}
                  className={fieldClass}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs text-slate-500">
                {t("haproxy.backendServerTimeout")}
                <input
                  type="number"
                  min={0}
                  value={serverTimeout}
                  onChange={(event) => setServerTimeout(event.target.value)}
                  className={fieldClass}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs text-slate-500">
                {t("haproxy.backendTunnelTimeout")}
                <input
                  type="number"
                  min={0}
                  value={tunnelTimeout}
                  onChange={(event) => setTunnelTimeout(event.target.value)}
                  className={fieldClass}
                />
              </label>
              <label className="flex items-center gap-1 text-xs text-slate-500">
                <input
                  type="checkbox"
                  disabled={backendMode !== "http"}
                  checked={forwardForEnabled && backendMode === "http"}
                  onChange={(event) =>
                    setForwardForEnabled(event.target.checked)
                  }
                />
                {t("haproxy.backendForwardFor")}
              </label>
            </div>
          </details>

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
