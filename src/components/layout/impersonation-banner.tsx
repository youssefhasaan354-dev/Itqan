import { ShieldAlert } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { stopImpersonationAction } from "@/features/admin/rbac-actions";

interface ImpersonationBannerProps {
  targetName: string;
  targetEmail: string;
  targetRoleAr: string;
}

export async function ImpersonationBanner({
  targetName,
  targetEmail,
  targetRoleAr,
}: ImpersonationBannerProps) {
  const t = await getTranslations("admin.impersonation");

  return (
    <div
      role="status"
      className="sticky top-0 z-50 border-b border-amber-500/50 bg-amber-950 px-4 py-2 text-xs text-amber-100"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-amber-400" aria-hidden="true" />
          <span>
            {t("bannerPrefix")}{" "}
            <strong className="font-semibold text-white">
              {targetName || targetEmail}
            </strong>{" "}
            ({targetRoleAr})
          </span>
        </div>
        <form action={stopImpersonationAction}>
          <button
            type="submit"
            className="rounded-full bg-amber-400 px-3 py-1 text-xs font-bold text-amber-950 transition-opacity hover:opacity-90"
          >
            {t("stopAction")}
          </button>
        </form>
      </div>
    </div>
  );
}
