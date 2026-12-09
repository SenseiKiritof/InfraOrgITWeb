export type BulkActionSummary = {
  allOk: boolean;
  ok: number;
  failed: number;
  servers: string;
};

export function summarizeBulkAction(
  total: number,
  failedServers: string[],
): BulkActionSummary {
  const failed = failedServers.length;
  const shown = failedServers.slice(0, 3).join(", ");
  return {
    allOk: failed === 0,
    ok: total - failed,
    failed,
    servers: failedServers.length > 3 ? `${shown}, …` : shown,
  };
}
