import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteSettingsEditor } from "@/components/hiring/site-settings";
import { careersBase } from "@/lib/hiring/links";
import { POSITION_TYPES } from "@/lib/hiring/schema";
import { getHiringOverview, getSiteSettings } from "@/lib/supabase/queries/admin/hiring";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";

export const metadata = { title: "Careers site" };

// The public careers site's look and words. The site reads them through
// the signed API, so saving here changes it without a redeploy.
export default async function CareersSitePage() {
  const profile = await getCurrentProfile();
  if (profile?.role !== "owner" && profile?.role !== "admin") notFound();
  const [{ site }, { openings }] = await Promise.all([getSiteSettings(), getHiringOverview()]);
  const roles = openings
    .filter((opening) => opening.status === "open" && opening.version !== null)
    .map((opening) => ({
      title: opening.title,
      workType: opening.workType,
      positions: (Object.keys(POSITION_TYPES) as (keyof typeof POSITION_TYPES)[]).filter((type) => opening.positionTypes.includes(type)).map((type) => POSITION_TYPES[type]),
    }));
  return (
    <div className="flex flex-col gap-6" data-page-wide="">
      <Link href="/hiring" className="w-fit text-sm text-muted-foreground underline-offset-4 hover:underline">
        ← Hiring
      </Link>
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Careers site</h1>
        <p className="text-sm text-muted-foreground">
          Every word, colour and logo on the public careers site, page by page. Roles appear there when they&apos;re taking applications with a published form; saved changes show within a minute.
        </p>
      </div>
      <SiteSettingsEditor initial={site} careersUrl={careersBase()} roles={roles} orgId={profile.organization_id ?? ""} />
    </div>
  );
}
