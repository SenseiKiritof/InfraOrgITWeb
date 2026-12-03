import { useQuery } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import {
  type CertificateDeploymentInput,
  type CertificateDetail,
  type CertificateInspection,
  createCertificateDeployment,
  deployCertificate,
  importCertificate,
  inspectCertificate,
} from "../../lib/certificates";
import { formatDateTime } from "../../lib/format";
import { getHaproxyInstances } from "../../lib/haproxy";
import { type TranslationKey, useI18n } from "../../lib/i18n";
import { paged, type Server } from "../../lib/inventory";
import { CertificateDeployPreview } from "./CertificateDeployPreview";

type Kind = "None" | "HaproxyStorage" | "HaproxyPath" | "NginxPath";

type KeyStatus = "missing" | "mismatch" | "valid";

const sanitizeName = (name: string) => {
  const safe = name
    .replace(/[^A-Za-z0-9._-]/g, "")
    .replace(/^[.-]+|[.-]+$/g, "");
  return safe === "" ? "certificate" : safe;
};

const keyStatusOf = (inspection: CertificateInspection): KeyStatus => {
  if (!inspection.hasPrivateKey) return "missing";
  if (inspection.privateKeyError || !inspection.privateKeyMatches)
    return "mismatch";
  return "valid";
};

export function CertificateImportWizard({
  csrf,
  onClose,
  onChanged,
  onDone,
}: {
  csrf: string;
  onClose: () => void;
  onChanged: () => Promise<void>;
  onDone: (message: TranslationKey) => Promise<void>;
}) {
  const { t, language } = useI18n();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [file, setFile] = useState<File | null>(null);
  const [keyFile, setKeyFile] = useState<File | null>(null);
  const [inspection, setInspection] = useState<CertificateInspection | null>(
    null,
  );
  const [analyzing, setAnalyzing] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [values, setValues] = useState({
    name: "",
    host: "",
    port: "443",
    environment: "",
    owner: "",
    notes: "",
    autoRenew: false,
    renewalDays: "",
  });

  const [kind, setKind] = useState<Kind>("None");
  const [instanceId, setInstanceId] = useState("");
  const [serverId, setServerId] = useState("");
  const [storageName, setStorageName] = useState("");
  const [path, setPath] = useState("");
  const [configPath, setConfigPath] = useState("");
  const [keyPath, setKeyPath] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importedDetail, setImportedDetail] =
    useState<CertificateDetail | null>(null);
  const [deploymentId, setDeploymentId] = useState<number | null>(null);
  const [deployFailed, setDeployFailed] = useState(false);

  const instances = useQuery({
    queryKey: ["haproxy", "instances", "wizard"],
    queryFn: () => getHaproxyInstances(),
    enabled: kind === "HaproxyStorage" || kind === "HaproxyPath",
  });
  const servers = useQuery({
    queryKey: ["servers", "certificate-wizard"],
    queryFn: () => paged<Server>("/api/servers"),
    enabled: kind === "NginxPath",
  });

  const update = (key: keyof typeof values, value: string | boolean) =>
    setValues((current) => ({ ...current, [key]: value }));

  const keyStatus = inspection ? keyStatusOf(inspection) : null;

  const resetInspection = () => {
    setInspection(null);
    setInspectError(null);
  };

  const analyze = async () => {
    if (!file) return;
    setAnalyzing(true);
    setInspectError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      if (keyFile) form.append("privateKey", keyFile, keyFile.name);
      const result = await inspectCertificate(form, csrf);
      setInspection(result);
      setValues((current) => ({
        ...current,
        name: current.name.trim() === "" ? result.suggestedName : current.name,
        host:
          current.host.trim() === ""
            ? (result.suggestedHost ?? current.host)
            : current.host,
      }));
    } catch (cause) {
      setInspection(null);
      setInspectError(
        cause instanceof Error
          ? cause.message
          : t("certificates.wizard.inspectError"),
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const selectKind = (next: Kind) => {
    setKind(next);
    const safeName = sanitizeName(values.name);
    if (next === "HaproxyStorage" && storageName.trim() === "")
      setStorageName(safeName);
    if (next === "HaproxyPath" && path.trim() === "")
      setPath(`/etc/haproxy/certs/${safeName}.pem`);
    if (next === "NginxPath") {
      if (path.trim() === "") setPath(`/etc/nginx/ssl/${safeName}.crt`);
      if (keyPath.trim() === "") setKeyPath(`/etc/nginx/ssl/${safeName}.key`);
    }
  };

  const selectedInstance = (instances.data ?? []).find(
    (value) => String(value.id) === instanceId,
  );
  const selectedServer = (servers.data?.items ?? []).find(
    (value) => String(value.id) === serverId,
  );

  const buildInput = (): CertificateDeploymentInput | null => {
    if (kind === "None") return null;
    const safeName = sanitizeName(values.name);
    if (kind === "HaproxyStorage") {
      if (!selectedInstance) return null;
      return {
        kind,
        haproxyInstanceId: selectedInstance.id,
        storageName: storageName.trim() || safeName,
      };
    }
    if (kind === "HaproxyPath") {
      if (!selectedInstance || path.trim() === "") return null;
      return {
        kind,
        haproxyInstanceId: selectedInstance.id,
        path: path.trim(),
        configPath: configPath.trim() || null,
      };
    }
    if (!selectedServer || path.trim() === "" || keyPath.trim() === "")
      return null;
    return {
      kind,
      serverId: selectedServer.id,
      path: path.trim(),
      keyPath: keyPath.trim(),
    };
  };

  const previewInput = buildInput();
  const destinationName =
    kind === "NginxPath"
      ? (selectedServer?.name ?? "")
      : (selectedInstance?.name ?? "");
  const destinationLocked = importedDetail !== null;

  const needsValidKey = kind !== "None" && keyStatus !== "valid";
  const destinationIncomplete = kind !== "None" && previewInput === null;
  const canContinueFiles = inspection !== null && keyStatus !== "mismatch";
  const canContinueDetails = values.name.trim() !== "";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (step !== 3) return;
    if (!file) return;
    setError(null);
    setDeployFailed(false);
    setBusy(true);
    try {
      let detail = importedDetail;
      if (!detail) {
        const form = new FormData();
        form.append("file", file);
        if (keyFile) form.append("privateKey", keyFile, keyFile.name);
        form.append("name", values.name);
        form.append("host", values.host);
        form.append("port", values.port);
        form.append("environment", values.environment);
        form.append("owner", values.owner);
        form.append("notes", values.notes);
        form.append("autoRenew", values.autoRenew ? "true" : "false");
        if (values.renewalDays) form.append("renewalDays", values.renewalDays);
        detail = await importCertificate(form, csrf);
        setImportedDetail(detail);
        await onChanged();
      }

      if (kind === "None") {
        await onDone("certificates.importSuccess");
        return;
      }

      const input = buildInput();
      if (!input) {
        setError(t("certificates.wizard.destinationIncomplete"));
        return;
      }
      try {
        let currentDeploymentId = deploymentId;
        if (currentDeploymentId === null) {
          const deployment = await createCertificateDeployment(
            detail.id,
            input,
            csrf,
          );
          currentDeploymentId = deployment.id;
          setDeploymentId(currentDeploymentId);
        }
        await deployCertificate(detail.id, currentDeploymentId, csrf);
        await onDone("certificates.wizard.deploySuccess");
      } catch {
        setDeployFailed(true);
      }
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : t("certificates.importError"),
      );
    } finally {
      setBusy(false);
    }
  };

  const field = "w-full rounded border border-slate-300 px-2 py-1 text-sm";
  const stepLabels: Record<1 | 2 | 3, TranslationKey> = {
    1: "certificates.wizard.stepFiles",
    2: "certificates.wizard.stepDetails",
    3: "certificates.wizard.stepDestination",
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4">
      <form
        role="dialog"
        aria-modal="true"
        aria-label={t("certificates.wizard.title")}
        onSubmit={(event) => void submit(event)}
        className="flex max-h-[calc(100vh-2rem)] w-full max-w-3xl flex-col overflow-hidden rounded-lg bg-white shadow-xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold">
              {t("certificates.wizard.title")}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {t(stepLabels[step])} ·{" "}
              {t("certificates.wizard.step", { current: step, total: 3 })}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-md border border-slate-300 px-3 py-1 text-sm disabled:opacity-40"
          >
            {t("certificates.cancel")}
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4 text-sm">
          {step === 1 && (
            <>
              <div className="block">
                <label className="block">
                  <span className="text-xs text-slate-500">
                    {t("certificates.pem")}
                  </span>
                  <input
                    type="file"
                    accept=".pem,.crt,.cer"
                    aria-describedby="cert-wizard-pem-hint"
                    onChange={(event) => {
                      setFile(event.target.files?.[0] ?? null);
                      resetInspection();
                    }}
                    className="mt-0.5 block w-full text-sm"
                  />
                </label>
                <span
                  id="cert-wizard-pem-hint"
                  className="mt-0.5 block text-xs text-slate-400"
                >
                  <span className="block">
                    {t("certificates.importPemHint")}
                  </span>
                  <span className="block">
                    {t("certificates.wizard.fileStepHint")}
                  </span>
                </span>
              </div>
              <div className="block">
                <label className="block">
                  <span className="text-xs text-slate-500">
                    {t("certificates.privateKey")}
                  </span>
                  <input
                    type="file"
                    accept=".pem,.key"
                    aria-describedby="cert-wizard-key-hint"
                    onChange={(event) => {
                      setKeyFile(event.target.files?.[0] ?? null);
                      resetInspection();
                    }}
                    className="mt-0.5 block w-full text-sm"
                  />
                </label>
                <span
                  id="cert-wizard-key-hint"
                  className="mt-0.5 block text-xs text-slate-400"
                >
                  {t("certificates.importKeyHint")}
                </span>
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => void analyze()}
                  disabled={!file || analyzing}
                  className="rounded-md border border-slate-300 px-3 py-1 text-sm disabled:opacity-40"
                >
                  {analyzing
                    ? t("certificates.wizard.analyzing")
                    : t("certificates.wizard.analyze")}
                </button>
              </div>

              {inspectError && (
                <p role="alert" className="text-red-700">
                  {inspectError}
                </p>
              )}

              {inspection && (
                <section className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <h3 className="mb-2 text-xs font-medium text-slate-600">
                    {t("certificates.wizard.verified")}
                  </h3>
                  <dl className="space-y-1">
                    <Row
                      label={t("certificates.subject")}
                      value={inspection.subject}
                    />
                    <Row
                      label={t("certificates.table.issuer")}
                      value={inspection.issuer}
                    />
                    <Row
                      label={t("certificates.sans")}
                      value={inspection.subjectAlternativeNames}
                    />
                    <Row
                      label={t("certificates.notBefore")}
                      value={formatDateTime(inspection.notBefore, language)}
                    />
                    <Row
                      label={t("certificates.notAfter")}
                      value={formatDateTime(inspection.notAfter, language)}
                    />
                    <Row
                      label={t("certificates.thumbprint")}
                      value={inspection.thumbprint}
                      mono
                    />
                    <Row
                      label={t("certificates.keyAlgorithm")}
                      value={inspection.keyAlgorithm}
                    />
                  </dl>
                  {keyStatus === "missing" && (
                    <p className="mt-2 rounded bg-amber-50 px-2 py-1 text-amber-900">
                      {t("certificates.wizard.keyMissing")}
                    </p>
                  )}
                  {keyStatus === "mismatch" && (
                    <p
                      role="alert"
                      className="mt-2 rounded bg-red-50 px-2 py-1 text-red-700"
                    >
                      {inspection.privateKeyError ??
                        t("certificates.wizard.keyMismatch")}
                    </p>
                  )}
                  {keyStatus === "valid" && (
                    <p className="mt-2 text-emerald-900">
                      {t("certificates.wizard.keyValid")}
                    </p>
                  )}
                </section>
              )}
            </>
          )}

          {step === 2 && (
            <>
              <label className="block">
                <span className="text-xs text-slate-500">
                  {t("certificates.name")}
                </span>
                <input
                  required
                  value={values.name}
                  onChange={(event) => update("name", event.target.value)}
                  className={field}
                />
              </label>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="block">
                  <label className="block">
                    <span className="text-xs text-slate-500">
                      {t("certificates.host")}
                    </span>
                    <input
                      value={values.host}
                      onChange={(event) => update("host", event.target.value)}
                      className={field}
                    />
                  </label>
                  {inspection?.suggestedHost === values.host &&
                    values.host !== "" && (
                      <span className="mt-0.5 block text-xs text-slate-400">
                        {t("certificates.wizard.autoFilled")}
                      </span>
                    )}
                </div>
                <label className="block">
                  <span className="text-xs text-slate-500">
                    {t("certificates.port")}
                  </span>
                  <input
                    type="number"
                    value={values.port}
                    onChange={(event) => update("port", event.target.value)}
                    className={field}
                  />
                </label>
                <label className="block">
                  <span className="text-xs text-slate-500">
                    {t("certificates.environment")}
                  </span>
                  <input
                    value={values.environment}
                    onChange={(event) =>
                      update("environment", event.target.value)
                    }
                    className={field}
                  />
                </label>
                <label className="block">
                  <span className="text-xs text-slate-500">
                    {t("certificates.owner")}
                  </span>
                  <input
                    value={values.owner}
                    onChange={(event) => update("owner", event.target.value)}
                    className={field}
                  />
                </label>
              </div>
              <label className="block">
                <span className="text-xs text-slate-500">
                  {t("certificates.notes")}
                </span>
                <textarea
                  value={values.notes}
                  onChange={(event) => update("notes", event.target.value)}
                  rows={2}
                  className={field}
                />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={values.autoRenew}
                  onChange={(event) =>
                    update("autoRenew", event.target.checked)
                  }
                />
                {t("certificates.autoRenew")}
              </label>
              <details className="rounded border border-slate-200 p-2">
                <summary className="cursor-pointer text-xs font-medium text-slate-600">
                  {t("certificates.wizard.advanced")}
                </summary>
                <label className="mt-2 flex items-center gap-2 text-sm">
                  {t("certificates.renewalDays")}
                  <input
                    type="number"
                    min={1}
                    value={values.renewalDays}
                    onChange={(event) =>
                      update("renewalDays", event.target.value)
                    }
                    className="w-20 rounded border border-slate-300 px-2 py-1 text-sm"
                  />
                </label>
              </details>
            </>
          )}

          {step === 3 && (
            <>
              <label className="block">
                <span className="text-xs text-slate-500">
                  {t("certificates.wizard.destinationTitle")}
                </span>
                <select
                  value={kind}
                  onChange={(event) => selectKind(event.target.value as Kind)}
                  disabled={destinationLocked}
                  className={field}
                >
                  <option value="None">
                    {t("certificates.wizard.importOnly")}
                  </option>
                  <option value="HaproxyStorage">
                    {t("certificates.kind.haproxyStorage")}
                  </option>
                  <option value="HaproxyPath">
                    {t("certificates.kind.haproxyPath")}
                  </option>
                  <option value="NginxPath">
                    {t("certificates.kind.nginxPath")}
                  </option>
                </select>
              </label>

              {kind === "NginxPath" ? (
                <label className="block">
                  <span className="text-xs text-slate-500">
                    {t("certificates.server")}
                  </span>
                  <select
                    value={serverId}
                    onChange={(event) => setServerId(event.target.value)}
                    disabled={destinationLocked}
                    className={field}
                  >
                    <option value="">{t("certificates.na")}</option>
                    {(servers.data?.items ?? []).map((server) => (
                      <option key={server.id} value={String(server.id)}>
                        {server.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : kind !== "None" ? (
                <label className="block">
                  <span className="text-xs text-slate-500">
                    {t("certificates.haproxyInstance")}
                  </span>
                  <select
                    value={instanceId}
                    onChange={(event) => setInstanceId(event.target.value)}
                    disabled={destinationLocked}
                    className={field}
                  >
                    <option value="">{t("certificates.na")}</option>
                    {(instances.data ?? []).map((instance) => (
                      <option key={instance.id} value={String(instance.id)}>
                        {instance.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}

              {kind === "HaproxyStorage" && (
                <label className="block">
                  <span className="text-xs text-slate-500">
                    {t("certificates.storageName")}
                  </span>
                  <input
                    value={storageName}
                    onChange={(event) => setStorageName(event.target.value)}
                    disabled={destinationLocked}
                    className={field}
                  />
                </label>
              )}

              {(kind === "HaproxyPath" || kind === "NginxPath") && (
                <label className="block">
                  <span className="text-xs text-slate-500">
                    {kind === "HaproxyPath"
                      ? t("certificates.pathLabelHaproxy")
                      : t("certificates.pathLabelNginx")}
                  </span>
                  <input
                    value={path}
                    onChange={(event) => setPath(event.target.value)}
                    disabled={destinationLocked}
                    className={field}
                  />
                </label>
              )}

              {kind === "NginxPath" && (
                <label className="block">
                  <span className="text-xs text-slate-500">
                    {t("certificates.keyPath")}
                  </span>
                  <input
                    value={keyPath}
                    onChange={(event) => setKeyPath(event.target.value)}
                    disabled={destinationLocked}
                    className={field}
                  />
                </label>
              )}

              {kind === "HaproxyPath" && (
                <details className="rounded border border-slate-200 p-2">
                  <summary className="cursor-pointer text-xs font-medium text-slate-600">
                    {t("certificates.wizard.advanced")}
                  </summary>
                  <label className="mt-2 block">
                    <span className="text-xs text-slate-500">
                      {t("certificates.configPath")}
                    </span>
                    <input
                      value={configPath}
                      onChange={(event) => setConfigPath(event.target.value)}
                      disabled={destinationLocked}
                      className={field}
                    />
                  </label>
                </details>
              )}

              {kind !== "None" && needsValidKey && (
                <div className="space-y-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  <p>{t("certificates.wizard.keyRequired")}</p>
                  <button
                    type="button"
                    onClick={() => selectKind("None")}
                    disabled={destinationLocked}
                    className="rounded-md border border-slate-300 bg-white px-3 py-1 text-sm disabled:opacity-40"
                  >
                    {t("certificates.wizard.importOnly")}
                  </button>
                </div>
              )}

              {destinationIncomplete && (
                <p className="text-xs text-amber-900">
                  {t("certificates.wizard.destinationIncomplete")}
                </p>
              )}

              {previewInput && kind !== "None" && (
                <CertificateDeployPreview
                  input={previewInput}
                  kind={kind}
                  destinationName={destinationName}
                  detectedConfigPath={
                    selectedInstance?.detectedConfigPath ?? null
                  }
                />
              )}

              <section className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <h3 className="mb-1 text-xs font-medium text-slate-600">
                  {t("certificates.wizard.summary")}
                </h3>
                <p className="text-slate-700">
                  {kind === "None"
                    ? t("certificates.wizard.importOnlyHint")
                    : `${t(
                        kind === "HaproxyStorage"
                          ? "certificates.kind.haproxyStorage"
                          : kind === "HaproxyPath"
                            ? "certificates.kind.haproxyPath"
                            : "certificates.kind.nginxPath",
                      )} · ${destinationName}`}
                </p>
              </section>

              {deployFailed && (
                <p role="alert" className="text-red-700">
                  {t("certificates.wizard.deployFailed")}
                </p>
              )}
            </>
          )}

          {error && (
            <p role="alert" className="text-red-700">
              {error}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-200 px-5 py-3">
          <button
            type="button"
            onClick={() => setStep((current) => (current === 3 ? 2 : 1))}
            disabled={step === 1 || importedDetail !== null}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-40"
          >
            {t("certificates.wizard.back")}
          </button>
          <div className="flex items-center gap-2">
            {step === 1 && (
              <button
                type="button"
                onClick={() => setStep(2)}
                disabled={!canContinueFiles}
                className="rounded-md border border-transparent bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40"
              >
                {t("certificates.wizard.continue")}
              </button>
            )}
            {step === 2 && (
              <button
                type="button"
                onClick={() => setStep(3)}
                disabled={!canContinueDetails}
                className="rounded-md border border-transparent bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40"
              >
                {t("certificates.wizard.continue")}
              </button>
            )}
            {step === 3 && (
              <button
                type="submit"
                disabled={busy || needsValidKey || destinationIncomplete}
                className="rounded-md border border-transparent bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40"
              >
                {deployFailed
                  ? t("certificates.wizard.retryDeploy")
                  : kind === "None"
                    ? t("certificates.wizard.import")
                    : t("certificates.wizard.importAndDeploy")}
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}

function Row({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex gap-2">
      <dt className="w-32 shrink-0 text-slate-500">{label}</dt>
      <dd className={`min-w-0 break-all ${mono ? "font-mono" : ""}`}>
        {value}
      </dd>
    </div>
  );
}
