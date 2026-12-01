import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { getCertificateOverview } from "../../lib/certificates";
import { useI18n } from "../../lib/i18n";

export function HomeCertificates() {
  const { t } = useI18n();
  const overview = useQuery({
    queryKey: ["certificates", "overview"],
    queryFn: getCertificateOverview,
    refetchInterval: 60000,
  });

  const totals = overview.data?.totals;
  if (overview.isLoading || overview.error || !totals) return null;
  if (totals.targets === 0) return null;

  const tone =
    totals.expired > 0
      ? "border-red-300"
      : totals.expiring > 0 || totals.unreachable > 0
        ? "border-amber-300"
        : "border-slate-200";

  return (
    <Link
      to="/certificates"
      className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-white p-4 hover:bg-slate-50 ${tone}`}
    >
      <span className="text-sm font-medium text-slate-900">
        {t("home.certificates.title")}
      </span>
      <span className="text-xs text-slate-600">
        {t("home.certificates.summary", {
          expiring: totals.expiring,
          expired: totals.expired,
          unreachable: totals.unreachable,
        })}
      </span>
      <span className="text-xs font-medium underline">
        {t("home.certificates.open")}
      </span>
    </Link>
  );
}
