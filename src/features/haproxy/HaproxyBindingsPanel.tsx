import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useAuth } from "../../app/AuthProvider";
import {
  decideHaproxyBinding,
  getHaproxyBindings,
  type HaproxyRouteBinding,
} from "../../lib/haproxy";
import { useI18n } from "../../lib/i18n";

/**
 * Routes HAProxy publishes that match an inventory proxy route. A unique match
 * is already Confirmed by the backend; here an admin decides on the ambiguous
 * ones or ignores a pairing, and the same host without a match stays visible
 * as "progetto non associato".
 */
export function HaproxyBindingsPanel({ canOperate }: { canOperate: boolean }) {
  const { session } = useAuth();
  const { t } = useI18n();
  const csrf = session?.csrfToken ?? "";
  const queryClient = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const bindings = useQuery({
    queryKey: ["haproxy", "bindings"],
    queryFn: getHaproxyBindings,
  });

  const decide = async (
    binding: HaproxyRouteBinding,
    status: "Confirmed" | "Ignored",
  ) => {
    setBusyId(binding.id);
    setMessage(null);
    try {
      await decideHaproxyBinding(
        binding.id,
        status,
        binding.proxyRouteId,
        csrf,
      );
      await queryClient.invalidateQueries({
        queryKey: ["haproxy", "bindings"],
      });
    } catch (cause) {
      setMessage(
        cause instanceof Error ? cause.message : t("haproxy.bindingFailed"),
      );
    } finally {
      setBusyId(null);
    }
  };

  const items = bindings.data ?? [];
  const suggested = items.filter((x) => x.status === "Suggested");

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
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
        <div className="max-h-[60vh] overflow-auto rounded border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-50">
              <tr>
                <th className="px-2 py-1">{t("haproxy.bindingsHost")}</th>
                <th className="px-2 py-1">{t("haproxy.bindingsInstance")}</th>
                <th className="px-2 py-1">{t("haproxy.bindingsRoute")}</th>
                <th className="px-2 py-1">{t("haproxy.bindingsStatus")}</th>
                <th className="px-2 py-1" />
              </tr>
            </thead>
            <tbody>
              {items.map((binding) => (
                <tr key={binding.id} className="border-t border-slate-100">
                  <td className="px-2 py-1">
                    {binding.host}
                    {binding.path !== "/" ? binding.path : ""}
                  </td>
                  <td className="px-2 py-1 text-slate-600">
                    {binding.instanceName}
                  </td>
                  <td className="px-2 py-1">
                    {binding.proxyRouteRoute ?? (
                      <span className="text-amber-700">
                        {t("haproxy.bindingsUnmatched")}
                      </span>
                    )}
                  </td>
                  <td className="px-2 py-1">{binding.status}</td>
                  <td className="px-2 py-1">
                    {canOperate && binding.status === "Suggested" && (
                      <span className="flex gap-1">
                        <button
                          type="button"
                          className="rounded border border-slate-300 px-2 py-0.5"
                          disabled={busyId === binding.id}
                          onClick={() => decide(binding, "Confirmed")}
                        >
                          {t("haproxy.bindingsConfirm")}
                        </button>
                        <button
                          type="button"
                          className="rounded border border-slate-300 px-2 py-0.5"
                          disabled={busyId === binding.id}
                          onClick={() => decide(binding, "Ignored")}
                        >
                          {t("haproxy.bindingsIgnore")}
                        </button>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
