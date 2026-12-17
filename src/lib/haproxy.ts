import { ApiError, apiFetch } from "./api";

function configHeaders(version: number | null): HeadersInit {
  return version === null ? {} : { "If-Match": String(version) };
}

const divergenceQuery = (allow: boolean) =>
  allow ? "?allowClusterDivergence=true" : "";

/**
 * Runs a structured write. When the instance belongs to a cluster the API
 * answers 409 cluster_member: the caller confirms the divergence and the write
 * is retried once with allowClusterDivergence=true.
 */
export async function confirmClusterDivergence<T>(
  confirm: (message: string) => boolean,
  message: string,
  write: (allowDivergence: boolean) => Promise<T>,
): Promise<T> {
  try {
    return await write(false);
  } catch (cause) {
    if (!(cause instanceof ApiError) || cause.code !== "cluster_member")
      throw cause;
    if (!confirm(message)) throw cause;
    return await write(true);
  }
}

export interface HaproxyClusterConsistencyNode {
  instanceId: number;
  name: string;
  configHash: string | null;
  reason: string | null;
}

export interface HaproxyClusterConsistency {
  clusterId: number;
  consistent: boolean | null;
  nodes: HaproxyClusterConsistencyNode[];
}

export function getHaproxyClusterConsistency(
  clusterId: number,
): Promise<HaproxyClusterConsistency> {
  return apiFetch<HaproxyClusterConsistency>(
    `/api/haproxy/clusters/${clusterId}/consistency`,
  );
}

export function isConfigurationDrift(cause: unknown): boolean {
  return cause instanceof ApiError && cause.code === "configuration_drift";
}

export type HaproxyMonitoringChoice = "Undecided" | "Enabled" | "Disabled";
export type HaproxyDiscoveryStatus =
  | "Found"
  | "Inactive"
  | "CredentialsRequired"
  | "Unreachable"
  | "Ready";

/**
 * A discovered candidate whose monitoring choice was never answered: still
 * `Undecided` with no recorded change. "Non ora" sets `Disabled`, so the
 * prompt is not shown again.
 */
export function isHaproxyMonitoringPending(
  candidate: Pick<
    HaproxyDiscoveryItem,
    "monitoringChoice" | "monitoringChangedAt"
  >,
): boolean {
  return (
    candidate.monitoringChoice === "Undecided" &&
    candidate.monitoringChangedAt === null
  );
}

/** Candidate returned by `GET /api/haproxy/discovery`. */
export interface HaproxyDiscoveryItem {
  id: number;
  serverId: number;
  serverName: string;
  providerEnvironmentId: number;
  environmentLabel: string;
  name: string;
  baseUrl: string;
  transport: string;
  apiVersion: string;
  monitoringChoice: HaproxyMonitoringChoice;
  discoveryStatus: HaproxyDiscoveryStatus;
  detectedVersion: string | null;
  detectedConfigPath: string | null;
  lastSeenAt: string | null;
  monitoringChangedAt: string | null;
}

export interface HaproxyInstance {
  id: number;
  serverId: number;
  serverName: string;
  providerEnvironmentId: number;
  environmentLabel: string;
  serverApplicationId: number | null;
  clusterId: number | null;
  clusterName: string | null;
  /** HaRole of the linked ServerApplication: Primary or Secondary. */
  haRole?: string | null;
  name: string;
  baseUrl: string;
  transport: string;
  apiHost: string;
  apiPort: number;
  apiVersion: string;
  effectiveApiVersion: string | null;
  monitoringChoice: HaproxyMonitoringChoice;
  monitoringChangedAt: string | null;
  discoveryStatus: HaproxyDiscoveryStatus;
  detectedVersion: string | null;
  detectedConfigPath: string | null;
  lastSeenAt: string | null;
  lastTestAt: string | null;
  lastTestStatus: string | null;
  lastTestDetail: string | null;
  lastRefreshAt: string | null;
  lastRefreshStatus: string | null;
  lastRefreshDetail: string | null;
  routeCount: number;
  serverCount: number;
  certificateCount: number;
  username: string | null;
  statsUsername: string | null;
  statsBaseUrl: string | null;
  caPem: string | null;
  hasCredentials: boolean;
  allowSelfSigned: boolean;
  configurationVersion: number | null;
}

export function getHaproxyInstances(
  serverId?: number,
): Promise<HaproxyInstance[]> {
  const query = serverId === undefined ? "" : `?serverId=${serverId}`;
  return apiFetch<HaproxyInstance[]>(`/api/haproxy/instances${query}`);
}

export interface HaproxyRoute {
  id: number;
  frontend: string;
  bind: string;
  mode: string;
  host: string;
  path: string;
  backend: string;
  isDefault: boolean;
  rawCondition: string | null;
  configurationVersion: number | null;
  collectedAt: string;
  proxyRouteId: number | null;
  proxyRouteLabel: string | null;
  applicationName: string | null;
  hostPort: number | null;
}

