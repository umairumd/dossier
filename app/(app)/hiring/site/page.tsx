import { notFound } from "next/navigation";
import { SiteSettingsEditor } from "@/components/hiring/site-settings";
import { careersUrlFor } from "@/lib/hiring/careers-org";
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
  // The roles the site lists (open, with a published form); before any form is
  // published, the open roles stand in so the preview shows real titles.
  const open = openings.filter((opening) => opening.status === "open");
  const published = open.filter((opening) => opening.version !== null);
  const roles = (published.length ? published : open)
    .map((opening) => ({
      title: opening.title,
      workType: opening.workType,
      positions: (Object.keys(POSITION_TYPES) as (keyof typeof POSITION_TYPES)[]).filter((type) => opening.positionTypes.includes(type)).map((type) => POSITION_TYPES[type]),
    }));
  return (
    <div className="flex flex-col gap-6" data-page-wide="">
      <SiteSettingsEditor initial={site} careersUrl={careersUrlFor(profile.organization_id)} roles={roles} orgId={profile.organization_id ?? ""} />
    </div>
  );
}
