import { formatDistanceToNow } from "date-fns";
import type { ReactNode } from "react";
import { RoleChip } from "@/components/shared/role-chip";
import { Card, CardContent, CardTitleHeader } from "@/components/ui/card";
import { formatDate } from "@/lib/helpers/dates";
import type { UserRole } from "@/types/profile";

export function DetailsCard({
  employee,
  showAdminFields = true,
  phone,
  action,
}: {
  employee: {
    id?: string;
    full_name?: string;
    email?: string | null;
    ask_me_about?: string | null;
    role: UserRole;
    employment_type: "full_time" | "part_time";
    is_remote: boolean;
    created_at: string;
    date_of_birth?: string | null;
    last_seen_at: string | null;
    last_sign_in_at?: string | null;
  };
  // Email comes from the service-role auth API and birthdays are
  // admin-only, so both stay hidden for team viewers.
  showAdminFields?: boolean;
  /** Team viewers: the person's phone number, when they have given one. */
  phone?: string | null;
  /** Owners and admins: an Edit button beside the title. */
  action?: ReactNode;
}) {
  return (
    <Card className="h-full">
      <CardTitleHeader title="Details" aside={action} />
      <CardContent className="flex flex-col gap-3">
        {showAdminFields && (
          <div className="flex flex-col gap-1">
            <p className="field-label">Email</p>
            <p className="break-all text-sm font-medium">
              {employee.email ?? "—"}
            </p>
          </div>
        )}
        {phone ? (
          <div className="flex flex-col gap-1">
            <p className="field-label">Phone</p>
            <a href={`tel:${phone.replace(/[^0-9+]/g, "")}`} className="text-sm font-medium hover:underline">
              {phone}
            </a>
          </div>
        ) : null}
        <div className="flex flex-col gap-1">
          <p className="field-label">Role</p>
          <RoleChip role={employee.role} />
        </div>
        <div className="flex flex-col gap-1">
          <p className="field-label">Employment</p>
          <p className="text-sm font-medium">
            {employee.employment_type === "part_time"
              ? "Part-time"
              : "Full-time"}
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <p className="field-label">Work location</p>
          <p className="text-sm font-medium">
            {employee.is_remote ? "Remote" : "On-site"}
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <p className="field-label">Member since</p>
          <p className="text-sm font-medium">
            {formatDate(employee.created_at.slice(0, 10))}
          </p>
        </div>
        {showAdminFields && employee.date_of_birth && (
          <div className="flex flex-col gap-1">
            <p className="field-label">Date of birth</p>
            <p className="text-sm font-medium">
              {formatDate(employee.date_of_birth)}
            </p>
          </div>
        )}
        <div className="flex flex-col gap-1">
          <p className="field-label">Last seen</p>
          <p className="text-sm font-medium">
            {(() => {
              const lastSeen =
                employee.last_seen_at ?? employee.last_sign_in_at;
              return lastSeen
                ? formatDistanceToNow(new Date(lastSeen), { addSuffix: true })
                : "Never";
            })()}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