export interface HaproxyServer {
  id: number;
  backend: string;
  server: string;
  address: string;
  status: string;
  checkStatus: string | null;
  weight: number | null;
  collectedAt: string;
  applicationNames: string[];
  configured?: boolean;
  runtime?: boolean;
  check?: string | null;
  backup?: boolean;
}

export function getHaproxyRoutes(id: number): Promise<HaproxyRoute[]> {
  return apiFetch<HaproxyRoute[]>(`/api/haproxy/instances/${id}/routes`);
}

export function getHaproxyServers(id: number): Promise<HaproxyServer[]> {
  return apiFetch<HaproxyServer[]>(`/api/haproxy/instances/${id}/servers`);
}

export interface HaproxyGlobalServer {
  instanceId: number;
  id: number;
  backend: string;
  server: string;
  address: string;
  status: string;
  checkStatus: string | null;
  weight: number | null;
  configured: boolean;
  runtime: boolean;
  check: string | null;
  backup: boolean;
  collectedAt: string;
}

export interface HaproxyGlobalMetrics {
  instanceId: number;
  name: string;
  points: HaproxyMetricPoint[];
}

export interface HaproxyOverviewLive {
  instanceId: number;
  serverId: number;
  name: string;
  serverName: string;
  at: string;
  series: unknown[];
  process: unknown;
}

export interface HaproxyProtocolLive {
  at: string;
  columns: string[];
  rows: string[][];
}

export function getHaproxyGlobalServers(
  serverId?: number,
): Promise<HaproxyGlobalServer[]> {
  const query = serverId === undefined ? "" : `?serverId=${serverId}`;
  return apiFetch<HaproxyGlobalServer[]>(`/api/haproxy/servers${query}`);
}

export function getHaproxyOverview(
  range: number,
): Promise<HaproxyGlobalMetrics[]> {
  return apiFetch<HaproxyGlobalMetrics[]>(
    `/api/haproxy/overview?range=${range}`,
  );
}

export function getHaproxyOverviewLive(): Promise<HaproxyOverviewLive[]> {
  return apiFetch<HaproxyOverviewLive[]>("/api/haproxy/overview/live");
}

export function getHaproxyProtocolLive(
  id: number,
): Promise<HaproxyProtocolLive> {
  return apiFetch<HaproxyProtocolLive>(
    `/api/haproxy/instances/${id}/protocol/live`,
  );
}

export interface HaproxyReload {
  id: string;
  reloadTimestamp: number;
  status: string;
  response?: string | null;
}

export interface HaproxyConfiguration {
  raw: string;
  global: Record<string, unknown> | null;
  defaults: Record<string, unknown>[];
  frontends: Record<string, unknown>[];
  backends: Record<string, unknown>[];
  reloads: HaproxyReload[];
  configurationVersion: number | null;
}

export function getHaproxyConfiguration(
  id: number,
): Promise<HaproxyConfiguration> {
  return apiFetch<HaproxyConfiguration>(
    `/api/haproxy/instances/${id}/configuration`,
  );
}

export interface HaproxyLiveSeries {
  kind: string;
  proxy: string;
  server: string;
  status: string;
  checkStatus: string | null;
  reqTotal: number;
  h4xx: number;
  h5xx: number;
  scur: number;
  qcur: number;
  rate: number;
  reqRate: number;
  rtime: number;
  ctime: number;
  ttime: number;
  bin: number;
  bout: number;
}

export interface HaproxyLiveSnapshot {
  at: string;
  series: HaproxyLiveSeries[];
  process: {
    uptime: number;
    currConns: number;
    cumConns: number;
    currSslConns: number;
    cumSslConns: number;
    maxConn: number;
    sessRate: number;
    connRate: number;
    tasks: number;
    runQueue: number;
    idlePct: number;
    threads: number;
    activePeers: number;
    connectedPeers: number;
  } | null;
}

export interface HaproxyMetricPoint {
  timestamp: string;
  req: number;
  h4xx: number;
  h5xx: number;
  bin: number;
  bout: number;
  scur: number;
  qcur: number;
  rtime: number;
  ctime: number;
  ttime: number;
  qtime: number;
}

export interface HaproxyMetricSeries {
  proxy: string;
  server: string;
  points: HaproxyMetricPoint[];
  inConfiguration: boolean;
}

export function getHaproxyMetricsSeries(
  id: number,
  minutes: number,
  kind = "server",
  summary = false,
): Promise<HaproxyMetricSeries[]> {
  const params = new URLSearchParams({
    minutes: String(minutes),
    kind,
  });
  if (summary) params.set("summary", "true");
  return apiFetch<HaproxyMetricSeries[]>(
    `/api/haproxy/instances/${id}/metrics/series?${params.toString()}`,
  );
}

export function getHaproxyLive(
  id: number,
): Promise<HaproxyLiveSnapshot | null> {
  return apiFetch<HaproxyLiveSnapshot | null>(
    `/api/haproxy/instances/${id}/live`,
  );
}

