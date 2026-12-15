import { ApiError, apiFetch } from "./api";

export interface CertificateTarget {
  id: number;
  host: string;
  port: number;
  environment: string | null;
  source: string;
  matchStatus: string;
  checkStatus: string;
  certificateId: number | null;
  servedCertificateId: number | null;
  subject: string | null;
  issuer: string | null;
  notBefore: string | null;
  notAfter: string | null;
  servedNotAfter: string | null;
  daysRemaining: number | null;
  thumbprint: string | null;
  sans: string | null;
  lastCheckedAt: string | null;
  lastError: string | null;
  haproxyInstanceId: number | null;
}

export interface CertificateTotals {
  targets: number;
  ok: number;
  expiring: number;
  expired: number;
  untrusted: number;
  hostnameMismatch: number;
  unreachable: number;
  noCertificate: number;
  unknown: number;
  managed: number;
  unmanaged: number;
  mismatch: number;
  expiring7: number;
  expiring30: number;
}

export interface CertificateOverview {
  capturedAtUtc: string | null;
  totals: CertificateTotals;
  targets: CertificateTarget[];
}

export interface CertificateSummary {
  id: number;
  name: string;
  source: string;
  status: string;
  subject: string;
  issuer: string;
  notBefore: string | null;
  notAfter: string | null;
  subjectAlternativeNames: string;
  hasPrivateKey: boolean;
  owner: string | null;
  autoRenew: boolean;
  renewalDays: number;
  environment: string | null;
  targetCount: number;
  updatedAt: string;
}

export interface CertificateVersion {
  id: number;
  thumbprint: string;
  notBefore: string | null;
  notAfter: string | null;
  issuer: string;
  subject: string;
  source: string;
  createdAt: string;
}

export interface CertificateDeployment {
  id: number;
  kind: string;
  haproxyInstanceId: number | null;
  serverId: number | null;
  target: string | null;
  path: string | null;
  keyPath: string | null;
  storageName: string | null;
  status: string;
  lastError: string | null;
  lastDeployedAt: string | null;
  lastDeployedBy: string | null;
}

export interface CertificateDetail {
  id: number;
  name: string;
  source: string;
  status: string;
  subject: string;
  issuer: string;
  serialNumber: string;
  thumbprint: string;
  notBefore: string | null;
  notAfter: string | null;
  subjectAlternativeNames: string;
  keyAlgorithm: string;
  hasPrivateKey: boolean;
  hasStoredKey: boolean;
  owner: string | null;
  notes: string | null;
  autoRenew: boolean;
  renewalDays: number;
  environment: string | null;
  createdAt: string;
  updatedAt: string;
  targets: CertificateTarget[];
  versions: CertificateVersion[];
  deployments: CertificateDeployment[];
}

export interface CertificateAdoptInput {
  owner?: string | null;
  notes?: string | null;
  autoRenew?: boolean | null;
  renewalDays?: number | null;
}

export interface CertificateGenerateInput {
  name?: string | null;
  commonName: string;
  sans: string[];
  keyAlgorithm: "RSA" | "ECDSA";
  keySize: number;
  validityDays: number;
  host?: string | null;
  port?: number | null;
  environment?: string | null;
  owner?: string | null;
  notes?: string | null;
  autoRenew: boolean;
  renewalDays?: number | null;
}

export interface AcmeChallenge {
  id: number;
  domain: string;
  type: string;
  token: string;
  keyAuthorization: string;
  txtRecordName: string;
  txtRecordValue: string;
  status: string;
  error: string | null;
}

export interface AcmeOrder {
  id: number;
  certificateId: number | null;
  domains: string;
  directoryUrl: string;
  challengeType: string;
  status: string;
  error: string | null;
  createdAt: string;
  completedAt: string | null;
  challenges: AcmeChallenge[];
}

export interface AcmeOrderInput {
  certificateId?: number | null;
  domains: string[];
  directoryUrl?: string | null;
  email?: string | null;
  challengeType?: string | null;
  autoRenew?: boolean;
  renewalDays?: number | null;
  environment?: string | null;
  owner?: string | null;
  notes?: string | null;
}

export function getAcmeOrders(): Promise<AcmeOrder[]> {
  return apiFetch<AcmeOrder[]>("/api/certificates/acme/orders");
}

export function createAcmeOrder(
  input: AcmeOrderInput,
  csrf: string,
): Promise<AcmeOrder> {
  return apiFetch<AcmeOrder>(
    "/api/certificates/acme/orders",
    { method: "POST", body: JSON.stringify(input) },
    csrf,
  );
}

export function validateAcmeOrder(
  id: number,
  csrf: string,
): Promise<AcmeOrder> {
  return apiFetch<AcmeOrder>(
    `/api/certificates/acme/orders/${id}/validate`,
    { method: "POST" },
    csrf,
  );
}

export function cancelAcmeOrder(id: number, csrf: string): Promise<AcmeOrder> {
  return apiFetch<AcmeOrder>(
    `/api/certificates/acme/orders/${id}/cancel`,
    { method: "POST" },
    csrf,
  );
}

export function getCertificateOverview(): Promise<CertificateOverview> {
  return apiFetch<CertificateOverview>("/api/certificates/overview");
}

