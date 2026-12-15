import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useAuth } from "../../app/AuthProvider";
import {
  deleteHaproxyCluster,
  getHaproxyClusterConsistency,
  getHaproxyClusters,
  type HaproxyCluster,
  type HaproxyClusterNodeResult,
  type HaproxyInstance,
  runHaproxyClusterAction,
  updateHaproxyCluster,
} from "../../lib/haproxy";
import { useI18n } from "../../lib/i18n";

/**
 * Cluster view: mode, VIP and notes, rename and delete, the per-node outcome of
 * the last apply and the runtime action on the active node.
 *
 * The apply itself needs a change preview, so it opens from the instance that
 * seeds the plan; this panel shows the plan that already exists and applies it.
 */
export function HaproxyClustersPanel({
  instances,
  canOperate,
  latestPlanId,
  planNodes,
  onApplyPlan,
}: {
  instances: HaproxyInstance[];
  canOperate: boolean;
  latestPlanId: number | null;
  planNodes: HaproxyClusterNodeResult[] | null;
  onApplyPlan: (cluster: HaproxyCluster) => void;
}) {
  const { session } = useAuth();
  const { t } = useI18n();
  const csrf = session?.csrfToken ?? "";
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<HaproxyCluster | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [actionCluster, setActionCluster] = useState<HaproxyCluster | null>(
    null,
  );

  const clusters = useQuery({
    queryKey: ["haproxy", "clusters"],
    queryFn: getHaproxyClusters,
  });

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["haproxy", "clusters"] });

  const save = useMutation({
    mutationFn: (value: HaproxyCluster) =>
      updateHaproxyCluster(
        value.id,
        value.name,
        value.mode,
        value.vip,
        value.notes,
        csrf,
      ),
    onSuccess: async () => {
      setEditing(null);
      setMessage(t("haproxy.clusterSaved"));
      await invalidate();
    },
    onError: (cause: unknown) =>
      setMessage(
        cause instanceof Error ? cause.message : t("haproxy.clusterSaveFailed"),
      ),
  });

  const remove = useMutation({
    mutationFn: (id: number) => deleteHaproxyCluster(id, csrf),
    onSuccess: async () => {
      setMessage(t("haproxy.clusterDeleted"));
      await invalidate();
    },
    onError: (cause: unknown) =>
      setMessage(
        cause instanceof Error
          ? cause.message
          : t("haproxy.clusterDeleteFailed"),
      ),
  });

  const items = clusters.data ?? [];

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">
            {t("haproxy.clustersTitle")}
          </h3>
          {!canOperate && (
            <span className="text-xs text-slate-500">
              {t("haproxy.clustersReadOnly")}
            </span>
          )}
        </div>
        {message && (
          <p className="rounded bg-slate-100 px-3 py-2 text-xs">{message}</p>
        )}
        {items.length === 0 ? (
          <p className="text-xs text-slate-500">{t("haproxy.clustersEmpty")}</p>
        ) : (
          <div className="space-y-2">
            {items.map((cluster) => {
              const nodes = instances.filter(
                (instance) => instance.clusterId === cluster.id,
              );
              return (
                <article
                  key={cluster.id}
                  className="rounded border border-slate-200 p-3"
                >
                  <header className="flex flex-wrap items-center gap-2">
                    <strong className="text-sm">{cluster.name}</strong>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px]">
                      {cluster.mode === "active-passive"
                        ? t("haproxy.clusterModeActivePassive")
                        : t("haproxy.clusterModeActiveActive")}
                    </span>
                    {cluster.divergent && (
                      <span
                        className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900"
                        title={t("haproxy.clusterDivergentHint")}
                      >
                        {t("haproxy.clusterDivergent")}
                      </span>
                    )}
                    <span className="text-[11px] text-slate-500">
                      {cluster.instanceCount} {t("haproxy.clusterNodes")}
                    </span>
                    {cluster.vip && (
                      <span className="text-[11px] text-slate-500">
                        VIP {cluster.vip}
                      </span>
                    )}
                  </header>
                  {cluster.notes && (
                    <p className="mt-1 text-xs text-slate-600">
                      {cluster.notes}
                    </p>
                  )}
                  <p className="mt-1 text-[11px] text-slate-500">
                    {nodes.map((node) => node.name).join(", ") ||
                      t("haproxy.clustersNoNodes")}
                  </p>
                  <ClusterConsistency clusterId={cluster.id} />
                  {canOperate && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="rounded border border-slate-300 px-2 py-1 text-xs"
                        onClick={() => {
                          setMessage(null);
                          setEditing({ ...cluster });
                        }}
                      >
                        {t("common.edit")}
                      </button>
                      <button
                        type="button"
                        className="rounded border border-red-300 px-2 py-1 text-xs text-red-700"
                        onClick={() => {
                          if (
                            window.confirm(
                              t("haproxy.clusterDeleteConfirm").replace(
                                "{name}",
                                cluster.name,
                              ),
                            )
                          ) {
                            remove.mutate(cluster.id);
                          }
                        }}
                      >
                        {t("common.delete")}
                      </button>
                      <button
                        type="button"
                        className="rounded border border-slate-300 px-2 py-1 text-xs"
                        onClick={() => {
                          setMessage(null);
                          setActionCluster(cluster);
                        }}
                      >
                        {t("haproxy.clusterRuntimeAction")}
                      </button>
                      <button
                        type="button"
                        className="rounded bg-slate-900 px-2 py-1 text-xs text-white"
                        onClick={() => onApplyPlan(cluster)}
                      >
                        {t("haproxy.clusterApply")}
                      </button>
                    </div>
                  )}
                  {latestPlanId !== null &&
                    planNodes !== null &&
                    cluster.divergent && (
                      <ul className="mt-2 space-y-1 text-[11px]">
                        {planNodes.map((node) => (
                          <li key={node.instanceId}>
                            {node.instanceName}: {node.nodeState}
                            {node.error ? ` — ${node.error}` : ""}
                          </li>
                        ))}
                      </ul>
                    )}
                </article>
              );
            })}
          </div>
        )}
        {editing && (
          <ClusterEditDialog
            cluster={editing}
            busy={save.isPending}
            onChange={setEditing}
            onCancel={() => setEditing(null)}
            onSave={() => save.mutate(editing)}
          />
        )}
        {actionCluster && (
          <ClusterActionDialog
            cluster={actionCluster}
            instances={instances.filter(
              (instance) => instance.clusterId === actionCluster.id,
            )}
            csrf={csrf}
            onClose={() => setActionCluster(null)}
          />
        )}
      </section>
    </div>
  );
}