export function getHaproxyMetrics(
  id: number,
  minutes: number,
  kind = "frontend",
  proxy?: string,
  server?: string,
): Promise<HaproxyMetricPoint[]> {
  const params = new URLSearchParams({
    minutes: String(minutes),
    kind,
  });
  if (proxy) params.set("proxy", proxy);
  if (server) params.set("server", server);
  return apiFetch<HaproxyMetricPoint[]>(
    `/api/haproxy/instances/${id}/metrics?${params.toString()}`,
  );
}

export interface HaproxyProtocolMetrics {
  proxy: string;
  server: string;
  h2Req: number;
  h2Sess: number;
  h3Req: number;
  h3Sess: number;
  h2OpenConnections: number;
  h2BackendOpenStreams: number;
  h2ConnErrors: number;
  h2StreamErrors: number;
  quicHandshakeFail: number;
  quicDroppedPkt: number;
  quicLostPkt: number;
  quicSentPkt: number;
  quicRetryError: number;
  quicTooShortDgram: number;
  quicRxbufFull: number;
  quicSocketFull: number;
  h3VersionFallback: number;
  h3ProtocolErrors: number;
  quicTransportErrors: number;
  qpackEncoderErrors: number;
  qpackDecoderErrors: number;
  sslFailedHandshake: number;
  bucket: string;
}

export function getHaproxyProtocol(
  id: number,
): Promise<HaproxyProtocolMetrics[]> {
  return apiFetch<HaproxyProtocolMetrics[]>(
    `/api/haproxy/instances/${id}/protocol?kind=frontend`,
  );
}

export type HaproxyServerAction =
  | "ready"
  | "drain"
  | "maint"
  | "check-on"
  | "check-off"
  | "force-up"
  | "force-nolb"
  | "force-down"
  | "shutdown";

export function setHaproxyServerState(
  id: number,
  backend: string,
  server: string,
  action: HaproxyServerAction,
  csrfToken: string,
): Promise<void> {
  return apiFetch<void>(
    `/api/haproxy/instances/${id}/server-actions`,
    {
      method: "POST",
      body: JSON.stringify({ backend, server, action }),
    },
    csrfToken,
  );
}

export interface HaproxyCertificate {
  id: number;
  storageName: string;
  path: string;
  domains: string;
  issuer: string;
  notBefore: string | null;
  notAfter: string | null;
  size: number;
  collectedAt: string;
  expiring30: boolean;
  expiring7: boolean;
}

export function adoptHaproxyCertificate(
  id: number,
  name: string,
  csrfToken: string,
): Promise<{ certificateId: number; thumbprint: string; created: boolean }> {
  return apiFetch<{
    certificateId: number;
    thumbprint: string;
    created: boolean;
  }>(
    `/api/haproxy/instances/${id}/certificates/${encodeURIComponent(name)}/adopt`,
    { method: "POST" },
    csrfToken,
  );
}

export function getHaproxyCertificates(
  id: number,
): Promise<HaproxyCertificate[]> {
  return apiFetch<HaproxyCertificate[]>(
    `/api/haproxy/instances/${id}/certificates`,
  );
}

export function uploadHaproxyCertificate(
  id: number,
  file: File,
  csrfToken: string,
): Promise<void> {
  const form = new FormData();
  form.append("file", file);
  return apiFetch<void>(
    `/api/haproxy/instances/${id}/certificates`,
    { method: "POST", body: form },
    csrfToken,
  );
}

export function replaceHaproxyCertificate(
  id: number,
  name: string,
  file: File,
  csrfToken: string,
): Promise<void> {
  const form = new FormData();
  form.append("file", file);
  return apiFetch<void>(
    `/api/haproxy/instances/${id}/certificates/${encodeURIComponent(name)}`,
    { method: "PUT", body: form },
    csrfToken,
  );
}

export function deleteHaproxyCertificate(
  id: number,
  name: string,
  csrfToken: string,
): Promise<void> {
  return apiFetch<void>(
    `/api/haproxy/instances/${id}/certificates/${encodeURIComponent(name)}`,
    { method: "DELETE" },
    csrfToken,
  );
}

export interface HaproxyCluster {
  id: number;
  providerEnvironmentId: number;
  name: string;
  mode: "active-active" | "active-passive";
  vip: string | null;
  notes: string | null;
  instanceCount: number;
  divergent: boolean;
  lastPlanId: number | null;
}

export function getHaproxyClusters(): Promise<HaproxyCluster[]> {
  return apiFetch<HaproxyCluster[]>("/api/haproxy/clusters");
}

export function createHaproxyCluster(
  providerEnvironmentId: number,
  name: string,
  csrfToken: string,
  mode: HaproxyCluster["mode"] = "active-active",
  vip: string | null = null,
  notes: string | null = null,
): Promise<HaproxyCluster> {
  return apiFetch<HaproxyCluster>(
    "/api/haproxy/clusters",
    {
      method: "POST",
      body: JSON.stringify({ providerEnvironmentId, name, mode, vip, notes }),
    },
    csrfToken,
  );
}

