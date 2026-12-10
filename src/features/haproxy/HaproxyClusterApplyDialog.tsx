import { useState } from "react";
import {
  applyHaproxyClusterPlan,
  type HaproxyCluster,
  type HaproxyClusterNodeResult,
  type HaproxyInstance,
} from "../../lib/haproxy";
import { useI18n } from "../../lib/i18n";

/**
 * Cluster apply window: the plan is created by the preview on a cluster node,
 * here the operator picks the canary (defaulting to the only Primary), the
 * health-check timeout and then sees the outcome per node.
 */
export function HaproxyClusterApplyDialog({
  cluster,
  instances,
  planId,
  csrf,
  onClose,
  onApplied,
}: {
  cluster: HaproxyCluster;
  instances: HaproxyInstance[];
  planId: number | null;
  csrf: string;
  onClose: () => void;
  onApplied: (nodes: HaproxyClusterNodeResult[], status: string) => void;
}) {
  const { t } = useI18n();
  const nodes = instances.filter(
    (instance) => instance.clusterId === cluster.id,
  );
  const primaries = nodes.filter(
    (instance) => instance.haRole?.toLowerCase() === "primary",
  );
  const defaultCanary = primaries.length === 1 ? String(primaries[0].id) : "";
  const [canary, setCanary] = useState(defaultCanary);
  const [timeout, setTimeoutValue] = useState("30");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<HaproxyClusterNodeResult[] | null>(
    null,
  );

  const timeoutNumber = Number(timeout);
  const timeoutValid =
    Number.isInteger(timeoutNumber) &&
    timeoutNumber >= 5 &&
    timeoutNumber <= 300;
  const canProceed = planId !== null && timeoutValid && !busy;

  const apply = async () => {
    if (planId === null) return;
    setBusy(true);
    setError(null);
    try {
      const outcome = await applyHaproxyClusterPlan(
        planId,
        canary === "" ? null : Number(canary),
        timeoutNumber,
        csrf,
      );
      setResults(outcome.nodes);
      onApplied(outcome.nodes, outcome.status);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : t("haproxy.clusterActionFailed"),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="w-full max-w-lg space-y-3 rounded bg-white p-4 shadow-lg">
        <h4 className="text-sm font-semibold">
          {t("haproxy.clusterApplyTitle")} · {cluster.name}
        </h4>
        {cluster.divergent && (
          <p className="rounded bg-amber-50 px-3 py-2 text-xs text-amber-900">
            {t("haproxy.clusterDivergentWarning")}
          </p>
        )}
        {planId === null ? (
          <p className="text-xs text-slate-600">
            {t("haproxy.clusterApplyNoPreview")}
          </p>
        ) : (
          <>
            <label className="block text-xs">
              {t("haproxy.clusterApplyCanary")}
              <select
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm"
                value={canary}
                onChange={(event) => setCanary(event.target.value)}
              >
                <option value="">
                  {t("haproxy.clusterApplyCanaryRequired")}
                </option>
                {nodes.map((instance) => (
                  <option key={instance.id} value={String(instance.id)}>
                    {instance.name}
                    {instance.haRole?.toLowerCase() === "primary"
                      ? " · Primary"
                      : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs">
              {t("haproxy.clusterApplyTimeout")}
              <input
                type="number"
                min={5}
                max={300}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm"
                value={timeout}
                onChange={(event) => setTimeoutValue(event.target.value)}
              />
              <span className="mt-1 block text-[11px] text-slate-500">
                {t("haproxy.clusterApplyTimeoutHint")}
              </span>
            </label>
          </>
        )}
        {error && <p className="text-xs text-red-700">{error}</p>}
        {results && (
          <div className="space-y-1">
            <p className="text-xs font-medium">
              {t("haproxy.clusterApplyResult")}
            </p>
            <ul className="space-y-1 text-[11px]">
              {results.map((node) => (
                <li key={node.instanceId}>
                  {node.instanceName}: {node.nodeState}
                  {node.error ? ` — ${node.error}` : ""}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="rounded border border-slate-300 px-3 py-1 text-xs"
            onClick={onClose}
          >
            {t("common.close")}
          </button>
          <button
            type="button"
            className="rounded bg-slate-900 px-3 py-1 text-xs text-white disabled:opacity-50"
            disabled={!canProceed}
            onClick={apply}
          >
            {t("haproxy.clusterApplyConfirm")}
          </button>
        </div>
      </div>
    </div>
  );
}
