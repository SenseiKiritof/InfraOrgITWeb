import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useAuth } from "../../app/AuthProvider";
import { formatDateTime } from "../../lib/format";
import {
  createHaproxyInstance,
  deleteHaproxyInstance,
  getHaproxyInstances,
  type HaproxyDiscoveryStatus,
  type HaproxyInstance,
  type HaproxyMonitoringChoice,
  isHaproxyMonitoringPending,
  runHaproxyDiscovery,
  setHaproxyMonitoring,
} from "../../lib/haproxy";
import { type TranslationKey, useI18n } from "../../lib/i18n";
import { HaproxyBindingsPanel } from "./HaproxyBindingsPanel";
import { HaproxyInstanceForm } from "./HaproxyInstanceForm";

const statusKey: Record<HaproxyDiscoveryStatus, TranslationKey> = {
  Found: "haproxy.statusFound",
  Inactive: "haproxy.statusInactive",
  CredentialsRequired: "haproxy.statusCredentials",
  Unreachable: "haproxy.statusUnreachable",
  Ready: "haproxy.statusReady",
};

export function HaproxyServerCard({
  serverId,
  isSystemAdmin,
}: {
  serverId: number;
  isSystemAdmin: boolean;
}) {
  const { session } = useAuth();
  const { t, language } = useI18n();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const instances = useQuery({
    queryKey: ["haproxy", "server", serverId],
    queryFn: () => getHaproxyInstances(serverId),
  });
  const list = instances.data ?? [];

  const refresh = () =>
    queryClient.invalidateQueries({
      queryKey: ["haproxy", "server", serverId],
    });

  const choose = async (id: number, choice: HaproxyMonitoringChoice) => {
    setBusy(true);
    setMessage(null);
    try {
      await setHaproxyMonitoring(id, choice, session?.csrfToken ?? "");
      await refresh();
      setMessage(t("haproxy.choiceSaved"));
    } catch (cause) {
      setMessage(
        cause instanceof Error ? cause.message : t("haproxy.choiceFailed"),
      );
    } finally {
      setBusy(false);
    }
  };

  const discover = async () => {
    setBusy(true);
    setMessage(t("haproxy.discoveryStarted"));
    try {
      await runHaproxyDiscovery(serverId, session?.csrfToken ?? "");
      window.setTimeout(() => void refresh(), 4000);
    } catch (cause) {
      setMessage(
        cause instanceof Error ? cause.message : t("haproxy.discoveryFailed"),
      );
    } finally {
      setBusy(false);
    }
  };

  const createManual = async () => {
    const name = window.prompt(t("haproxy.instanceNamePrompt"))?.trim();
    if (!name) return;
    setBusy(true);
    setMessage(null);
    try {
      await createHaproxyInstance(
        {
          serverId,
          name,
          baseUrl: "https://127.0.0.1:5555",
          transport: "SshForward",
          apiHost: "127.0.0.1",
          apiPort: 5555,
          apiVersion: "auto",
          username: "",
          statsUsername: "",
          statsBaseUrl: "",
          caPem: "",
          allowSelfSigned: true,
          serverApplicationId: null,
          clusterId: null,
        },
        session?.csrfToken ?? "",
      );
      await refresh();
      setMessage(t("haproxy.instanceCreated"));
    } catch (cause) {
      setMessage(
        cause instanceof Error
          ? cause.message
          : t("haproxy.instanceCreateFailed"),
      );
    } finally {
      setBusy(false);
    }
  };

  const removeInstance = async (instance: HaproxyInstance) => {
    if (
      !window.confirm(
        t("haproxy.instanceDeleteConfirm", { name: instance.name }),
      )
    )
      return;
    setBusy(true);
    setMessage(null);
    try {
      await deleteHaproxyInstance(instance.id, session?.csrfToken ?? "");
      await refresh();
      setMessage(t("haproxy.instanceDeleted"));
    } catch (cause) {
      setMessage(
        cause instanceof Error
          ? cause.message
          : t("haproxy.instanceDeleteFailed"),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          {t("haproxy.title")}
        </h2>
        <button
          type="button"
          onClick={() => void discover()}
          disabled={busy}
          className="rounded-md border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 disabled:opacity-50"
        >
          {busy ? t("haproxy.discovering") : t("haproxy.discoverNow")}
        </button>
      </div>

      {instances.isLoading && (
        <p className="text-slate-500">{t("haproxy.checking")}</p>
      )}

      {!instances.isLoading && list.length === 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-slate-500">{t("haproxy.notDetected")}</p>
          <button
            type="button"
            onClick={() => void createManual()}
            disabled={busy}
            className="rounded-md border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 disabled:opacity-50"
          >
            {t("haproxy.addInstance")}
          </button>
        </div>
      )}

      {list.map((instance) => (
        <div
          key={instance.id}
          className="space-y-2 rounded-md border border-slate-200 p-3"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{instance.name}</span>
            <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
              {t(statusKey[instance.discoveryStatus])}
            </span>
            {isHaproxyMonitoringPending(instance) && (
              <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                {t("haproxy.discoveredTitle")}
              </span>
            )}
            {instance.detectedVersion && (
              <span className="text-slate-600">{instance.detectedVersion}</span>
            )}
            <span className="text-slate-500">
              {instance.transport === "SshForward"
                ? `${t("haproxy.viaSsh")} ${instance.apiHost}:${instance.apiPort}`
                : instance.baseUrl}
            </span>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <p>
              <span className="text-slate-500">
                {t("haproxy.monitoring")}:{" "}
              </span>
              {t(
                instance.monitoringChoice === "Enabled"
                  ? "haproxy.monitoringEnabled"
                  : instance.monitoringChoice === "Disabled"
                    ? "haproxy.monitoringDisabled"
                    : "haproxy.monitoringUndecided",
              )}
            </p>
            <p>
              <span className="text-slate-500">{t("haproxy.lastSeen")}: </span>
              {instance.lastSeenAt
                ? formatDateTime(instance.lastSeenAt, language)
                : "—"}
            </p>
            {instance.monitoringChangedAt && (
              <p>
                <span className="text-slate-500">
                  {t("haproxy.monitoringChanged", {
                    date: formatDateTime(
                      instance.monitoringChangedAt,
                      language,
                    ),
                  })}
                </span>
              </p>
            )}
            <p>
              <span className="text-slate-500">{t("haproxy.routes")}: </span>
              {instance.routeCount}
            </p>
            <p>
              <span className="text-slate-500">{t("haproxy.servers")}: </span>
              {instance.serverCount}
            </p>
          </div>

          {instance.lastRefreshAt && (
            <p className="text-xs text-slate-500">
              {t("haproxy.lastRefresh", {
                date: formatDateTime(instance.lastRefreshAt, language),
              })}
              {instance.lastRefreshStatus === "Error" &&
                ` · ${instance.lastRefreshDetail ?? t("haproxy.refreshFailed")}`}
            </p>
          )}

          {instance.monitoringChoice === "Disabled" && (
            <p className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
              {instance.monitoringChangedAt
                ? t("haproxy.monitoringDisabledSince", {
                    date: formatDateTime(
                      instance.monitoringChangedAt,
                      language,
                    ),
                  })
                : t("haproxy.monitoringDisabled")}
            </p>
          )}

          {instance.monitoringChoice === "Enabled" &&
            !instance.hasCredentials && (
              <p className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                {t("haproxy.credentialsRequired")}
              </p>
            )}

          {instance.lastTestDetail && (
            <p className="text-xs text-slate-500">{instance.lastTestDetail}</p>
          )}

          <div className="flex flex-wrap gap-2">
            {instance.monitoringChoice !== "Enabled" && (
              <button
                type="button"
                onClick={() => void choose(instance.id, "Enabled")}
                disabled={busy}
                className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
              >
                {t("haproxy.enable")}
              </button>
            )}
            {instance.monitoringChoice !== "Disabled" && (
              <button
                type="button"
                onClick={() => void choose(instance.id, "Disabled")}
                disabled={busy}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium"
              >
                {t("haproxy.later")}
              </button>
            )}
            <button
              type="button"
              onClick={() => void removeInstance(instance)}
              disabled={busy}
              className="rounded-md border border-rose-300 px-3 py-1.5 text-xs font-medium text-rose-700 disabled:opacity-50"
            >
              {t("haproxy.instanceDelete")}
            </button>
          </div>

          <HaproxyInstanceForm
            instance={instance}
            canManageSecrets={isSystemAdmin}
            onSaved={() => void refresh()}
          />
        </div>
      ))}

      {message && <p className="text-xs text-slate-600">{message}</p>}

      {list.length > 0 && (
        <HaproxyBindingsPanel
          instanceIds={list.map((instance) => instance.id)}
          canOperate={isSystemAdmin}
        />
      )}
    </section>
  );
}
