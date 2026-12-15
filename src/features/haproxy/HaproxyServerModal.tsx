import { useState } from "react";
import {
  confirmClusterDivergence,
  createHaproxyServer,
  type HaproxyServerInput,
  isConfigurationDrift,
  updateHaproxyServer,
} from "../../lib/haproxy";
import { useI18n } from "../../lib/i18n";

export function HaproxyServerModal({
  instanceId,
  backend,
  server,
  csrf,
  configurationVersion,
  onClose,
  onApplied,
  onDrift,
}: {
  instanceId: number;
  backend: string;
  server?: HaproxyServerInput;
  csrf: string;
  configurationVersion: number | null;
  onClose: () => void;
  onApplied: () => void;
  onDrift?: () => void;
}) {
  const { t } = useI18n();
  const refreshAfterDrift = onDrift ?? onApplied;
  const [name, setName] = useState(server?.name ?? "");
  const [address, setAddress] = useState(server?.address ?? "");
  const [port, setPort] = useState(String(server?.port ?? 80));
  const [checkEnabled, setCheckEnabled] = useState(
    server?.checkEnabled ?? true,
  );
  const [weight, setWeight] = useState(
    server?.weight === null || server?.weight === undefined
      ? ""
      : String(server.weight),
  );
  const [backup, setBackup] = useState(server?.backup ?? false);
  const [ssl, setSsl] = useState(server?.ssl ?? false);
  const [verify, setVerify] = useState<"none" | "required" | "">(
    server?.verify ?? "",
  );
  const [sni, setSni] = useState(server?.sni ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!name.trim()) {
      setError(t("haproxy.serverNameRequired"));
      return;
    }
    if (!address.trim()) {
      setError(t("haproxy.serverAddressRequired"));
      return;
    }
    const portNumber = Number(port);
    if (
      !port.trim() ||
      !Number.isInteger(portNumber) ||
      portNumber < 1 ||
      portNumber > 65535
    ) {
      setError(t("haproxy.bindPortInvalid"));
      return;
    }
    if (weight.trim() && !Number.isFinite(Number(weight))) {
      setError(t("haproxy.serverWeightInvalid"));
      return;
    }
    if (ssl && sni.trim() && /\s/.test(sni.trim())) {
      setError(t("haproxy.serverSniInvalid"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const input: HaproxyServerInput = {
        name: name.trim(),
        address: address.trim(),
        port: portNumber,
        checkEnabled,
        weight: weight.trim() ? Number(weight) : null,
        backup,
        ssl,
        verify: ssl ? verify : "",
        sni: ssl ? sni.trim() : "",
      };
      const write = server
        ? (allowDivergence: boolean) =>
            updateHaproxyServer(
              instanceId,
              backend,
              server.name,
              input,
              csrf,
              configurationVersion,
              allowDivergence,
            )
        : (allowDivergence: boolean) =>
            createHaproxyServer(
              instanceId,
              backend,
              input,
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
        setError(t("haproxy.configurationDrift"));
        refreshAfterDrift();
      } else {
        setError(
          cause instanceof Error
            ? cause.message
            : t("haproxy.serverSaveFailed"),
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
        aria-label={t(server ? "haproxy.editServer" : "haproxy.addServer")}
        className="flex max-h-[calc(100vh-2rem)] w-full max-w-lg flex-col overflow-hidden rounded-lg bg-white shadow-xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              {t(server ? "haproxy.editServer" : "haproxy.addServer")}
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
            {t("haproxy.serverName")}
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={fieldClass}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-slate-500">
            {t("haproxy.address")}
            <input
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              className={fieldClass}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-slate-500">
            {t("haproxy.bindPort")}
            <input
              type="number"
              value={port}
              onChange={(event) => setPort(event.target.value)}
              className={fieldClass}
            />
          </label>
          <label className="flex items-center gap-1 text-xs text-slate-500">
            <input
              type="checkbox"
              checked={checkEnabled}
              onChange={(event) => setCheckEnabled(event.target.checked)}
            />
            {t("haproxy.serverCheck")}
          </label>
          <label className="flex flex-col gap-1 text-xs text-slate-500">
            {t("haproxy.serverWeight")}
            <input
              type="number"
              value={weight}
              onChange={(event) => setWeight(event.target.value)}
              className={fieldClass}
            />
          </label>
          <label className="flex items-center gap-1 text-xs text-slate-500">
            <input
              type="checkbox"
              checked={backup}
              onChange={(event) => setBackup(event.target.checked)}
            />
            {t("haproxy.serverBackup")}
          </label>

          <details className="rounded border border-slate-200 px-3 py-2">
            <summary className="cursor-pointer text-xs font-medium text-slate-600">
              {t("haproxy.advanced")}
            </summary>
            <div className="mt-3 space-y-3">
              <label className="flex items-center gap-1 text-xs text-slate-500">
                <input
                  type="checkbox"
                  checked={ssl}
                  onChange={(event) => setSsl(event.target.checked)}
                />
                {t("haproxy.serverSsl")}
              </label>
              <label className="flex flex-col gap-1 text-xs text-slate-500">
                {t("haproxy.serverVerify")}
                <select
                  value={verify}
                  disabled={!ssl}
                  onChange={(event) =>
                    setVerify(event.target.value as "none" | "required" | "")
                  }
                  className={fieldClass}
                >
                  <option value="">{t("haproxy.serverVerifyDefault")}</option>
                  <option value="none">{t("haproxy.serverVerifyNone")}</option>
                  <option value="required">
                    {t("haproxy.serverVerifyRequired")}
                  </option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs text-slate-500">
                {t("haproxy.serverSni")}
                <input
                  value={sni}
                  disabled={!ssl}
                  onChange={(event) => setSni(event.target.value)}
                  className={fieldClass}
                />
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
