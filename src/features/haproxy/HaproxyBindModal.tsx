import { useState } from "react";
import {
  confirmClusterDivergence,
  createHaproxyBind,
  type HaproxyCertificate,
  updateHaproxyBind,
} from "../../lib/haproxy";
import { useI18n } from "../../lib/i18n";

export interface HaproxyBindValue {
  name: string;
  address: string | null;
  port: number;
  ssl: boolean;
  sslCertificate: string | null;
  alpn: string | null;
}

export function HaproxyBindModal({
  instanceId,
  frontend,
  bind,
  certificates,
  csrf,
  configurationVersion,
  onClose,
  onApplied,
}: {
  instanceId: number;
  frontend: string;
  bind?: HaproxyBindValue;
  certificates: HaproxyCertificate[];
  csrf: string;
  configurationVersion: number | null;
  onClose: () => void;
  onApplied: () => void;
}) {
  const { t } = useI18n();
  const [address, setAddress] = useState(bind?.address ?? "");
  const [port, setPort] = useState(String(bind?.port ?? 443));
  const [ssl, setSsl] = useState(bind?.ssl ?? false);
  const [sslCertificate, setSslCertificate] = useState(
    bind?.sslCertificate ?? "",
  );
  const [alpn, setAlpn] = useState(bind?.alpn ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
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
    if (ssl && !sslCertificate) {
      setError(t("haproxy.configSslCertificateRequired"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const input = {
        address: address.trim() || null,
        port: portNumber,
        ssl,
        sslCertificate: ssl ? sslCertificate || null : null,
        alpn: ssl ? alpn || null : null,
      };
      const write = bind
        ? (allowDivergence: boolean) =>
            updateHaproxyBind(
              instanceId,
              frontend,
              bind.name,
              input,
              csrf,
              configurationVersion,
              allowDivergence,
            )
        : (allowDivergence: boolean) =>
            createHaproxyBind(
              instanceId,
              frontend,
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
        aria-label={t(bind ? "haproxy.editBind" : "haproxy.addBind")}
        className="flex max-h-[calc(100vh-2rem)] w-full max-w-lg flex-col overflow-hidden rounded-lg bg-white shadow-xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              {t(bind ? "haproxy.editBind" : "haproxy.addBind")}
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
            {t("haproxy.bindAddress")}
            <input
              value={address}
              placeholder="*"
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
              checked={ssl}
              onChange={(event) => {
                const checked = event.target.checked;
                setSsl(checked);
                if (checked) {
                  if (certificates.length > 0 && !sslCertificate)
                    setSslCertificate(certificates[0].path);
                  if (!alpn) setAlpn("h2,http/1.1");
                }
              }}
            />
            {t("haproxy.bindSsl")}
          </label>
          {ssl &&
            (certificates.length === 0 ? (
              <p className="text-[11px] text-amber-600">
                {t("haproxy.configNoCertificates")}
              </p>
            ) : (
              <>
                <label className="flex flex-col gap-1 text-xs text-slate-500">
                  {t("haproxy.bindCertificate")}
                  <select
                    value={sslCertificate}
                    onChange={(event) => setSslCertificate(event.target.value)}
                    className={fieldClass}
                  >
                    {certificates.map((certificate) => (
                      <option key={certificate.path} value={certificate.path}>
                        {certificate.storageName}
                        {certificate.domains ? ` · ${certificate.domains}` : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs text-slate-500">
                  {t("haproxy.bindAlpn")}
                  <input
                    value={alpn}
                    list="haproxy-bind-alpn-options"
                    onChange={(event) => setAlpn(event.target.value)}
                    className={fieldClass}
                  />
                  <datalist id="haproxy-bind-alpn-options">
                    <option value="h2,http/1.1" />
                    <option value="http/1.1" />
                  </datalist>
                </label>
              </>
            ))}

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
              {busy ? t("haproxy.configApplying") : t("haproxy.bindSave")}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