export function updateHaproxyCluster(
  id: number,
  name: string,
  mode: HaproxyCluster["mode"],
  vip: string | null,
  notes: string | null,
  csrfToken: string,
): Promise<HaproxyCluster> {
  return apiFetch<HaproxyCluster>(
    `/api/haproxy/clusters/${id}`,
    { method: "PUT", body: JSON.stringify({ name, mode, vip, notes }) },
    csrfToken,
  );
}

export function deleteHaproxyCluster(
  id: number,
  csrfToken: string,
): Promise<void> {
  return apiFetch<void>(
    `/api/haproxy/clusters/${id}`,
    { method: "DELETE" },
    csrfToken,
  );
}

export interface HaproxyBindingProject {
  id: number;
  name: string;
}

export interface HaproxyRouteBinding {
  id: number;
  haproxyInstanceId: number;
  instanceName: string;
  haproxyRouteSnapshotId: number;
  host: string;
  path: string;
  backend: string;
  proxyRouteId: number | null;
  proxyRouteRoute: string | null;
  proxyRouteVirtualHost: string | null;
  applicationId: number | null;
  status: "Suggested" | "Confirmed" | "Ignored";
  decidedBy: string | null;
  decidedAt: string | null;
  /** Progetti derivati da ApplicationEnvironment.Hostname + Project.Applications. */
  projects: HaproxyBindingProject[];
  projectUnmatched: boolean;
}

/** A ProxyRoute the admin can assign to a binding. */
export interface HaproxyRouteChoice {
  id: number;
  route: string;
  virtualHost: string | null;
}

export function getHaproxyRouteChoices(
  query: string,
): Promise<HaproxyRouteChoice[]> {
  const suffix =
    query.trim() === "" ? "" : `?query=${encodeURIComponent(query.trim())}`;
  return apiFetch<HaproxyRouteChoice[]>(
    `/api/haproxy/bindings/routes${suffix}`,
  );
}

export function confirmHaproxyBindings(
  bindingIds: number[],
  csrf: string,
): Promise<{ confirmed: number; skipped: number }> {
  return apiFetch<{ confirmed: number; skipped: number }>(
    "/api/haproxy/bindings/confirm",
    { method: "POST", body: JSON.stringify({ bindingIds }) },
    csrf,
  );
}

export function getHaproxyBindings(): Promise<HaproxyRouteBinding[]> {
  return apiFetch<HaproxyRouteBinding[]>("/api/haproxy/bindings");
}

export function decideHaproxyBinding(
  bindingId: number,
  status: "Confirmed" | "Ignored",
  proxyRouteId: number | null,
  csrf: string,
): Promise<void> {
  return apiFetch<void>(
    `/api/haproxy/bindings/${bindingId}`,
    { method: "PUT", body: JSON.stringify({ status, proxyRouteId }) },
    csrf,
  );
}

export interface HaproxyClusterNodePreview {
  instanceId: number;
  instanceName: string;
  diff: HaproxyChangeDiffLine[];
  warnings: string[];
}

export function previewHaproxyClusterChange(
  instanceId: number,
  clusterId: number,
  input: HaproxyConfigInput,
  csrf: string,
  configurationVersion: number | null,
): Promise<{
  planId: number;
  expiresAt: string;
  nodes: HaproxyClusterNodePreview[];
}> {
  return apiFetch(
    `/api/haproxy/instances/${instanceId}/changes/preview?clusterId=${clusterId}`,
    {
      method: "POST",
      body: JSON.stringify(input),
      headers: configHeaders(configurationVersion),
    },
    csrf,
  );
}

export interface HaproxyClusterNodeResult {
  instanceId: number;
  instanceName: string;
  nodeState: string;
  error: string | null;
}

export interface HaproxyClusterPlan {
  planId: number;
  clusterId: number;
  status: string;
  expiresAt: string;
  nodes: HaproxyClusterNodeResult[];
}

export function applyHaproxyClusterPlan(
  planId: number,
  canaryInstanceId: number | null,
  healthCheckTimeoutSeconds: number | null,
  csrfToken: string,
): Promise<HaproxyClusterPlan> {
  const query = new URLSearchParams();
  if (canaryInstanceId !== null)
    query.set("canaryInstanceId", String(canaryInstanceId));
  if (healthCheckTimeoutSeconds !== null)
    query.set("healthCheckTimeoutSeconds", String(healthCheckTimeoutSeconds));
  const suffix = query.toString() === "" ? "" : `?${query.toString()}`;
  return apiFetch<HaproxyClusterPlan>(
    `/api/haproxy/changes/${planId}/apply${suffix}`,
    { method: "POST" },
    csrfToken,
  );
}

