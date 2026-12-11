import { useState } from "react";
import {
  applyHaproxyChangePlan,
  type HaproxyChangePreview,
  isConfigurationDrift,
  previewHaproxyListenChange,
  previewHaproxyRawChange,
  validateHaproxyRaw,
} from "../../lib/haproxy";
import { useI18n } from "../../lib/i18n";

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
  const [plan, setPlan] = useState<HaproxyChangePreview | null>(null);
  const [listenName, setListenName] = useState("");
  const [listenBlock, setListenBlock] = useState("");

  const changed = edited !== initialRaw;
  const lineCount = edited.split("\n").length;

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

  const preview = async () => {
    if (!changed) {
      setStatus(t("haproxy.rawNoChanges"));
      return;
    }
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
      setPlan(
        await previewHaproxyRawChange(
          instanceId,
          edited,
          csrf,
          configurationVersion,
        ),
      );
    } catch (cause) {
      if (isConfigurationDrift(cause)) {
        setError(t("haproxy.configurationDrift"));
        onApplied();
      } else {
        setError(
          cause instanceof Error ? cause.message : t("haproxy.rawApplyFailed"),
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const previewListen = async () => {
    if (!listenName.trim() || !listenBlock.trim()) {
      setError(t("haproxy.listenRequired"));
      return;
    }
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      setPlan(
        await previewHaproxyListenChange(
          instanceId,
          listenName.trim(),
          listenBlock,
          csrf,
          configurationVersion,
        ),
      );
    } catch (cause) {
      if (isConfigurationDrift(cause)) {
        setError(t("haproxy.configurationDrift"));
        onApplied();
      } else {
        setError(
          cause instanceof Error ? cause.message : t("haproxy.rawApplyFailed"),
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
    setStatus(null);
    try {
      await applyHaproxyChangePlan(plan.planId, csrf);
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
            onChange={(event) => {
              setEdited(event.target.value);
              setPlan(null);
            }}
            className="h-80 w-full resize-y rounded border border-slate-300 bg-slate-950 p-2 font-mono text-xs text-slate-100"
          />
          <details className="rounded border border-slate-200 bg-slate-50 p-2">
            <summary className="cursor-pointer text-xs font-medium text-slate-700">
              {t("haproxy.listenPatch")}
            </summary>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <label className="text-xs text-slate-600">
                {t("haproxy.listenName")}
                <input
                  value={listenName}
                  onChange={(event) => setListenName(event.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                />
              </label>
              <label className="text-xs text-slate-600">
                {t("haproxy.listenPreview")}
                <button
                  type="button"
                  onClick={() => void previewListen()}
                  disabled={busy}
                  className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-xs disabled:opacity-50"
                >
                  {t("haproxy.listenPreview")}
                </button>
              </label>
            </div>
            <label className="mt-2 block text-xs text-slate-600">
              {t("haproxy.listenBlock")}
              <textarea
                value={listenBlock}
                onChange={(event) => setListenBlock(event.target.value)}
                className="mt-1 h-24 w-full rounded border border-slate-300 bg-white p-2 font-mono text-xs"
              />
            </label>
          </details>
          <p className="text-[11px] text-slate-500">
            {t("haproxy.rawLines", { count: lineCount })} · {edited.length}
          </p>

          {plan && (
            <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {t("haproxy.rawDiff")}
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
          {!plan && !changed && (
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
              onClick={() => void (plan ? applyPlan() : preview())}
              disabled={busy || (!changed && !plan)}
              className="rounded-md bg-slate-900 px-3 py-1 text-sm font-medium text-white disabled:opacity-50"
            >
              {busy
                ? t("haproxy.configApplying")
                : t(plan ? "haproxy.applyPlan" : "haproxy.rawApply")}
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
