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
      ? "border-red-300 bg-red-50 hover:bg-red-100"
      : totals.expiring > 0 || totals.unreachable > 0
        ? "border-amber-300 bg-amber-50 hover:bg-amber-100"
        : "border-slate-200 bg-white hover:bg-slate-50";

  return (
    <Link
      to="/certificates"
      className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4 ${tone}`}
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
