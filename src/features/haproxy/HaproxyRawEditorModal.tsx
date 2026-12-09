import { useMemo, useState } from "react";
import {
  applyHaproxyRaw,
  isConfigurationDrift,
  validateHaproxyRaw,
} from "../../lib/haproxy";
import { useI18n } from "../../lib/i18n";
import { diffRawLines } from "./rawDiff";

export function HaproxyRawEditorModal({
  instanceId,
  instanceName,
  initialRaw,
  csrf,
  configurationVersion,
  onClose,
  onApplied,
}: {
  instanceId: number;
  instanceName: string;
  initialRaw: string;
  csrf: string;
  configurationVersion: number | null;
  onClose: () => void;
  onApplied: () => void;
}) {
  const { t } = useI18n();
  const [edited, setEdited] = useState(initialRaw);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const changed = edited !== initialRaw;
  const lineCount = edited.split("\n").length;
  const diff = useMemo(() => {
    if (!changed) return [];
    const seen = new Map<string, number>();
    return diffRawLines(initialRaw, edited).map((line) => {
      const base = `${line.type}:${line.text}`;
      const occurrence = seen.get(base) ?? 0;
      seen.set(base, occurrence + 1);
      return { ...line, key: `${base}#${occurrence}` };
    });
  }, [changed, initialRaw, edited]);

  const validate = async () => {
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      await validateHaproxyRaw(instanceId, edited, csrf);
      setStatus(t("haproxy.rawValid"));
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : t("haproxy.rawValidateFailed"),
      );
    } finally {
      setBusy(false);
    }
  };

  const apply = async () => {
    if (!changed) {
      setStatus(t("haproxy.rawNoChanges"));
      return;
    }
    if (!window.confirm(t("haproxy.rawApplyConfirm"))) return;
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      await validateHaproxyRaw(instanceId, edited, csrf);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : t("haproxy.rawValidateFailed"),
      );
      setBusy(false);
      return;
    }
    try {
      await applyHaproxyRaw(instanceId, edited, csrf, configurationVersion);
      onApplied();
      onClose();
    } catch (cause) {
      if (isConfigurationDrift(cause)) {
        setError(t("haproxy.configurationDrift"));
        onApplied();
      } else {
        setError(
          cause instanceof Error ? cause.message : t("haproxy.rawApplyFailed"),
        );
      }
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-label={t("haproxy.rawEditorTitle")}
        className="flex max-h-[calc(100vh-2rem)] w-full max-w-6xl flex-col overflow-hidden rounded-lg bg-white shadow-xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              {t("haproxy.rawEditorTitle")}
            </h2>
            <p className="mt-1 font-mono text-xs text-slate-600">
              {instanceName}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {t("haproxy.rawEditorHint")}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-md border border-slate-300 px-2 py-1 text-sm disabled:opacity-50"
          >
            {t("common.close")}
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 py-4 text-sm">
          <textarea
            aria-label={t("haproxy.rawEditorTitle")}
            value={edited}
            spellCheck={false}
            onChange={(event) => setEdited(event.target.value)}
            className="h-80 w-full resize-y rounded border border-slate-300 bg-slate-950 p-2 font-mono text-xs text-slate-100"
          />
          <p className="text-[11px] text-slate-500">
            {t("haproxy.rawLines", { count: lineCount })} · {edited.length}
          </p>

          {changed ? (
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {t("haproxy.rawDiff")}
              </p>
              <div className="max-h-64 overflow-auto rounded border border-slate-200 bg-slate-50 font-mono text-[11px]">
                {diff.map((line) => (
                  <div
                    key={line.key}
                    className={
                      line.type === "add"
                        ? "bg-emerald-50 text-emerald-800"
                        : line.type === "remove"
                          ? "bg-red-50 text-red-800"
                          : "text-slate-500"
                    }
                  >
                    <span className="inline-block w-4 select-none text-center">
                      {line.type === "add"
                        ? "+"
                        : line.type === "remove"
                          ? "-"
                          : " "}
                    </span>
                    <span className="whitespace-pre">{line.text}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              {t("haproxy.rawNoChanges")}
            </p>
          )}

          {status && (
            <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              {status}
            </p>
          )}
          {error && (
            <p
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
            >
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => void validate()}
              disabled={busy}
              className="rounded-md border border-slate-300 px-3 py-1 text-sm disabled:opacity-50"
            >
              {t("haproxy.rawValidate")}
            </button>
            <button
              type="button"
              onClick={() => void apply()}
              disabled={busy || !changed}
              className="rounded-md bg-slate-900 px-3 py-1 text-sm font-medium text-white disabled:opacity-50"
            >
              {t("haproxy.rawApply")}
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="rounded-md border border-slate-300 px-3 py-1 text-sm disabled:opacity-50"
            >
              {t("common.close")}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
