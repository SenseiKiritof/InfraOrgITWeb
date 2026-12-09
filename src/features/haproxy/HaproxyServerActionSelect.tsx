import type { HaproxyServerAction } from "../../lib/haproxy";
import { useI18n } from "../../lib/i18n";

export type HaproxyServerActionSelectProps = {
  backend: string;
  server: string;
  statsAvailable: boolean;
  canOperate: boolean;
  busy: boolean;
  onAction: (
    backend: string,
    server: string,
    action: HaproxyServerAction,
  ) => void;
};

export function HaproxyServerActionSelect({
  backend,
  server,
  statsAvailable,
  canOperate,
  busy,
  onAction,
}: HaproxyServerActionSelectProps) {
  const { t } = useI18n();
  return (
    <select
      value=""
      aria-label={t("haproxy.serverActions")}
      disabled={busy || !canOperate}
      title={canOperate ? undefined : t("haproxy.actionNotAllowed")}
      onChange={(event) => {
        const value = event.target.value;
        if (value) onAction(backend, server, value as HaproxyServerAction);
      }}
      className="rounded border border-slate-300 px-1.5 py-0.5 text-[10px] disabled:opacity-50"
    >
      <option value="">{t("haproxy.serverActions")}</option>
      <optgroup label={t("haproxy.actionState")}>
        <option value="ready">ready</option>
        <option value="drain">drain</option>
        <option value="maint">maint</option>
      </optgroup>
      <optgroup label={t("haproxy.actionCheck")}>
        <option value="check-on" disabled={!statsAvailable}>
          check-on
        </option>
        <option value="check-off" disabled={!statsAvailable}>
          check-off
        </option>
      </optgroup>
      <optgroup label={t("haproxy.actionForce")}>
        <option value="force-up" disabled={!statsAvailable}>
          force-up
        </option>
        <option value="force-nolb" disabled={!statsAvailable}>
          force-nolb
        </option>
        <option value="force-down" disabled={!statsAvailable}>
          force-down
        </option>
      </optgroup>
      <option value="shutdown" disabled={!statsAvailable}>
        shutdown
      </option>
    </select>
  );
}
