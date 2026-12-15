import {
  ArrowPathIcon,
  ArrowUpTrayIcon,
  PlusIcon,
  ShieldCheckIcon,
} from "@heroicons/react/24/outline";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type FormEvent,
  type ReactNode,
  type RefObject,
  useRef,
  useState,
} from "react";
import { useAuth } from "../../app/AuthProvider";
import { PageHeaderSlot } from "../../components/PageHeaderSlot";
import {
  type AcmeChallenge,
  type AcmeOrder,
  type AcmeOrderInput,
  adoptCertificate,
  type CertificateAdoptInput,
  type CertificateDeployment,
  type CertificateDeploymentInput,
  type CertificateDetail,
  type CertificateGenerateInput,
  type CertificateTarget,
  cancelAcmeOrder,
  createAcmeOrder,
  createCertificateDeployment,
  deleteCertificate,
  deleteCertificateDeployment,
  deployCertificate,
  downloadCertificatePem,
  exportCertificateKey,
  generateCertificate,
  getAcmeOrders,
  getCertificate,
  getCertificateOverview,
  listCertificates,
  refreshCertificates,
  updateCertificateMetadata,
  validateAcmeOrder,
} from "../../lib/certificates";
import { formatDateTime } from "../../lib/format";
import { getHaproxyInstances } from "../../lib/haproxy";
import { localeFor, type TranslationKey, useI18n } from "../../lib/i18n";
import { paged, type Server } from "../../lib/inventory";
import { useIsSystemAdmin } from "../../lib/useServerAccess";
import { CertificateDeployPreview } from "./CertificateDeployPreview";
import { CertificateImportWizard } from "./CertificateImportWizard";

const statusLabels: Record<string, TranslationKey> = {
  Ok: "certificates.status.ok",
  Expiring: "certificates.status.expiring",
  Expired: "certificates.status.expired",
  Untrusted: "certificates.status.untrusted",
  HostnameMismatch: "certificates.status.hostnameMismatch",
  Unreachable: "certificates.status.unreachable",
  NoCertificate: "certificates.status.noCertificate",
  Unknown: "certificates.status.unknown",
};

const statusColors: Record<string, string> = {
  Ok: "bg-emerald-100 text-emerald-950",
  Valid: "bg-emerald-100 text-emerald-950",
  Expiring: "bg-amber-100 text-amber-950",
  Expired: "bg-red-100 text-red-950",
  Untrusted: "bg-red-100 text-red-950",
  HostnameMismatch: "bg-amber-100 text-amber-950",
  Unreachable: "bg-slate-100 text-slate-700",
  NoCertificate: "bg-slate-100 text-slate-700",
  Unknown: "bg-slate-100 text-slate-700",
};

const certificateStatusLabels: Record<string, TranslationKey> = {
  Valid: "certificates.certificateStatus.valid",
  Expiring: "certificates.status.expiring",
  Expired: "certificates.status.expired",
  Unknown: "certificates.status.unknown",
};

const matchLabels: Record<string, TranslationKey> = {
  Managed: "certificates.match.managed",
  Unmanaged: "certificates.match.unmanaged",
  Mismatch: "certificates.match.mismatch",
  Unknown: "certificates.match.unknown",
};

const matchColors: Record<string, string> = {
  Managed: "bg-emerald-100 text-emerald-950",
  Unmanaged: "bg-slate-100 text-slate-700",
  Mismatch: "bg-amber-100 text-amber-950",
  Unknown: "bg-slate-100 text-slate-700",
};

const acmeStatusLabels: Record<string, TranslationKey> = {
  Pending: "certificates.acmeStatus.pending",
  Completed: "certificates.acmeStatus.completed",
  Error: "certificates.acmeStatus.error",
  Cancelled: "certificates.acmeStatus.cancelled",
};

const acmeStatusColors: Record<string, string> = {
  Pending: "bg-amber-100 text-amber-950",
  Completed: "bg-emerald-100 text-emerald-950",
  Error: "bg-red-100 text-red-950",
  Cancelled: "bg-slate-100 text-slate-700",
};

const deploymentStatusLabels: Record<string, TranslationKey> = {
  Pending: "certificates.deploymentStatus.pending",
  Ok: "certificates.deploymentStatus.ok",
  Verified: "certificates.deploymentStatus.verified",
  Uploaded: "certificates.deploymentStatus.uploaded",
  Mismatch: "certificates.deploymentStatus.mismatch",
  Error: "certificates.deploymentStatus.error",
};

const deploymentStatusColors: Record<string, string> = {
  Pending: "bg-slate-100 text-slate-950",
  Ok: "bg-emerald-100 text-emerald-950",
  Verified: "bg-emerald-100 text-emerald-950",
  Uploaded: "bg-sky-100 text-sky-950",
  Mismatch: "bg-amber-100 text-amber-950",
  Error: "bg-red-100 text-red-950",
};

const deploymentKindLabels: Record<string, TranslationKey> = {
  HaproxyStorage: "certificates.kind.haproxyStorage",
  HaproxyPath: "certificates.kind.haproxyPath",
  NginxPath: "certificates.kind.nginxPath",
};

const sourceLabels: Record<string, TranslationKey> = {
  ProxyRoute: "certificates.source.proxyRoute",
  ApplicationEnvironment: "certificates.source.applicationEnvironment",
  HaproxyRoute: "certificates.source.haproxyRoute",
  Manual: "certificates.source.manual",
  Discovered: "certificates.source.discovered",
  Imported: "certificates.source.imported",
  Acme: "certificates.source.acme",
  Generated: "certificates.source.generated",
};