function ClusterConsistency({ clusterId }: { clusterId: number }) {
  const { t } = useI18n();
  const consistency = useQuery({
    queryKey: ["haproxy", "clusters", clusterId, "consistency"],
    queryFn: () => getHaproxyClusterConsistency(clusterId),
  });

  if (consistency.isPending)
    return (
      <p className="mt-1 text-[11px] text-slate-500">
        {t("haproxy.clusterConsistencyChecking")}
      </p>
    );
  if (consistency.error)
    return (
      <p className="mt-1 text-[11px] text-slate-500">
        {t("haproxy.clusterConsistencyUnavailable")}
      </p>
    );
  const { consistent, nodes } = consistency.data;
  const label =
    consistent === true
      ? t("haproxy.clusterConsistent")
      : consistent === false
        ? t("haproxy.clusterInconsistent")
        : t("haproxy.clusterConsistencyUnknown");
  const tone =
    consistent === true
      ? "bg-emerald-100 text-emerald-950"
      : consistent === false
        ? "bg-amber-100 text-amber-950"
        : "bg-slate-100 text-slate-700";
  const needsNodes = consistent !== true;
  return (
    <div className="mt-1 space-y-0.5 text-[11px]">
      <span className={`rounded px-1.5 py-0.5 ${tone}`}>{label}</span>
      {needsNodes && (
        <ul className="text-slate-500">
          {nodes.map((node) => (
            <li key={node.instanceId}>
              {node.name}: {node.configHash ?? node.reason ?? "—"}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ClusterEditDialog({
  cluster,
  busy,
  onChange,
  onCancel,
  onSave,
}: {
  cluster: HaproxyCluster;
  busy: boolean;
  onChange: (cluster: HaproxyCluster) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="w-full max-w-md space-y-3 rounded bg-white p-4 shadow-lg">
        <h4 className="text-sm font-semibold">
          {t("haproxy.clusterEditTitle")}
        </h4>
        <label className="block text-xs">
          {t("common.name")}
          <input
            className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm"
            value={cluster.name}
            onChange={(event) =>
              onChange({ ...cluster, name: event.target.value })
            }
          />
        </label>
        <label className="block text-xs">
          {t("haproxy.clusterMode")}
          <select
            className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm"
            value={cluster.mode}
            onChange={(event) =>
              onChange({
                ...cluster,
                mode: event.target.value as HaproxyCluster["mode"],
              })
            }
          >
            <option value="active-active">
              {t("haproxy.clusterModeActiveActive")}
            </option>
            <option value="active-passive">
              {t("haproxy.clusterModeActivePassive")}
            </option>
          </select>
        </label>
        <label className="block text-xs">
          VIP
          <input
            className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm"
            value={cluster.vip ?? ""}
            onChange={(event) =>
              onChange({ ...cluster, vip: event.target.value || null })
            }
          />
        </label>
        <label className="block text-xs">
          {t("haproxy.clusterNotes")}
          <textarea
            className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm"
            rows={3}
            value={cluster.notes ?? ""}
            onChange={(event) =>
              onChange({ ...cluster, notes: event.target.value || null })
            }
          />
        </label>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="rounded border border-slate-300 px-3 py-1 text-xs"
            onClick={onCancel}
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            className="rounded bg-slate-900 px-3 py-1 text-xs text-white disabled:opacity-50"
            disabled={busy || cluster.name.trim() === ""}
            onClick={onSave}
          >
            {t("common.save")}
          </button>
        </div>
      </div>
    </div>
  );
}

const ACTIONS = [
  "ready",
  "drain",
  "maint",
  "check-on",
  "check-off",
  "force-up",
  "force-nolb",
  "force-down",
  "shutdown",
] as const;

function ClusterActionDialog({
  cluster,
  instances,
  csrf,
  onClose,
}: {
  cluster: HaproxyCluster;
  instances: HaproxyInstance[];
  csrf: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [backend, setBackend] = useState("");
  const [server, setServer] = useState("");
  const [action, setAction] = useState<string>("ready");
  const [instanceId, setInstanceId] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setResult(null);
    try {
      const outcome = await runHaproxyClusterAction(
        cluster.id,
        backend.trim(),
        server.trim(),
        action,
        instanceId === "" ? null : Number(instanceId),
        csrf,
      );
      setResult(
        outcome.nodes
          .map(
            (node) =>
              `${node.instanceName}: ${
                node.succeeded ? t("haproxy.clusterActionOk") : node.error
              }`,
          )
          .join(" · "),
      );
    } catch (cause) {
      setResult(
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
      <div className="w-full max-w-md space-y-3 rounded bg-white p-4 shadow-lg">
        <h4 className="text-sm font-semibold">
          {t("haproxy.clusterRuntimeAction")} · {cluster.name}
        </h4>
        <label className="block text-xs">
          Backend
          <input
            className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm"
            value={backend}
            onChange={(event) => setBackend(event.target.value)}
          />
        </label>
        <label className="block text-xs">
          Server
          <input
            className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm"
            value={server}
            onChange={(event) => setServer(event.target.value)}
          />
        </label>
        <label className="block text-xs">
          {t("haproxy.clusterAction")}
          <select
            className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm"
            value={action}
            onChange={(event) => setAction(event.target.value)}
          >
            {ACTIONS.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs">
          {t("haproxy.clusterNode")}
          <select
            className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm"
            value={instanceId}
            onChange={(event) => setInstanceId(event.target.value)}
          >
            <option value="">{t("haproxy.clusterNodeActive")}</option>
            {instances.map((instance) => (
              <option key={instance.id} value={String(instance.id)}>
                {instance.name}
              </option>
            ))}
          </select>
        </label>
        {result && <p className="text-xs text-slate-700">{result}</p>}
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
            disabled={busy || backend.trim() === "" || server.trim() === ""}
            onClick={run}
          >
            {t("common.run")}
          </button>
        </div>
      </div>
    </div>
  );
}