export function listCertificates(): Promise<CertificateSummary[]> {
  return apiFetch<CertificateSummary[]>("/api/certificates");
}

export function getCertificate(id: number): Promise<CertificateDetail> {
  return apiFetch<CertificateDetail>(`/api/certificates/${id}`);
}

export function deleteCertificate(
  id: number,
  csrfToken: string,
): Promise<void> {
  return apiFetch<void>(
    `/api/certificates/${id}`,
    { method: "DELETE" },
    csrfToken,
  );
}

export function updateCertificateMetadata(
  id: number,
  input: CertificateAdoptInput,
  csrfToken: string,
): Promise<CertificateDetail> {
  return apiFetch<CertificateDetail>(
    `/api/certificates/${id}`,
    { method: "PUT", body: JSON.stringify(input) },
    csrfToken,
  );
}

export function refreshCertificates(
  csrf: string,
): Promise<{ started: boolean }> {
  return apiFetch<{ started: boolean }>(
    "/api/certificates/refresh",
    { method: "POST" },
    csrf,
  );
}

export function importCertificate(
  form: FormData,
  csrf: string,
): Promise<CertificateDetail> {
  return apiFetch<CertificateDetail>(
    "/api/certificates/import",
    { method: "POST", body: form },
    csrf,
  );
}

export interface CertificateInspection {
  subject: string;
  issuer: string;
  serialNumber: string;
  thumbprint: string;
  notBefore: string;
  notAfter: string;
  subjectAlternativeNames: string;
  keyAlgorithm: string;
  suggestedName: string;
  suggestedHost: string | null;
  hasPrivateKey: boolean;
  privateKeyMatches: boolean;
  privateKeyError: string | null;
}

export function inspectCertificate(
  form: FormData,
  csrf: string,
): Promise<CertificateInspection> {
  return apiFetch<CertificateInspection>(
    "/api/certificates/inspect",
    { method: "POST", body: form },
    csrf,
  );
}

export function generateCertificate(
  input: CertificateGenerateInput,
  csrf: string,
): Promise<CertificateDetail> {
  return apiFetch<CertificateDetail>(
    "/api/certificates/generate",
    { method: "POST", body: JSON.stringify(input) },
    csrf,
  );
}

export function adoptCertificate(
  targetId: number,
  body: CertificateAdoptInput,
  csrf: string,
): Promise<CertificateTarget> {
  return apiFetch<CertificateTarget>(
    `/api/certificates/targets/${targetId}/adopt`,
    { method: "POST", body: JSON.stringify(body) },
    csrf,
  );
}

export interface CertificateDeploymentInput {
  kind: "HaproxyStorage" | "HaproxyPath" | "NginxPath";
  haproxyInstanceId?: number;
  serverId?: number;
  storageName?: string;
  path?: string;
  configPath?: string | null;
  keyPath?: string;
}

export function createCertificateDeployment(
  certId: number,
  input: CertificateDeploymentInput,
  csrf: string,
): Promise<CertificateDeployment> {
  return apiFetch<CertificateDeployment>(
    `/api/certificates/${certId}/deployments`,
    { method: "POST", body: JSON.stringify(input) },
    csrf,
  );
}

export function deployCertificate(
  certId: number,
  deploymentId: number,
  csrf: string,
): Promise<CertificateDeployment> {
  return apiFetch<CertificateDeployment>(
    `/api/certificates/${certId}/deployments/${deploymentId}/deploy`,
    { method: "POST" },
    csrf,
  );
}

export function deleteCertificateDeployment(
  certId: number,
  deploymentId: number,
  csrf: string,
): Promise<void> {
  return apiFetch<void>(
    `/api/certificates/${certId}/deployments/${deploymentId}`,
    { method: "DELETE" },
    csrf,
  );
}

/** Scarica il PEM come blob autenticato e avvia il download del browser. */
export async function downloadCertificatePem(
  id: number,
  name: string,
): Promise<void> {
  const response = await fetch(`/api/certificates/${id}/download`, {
    credentials: "include",
  });
  if (!response.ok)
    throw new ApiError(
      response.status,
      `http_${response.status}`,
      response.statusText || `HTTP ${response.status}`,
    );
  const url = URL.createObjectURL(await response.blob());
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${name}.pem`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/** Esporta la chiave privata conservata come blob autenticato (SystemAdmin). */
export async function exportCertificateKey(
  id: number,
  name: string,
  csrf: string,
  reason: string,
): Promise<void> {
  const token = await apiFetch<{ token: string; expiresAtUtc: string }>(
    `/api/certificates/${id}/private-key/export-token`,
    { method: "POST" },
    csrf,
  );
  const response = await fetch(`/api/certificates/${id}/private-key/export`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      "X-CSRF-Token": csrf,
      "X-Export-Token": token.token,
    },
    body: JSON.stringify({ reason }),
  });
  if (!response.ok)
    throw new ApiError(
      response.status,
      `http_${response.status}`,
      response.statusText || `HTTP ${response.status}`,
    );
  const url = URL.createObjectURL(await response.blob());
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${name}.key.pem`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