export function CertificatesPage() {
  const { t, language } = useI18n();
  const { session } = useAuth();
  const csrf = session?.csrfToken ?? "";
  const queryClient = useQueryClient();
  const isAdmin = useIsSystemAdmin();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");
  const [matchFilter, setMatchFilter] = useState("");
  const [refreshPolling, setRefreshPolling] = useState(false);
  const [managedSearch, setManagedSearch] = useState("");
  const [managedStatus, setManagedStatus] = useState("");
  const [managedSource, setManagedSource] = useState("");
  const [detailId, setDetailId] = useState<number | null>(null);
  const [adoptTarget, setAdoptTarget] = useState<CertificateTarget | null>(
    null,
  );
  const [importOpen, setImportOpen] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [acmeOpen, setAcmeOpen] = useState(false);
  const acmeSectionRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const overview = useQuery({
    queryKey: ["certificates", "overview"],
    queryFn: getCertificateOverview,
    refetchInterval: refreshPolling ? 2_000 : 30_000,
  });
  const catalog = useQuery({
    queryKey: ["certificates", "catalog"],
    queryFn: listCertificates,
    refetchInterval: refreshPolling ? 2_000 : 30_000,
  });

  const data = overview.data;
  const term = search.trim().toLowerCase();
  const rows = (data?.targets ?? []).filter((target) => {
    const matchesText =
      term.length === 0 ||
      [target.host, target.environment ?? "", target.issuer ?? ""].some(
        (value) => value.toLowerCase().includes(term),
      );
    return (
      matchesText &&
      (statusFilter === "" || target.checkStatus === statusFilter) &&
      (sourceFilter === "" || target.source === sourceFilter) &&
      (matchFilter === "" || target.matchStatus === matchFilter)
    );
  });
  const managedTerm = managedSearch.trim().toLowerCase();
  const managedRows = (catalog.data ?? []).filter((certificate) => {
    const matchesText =
      managedTerm.length === 0 ||
      [
        certificate.name,
        certificate.subject,
        certificate.issuer,
        certificate.subjectAlternativeNames,
        certificate.owner ?? "",
      ].some((value) => value.toLowerCase().includes(managedTerm));
    return (
      matchesText &&
      (managedStatus === "" || certificate.status === managedStatus) &&
      (managedSource === "" || certificate.source === managedSource)
    );
  });

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await action();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : t("certificates.error"),
      );
    } finally {
      setBusy(false);
    }
  };

  const refresh = () =>
    run(async () => {
      await refreshCertificates(csrf);
      setMessage(t("certificates.refreshStarted"));
      setRefreshPolling(true);
      window.setTimeout(() => setRefreshPolling(false), 20_000);
      await queryClient.invalidateQueries({ queryKey: ["certificates"] });
    });

  const toggleStatus = (status: string) => {
    setStatusFilter((current) => (current === status ? "" : status));
    setMatchFilter("");
  };

  const toggleMatch = (match: string) => {
    setMatchFilter((current) => (current === match ? "" : match));
    setStatusFilter("");
  };

  const adopt = (target: CertificateTarget) => setAdoptTarget(target);

  const submitAdopt = async (
    target: CertificateTarget,
    input: CertificateAdoptInput,
  ) => {
    await adoptCertificate(target.id, input, csrf);
    await queryClient.invalidateQueries({ queryKey: ["certificates"] });
    setAdoptTarget(null);
    setMessage(t("certificates.adoptSuccess", { host: target.host }));
  };

  const removeCertificate = (id: number, name: string) => {
    if (!window.confirm(t("certificates.deleteConfirm", { name }))) return;
    void run(async () => {
      await deleteCertificate(id, csrf);
      if (detailId === id) setDetailId(null);
      await queryClient.invalidateQueries({ queryKey: ["certificates"] });
      setMessage(t("certificates.deleteSuccess", { name }));
    });
  };

  const download = (target: CertificateTarget) => {
    const id = target.certificateId ?? target.servedCertificateId;
    if (id === null) return;
    setError(null);
    setMessage(null);
    downloadCertificatePem(id, target.host).catch(() =>
      setError(t("certificates.downloadError")),
    );
  };

  return (
    <section className="space-y-4">
      <PageHeaderSlot
        title={t("certificates.title")}
        description={t("certificates.description")}
        actions={
          isAdmin ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void refresh()}
                disabled={busy}
                aria-label={t("certificates.refresh")}
                title={t("certificates.refresh")}
                className="flex items-center gap-1.5 rounded-md border border-slate-300 px-2 py-1.5 text-sm disabled:opacity-40 sm:px-3"
              >
                <ArrowPathIcon
                  className={`h-4 w-4 ${busy ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">
                  {t("certificates.refresh")}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setGenerateOpen(true)}
                aria-label={t("certificates.generate")}
                title={t("certificates.generate")}
                className="flex items-center gap-1.5 rounded-md border border-slate-300 px-2 py-1.5 text-sm sm:px-3"
              >
                <PlusIcon className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">
                  {t("certificates.generate")}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                aria-label={t("certificates.import")}
                title={t("certificates.import")}
                className="flex items-center gap-1.5 rounded-md border border-slate-300 px-2 py-1.5 text-sm sm:px-3"
              >
                <ArrowUpTrayIcon className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">
                  {t("certificates.import")}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setAcmeOpen(true)}
                aria-label={t("certificates.acmeRequest")}
                title={t("certificates.acmeRequest")}
                className="flex items-center gap-1.5 rounded-md border border-slate-300 px-2 py-1.5 text-sm sm:px-3"
              >
                <ShieldCheckIcon className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">
                  {t("certificates.acmeRequest")}
                </span>
              </button>
            </div>
          ) : undefined
        }
      />

      {overview.isLoading && (
        <p className="text-sm text-slate-500">{t("certificates.loading")}</p>
      )}
      {overview.error && (
        <p
          role="alert"
          className="rounded bg-red-50 px-4 py-2 text-sm text-red-700"
        >
          {t("certificates.error")}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="rounded bg-red-50 px-4 py-2 text-sm text-red-700"
        >
          {error}
        </p>
      )}
      {message && (
        <p className="rounded bg-emerald-50 px-4 py-2 text-sm text-emerald-900">
          {message}
        </p>
      )}

      {data && (
        <>
          {data.totals.untrusted + data.totals.hostnameMismatch > 0 && (
            <p className="rounded border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">
              {t("certificates.bannerUntrusted", {
                untrusted: data.totals.untrusted,
                mismatch: data.totals.hostnameMismatch,
              })}
            </p>
          )}

          <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-4 xl:grid-cols-7">
            <Kpi
              label={t("certificates.kpi.targets")}
              value={String(data.totals.targets)}
              active={statusFilter === "" && matchFilter === ""}
              onClick={() => {
                setStatusFilter("");
                setMatchFilter("");
              }}
            />
            <Kpi
              label={t("certificates.kpi.ok")}
              value={String(data.totals.ok)}
              active={statusFilter === "Ok"}
              onClick={() => toggleStatus("Ok")}
            />
            <Kpi
              label={t("certificates.kpi.expiring")}
              value={String(data.totals.expiring)}
              active={statusFilter === "Expiring"}
              onClick={() => toggleStatus("Expiring")}
            />
            <Kpi
              label={t("certificates.kpi.expired")}
              value={String(data.totals.expired)}
              active={statusFilter === "Expired"}
              onClick={() => toggleStatus("Expired")}
            />
            <Kpi
              label={t("certificates.kpi.unreachable")}
              value={String(data.totals.unreachable)}
              active={statusFilter === "Unreachable"}
              onClick={() => toggleStatus("Unreachable")}
            />
            <Kpi
              label={t("certificates.kpi.unmanaged")}
              value={String(data.totals.unmanaged)}
              active={matchFilter === "Unmanaged"}
              onClick={() => toggleMatch("Unmanaged")}
            />
            <Kpi
              label={t("certificates.kpi.mismatch")}
              value={String(data.totals.mismatch)}
              active={matchFilter === "Mismatch"}
              onClick={() => toggleMatch("Mismatch")}
            />
          </div>

          <HowItWorks />

          {isAdmin && (
            <AcmeOrdersSection
              csrf={csrf}
              canManage={isAdmin}
              containerRef={acmeSectionRef}
              onOpenCertificate={setDetailId}
            />
          )}

          <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">
                {t("certificates.managed.title")}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={managedSearch}
                  onChange={(event) => setManagedSearch(event.target.value)}
                  placeholder={t("certificates.managed.search")}
                  aria-label={t("certificates.managed.search")}
                  className="min-w-48 flex-1 rounded border border-slate-300 px-2 py-1 text-sm"
                />
                <select
                  value={managedStatus}
                  onChange={(event) => setManagedStatus(event.target.value)}
                  aria-label={t("certificates.managed.filterStatus")}
                  className="rounded border border-slate-300 px-2 py-1 text-sm"
                >
                  <option value="">{t("certificates.filterAll")}</option>
                  {Object.keys(certificateStatusLabels).map((status) => (
                    <option key={status} value={status}>
                      {t(certificateStatusLabels[status])}
                    </option>
                  ))}
                </select>
                <select
                  value={managedSource}
                  onChange={(event) => setManagedSource(event.target.value)}
                  aria-label={t("certificates.managed.filterSource")}
                  className="rounded border border-slate-300 px-2 py-1 text-sm"
                >
                  <option value="">{t("certificates.filterAll")}</option>
                  {["Acme", "Generated", "Imported", "Discovered"].map(
                    (source) => (
                      <option key={source} value={source}>
                        {t(sourceLabels[source])}
                      </option>
                    ),
                  )}
                </select>
              </div>
            </div>
            {catalog.isLoading && (
              <p className="text-xs text-slate-500">
                {t("certificates.loading")}
              </p>
            )}
            {catalog.error && (
              <p role="alert" className="text-xs text-red-700">
                {t("certificates.error")}
              </p>
            )}
            {catalog.data && managedRows.length === 0 ? (
              <p className="text-xs text-slate-500">
                {t("certificates.managed.empty")}
              </p>
            ) : (
              catalog.data && (
                <div className="overflow-x-auto">
                  <table className="min-w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="px-2 py-1">{t("certificates.name")}</th>
                        <th className="px-2 py-1">
                          {t("certificates.table.status")}
                        </th>
                        <th className="px-2 py-1">
                          {t("certificates.table.source")}
                        </th>
                        <th className="px-2 py-1">
                          {t("certificates.table.expires")}
                        </th>
                        <th className="px-2 py-1">{t("certificates.owner")}</th>
                        <th className="px-2 py-1">
                          {t("certificates.managed.hosts")}
                        </th>
                        <th className="px-2 py-1">
                          {t("certificates.table.actions")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {managedRows.map((certificate) => (
                        <tr
                          key={certificate.id}
                          className="border-b border-slate-100"
                        >
                          <td className="px-2 py-1 font-mono">
                            {certificate.name}
                          </td>
                          <td className="px-2 py-1">
                            <Badge
                              colors={statusColors}
                              labels={certificateStatusLabels}
                              value={certificate.status}
                              title={certificate.issuer}
                            />
                          </td>
                          <td className="px-2 py-1">
                            {sourceLabels[certificate.source]
                              ? t(sourceLabels[certificate.source])
                              : certificate.source}
                          </td>
                          <td className="px-2 py-1">
                            {certificate.notAfter
                              ? new Date(
                                  certificate.notAfter,
                                ).toLocaleDateString(localeFor(language))
                              : t("certificates.na")}
                          </td>
                          <td className="px-2 py-1">
                            {certificate.owner ?? t("certificates.na")}
                          </td>
                          <td className="px-2 py-1 tabular-nums">
                            {certificate.targetCount}
                          </td>
                          <td className="px-2 py-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setDetailId(certificate.id)}
                                className="underline"
                              >
                                {t("certificates.details")}
                              </button>
                              {isAdmin && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    removeCertificate(
                                      certificate.id,
                                      certificate.name,
                                    )
                                  }
                                  className="underline disabled:opacity-40"
                                >
                                  {t("certificates.delete")}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}
          </div>

          {data.targets.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
              {t("certificates.empty")}
            </div>
          ) : (
            <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={t("certificates.search")}
                  aria-label={t("certificates.search")}
                  className="min-w-48 flex-1 rounded border border-slate-300 px-2 py-1 text-sm"
                />
                <select
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                  aria-label={t("certificates.filterStatus")}
                  className="rounded border border-slate-300 px-2 py-1 text-sm"
                >
                  <option value="">{t("certificates.filterAll")}</option>
                  {Object.keys(statusLabels).map((status) => (
                    <option key={status} value={status}>
                      {t(statusLabels[status])}
                    </option>
                  ))}
                </select>
                <select
                  value={sourceFilter}
                  onChange={(event) => setSourceFilter(event.target.value)}
                  aria-label={t("certificates.filterSource")}
                  className="rounded border border-slate-300 px-2 py-1 text-sm"
                >
                  <option value="">{t("certificates.filterAll")}</option>
                  {[
                    "ProxyRoute",
                    "ApplicationEnvironment",
                    "HaproxyRoute",
                    "Manual",
                  ].map((source) => (
                    <option key={source} value={source}>
                      {t(sourceLabels[source])}
                    </option>
                  ))}
                </select>
                <select
                  value={matchFilter}
                  onChange={(event) => setMatchFilter(event.target.value)}
                  aria-label={t("certificates.filterMatch")}
                  className="rounded border border-slate-300 px-2 py-1 text-sm"
                >
                  <option value="">{t("certificates.filterAll")}</option>
                  {Object.keys(matchLabels).map((match) => (
                    <option key={match} value={match}>
                      {t(matchLabels[match])}
                    </option>
                  ))}
                </select>
              </div>

              <div className="overflow-x-auto">
                <table className="min-w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="px-2 py-1">
                        {t("certificates.table.host")}
                      </th>
                      <th className="px-2 py-1">
                        {t("certificates.table.environment")}
                      </th>
                      <th className="px-2 py-1">
                        {t("certificates.table.status")}
                      </th>
                      <th className="px-2 py-1">
                        {t("certificates.table.match")}
                      </th>
                      <th className="px-2 py-1">
                        {t("certificates.table.issuer")}
                      </th>
                      <th className="px-2 py-1">
                        {t("certificates.table.expires")}
                      </th>
                      <th className="px-2 py-1">
                        {t("certificates.table.days")}
                      </th>
                      <th className="px-2 py-1">
                        {t("certificates.table.source")}
                      </th>
                      <th className="px-2 py-1">
                        {t("certificates.table.checked")}
                      </th>
                      <th className="px-2 py-1">
                        {t("certificates.table.actions")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((target) => {
                      const downloadId =
                        target.certificateId ?? target.servedCertificateId;
                      const detailId =
                        target.certificateId ?? target.servedCertificateId;
                      return (
                        <tr
                          key={target.id}
                          className="border-b border-slate-100"
                        >
                          <td className="px-2 py-1 font-mono">{target.host}</td>
                          <td className="px-2 py-1">
                            {target.environment ?? "—"}
                          </td>
                          <td className="px-2 py-1">
                            <Badge
                              colors={statusColors}
                              labels={statusLabels}
                              value={target.checkStatus}
                              title={target.lastError ?? undefined}
                            />
                          </td>
                          <td className="px-2 py-1">
                            <Badge
                              colors={matchColors}
                              labels={matchLabels}
                              value={target.matchStatus}
                            />
                          </td>
                          <td className="px-2 py-1">{target.issuer ?? "—"}</td>
                          <td className="px-2 py-1">
                            {target.notAfter
                              ? new Date(target.notAfter).toLocaleDateString(
                                  localeFor(language),
                                )
                              : t("certificates.na")}
                          </td>
                          <td className="px-2 py-1 tabular-nums">
                            {target.daysRemaining === null
                              ? t("certificates.na")
                              : target.daysRemaining < 0
                                ? t("certificates.expired")
                                : t("certificates.daysLeft", {
                                    days: target.daysRemaining,
                                  })}
                          </td>
                          <td className="px-2 py-1">
                            {sourceLabels[target.source]
                              ? t(sourceLabels[target.source])
                              : target.source}
                          </td>
                          <td className="px-2 py-1">
                            {target.lastCheckedAt
                              ? formatDateTime(target.lastCheckedAt, language)
                              : t("certificates.na")}
                          </td>
                          <td className="px-2 py-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setDetailId(detailId)}
                                disabled={detailId === null}
                                className="underline disabled:opacity-40"
                              >
                                {t("certificates.details")}
                              </button>
                              {isAdmin &&
                                target.servedCertificateId !== null &&
                                target.matchStatus !== "Managed" && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => adopt(target)}
                                    className="underline disabled:opacity-40"
                                  >
                                    {t("certificates.adopt")}
                                  </button>
                                )}
                              {downloadId !== null && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => download(target)}
                                  className="underline disabled:opacity-40"
                                >
                                  {t("certificates.download")}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {rows.length === 0 && (
                      <tr>
                        <td
                          colSpan={10}
                          className="px-2 py-4 text-center text-slate-500"
                        >
                          {t("certificates.empty")}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {detailId !== null && (
        <DetailModal
          id={detailId}
          csrf={csrf}
          canDownloadKey={isAdmin}
          canDelete={isAdmin}
          canEdit={isAdmin}
          canManageDeployments={isAdmin}
          busy={busy}
          onClose={() => setDetailId(null)}
          onDelete={(detail) => removeCertificate(detail.id, detail.name)}
          onDownload={(detail) =>
            void run(() => downloadCertificatePem(detail.id, detail.name))
          }
          onDownloadKey={(detail) =>
            void run(async () => {
              try {
                await exportCertificateKey(detail.id, detail.name, csrf, "ui");
              } catch {
                throw new Error(t("certificates.downloadKeyError"));
              }
            })
          }
        />
      )}

      {adoptTarget && (
        <AdoptModal
          target={adoptTarget}
          onClose={() => setAdoptTarget(null)}
          onSubmit={(input) => submitAdopt(adoptTarget, input)}
        />
      )}

      {importOpen && (
        <CertificateImportWizard
          csrf={csrf}
          onClose={() => setImportOpen(false)}
          onChanged={async () => {
            await queryClient.invalidateQueries({ queryKey: ["certificates"] });
          }}
          onDone={async (message) => {
            await queryClient.invalidateQueries({ queryKey: ["certificates"] });
            setImportOpen(false);
            setMessage(t(message));
          }}
        />
      )}

      {generateOpen && (
        <GenerateModal
          csrf={csrf}
          onClose={() => setGenerateOpen(false)}
          onGenerated={async (detail) => {
            await queryClient.invalidateQueries({ queryKey: ["certificates"] });
            setGenerateOpen(false);
            setMessage(t("certificates.generateSuccess"));
            setDetailId(detail.id);
          }}
        />
      )}

      {acmeOpen && (
        <AcmeRequestModal
          csrf={csrf}
          onClose={() => setAcmeOpen(false)}
          onCreated={async () => {
            await queryClient.invalidateQueries({
              queryKey: ["certificates", "acme-orders"],
            });
            setAcmeOpen(false);
            setMessage(t("certificates.acmeCreated"));
            acmeSectionRef.current?.scrollIntoView({
              behavior: "smooth",
              block: "start",
            });
          }}
        />
      )}
    </section>
  );
}

function Kpi({
  label,
  value,
  onClick,
  active = false,
}: {
  label: string;
  value: string;
  onClick?: () => void;
  active?: boolean;
}) {
  const className = `w-full rounded-md border p-3 text-left ${
    active ? "border-slate-900 bg-slate-100" : "border-slate-200 bg-slate-50"
  }`;
  const content = (
    <>
      <p className="text-xs text-slate-500">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
    </>
  );
  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={className}
    >
      {content}
    </button>
  ) : (
    <div className={className}>{content}</div>
  );
}

function HowItWorks() {
  const { t } = useI18n();
  return (
    <details className="rounded-lg border border-slate-200 bg-white p-4">
      <summary className="cursor-pointer text-sm font-medium text-slate-900">
        {t("certificates.how.title")}
      </summary>
      <div className="mt-3 space-y-3 text-sm text-slate-600">
        <p>{t("certificates.how.intro")}</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>{t("certificates.how.certificate")}</li>
          <li>{t("certificates.how.version")}</li>
          <li>{t("certificates.how.key")}</li>
          <li>{t("certificates.how.target")}</li>
          <li>{t("certificates.how.deployment")}</li>
        </ul>
        <div>
          <h3 className="text-xs font-medium text-slate-600">
            {t("certificates.how.filesTitle")}
          </h3>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            <li>{t("certificates.how.haproxyStorage")}</li>
            <li>{t("certificates.how.haproxyPath")}</li>
            <li>{t("certificates.how.nginx")}</li>
          </ul>
        </div>
      </div>
    </details>
  );
}

function Badge({
  colors,
  labels,
  value,
  title,
}: {
  colors: Record<string, string>;
  labels: Record<string, TranslationKey>;
  value: string;
  title?: string;
}) {
  const { t } = useI18n();
  return (
    <span
      title={title}
      className={`inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] ${
        colors[value] ?? "bg-slate-100 text-slate-700"
      }`}
    >
      {labels[value] ? t(labels[value]) : value}
    </span>
  );
}

function DetailModal({
  id,
  csrf,
  canDownloadKey,
  canDelete,
  canEdit,
  canManageDeployments,
  busy,
  onClose,
  onDelete,
  onDownload,
  onDownloadKey,
}: {
  id: number;
  csrf: string;
  canDownloadKey: boolean;
  canDelete: boolean;
  canEdit: boolean;
  canManageDeployments: boolean;
  busy: boolean;
  onClose: () => void;
  onDelete: (detail: CertificateDetail) => void;
  onDownload: (detail: CertificateDetail) => void;
  onDownloadKey: (detail: CertificateDetail) => void;
}) {
  const { t, language } = useI18n();
  const queryClient = useQueryClient();
  const [editOpen, setEditOpen] = useState(false);
  const detail = useQuery({
    queryKey: ["certificates", "detail", id],
    queryFn: () => getCertificate(id),
    enabled: id > 0,
  });
  const certificate = detail.data;
  const row = (
    label: string,
    value: string | number | null | undefined,
  ): ReactNode =>
    value === null || value === undefined || value === "" ? null : (
      <div className="flex gap-2">
        <dt className="w-40 shrink-0 text-slate-500">{label}</dt>
        <dd className="min-w-0 break-words">{value}</dd>
      </div>
    );

  return (
    <>
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4">
        <section
          role="dialog"
          aria-modal="true"
          aria-label={t("certificates.detailTitle")}
          className="flex max-h-[calc(100vh-2rem)] w-full max-w-3xl flex-col overflow-hidden rounded-lg bg-white shadow-xl"
        >
          <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold">
                {t("certificates.detailTitle")}
              </h2>
              <p className="mt-1 truncate font-mono text-xs text-slate-500">
                {certificate?.name ?? "—"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {certificate && (
                <>
                  <button
                    type="button"
                    onClick={() => certificate && onDownload(certificate)}
                    className="rounded-md border border-slate-300 px-3 py-1 text-sm"
                  >
                    {t("certificates.download")}
                  </button>
                  {certificate.hasStoredKey && canDownloadKey && (
                    <button
                      type="button"
                      onClick={() => {
                        if (
                          window.confirm(t("certificates.downloadKeyConfirm"))
                        )
                          onDownloadKey(certificate);
                      }}
                      className="rounded-md border border-slate-300 px-3 py-1 text-sm"
                    >
                      {t("certificates.downloadKey")}
                    </button>
                  )}
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => setEditOpen(true)}
                      className="rounded-md border border-slate-300 px-3 py-1 text-sm"
                    >
                      {t("common.edit")}
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onDelete(certificate)}
                      className="rounded-md border border-red-300 px-3 py-1 text-sm text-red-700 disabled:opacity-40"
                    >
                      {t("certificates.delete")}
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded-md border border-slate-300 px-3 py-1 text-sm"
              >
                {t("common.close")}
              </button>
            </div>
          </div>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 text-sm">
            {detail.isLoading && (
              <p className="text-slate-500">{t("certificates.loading")}</p>
            )}
            {detail.error && (
              <p role="alert" className="text-red-700">
                {t("certificates.error")}
              </p>
            )}
            {certificate && (
              <>
                <MaterialSection certificate={certificate} />
                <dl className="space-y-1">
                  {row(t("certificates.name"), certificate.name)}
                  {row(
                    t("certificates.table.status"),
                    certificateStatusLabels[certificate.status]
                      ? t(certificateStatusLabels[certificate.status])
                      : certificate.status,
                  )}
                  {row(
                    t("certificates.table.source"),
                    sourceLabels[certificate.source]
                      ? t(sourceLabels[certificate.source])
                      : certificate.source,
                  )}
                  {row(t("certificates.subject"), certificate.subject)}
                  {row(t("certificates.table.issuer"), certificate.issuer)}
                  {row(t("certificates.serial"), certificate.serialNumber)}
                  {row(
                    t("certificates.notBefore"),
                    certificate.notBefore
                      ? formatDateTime(certificate.notBefore, language)
                      : null,
                  )}
                  {row(
                    t("certificates.notAfter"),
                    certificate.notAfter
                      ? formatDateTime(certificate.notAfter, language)
                      : null,
                  )}
                  {row(
                    t("certificates.sans"),
                    certificate.subjectAlternativeNames,
                  )}
                  {row(t("certificates.environment"), certificate.environment)}
                  {row(t("certificates.owner"), certificate.owner)}
                  {row(t("certificates.notes"), certificate.notes)}
                  {row(
                    t("certificates.renewalDays"),
                    certificate.autoRenew ? certificate.renewalDays : null,
                  )}
                </dl>

                <div>
                  <h3 className="mb-1 text-xs font-medium text-slate-600">
                    {t("certificates.versions")}
                  </h3>
                  {certificate.versions.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      {t("certificates.noVersions")}
                    </p>
                  ) : (
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="px-2 py-1">
                            {t("certificates.thumbprint")}
                          </th>
                          <th className="px-2 py-1">
                            {t("certificates.notAfter")}
                          </th>
                          <th className="px-2 py-1">
                            {t("certificates.table.source")}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {certificate.versions.map((version) => (
                          <tr
                            key={version.id}
                            className="border-b border-slate-100"
                          >
                            <td className="px-2 py-1 font-mono">
                              {version.thumbprint}
                            </td>
                            <td className="px-2 py-1">
                              {version.notAfter
                                ? formatDateTime(version.notAfter, language)
                                : t("certificates.na")}
                            </td>
                            <td className="px-2 py-1">
                              {sourceLabels[version.source]
                                ? t(sourceLabels[version.source])
                                : version.source}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>

                <div>
                  <h3 className="mb-1 text-xs font-medium text-slate-600">
                    {t("certificates.targets")}
                  </h3>
                  {certificate.targets.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      {t("certificates.noTargets")}
                    </p>
                  ) : (
                    <ul className="space-y-1 text-xs">
                      {certificate.targets.map((target) => (
                        <li key={target.id} className="flex items-center gap-2">
                          <span className="font-mono">
                            {target.host}:{target.port}
                          </span>
                          <Badge
                            colors={statusColors}
                            labels={statusLabels}
                            value={target.checkStatus}
                            title={target.lastError ?? undefined}
                          />
                          <Badge
                            colors={matchColors}
                            labels={matchLabels}
                            value={target.matchStatus}
                          />
                          {target.servedCertificateId === certificate.id &&
                            target.certificateId !== certificate.id && (
                              <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] text-sky-950">
                                {t("certificates.observed")}
                              </span>
                            )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <DeploymentsSection
                  certificate={certificate}
                  csrf={csrf}
                  canManageDeployments={canManageDeployments}
                />
              </>
            )}
          </div>
        </section>
      </div>
      {editOpen && certificate && (
        <MetadataModal
          certificate={certificate}
          csrf={csrf}
          onClose={() => setEditOpen(false)}
          onUpdated={async () => {
            await queryClient.invalidateQueries({ queryKey: ["certificates"] });
            setEditOpen(false);
          }}
        />
      )}
    </>
  );
}

function MetadataModal({
  certificate,
  csrf,
  onClose,
  onUpdated,
}: {
  certificate: CertificateDetail;
  csrf: string;
  onClose: () => void;
  onUpdated: () => Promise<void> | void;
}) {
  const { t } = useI18n();
  const isAcme = certificate.source === "Acme";
  const [values, setValues] = useState({
    owner: certificate.owner ?? "",
    notes: certificate.notes ?? "",
    autoRenew: certificate.autoRenew,
    renewalDays: String(certificate.renewalDays),
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const input: CertificateAdoptInput = {
        owner: values.owner.trim(),
        notes: values.notes.trim(),
      };
      if (isAcme) {
        input.autoRenew = values.autoRenew;
        input.renewalDays = Number(values.renewalDays);
      }
      await updateCertificateMetadata(certificate.id, input, csrf);
      await onUpdated();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : t("certificates.error"),
      );
    } finally {
      setBusy(false);
    }
  };

  const field = "w-full rounded border border-slate-300 px-2 py-1 text-sm";

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/40 p-4">
      <form
        onSubmit={(event) => void submit(event)}
        role="dialog"
        aria-modal="true"
        aria-label={t("certificates.metadataTitle")}
        className="flex max-h-[calc(100vh-2rem)] w-full max-w-xl flex-col overflow-hidden rounded-lg bg-white shadow-xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold">
              {t("certificates.metadataTitle")}
            </h2>
            <p className="mt-1 truncate font-mono text-xs text-slate-500">
              {certificate.name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 px-3 py-1 text-sm"
          >
            {t("certificates.cancel")}
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-5 py-4 text-sm">
          <label className="block">
            <span className="text-xs text-slate-500">
              {t("certificates.owner")}
            </span>
            <input
              value={values.owner}
              onChange={(event) =>
                setValues((current) => ({
                  ...current,
                  owner: event.target.value,
                }))
              }
              className={field}
            />
          </label>
          <label className="block">
            <span className="text-xs text-slate-500">
              {t("certificates.notes")}
            </span>
            <textarea
              value={values.notes}
              onChange={(event) =>
                setValues((current) => ({
                  ...current,
                  notes: event.target.value,
                }))
              }
              rows={3}
              className={field}
            />
          </label>
          {isAcme && (
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={values.autoRenew}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      autoRenew: event.target.checked,
                    }))
                  }
                />
                {t("certificates.autoRenew")}
              </label>
              <label className="flex items-center gap-2 text-sm">
                {t("certificates.renewalDays")}
                <input
                  type="number"
                  min={1}
                  value={values.renewalDays}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      renewalDays: event.target.value,
                    }))
                  }
                  className="w-20 rounded border border-slate-300 px-2 py-1 text-sm"
                />
              </label>
            </div>
          )}
          {error && (
            <p role="alert" className="text-red-700">
              {error}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
          >
            {t("certificates.cancel")}
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-md border border-transparent bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40"
          >
            {t("common.save")}
          </button>
        </div>
      </form>
    </div>
  );
}

function MaterialSection({ certificate }: { certificate: CertificateDetail }) {
  const { t } = useI18n();
  const hasKey = certificate.hasStoredKey || certificate.hasPrivateKey;
  const item = (label: string, value: string, mono = false) => (
    <div className="flex gap-2">
      <dt className="w-40 shrink-0 text-slate-500">{label}</dt>
      <dd
        className={`min-w-0 break-words ${mono ? "break-all font-mono" : ""}`}
      >
        {value}
      </dd>
    </div>
  );
  return (
    <section className="rounded-lg border border-slate-200 bg-slate-50 p-3">
      <h3 className="mb-2 text-xs font-medium text-slate-600">
        {t("certificates.material.title")}
      </h3>
      <dl className="space-y-1">
        {item(
          t("certificates.material.publicCertificate"),
          certificate.versions.length > 0
            ? t("certificates.material.publicCertificateValue")
            : t("certificates.na"),
        )}
        {item(
          t("certificates.material.privateKey"),
          hasKey
            ? t("certificates.material.privateKeyPresent")
            : t("certificates.material.privateKeyMissing"),
        )}
        {item(
          t("certificates.material.thumbprint"),
          certificate.thumbprint,
          true,
        )}
        {item(t("certificates.material.algorithm"), certificate.keyAlgorithm)}
        {item(
          t("certificates.material.versions"),
          certificate.versions.length === 1
            ? t("certificates.material.versionsValueOne")
            : t("certificates.material.versionsValue", {
                count: certificate.versions.length,
              }),
        )}
      </dl>
      <p className="mt-2 text-xs text-slate-400">
        {t("certificates.material.hint")}
      </p>
    </section>
  );
}

function DeploymentsSection({
  certificate,
  csrf,
  canManageDeployments,
}: {
  certificate: CertificateDetail;
  csrf: string;
  canManageDeployments: boolean;
}) {
  const { t, language } = useI18n();
  const queryClient = useQueryClient();
  const instances = useQuery({
    queryKey: ["haproxy", "instances", "deploy"],
    queryFn: () => getHaproxyInstances(),
    enabled: canManageDeployments,
  });
  const [kind, setKind] = useState<
    "HaproxyStorage" | "HaproxyPath" | "NginxPath"
  >("HaproxyStorage");
  const servers = useQuery({
    queryKey: ["servers", "certificate-deploy"],
    queryFn: () => paged<Server>("/api/servers"),
    enabled: canManageDeployments && kind === "NginxPath",
  });
  const [instanceId, setInstanceId] = useState("");
  const [serverId, setServerId] = useState("");
  const [serverSearch, setServerSearch] = useState("");
  const [storageName, setStorageName] = useState(certificate.name);
  const [path, setPath] = useState("");
  const [configPath, setConfigPath] = useState("");
  const [keyPath, setKeyPath] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refreshDetail = () =>
    queryClient.invalidateQueries({
      queryKey: ["certificates", "detail", certificate.id],
    });

  const buildInput = (): CertificateDeploymentInput | null => {
    if (kind === "HaproxyStorage") {
      const instance = (instances.data ?? []).find(
        (value) => String(value.id) === instanceId,
      );
      if (!instance) return null;
      return {
        kind,
        haproxyInstanceId: instance.id,
        storageName: storageName.trim() || certificate.name,
      };
    }
    if (kind === "HaproxyPath") {
      const instance = (instances.data ?? []).find(
        (value) => String(value.id) === instanceId,
      );
      if (!instance || path.trim() === "") return null;
      return {
        kind,
        haproxyInstanceId: instance.id,
        path: path.trim(),
        configPath: configPath.trim() || null,
      };
    }
    const server = (servers.data?.items ?? []).find(
      (value) => String(value.id) === serverId,
    );
    if (!server || path.trim() === "" || keyPath.trim() === "") return null;
    return {
      kind,
      serverId: server.id,
      path: path.trim(),
      keyPath: keyPath.trim(),
    };
  };

  const canSubmit =
    !busy &&
    (kind === "HaproxyStorage"
      ? instanceId !== ""
      : kind === "HaproxyPath"
        ? instanceId !== "" && path.trim() !== ""
        : serverId !== "" && path.trim() !== "" && keyPath.trim() !== "");

  const previewInput = buildInput();
  const filteredServers = (servers.data?.items ?? []).filter((server) =>
    server.name.toLowerCase().includes(serverSearch.trim().toLowerCase()),
  );
  const selectedInstance = (instances.data ?? []).find(
    (value) => String(value.id) === instanceId,
  );
  const selectedServer = (servers.data?.items ?? []).find(
    (value) => String(value.id) === serverId,
  );
  const destination =
    kind === "NginxPath"
      ? selectedServer
        ? { name: selectedServer.name, detectedConfigPath: null }
        : null
      : (selectedInstance ?? null);

  const createAndDeploy = () => {
    const input = buildInput();
    if (!input) return;
    const targetName =
      kind === "NginxPath"
        ? (servers.data?.items ?? []).find(
            (value) => String(value.id) === serverId,
          )?.name
        : (instances.data ?? []).find(
            (value) => String(value.id) === instanceId,
          )?.name;
    if (
      !window.confirm(
        t("certificates.deployConfirm", { target: targetName ?? "" }),
      )
    )
      return;
    void (async () => {
      setBusy(true);
      setError(null);
      setMessage(null);
      try {
        const deployment = await createCertificateDeployment(
          certificate.id,
          input,
          csrf,
        );
        await deployCertificate(certificate.id, deployment.id, csrf);
        await refreshDetail();
        setMessage(t("certificates.deploySuccess"));
      } catch (cause) {
        await refreshDetail();
        setError(
          cause instanceof Error
            ? cause.message
            : t("certificates.deployError"),
        );
      } finally {
        setBusy(false);
      }
    })();
  };

  const redeploy = (deployment: CertificateDeployment) => {
    void (async () => {
      setBusy(true);
      setError(null);
      setMessage(null);
      try {
        await deployCertificate(certificate.id, deployment.id, csrf);
        await refreshDetail();
        setMessage(t("certificates.deploySuccess"));
      } catch (cause) {
        await refreshDetail();
        setError(
          cause instanceof Error
            ? cause.message
            : t("certificates.deployError"),
        );
      } finally {
        setBusy(false);
      }
    })();
  };

  const remove = (deployment: CertificateDeployment) => {
    if (!window.confirm(t("certificates.deleteDeploymentConfirm"))) return;
    void (async () => {
      setBusy(true);
      setError(null);
      setMessage(null);
      try {
        await deleteCertificateDeployment(certificate.id, deployment.id, csrf);
        await refreshDetail();
      } catch (cause) {
        await refreshDetail();
        setError(
          cause instanceof Error
            ? cause.message
            : t("certificates.deployError"),
        );
      } finally {
        setBusy(false);
      }
    })();
  };

  const field = "w-full rounded border border-slate-300 px-2 py-1 text-sm";

  return (
    <div>
      <h3 className="mb-1 text-xs font-medium text-slate-600">
        {t("certificates.deployments")}
      </h3>

      {canManageDeployments && (
        <div className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-xs text-slate-500">
              <span>{t("certificates.deploymentKind")}</span>
              <select
                value={kind}
                onChange={(event) =>
                  setKind(
                    event.target.value as
                      | "HaproxyStorage"
                      | "HaproxyPath"
                      | "NginxPath",
                  )
                }
                className={field}
              >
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
              <div className="block text-xs text-slate-500">
                <span>{t("certificates.server")}</span>
                <input
                  value={serverSearch}
                  onChange={(event) => setServerSearch(event.target.value)}
                  placeholder={t("common.searchEllipsis")}
                  aria-label={t("common.search")}
                  className={`${field} mb-1`}
                />
                <select
                  value={serverId}
                  onChange={(event) => setServerId(event.target.value)}
                  aria-label={t("certificates.server")}
                  className={field}
                >
                  <option value="">{t("certificates.na")}</option>
                  {filteredServers.map((server) => (
                    <option key={server.id} value={String(server.id)}>
                      {server.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <label className="block text-xs text-slate-500">
                <span>{t("certificates.haproxyInstance")}</span>
                <select
                  value={instanceId}
                  onChange={(event) => setInstanceId(event.target.value)}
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
            )}
            {kind === "HaproxyStorage" && (
              <div className="block text-xs text-slate-500">
                <label className="block">
                  <span>{t("certificates.storageName")}</span>
                  <input
                    value={storageName}
                    onChange={(event) => setStorageName(event.target.value)}
                    aria-describedby="cert-storage-hint"
                    className={field}
                  />
                </label>
                <span
                  id="cert-storage-hint"
                  className="mt-0.5 block text-xs text-slate-400"
                >
                  {t("certificates.storageNameHint")}
                </span>
              </div>
            )}
            {kind !== "HaproxyStorage" && (
              <div className="block text-xs text-slate-500">
                <label className="block">
                  <span>
                    {kind === "HaproxyPath"
                      ? t("certificates.pathLabelHaproxy")
                      : t("certificates.pathLabelNginx")}
                  </span>
                  <input
                    value={path}
                    onChange={(event) => setPath(event.target.value)}
                    aria-describedby="cert-path-hint"
                    className={field}
                  />
                </label>
                <span
                  id="cert-path-hint"
                  className="mt-0.5 block text-xs text-slate-400"
                >
                  <span className="block">
                    {kind === "HaproxyPath"
                      ? t("certificates.pathHintHaproxy")
                      : t("certificates.pathHintNginx")}
                  </span>
                  <span className="block">
                    {t("certificates.pathAbsoluteHint")}
                  </span>
                </span>
              </div>
            )}
            {kind === "HaproxyPath" && (
              <div className="block text-xs text-slate-500">
                <label className="block">
                  <span>{t("certificates.configPath")}</span>
                  <input
                    value={configPath}
                    onChange={(event) => setConfigPath(event.target.value)}
                    aria-describedby="cert-config-hint"
                    className={field}
                  />
                </label>
                <span
                  id="cert-config-hint"
                  className="mt-0.5 block text-xs text-slate-400"
                >
                  {t("certificates.configPathHint")}
                </span>
              </div>
            )}
            {kind === "NginxPath" && (
              <div className="block text-xs text-slate-500">
                <label className="block">
                  <span>{t("certificates.keyPath")}</span>
                  <input
                    value={keyPath}
                    onChange={(event) => setKeyPath(event.target.value)}
                    aria-describedby="cert-keypath-hint"
                    className={field}
                  />
                </label>
                <span
                  id="cert-keypath-hint"
                  className="mt-0.5 block text-xs text-slate-400"
                >
                  {t("certificates.keyPathHint")}
                </span>
              </div>
            )}
          </div>
          {previewInput && destination && (
            <CertificateDeployPreview
              input={previewInput}
              kind={kind}
              destinationName={destination.name}
              detectedConfigPath={destination.detectedConfigPath}
            />
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={createAndDeploy}
              disabled={!canSubmit}
              className="rounded-md border border-transparent bg-slate-900 px-3 py-1 text-xs font-medium text-white disabled:opacity-40"
            >
              {t("certificates.deploy")}
            </button>
            <span className="text-xs text-slate-500">
              {t("certificates.deployHint")}
            </span>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-2 text-xs text-red-700">
          {error}
        </p>
      )}
      {message && <p className="mt-2 text-xs text-emerald-900">{message}</p>}

      {certificate.deployments.length === 0 ? (
        <p className="mt-2 text-xs text-slate-500">
          {t("certificates.noDeployments")}
        </p>
      ) : (
        <ul className="mt-2 space-y-1 text-xs">
          {certificate.deployments.map((deployment) => (
            <li
              key={deployment.id}
              className="flex flex-wrap items-center gap-2"
            >
              <span className="font-mono">
                {deploymentKindLabels[deployment.kind]
                  ? t(deploymentKindLabels[deployment.kind])
                  : deployment.kind}
              </span>
              <span className="font-mono">
                {deployment.target ?? t("certificates.na")}
              </span>
              {(deployment.storageName ?? deployment.path) && (
                <span className="font-mono">
                  {deployment.storageName ?? deployment.path}
                </span>
              )}
              {deployment.keyPath && (
                <span className="font-mono">{deployment.keyPath}</span>
              )}
              <Badge
                colors={deploymentStatusColors}
                labels={deploymentStatusLabels}
                value={deployment.status}
                title={deployment.lastError ?? undefined}
              />
              <span className="text-slate-500">
                {deployment.lastDeployedAt
                  ? formatDateTime(deployment.lastDeployedAt, language)
                  : t("certificates.na")}
              </span>
              {canManageDeployments && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => redeploy(deployment)}
                    className="underline disabled:opacity-40"
                  >
                    {t("certificates.deploy")}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => remove(deployment)}
                    className="underline disabled:opacity-40"
                  >
                    {t("certificates.deleteDeployment")}
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function GenerateModal({
  csrf,
  onClose,
  onGenerated,
}: {
  csrf: string;
  onClose: () => void;
  onGenerated: (detail: CertificateDetail) => Promise<void>;
}) {
  const { t } = useI18n();
  const [values, setValues] = useState({
    name: "",
    commonName: "",
    sans: "",
    keyAlgorithm: "RSA" as CertificateGenerateInput["keyAlgorithm"],
    keySize: "2048",
    validityDays: "365",
    host: "",
    port: "443",
    environment: "",
    owner: "",
    notes: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (key: keyof typeof values, value: string) =>
    setValues((current) => ({ ...current, [key]: value }));

  const keySizes =
    values.keyAlgorithm === "ECDSA" ? ["256", "384"] : ["2048", "3072", "4096"];

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const input: CertificateGenerateInput = {
        name: values.name || null,
        commonName: values.commonName.trim(),
        sans: values.sans
          .split(/[,\n]/)
          .map((value) => value.trim())
          .filter((value) => value.length > 0),
        keyAlgorithm: values.keyAlgorithm,
        keySize: Number(values.keySize),
        validityDays: Number(values.validityDays),
        host: values.host || null,
        port: values.port ? Number(values.port) : null,
        environment: values.environment || null,
        owner: values.owner || null,
        notes: values.notes || null,
        autoRenew: false,
      };
      const detail = await generateCertificate(input, csrf);
      await onGenerated(detail);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : t("certificates.generateError"),
      );
    } finally {
      setBusy(false);
    }
  };

  const field = "w-full rounded border border-slate-300 px-2 py-1 text-sm";

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4">
      <form
        onSubmit={(event) => void submit(event)}
        aria-label={t("certificates.generateTitle")}
        className="flex max-h-[calc(100vh-2rem)] w-full max-w-xl flex-col overflow-hidden rounded-lg bg-white shadow-xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold">
              {t("certificates.generateTitle")}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {t("certificates.generateHint")}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 px-3 py-1 text-sm"
          >
            {t("certificates.cancel")}
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-5 py-4 text-sm">
          <label className="block">
            <span className="text-xs text-slate-500">
              {t("certificates.name")}
            </span>
            <input
              value={values.name}
              onChange={(event) => update("name", event.target.value)}
              className={field}
            />
          </label>
          <label className="block">
            <span className="text-xs text-slate-500">
              {t("certificates.commonName")}
            </span>
            <input
              required
              value={values.commonName}
              onChange={(event) => update("commonName", event.target.value)}
              className={field}
            />
          </label>
          <label className="block">
            <span className="text-xs text-slate-500">
              {t("certificates.sans")}
            </span>
            <textarea
              value={values.sans}
              onChange={(event) => update("sans", event.target.value)}
              rows={2}
              className={field}
            />
            <span className="mt-0.5 block text-xs text-slate-400">
              {t("certificates.sansHint")}
            </span>
          </label>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="block">
              <span className="text-xs text-slate-500">
                {t("certificates.keyAlgorithm")}
              </span>
              <select
                value={values.keyAlgorithm}
                onChange={(event) => {
                  const algorithm = event.target
                    .value as CertificateGenerateInput["keyAlgorithm"];
                  update("keyAlgorithm", algorithm);
                  update("keySize", algorithm === "ECDSA" ? "256" : "2048");
                }}
                className={field}
              >
                <option value="RSA">RSA</option>
                <option value="ECDSA">ECDSA</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs text-slate-500">
                {t("certificates.keySize")}
              </span>
              <select
                value={values.keySize}
                onChange={(event) => update("keySize", event.target.value)}
                className={field}
              >
                {keySizes.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs text-slate-500">
                {t("certificates.validityDays")}
              </span>
              <input
                type="number"
                min={1}
                value={values.validityDays}
                onChange={(event) => update("validityDays", event.target.value)}
                className={field}
              />
            </label>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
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
                onChange={(event) => update("environment", event.target.value)}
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

          {error && (
            <p role="alert" className="text-red-700">
              {error}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
          >
            {t("certificates.cancel")}
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-md border border-transparent bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40"
          >
            {t("certificates.generateSubmit")}
          </button>
        </div>
      </form>
    </div>
  );
}

function AdoptModal({
  target,
  onClose,
  onSubmit,
}: {
  target: CertificateTarget;
  onClose: () => void;
  onSubmit: (input: CertificateAdoptInput) => Promise<void>;
}) {
  const { t } = useI18n();
  const [values, setValues] = useState({ owner: "", notes: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (key: keyof typeof values, value: string) =>
    setValues((current) => ({ ...current, [key]: value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSubmit({
        owner: values.owner.trim() || null,
        notes: values.notes.trim() || null,
      });
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : t("certificates.error"),
      );
    } finally {
      setBusy(false);
    }
  };

  const field = "w-full rounded border border-slate-300 px-2 py-1 text-sm";

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4">
      <form
        onSubmit={(event) => void submit(event)}
        aria-label={t("certificates.adoptTitle")}
        className="flex max-h-[calc(100vh-2rem)] w-full max-w-xl flex-col overflow-hidden rounded-lg bg-white shadow-xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold">
              {t("certificates.adoptTitle")}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {t("certificates.adoptHint", { host: target.host })}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 px-3 py-1 text-sm"
          >
            {t("certificates.cancel")}
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-5 py-4 text-sm">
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
          <label className="block">
            <span className="text-xs text-slate-500">
              {t("certificates.notes")}
            </span>
            <textarea
              value={values.notes}
              onChange={(event) => update("notes", event.target.value)}
              rows={3}
              className={field}
            />
          </label>
          {error && (
            <p role="alert" className="text-red-700">
              {error}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
          >
            {t("certificates.cancel")}
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-md border border-transparent bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40"
          >
            {t("certificates.adoptSubmit")}
          </button>
        </div>
      </form>
    </div>
  );
}

function AcmeOrdersSection({
  csrf,
  canManage,
  containerRef,
  onOpenCertificate,
}: {
  csrf: string;
  canManage: boolean;
  containerRef: RefObject<HTMLDivElement | null>;
  onOpenCertificate: (id: number) => void;
}) {
  const { t, language } = useI18n();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<number | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const orders = useQuery({
    queryKey: ["certificates", "acme-orders"],
    queryFn: getAcmeOrders,
    refetchInterval: 15_000,
  });

  const copy = (challenge: AcmeChallenge) => {
    navigator.clipboard.writeText(challenge.txtRecordValue).then(
      () => setCopied(challenge.id),
      () => undefined,
    );
  };

  const validate = (order: AcmeOrder) => {
    setBusy(order.id);
    setMessage(null);
    setError(null);
    void (async () => {
      try {
        const updated = await validateAcmeOrder(order.id, csrf);
        await queryClient.invalidateQueries({
          queryKey: ["certificates", "acme-orders"],
        });
        await queryClient.invalidateQueries({
          queryKey: ["certificates", "overview"],
        });
        if (updated.status === "Completed") {
          await queryClient.invalidateQueries({ queryKey: ["certificates"] });
          setMessage(t("certificates.acmeValidated"));
        } else {
          setError(t("certificates.acmeValidateError"));
        }
      } catch {
        setError(t("certificates.acmeValidateError"));
      } finally {
        setBusy(null);
      }
    })();
  };

  const cancel = (order: AcmeOrder) => {
    if (!window.confirm(t("certificates.acmeCancelConfirm"))) return;
    setBusy(order.id);
    setMessage(null);
    setError(null);
    void (async () => {
      try {
        await cancelAcmeOrder(order.id, csrf);
        await queryClient.invalidateQueries({
          queryKey: ["certificates", "acme-orders"],
        });
      } catch {
        setError(t("certificates.acmeCancelError"));
      } finally {
        setBusy(null);
      }
    })();
  };

  const rows = orders.data ?? [];

  return (
    <div
      ref={containerRef}
      className="space-y-2 rounded-lg border border-slate-200 bg-white p-4"
    >
      <h2 className="text-sm font-semibold">{t("certificates.acmeOrders")}</h2>

      {message && <p className="text-xs text-emerald-900">{message}</p>}
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
      {orders.isLoading && (
        <p className="text-xs text-slate-500">{t("certificates.loading")}</p>
      )}
      {orders.error && (
        <p role="alert" className="text-xs text-red-700">
          {t("certificates.error")}
        </p>
      )}
      {!orders.isLoading && !orders.error && rows.length === 0 && (
        <p className="text-xs text-slate-500">
          {t("certificates.acmeNoOrders")}
        </p>
      )}

      <ul className="space-y-3">
        {rows.map((order) => (
          <li
            key={order.id}
            className="space-y-2 rounded border border-slate-200 p-3 text-xs"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono">{order.domains}</span>
              <Badge
                colors={acmeStatusColors}
                labels={acmeStatusLabels}
                value={order.status}
                title={order.error ?? undefined}
              />
              <span className="font-mono text-slate-500">
                {order.directoryUrl}
              </span>
              <span className="text-slate-500">
                {order.createdAt
                  ? formatDateTime(order.createdAt, language)
                  : t("certificates.na")}
              </span>
              {order.completedAt && (
                <span className="text-slate-500">
                  {formatDateTime(order.completedAt, language)}
                </span>
              )}
              {canManage && order.status === "Pending" && (
                <button
                  type="button"
                  disabled={busy === order.id}
                  onClick={() => validate(order)}
                  className="underline disabled:opacity-40"
                >
                  {t("certificates.acmeValidate")}
                </button>
              )}
              {canManage && order.status === "Pending" && (
                <button
                  type="button"
                  disabled={busy === order.id}
                  onClick={() => cancel(order)}
                  className="underline disabled:opacity-40"
                >
                  {t("certificates.acmeCancel")}
                </button>
              )}
              {order.certificateId !== null && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenCertificate(order.certificateId as number)
                  }
                  className="underline"
                >
                  {t("certificates.acmeOpenCertificate")}
                </button>
              )}
            </div>

            {order.error && <p className="text-red-700">{order.error}</p>}

            {order.challenges.length > 0 && (
              <div className="space-y-1">
                <p className="text-slate-500">{t("certificates.acmeTxt")}</p>
                <ul className="space-y-1">
                  {order.challenges.map((challenge) => (
                    <li
                      key={challenge.id}
                      className="flex flex-wrap items-center gap-2"
                    >
                      <span className="font-mono">{challenge.domain}</span>
                      <span className="font-mono">
                        {challenge.txtRecordName}
                      </span>
                      <span className="break-all font-mono">
                        {challenge.txtRecordValue}
                      </span>
                      <Badge
                        colors={acmeStatusColors}
                        labels={acmeStatusLabels}
                        value={challenge.status}
                        title={challenge.error ?? undefined}
                      />
                      <button
                        type="button"
                        onClick={() => copy(challenge)}
                        className="underline"
                      >
                        {t("certificates.acmeCopy")}
                      </button>
                      {copied === challenge.id && (
                        <span className="text-emerald-900">
                          {t("certificates.acmeCopied")}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function AcmeRequestModal({
  csrf,
  onClose,
  onCreated,
}: {
  csrf: string;
  onClose: () => void;
  onCreated: (order: AcmeOrder) => Promise<void>;
}) {
  const { t } = useI18n();
  const [values, setValues] = useState({
    domains: "",
    directoryUrl: "",
    email: "",
    environment: "",
    owner: "",
    notes: "",
    autoRenew: false,
    renewalDays: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (key: keyof typeof values, value: string | boolean) =>
    setValues((current) => ({ ...current, [key]: value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const domains = values.domains
      .split(/[,\n]/)
      .map((value) => value.trim())
      .filter((value) => value.length > 0);
    if (domains.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const input: AcmeOrderInput = {
        domains,
        directoryUrl: values.directoryUrl.trim() || null,
        email: values.email.trim() || null,
        challengeType: "Dns01",
        autoRenew: values.autoRenew,
        renewalDays: values.renewalDays ? Number(values.renewalDays) : null,
        environment: values.environment || null,
        owner: values.owner || null,
        notes: values.notes || null,
      };
      const order = await createAcmeOrder(input, csrf);
      await onCreated(order);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : t("certificates.acmeValidateError"),
      );
    } finally {
      setBusy(false);
    }
  };

  const field = "w-full rounded border border-slate-300 px-2 py-1 text-sm";

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4">
      <form
        onSubmit={(event) => void submit(event)}
        aria-label={t("certificates.acmeTitle")}
        className="flex max-h-[calc(100vh-2rem)] w-full max-w-xl flex-col overflow-hidden rounded-lg bg-white shadow-xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold">
              {t("certificates.acmeTitle")}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {t("certificates.acmeHint")}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 px-3 py-1 text-sm"
          >
            {t("certificates.cancel")}
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-5 py-4 text-sm">
          <label className="block">
            <span className="text-xs text-slate-500">
              {t("certificates.acmeDomains")}
            </span>
            <textarea
              required
              value={values.domains}
              onChange={(event) => update("domains", event.target.value)}
              rows={2}
              className={field}
            />
          </label>
          <label className="block">
            <span className="text-xs text-slate-500">
              {t("certificates.acmeDirectory")}
            </span>
            <input
              value={values.directoryUrl}
              onChange={(event) => update("directoryUrl", event.target.value)}
              placeholder="https://.../directory"
              className={field}
            />
          </label>
          <label className="block">
            <span className="text-xs text-slate-500">
              {t("certificates.acmeEmail")}
            </span>
            <input
              type="email"
              value={values.email}
              onChange={(event) => update("email", event.target.value)}
              className={field}
            />
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block">
              <span className="text-xs text-slate-500">
                {t("certificates.environment")}
              </span>
              <input
                value={values.environment}
                onChange={(event) => update("environment", event.target.value)}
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
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={values.autoRenew}
                onChange={(event) => update("autoRenew", event.target.checked)}
              />
              {t("certificates.autoRenew")}
            </label>
            <label className="flex items-center gap-2 text-sm">
              {t("certificates.renewalDays")}
              <input
                type="number"
                min={1}
                value={values.renewalDays}
                onChange={(event) => update("renewalDays", event.target.value)}
                className="w-20 rounded border border-slate-300 px-2 py-1 text-sm"
              />
            </label>
          </div>

          {error && (
            <p role="alert" className="text-red-700">
              {error}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
          >
            {t("certificates.cancel")}
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-md border border-transparent bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40"
          >
            {t("certificates.acmeCreate")}
          </button>
        </div>
      </form>
    </div>
  );
}
