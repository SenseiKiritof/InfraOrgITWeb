import { apiFetch } from "./api";

export type MonitoringStatus =
  | "Ok"
  | "Warning"
  | "Critical"
  | "Offline"
  | "Unknown";

export type MonitoringIssue = "cpu" | "memory" | "swap" | "disk" | "load";

export interface MonitoringThresholds {
  cpuWarningPercent: number;
  cpuCriticalPercent: number;
  memoryWarningPercent: number;
  memoryCriticalPercent: number;
  swapWarningPercent: number;
  swapCriticalPercent: number;
  diskWarningPercent: number;
  diskCriticalPercent: number;
  loadWarningPerCore: number;
  loadCriticalPerCore: number;
}

export interface MonitoringTotals {
  cpuCores: number;
  cpuCoresUsed: number;
  cpuPercent: number;
  memoryTotalMb: number;
  memoryUsedMb: number;
  memoryPercent: number;
  swapTotalMb: number;
  swapUsedMb: number;
  swapPercent: number;
  diskTotalGb: number;
  diskUsedGb: number;
  diskPercent: number;
  servers: number;
  online: number;
  warning: number;
  critical: number;
  offline: number;
  unknown: number;
}

export interface MonitoringServer {
  id: number;
  name: string;
  ipAddress: string;
  environment: string;
  status: MonitoringStatus;
  issues: MonitoringIssue[];
  error: string | null;
  cpuPercent: number | null;
  cpuCores: number | null;
  memoryUsedMb: number | null;
  memoryTotalMb: number | null;
  memoryPercent: number | null;
  swapUsedMb: number | null;
  swapTotalMb: number | null;
  swapPercent: number | null;
  diskUsedGb: number | null;
  diskTotalGb: number | null;
  diskPercent: number | null;
  load1: number | null;
  load5: number | null;
  load15: number | null;
  uptimeSeconds: number | null;
  processCount: number | null;
  capturedAtUtc: string | null;
}

export interface MonitoringOverview {
  capturedAtUtc: string | null;
  thresholds: MonitoringThresholds;
  totals: MonitoringTotals;
  servers: MonitoringServer[];
}

export type MonitoringMinutes = 60 | 1440 | 10080;

export interface MonitoringSeriesPoint {
  bucket: string;
  cpuPercent: number | null;
  memoryUsedMb: number | null;
  memoryTotalMb: number | null;
  memoryPercent: number | null;
  diskUsedGb: number | null;
  diskTotalGb: number | null;
  diskPercent: number | null;
  servers: number;
}

export interface MonitoringSeries {
  resolutionMinutes: 1 | 5;
  points: MonitoringSeriesPoint[];
}

export function getMonitoringOverview(): Promise<MonitoringOverview> {
  return apiFetch<MonitoringOverview>("/api/monitoring/overview");
}

export function getMonitoringSeries(
  minutes: MonitoringMinutes,
): Promise<MonitoringSeries> {
  return apiFetch<MonitoringSeries>(
    `/api/monitoring/series?minutes=${minutes}`,
  );
}
