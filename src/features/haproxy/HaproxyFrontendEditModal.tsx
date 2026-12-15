import { useState } from "react";
import {
  confirmClusterDivergence,
  updateHaproxyFrontend,
} from "../../lib/haproxy";
import { useI18n } from "../../lib/i18n";

export function HaproxyFrontendEditModal({
  instanceId,
  frontend,
  mode,
  defaultBackend,
  backends,
  csrf,
  configurationVersion,
  onClose,
  onApplied,
}: {
  instanceId: number;
  frontend: string;
  mode: "http" | "tcp";
  defaultBackend: string | null;
  backends: string[];
  csrf: string;
  configurationVersion: number | null;
  onClose: () => void;
  onApplied: () => void;
}) {
  const { t } = useI18n();
  const [frontendMode, setFrontendMode] = useState<"http" | "tcp">(mode);
  const [backend, setBackend] = useState(defaultBackend ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await confirmClusterDivergence(
        window.confirm,
        t("haproxy.clusterMemberConfirm"),
        (allowDivergence) =>
          updateHaproxyFrontend(
            instanceId,
            frontend,
            { mode: frontendMode, defaultBackend: backend || null },
            csrf,
            configurationVersion,
            allowDivergence,
          ),
      );
      onApplied();
      onClose();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : t("haproxy.configFailed"),
      );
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
        aria-label={t("haproxy.editFrontend")}
        className="flex max-h-[calc(100vh-2rem)] w-full max-w-lg flex-col overflow-hidden rounded-lg bg-white shadow-xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              {t("haproxy.editFrontend")}
            </h2>
            <p className="mt-1 font-mono text-xs text-slate-600">{frontend}</p>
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
            {t("haproxy.frontendMode")}
            <select
              value={frontendMode}
              onChange={(event) =>
                setFrontendMode(event.target.value as "http" | "tcp")
              }
              className={fieldClass}
            >
              <option value="http">HTTP</option>
              <option value="tcp">TCP</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-slate-500">
            {t("haproxy.defaultBackend")}
            <select
              value={backend}
              onChange={(event) => setBackend(event.target.value)}
              className={fieldClass}
            >
              <option value="">{t("haproxy.noDefaultBackend")}</option>
              {backends.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>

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
