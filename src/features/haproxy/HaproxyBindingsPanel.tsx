import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useAuth } from "../../app/AuthProvider";
import {
  confirmHaproxyBindings,
  decideHaproxyBinding,
  getHaproxyBindings,
  getHaproxyRouteChoices,
  type HaproxyRouteBinding,
  type HaproxyRouteChoice,
} from "../../lib/haproxy";
import { useI18n } from "../../lib/i18n";

/**
 * Routes this server's HAProxy publishes, matched against the inventory. A
 * unique match arrives already Confirmed; an ambiguous one stays Suggested and
 * an admin assigns the inventory route or ignores it. A host without a project
 * is shown as "progetto non associato", never created silently.
 *
 * The proxy is a server, so this panel lives in the server detail.
 */
export function HaproxyBindingsPanel({
  instanceIds,
  canOperate,
}: {
  instanceIds: number[];
  canOperate: boolean;
}) {
  const { session } = useAuth();
  const { t } = useI18n();
  const csrf = session?.csrfToken ?? "";
  const queryClient = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [assigning, setAssigning] = useState<HaproxyRouteBinding | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());

  const bindings = useQuery({
    queryKey: ["haproxy", "bindings"],
    queryFn: getHaproxyBindings,
  });

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["haproxy", "bindings"] });

  // Solo i binding delle istanze di questo server.
  const items = (bindings.data ?? []).filter((x) =>
    instanceIds.includes(x.haproxyInstanceId),
  );
  const suggested = items.filter((x) => x.status === "Suggested");
  const confirmable = suggested.filter((x) => x.proxyRouteId !== null);

  const toggle = (id: number) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const decide = async (
    binding: HaproxyRouteBinding,
    status: "Confirmed" | "Ignored",
    proxyRouteId: number | null = binding.proxyRouteId,
  ) => {
    setBusy(true);
    setMessage(null);
    try {
      await decideHaproxyBinding(binding.id, status, proxyRouteId, csrf);
      setAssigning(null);
      await refresh();
    } catch (cause) {
      setMessage(
        cause instanceof Error ? cause.message : t("haproxy.bindingFailed"),
      );
    } finally {
      setBusy(false);
    }
  };

  const confirmSelected = async () => {
    if (selected.size === 0) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await confirmHaproxyBindings([...selected], csrf);
      setSelected(new Set());
      await refresh();
      setMessage(
        t("haproxy.bindingsBulkDone")
          .replace("{confirmed}", String(result.confirmed))
          .replace("{skipped}", String(result.skipped)),
      );
    } catch (cause) {
      setMessage(
        cause instanceof Error ? cause.message : t("haproxy.bindingFailed"),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{t("haproxy.bindingsTitle")}</h3>
        <span className="text-xs text-slate-500">
          {suggested.length} {t("haproxy.bindingsSuggested")}
        </span>
      </div>
      {message && (
        <p className="rounded bg-slate-100 px-3 py-2 text-xs">{message}</p>
      )}
      {items.length === 0 ? (
        <p className="text-xs text-slate-500">{t("haproxy.bindingsEmpty")}</p>
      ) : (
        <>
          {canOperate && confirmable.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="rounded border border-slate-300 px-2 py-1 text-xs"
                onClick={() =>
                  setSelected(new Set(confirmable.map((x) => x.id)))
                }
              >
                {t("haproxy.bindingsSelectAll")}
              </button>
              <button
                type="button"
                className="rounded bg-slate-900 px-2 py-1 text-xs text-white disabled:opacity-50"
                disabled={busy || selected.size === 0}
                onClick={confirmSelected}
              >
                {t("haproxy.bindingsConfirmSelected")} ({selected.size})
              </button>
            </div>
          )}
          <div className="max-h-[60vh] overflow-auto rounded border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-50">
                <tr>
                  {canOperate && <th className="px-2 py-1" />}
                  <th className="px-2 py-1">{t("haproxy.bindingsHost")}</th>
                  <th className="px-2 py-1">{t("haproxy.bindingsRoute")}</th>
                  <th className="px-2 py-1">{t("haproxy.bindingsProject")}</th>
                  <th className="px-2 py-1">{t("haproxy.bindingsStatus")}</th>
                  <th className="px-2 py-1" />
                </tr>
              </thead>
              <tbody>
                {items.map((binding) => (
                  <tr key={binding.id} className="border-t border-slate-100">
                    {canOperate && (
                      <td className="px-2 py-1">
                        {binding.status === "Suggested" &&
                          binding.proxyRouteId !== null && (
                            <input
                              type="checkbox"
                              checked={selected.has(binding.id)}
                              onChange={() => toggle(binding.id)}
                              aria-label={binding.host}
                            />
                          )}
                      </td>
                    )}
                    <td className="px-2 py-1">
                      {binding.host}
                      {binding.path !== "/" ? binding.path : ""}
                    </td>
                    <td className="px-2 py-1">
                      {binding.proxyRouteRoute ?? (
                        <span className="text-amber-700">
                          {t("haproxy.bindingsNoRoute")}
                        </span>
                      )}
                      {binding.proxyRouteVirtualHost && (
                        <span className="ml-1 text-slate-500">
                          {binding.proxyRouteVirtualHost}
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-1">
                      {binding.projects.length > 0 ? (
                        binding.projects.map((p) => p.name).join(", ")
                      ) : (
                        <span className="text-amber-700">
                          {t("haproxy.bindingsUnmatched")}
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-1">{binding.status}</td>
                    <td className="px-2 py-1">
                      {canOperate && (
                        <span className="flex flex-wrap gap-1">
                          <button
                            type="button"
                            className="rounded border border-slate-300 px-2 py-0.5"
                            disabled={busy}
                            onClick={() => setAssigning(binding)}
                          >
                            {t("haproxy.bindingsAssign")}
                          </button>
                          {binding.status !== "Ignored" && (
                            <button
                              type="button"
                              className="rounded border border-slate-300 px-2 py-0.5"
                              disabled={busy}
                              onClick={() => decide(binding, "Ignored", null)}
                            >
                              {t("haproxy.bindingsIgnore")}
                            </button>
                          )}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {assigning && (
        <AssignDialog
          binding={assigning}
          disabled={busy}
          onClose={() => setAssigning(null)}
          onAssigned={(routeId) => decide(assigning, "Confirmed", routeId)}
        />
      )}
    </section>
  );
}

function AssignDialog({
  binding,
  onClose,
  onAssigned,
  disabled,
}: {
  binding: HaproxyRouteBinding;
  onClose: () => void;
  onAssigned: (proxyRouteId: number) => void;
  disabled: boolean;
}) {
  const { t } = useI18n();
  const [query, setQuery] = useState(binding.host);
  const [routeId, setRouteId] = useState<string>(
    binding.proxyRouteId === null ? "" : String(binding.proxyRouteId),
  );
  const routes = useQuery({
    queryKey: ["haproxy", "bindings", "route-choices", query],
    queryFn: () => getHaproxyRouteChoices(query),
  });
  const options: HaproxyRouteChoice[] = (routes.data ?? []).slice(0, 50);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="w-full max-w-lg space-y-3 rounded bg-white p-4 shadow-lg">
        <h4 className="text-sm font-semibold">
          {t("haproxy.bindingsAssignTitle")} · {binding.host}
          {binding.path}
        </h4>
        <label className="block text-xs">
          {t("haproxy.bindingsSearchRoute")}
          <input
            className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label className="block text-xs">
          {t("haproxy.bindingsRoute")}
          <select
            className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm"
            value={routeId}
            onChange={(event) => setRouteId(event.target.value)}
          >
            <option value="">—</option>
            {options.map((route) => (
              <option key={route.id} value={String(route.id)}>
                {(route.virtualHost ?? "") + route.route}
              </option>
            ))}
          </select>
        </label>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="rounded border border-slate-300 px-3 py-1 text-xs"
            onClick={onClose}
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            className="rounded bg-slate-900 px-3 py-1 text-xs text-white disabled:opacity-50"
            disabled={disabled || routeId === ""}
            onClick={() => onAssigned(Number(routeId))}
          >
            {t("haproxy.bindingsAssignConfirm")}
          </button>
        </div>
      </div>
    </div>
  );
}