export interface HaproxyClusterActionNode {
  instanceId: number;
  instanceName: string;
  succeeded: boolean;
  error: string | null;
}

export function runHaproxyClusterAction(
  clusterId: number,
  backend: string,
  server: string,
  action: string,
  instanceId: number | null,
  csrfToken: string,
): Promise<{
  clusterId: number;
  activeInstanceId: number | null;
  nodes: HaproxyClusterActionNode[];
}> {
  return apiFetch(
    `/api/haproxy/clusters/${clusterId}/status`,
    {
      method: "POST",
      body: JSON.stringify({ backend, server, action, instanceId }),
    },
    csrfToken,
  );
}

export function setHaproxyMonitoring(
  id: number,
  choice: HaproxyMonitoringChoice,
  csrfToken: string,
): Promise<void> {
  return apiFetch<void>(
    `/api/haproxy/instances/${id}/monitoring`,
    { method: "PUT", body: JSON.stringify({ choice }) },
    csrfToken,
  );
}

export function runHaproxyDiscovery(
  serverId: number | null,
  csrfToken: string,
): Promise<{ started: boolean }> {
  const query = serverId === null ? "" : `?serverId=${serverId}`;
  return apiFetch<{ started: boolean }>(
    `/api/haproxy/discovery/run${query}`,
    { method: "POST" },
    csrfToken,
  );
}

/** Candidates found by discovery, already filtered by the backend. */
export function getHaproxyDiscovery(): Promise<HaproxyDiscoveryItem[]> {
  return apiFetch<HaproxyDiscoveryItem[]>("/api/haproxy/discovery");
}

export interface HaproxyInstanceCreate extends HaproxySettings {
  serverId: number;
}

export function createHaproxyInstance(
  input: HaproxyInstanceCreate,
  csrfToken: string,
): Promise<void> {
  return apiFetch<void>(
    "/api/haproxy/instances",
    { method: "POST", body: JSON.stringify(input) },
    csrfToken,
  );
}

export function deleteHaproxyInstance(
  id: number,
  csrfToken: string,
): Promise<void> {
  return apiFetch<void>(
    `/api/haproxy/instances/${id}`,
    { method: "DELETE" },
    csrfToken,
  );
}

export interface HaproxySettings {
  name: string;
  baseUrl: string;
  transport: "Direct" | "SshForward";
  apiHost: string;
  apiPort: number;
  apiVersion: string;
  username: string;
  statsUsername: string;
  statsBaseUrl: string;
  caPem: string;
  allowSelfSigned: boolean;
  serverApplicationId: number | null;
  clusterId: number | null;
}

export function updateHaproxySettings(
  id: number,
  settings: HaproxySettings,
  csrfToken: string,
): Promise<void> {
  return apiFetch<void>(
    `/api/haproxy/instances/${id}`,
    { method: "PUT", body: JSON.stringify(settings) },
    csrfToken,
  );
}

export function updateHaproxySecrets(
  id: number,
  secrets: {
    password?: string;
    statsPassword?: string;
    clearPassword?: boolean;
    clearStatsPassword?: boolean;
  },
  csrfToken: string,
): Promise<void> {
  return apiFetch<void>(
    `/api/haproxy/instances/${id}/secrets`,
    { method: "PUT", body: JSON.stringify(secrets) },
    csrfToken,
  );
}

export function testHaproxyInstance(
  id: number,
  csrfToken: string,
): Promise<{
  apiVersion: string;
  haproxyVersion: string | null;
  statsRows: number;
  at: string;
}> {
  return apiFetch<{
    apiVersion: string;
    haproxyVersion: string | null;
    statsRows: number;
    at: string;
  }>(`/api/haproxy/instances/${id}/test`, { method: "POST" }, csrfToken);
}

export interface HaproxyConfigInput {
  frontendName: string | null;
  newFrontend: boolean;
  frontendMode: "http" | "tcp" | null;
  bind: string | null;
  backendName: string;
  newBackend: boolean;
  backendMode: "http" | "tcp" | null;
  serverName: string | null;
  serverAddress: string | null;
  serverPort: number | null;
  host: string | null;
  path: string | null;
  bindSsl?: boolean;
  sslCertificate?: string | null;
  alpn?: string | null;
}

export interface HaproxyDeployment {
  serverId: number;
  serverName: string;
  serverAddress: string;
  hostPort: number | null;
  applicationName: string | null;
}

export function getHaproxyDeployments(
  id: number,
): Promise<HaproxyDeployment[]> {
  return apiFetch<HaproxyDeployment[]>(
    `/api/haproxy/instances/${id}/deployments`,
  );
}

export interface HaproxyConfigResult {
  reloadId: string | null;
  status: string;
}

