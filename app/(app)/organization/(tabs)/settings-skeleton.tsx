import { Skeleton } from "@/components/ui/skeleton";
import { FieldSkeleton, SettingsSectionSkeleton } from "@/components/shared/skeletons";
import { TabPageSkeleton } from "@/components/shared/tab-page";

const sub = "text-[13px] font-semibold";

// The Settings tab while it loads (the index page: see MineSkeleton in reports).
export function SettingsSkeleton() {
  return (
    <TabPageSkeleton label="organization settings">

      <SettingsSectionSkeleton
        title="Identity"
        description="How your organization appears in Dossier."
      >
        <FieldSkeleton label="Organization name" />
      </SettingsSectionSkeleton>

      <SettingsSectionSkeleton
        title="Schedule"
        description="When reports are due and which days count as working days."
      >
        <FieldSkeleton label="Time zone" control="w-full max-w-md" />
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-[13px] font-medium">Working days</span>
          <div className="flex flex-wrap gap-1.5">
            {Array.from({ length: 7 }, (_, i) => (
              <Skeleton key={i} className="h-9 w-12 rounded-lg" />
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Reports are expected on these days.
          </p>
        </div>
        <FieldSkeleton label="Report deadline" control="w-36" hint />
      </SettingsSectionSkeleton>

      <SettingsSectionSkeleton
        title="Attendance"
        description="Shift times, the grace period and fines used when attendance is marked."
      >
        <div className="flex flex-col gap-4">
          <h3 className={sub}>Grace period and leave</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldSkeleton
              label="Grace period (minutes)"
              hint="Minutes after shift start before lateness is recorded."
            />
            <FieldSkeleton
              label="Informed leaves per month"
              hint="Beyond this, absences count as uninformed."
            />
          </div>
        </div>
        <div className="flex flex-col gap-4 border-t border-edge pt-5">
          <h3 className={sub}>Fines (PKR)</h3>
          <div className="grid gap-4 sm:grid-cols-3">
            <FieldSkeleton label="Late" hint="After the grace period." />
            <FieldSkeleton label="Very late" hint="Significantly late arrival." />
            <FieldSkeleton label="Uninformed absence" hint="No advance notice given." />
          </div>
        </div>
        <div className="flex flex-col gap-4 border-t border-edge pt-5">
          <h3 className={sub}>Shifts</h3>
          <div className="grid gap-4 sm:grid-cols-3">
            <FieldSkeleton
              label="Full-time start"
              hint="The grace period counts from here."
            />
            <FieldSkeleton label="Part-time morning" />
            <FieldSkeleton label="Part-time evening" />
          </div>
        </div>
      </SettingsSectionSkeleton>
    </TabPageSkeleton>
  );
}
