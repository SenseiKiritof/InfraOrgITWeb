import type { CertificateDeploymentInput } from "../../lib/certificates";
import { useI18n } from "../../lib/i18n";

export function CertificateDeployPreview({
  input,
  kind,
  destinationName,
  detectedConfigPath,
}: {
  input: CertificateDeploymentInput;
  kind: "HaproxyStorage" | "HaproxyPath" | "NginxPath";
  destinationName: string;
  detectedConfigPath: string | null;
}) {
  const { t } = useI18n();
  const config =
    input.configPath || detectedConfigPath || "/etc/haproxy/haproxy.cfg";
  const item = (label: string, value: string, mono = false) => (
    <div className="flex gap-2">
      <dt className="w-32 shrink-0 text-slate-500">{label}</dt>
      <dd className={`min-w-0 break-all ${mono ? "font-mono" : ""}`}>
        {value}
      </dd>
    </div>
  );
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
      <h4 className="mb-1 text-xs font-medium text-slate-600">
        {t("certificates.preview.title")}
      </h4>
      <dl className="space-y-1">
        {item(t("certificates.preview.destination"), destinationName, true)}
        {kind === "HaproxyStorage" && (
          <>
            {item(t("certificates.preview.storage"), input.storageName ?? "")}
            {item(
              t("certificates.preview.content"),
              t("certificates.preview.contentPem"),
            )}
            {item(
              t("certificates.preview.permissions"),
              t("certificates.preview.permissionsHaproxy"),
            )}
            {item(
              t("certificates.preview.reload"),
              t("certificates.preview.reloadNone"),
            )}
          </>
        )}
        {kind === "HaproxyPath" && (
          <>
            {item(t("certificates.preview.file"), input.path ?? "", true)}
            {item(
              t("certificates.preview.content"),
              t("certificates.preview.contentPem"),
            )}
            {item(
              t("certificates.preview.permissions"),
              t("certificates.preview.permissionsSingleFile"),
            )}
            {item(t("certificates.preview.config"), config, true)}
            {item(
              t("certificates.preview.reload"),
              `haproxy -c -f ${config} && systemctl reload haproxy`,
              true,
            )}
          </>
        )}
        {kind === "NginxPath" && (
          <>
            {item(
              t("certificates.preview.certificate"),
              `${input.path ?? ""} (${t(
                "certificates.preview.permissionsCertificate",
              )}, ${t("certificates.preview.certificateChain")})`,
              true,
            )}
            {item(
              t("certificates.preview.key"),
              `${input.keyPath ?? ""} (${t(
                "certificates.preview.permissionsKey",
              )}, ${t("certificates.preview.privateKey")})`,
              true,
            )}
            {item(
              t("certificates.preview.reload"),
              "nginx -t && systemctl reload nginx",
              true,
            )}
          </>
        )}
      </dl>
    </div>
  );
}