export function applyHaproxyConfig(
  instanceId: number,
  input: HaproxyConfigInput,
  csrf: string,
  configurationVersion: number | null,
): Promise<HaproxyConfigResult> {
  return apiFetch<HaproxyConfigResult>(
    `/api/haproxy/instances/${instanceId}/config`,
    {
      method: "POST",
      body: JSON.stringify(input),
      headers: configHeaders(configurationVersion),
    },
    csrf,
  );
}

export interface HaproxyChangeDiffLine {
  type: "same" | "add" | "remove";
  text: string;
}

export interface HaproxyChangePreview {
  planId: number;
  expiresAt: string;
  diff: HaproxyChangeDiffLine[];
  warnings: string[];
}

export interface HaproxyChangeApplyResult {
  planId: number;
  status: string;
}

export function previewHaproxyChange(
  instanceId: number,
  input: HaproxyConfigInput,
  csrf: string,
  configurationVersion: number | null,
): Promise<HaproxyChangePreview> {
  return apiFetch<HaproxyChangePreview>(
    `/api/haproxy/instances/${instanceId}/changes/preview`,
    {
      method: "POST",
      body: JSON.stringify(input),
      headers: configHeaders(configurationVersion),
    },
    csrf,
  );
}

export function previewHaproxyRawChange(
  id: number,
  raw: string,
  csrf: string,
  configurationVersion: number | null,
): Promise<HaproxyChangePreview> {
  return apiFetch<HaproxyChangePreview>(
    `/api/haproxy/instances/${id}/raw/changes/preview`,
    {
      method: "POST",
      body: JSON.stringify({ raw }),
      headers: configHeaders(configurationVersion),
    },
    csrf,
  );
}

export function previewHaproxyListenChange(
  id: number,
  name: string,
  block: string,
  csrf: string,
  configurationVersion: number | null,
): Promise<HaproxyChangePreview> {
  return apiFetch<HaproxyChangePreview>(
    `/api/haproxy/instances/${id}/listen/changes/preview`,
    {
      method: "POST",
      body: JSON.stringify({ name, block }),
      headers: configHeaders(configurationVersion),
    },
    csrf,
  );
}

export function applyHaproxyChangePlan(
  planId: number,
  csrf: string,
): Promise<HaproxyChangeApplyResult> {
  return apiFetch<HaproxyChangeApplyResult>(
    `/api/haproxy/changes/${planId}/apply`,
    { method: "POST" },
    csrf,
  );
}

export interface HaproxySnapshot {
  id: number;
  haproxyInstanceId: number;
  createdAt: string;
  createdBy: string | null;
  configurationVersion: number | null;
  reason: string | null;
  planId: number | null;
}

export function getHaproxySnapshots(
  instanceId: number,
): Promise<HaproxySnapshot[]> {
  return apiFetch<HaproxySnapshot[]>(
    `/api/haproxy/snapshots?instanceId=${instanceId}`,
  );
}

export function rollbackHaproxySnapshot(
  snapshotId: number,
  csrf: string,
  configurationVersion: number | null,
): Promise<HaproxyConfigResult> {
  return apiFetch<HaproxyConfigResult>(
    `/api/haproxy/snapshots/${snapshotId}/rollback`,
    { method: "POST", headers: configHeaders(configurationVersion) },
    csrf,
  );
}

export interface HaproxyRouteKey {
  frontend: string;
  bind: string;
  mode: string;
  host: string;
  path: string;
  backend: string;
  isDefault: boolean;
  rawCondition: string | null;
}

export interface HaproxyRouteUpdateInput {
  host: string;
  path: string;
  backendName: string;
}

export function updateHaproxyRoute(
  instanceId: number,
  key: HaproxyRouteKey,
  input: HaproxyRouteUpdateInput,
  csrf: string,
  configurationVersion: number | null,
  allowClusterDivergence = false,
): Promise<HaproxyConfigResult> {
  return apiFetch<HaproxyConfigResult>(
    `/api/haproxy/instances/${instanceId}/routes${divergenceQuery(allowClusterDivergence)}`,
    {
      method: "PUT",
      body: JSON.stringify({ key, input }),
      headers: configHeaders(configurationVersion),
    },
    csrf,
  );
}

export function deleteHaproxyRoute(
  instanceId: number,
  key: HaproxyRouteKey,
  csrf: string,
  configurationVersion: number | null,
  allowClusterDivergence = false,
): Promise<HaproxyConfigResult> {
  return apiFetch<HaproxyConfigResult>(
    `/api/haproxy/instances/${instanceId}/routes${divergenceQuery(allowClusterDivergence)}`,
    {
      method: "DELETE",
      body: JSON.stringify(key),
      headers: configHeaders(configurationVersion),
    },
    csrf,
  );
}

export interface HaproxyBindInput {
  address: string | null;
  port: number;
  ssl: boolean;
  sslCertificate: string | null;
  alpn: string | null;
}

export interface HaproxyFrontendUpdateInput {
  mode: "http" | "tcp";
  defaultBackend: string | null;
}

export function updateHaproxyFrontend(
  instanceId: number,
  frontend: string,
  input: HaproxyFrontendUpdateInput,
  csrf: string,
  configurationVersion: number | null,
  allowClusterDivergence = false,
): Promise<HaproxyConfigResult> {
  return apiFetch<HaproxyConfigResult>(
    `/api/haproxy/instances/${instanceId}/frontends/${encodeURIComponent(frontend)}${divergenceQuery(allowClusterDivergence)}`,
    {
      method: "PUT",
      body: JSON.stringify(input),
      headers: configHeaders(configurationVersion),
    },
    csrf,
  );
}

export function createHaproxyBind(
  instanceId: number,
  frontend: string,
  input: HaproxyBindInput,
  csrf: string,
  configurationVersion: number | null,
  allowClusterDivergence = false,
): Promise<HaproxyConfigResult> {
  return apiFetch<HaproxyConfigResult>(
    `/api/haproxy/instances/${instanceId}/frontends/${encodeURIComponent(frontend)}/binds${divergenceQuery(allowClusterDivergence)}`,
    {
      method: "POST",
      body: JSON.stringify(input),
      headers: configHeaders(configurationVersion),
    },
    csrf,
  );
}

export function updateHaproxyBind(
  instanceId: number,
  frontend: string,
  bindName: string,
  input: HaproxyBindInput,
  csrf: string,
  configurationVersion: number | null,
  allowClusterDivergence = false,
): Promise<HaproxyConfigResult> {
  return apiFetch<HaproxyConfigResult>(
    `/api/haproxy/instances/${instanceId}/frontends/${encodeURIComponent(frontend)}/binds/${encodeURIComponent(bindName)}${divergenceQuery(allowClusterDivergence)}`,
    {
      method: "PUT",
      body: JSON.stringify(input),
      headers: configHeaders(configurationVersion),
    },
    csrf,
  );
}

export function deleteHaproxyBind(
  instanceId: number,
  frontend: string,
  bindName: string,
  csrf: string,
  configurationVersion: number | null,
  allowClusterDivergence = false,
): Promise<HaproxyConfigResult> {
  return apiFetch<HaproxyConfigResult>(
    `/api/haproxy/instances/${instanceId}/frontends/${encodeURIComponent(frontend)}/binds/${encodeURIComponent(bindName)}${divergenceQuery(allowClusterDivergence)}`,
    {
      method: "DELETE",
      headers: configHeaders(configurationVersion),
    },
    csrf,
  );
}

export interface HaproxyBackendUpdateInput {
  mode: "http" | "tcp";
  balance?: HaproxyBackendBalance | null;
  connectTimeoutMs?: number | null;
  serverTimeoutMs?: number | null;
  tunnelTimeoutMs?: number | null;
  forwardFor?: boolean | null;
}

export type HaproxyBackendBalance =
  | "roundrobin"
  | "static-rr"
  | "leastconn"
  | "first"
  | "source"
  | "random";

export interface HaproxyBackendCreateInput {
  name: string;
  mode: "http" | "tcp";
  balance?: HaproxyBackendBalance | null;
  connectTimeoutMs?: number | null;
  serverTimeoutMs?: number | null;
  tunnelTimeoutMs?: number | null;
  forwardFor?: boolean | null;
}

export interface HaproxyServerInput {
  name: string;
  address: string;
  port: number;
  checkEnabled: boolean;
  weight: number | null;
  backup: boolean;
  ssl?: boolean;
  verify?: "none" | "required" | "";
  sni?: string;
}

export interface HaproxyHealthCheckInput {
  type: "http" | "tcp" | "none";
  method?: string | null;
  uri?: string | null;
  host?: string | null;
  expectedStatus?: string | null;
}

export function createHaproxyBackend(
  instanceId: number,
  input: HaproxyBackendCreateInput,
  csrf: string,
  configurationVersion: number | null,
  allowClusterDivergence = false,
): Promise<HaproxyConfigResult> {
  return apiFetch<HaproxyConfigResult>(
    `/api/haproxy/instances/${instanceId}/backends${divergenceQuery(allowClusterDivergence)}`,
    {
      method: "POST",
      body: JSON.stringify(input),
      headers: configHeaders(configurationVersion),
    },
    csrf,
  );
}

export function deleteHaproxyBackend(
  instanceId: number,
  backend: string,
  csrf: string,
  configurationVersion: number | null,
  allowClusterDivergence = false,
): Promise<HaproxyConfigResult> {
  return apiFetch<HaproxyConfigResult>(
    `/api/haproxy/instances/${instanceId}/backends/${encodeURIComponent(backend)}${divergenceQuery(allowClusterDivergence)}`,
    {
      method: "DELETE",
      headers: configHeaders(configurationVersion),
    },
    csrf,
  );
}

export function updateHaproxyBackend(
  instanceId: number,
  backend: string,
  input: HaproxyBackendUpdateInput,
  csrf: string,
  configurationVersion: number | null,
  allowClusterDivergence = false,
): Promise<HaproxyConfigResult> {
  return apiFetch<HaproxyConfigResult>(
    `/api/haproxy/instances/${instanceId}/backends/${encodeURIComponent(backend)}${divergenceQuery(allowClusterDivergence)}`,
    {
      method: "PUT",
      body: JSON.stringify(input),
      headers: configHeaders(configurationVersion),
    },
    csrf,
  );
}

export function createHaproxyServer(
  instanceId: number,
  backend: string,
  input: HaproxyServerInput,
  csrf: string,
  configurationVersion: number | null,
  allowClusterDivergence = false,
): Promise<HaproxyConfigResult> {
  return apiFetch<HaproxyConfigResult>(
    `/api/haproxy/instances/${instanceId}/backends/${encodeURIComponent(backend)}/servers${divergenceQuery(allowClusterDivergence)}`,
    {
      method: "POST",
      body: JSON.stringify(input),
      headers: configHeaders(configurationVersion),
    },
    csrf,
  );
}

export function updateHaproxyServer(
  instanceId: number,
  backend: string,
  serverName: string,
  input: HaproxyServerInput,
  csrf: string,
  configurationVersion: number | null,
  allowClusterDivergence = false,
): Promise<HaproxyConfigResult> {
  return apiFetch<HaproxyConfigResult>(
    `/api/haproxy/instances/${instanceId}/backends/${encodeURIComponent(backend)}/servers/${encodeURIComponent(serverName)}${divergenceQuery(allowClusterDivergence)}`,
    {
      method: "PUT",
      body: JSON.stringify(input),
      headers: configHeaders(configurationVersion),
    },
    csrf,
  );
}

export function deleteHaproxyServer(
  instanceId: number,
  backend: string,
  serverName: string,
  csrf: string,
  configurationVersion: number | null,
  allowClusterDivergence = false,
): Promise<HaproxyConfigResult> {
  return apiFetch<HaproxyConfigResult>(
    `/api/haproxy/instances/${instanceId}/backends/${encodeURIComponent(backend)}/servers/${encodeURIComponent(serverName)}${divergenceQuery(allowClusterDivergence)}`,
    {
      method: "DELETE",
      headers: configHeaders(configurationVersion),
    },
    csrf,
  );
}

export interface HaproxyServerDeleteTarget {
  backend: string;
  server: string;
}

export function deleteHaproxyServers(
  instanceId: number,
  targets: HaproxyServerDeleteTarget[],
  csrf: string,
  configurationVersion: number | null,
  allowClusterDivergence = false,
): Promise<HaproxyConfigResult> {
  return apiFetch<HaproxyConfigResult>(
    `/api/haproxy/instances/${instanceId}/servers/delete${divergenceQuery(allowClusterDivergence)}`,
    {
      method: "POST",
      body: JSON.stringify(targets),
      headers: configHeaders(configurationVersion),
    },
    csrf,
  );
}

export function updateHaproxyHealthCheck(
  instanceId: number,
  backend: string,
  input: HaproxyHealthCheckInput,
  csrf: string,
  configurationVersion: number | null,
  allowClusterDivergence = false,
): Promise<HaproxyConfigResult> {
  return apiFetch<HaproxyConfigResult>(
    `/api/haproxy/instances/${instanceId}/backends/${encodeURIComponent(backend)}/health-check${divergenceQuery(allowClusterDivergence)}`,
    {
      method: "PUT",
      body: JSON.stringify(input),
      headers: configHeaders(configurationVersion),
    },
    csrf,
  );
}

export function refreshHaproxyInstance(
  id: number,
  csrfToken: string,
): Promise<{ routes: number; servers: number; refreshedAt: string }> {
  return apiFetch<{ routes: number; servers: number; refreshedAt: string }>(
    `/api/haproxy/instances/${id}/refresh`,
    { method: "POST" },
    csrfToken,
  );
}

export interface HaproxyRawConfig {
  raw: string;
  configurationVersion: number | null;
}

export function getHaproxyRaw(id: number): Promise<HaproxyRawConfig> {
  return apiFetch<HaproxyRawConfig>(`/api/haproxy/instances/${id}/raw`);
}

export function validateHaproxyRaw(
  id: number,
  raw: string,
  csrf: string,
): Promise<{ valid: boolean }> {
  return apiFetch<{ valid: boolean }>(
    `/api/haproxy/instances/${id}/raw/validate`,
    { method: "POST", body: JSON.stringify({ raw }) },
    csrf,
  );
}

export function applyHaproxyRaw(
  id: number,
  raw: string,
  csrf: string,
  configurationVersion: number | null,
): Promise<HaproxyConfigResult> {
  return apiFetch<HaproxyConfigResult>(
    `/api/haproxy/instances/${id}/raw`,
    {
      method: "PUT",
      body: JSON.stringify({ raw }),
      headers: configHeaders(configurationVersion),
    },
    csrf,
  );
}
