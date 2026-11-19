"use client";

import { Pencil } from "lucide-react";
import { PersonTags } from "@/components/shared/person-tags";
import { Badge } from "@/components/ui/badge";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { RoleChip } from "@/components/shared/role-chip";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function ProfileHeader({
  userId,
  name,
  designation,
  departmentNames,
  isRemote,
  employmentType,
  avatar,
  avatarSize = "lg",
  roleLabel,
  joinedLabel,
  roleBadge,
  notes,
  interactive,
  onCustomise,
  onCustomisePrefetch,
}: {
  userId?: string;
  name: string;
  designation?: string | null;
  departmentNames?: string[];
  isRemote?: boolean;
  employmentType?: "full_time" | "part_time";
  avatar?: unknown;
  avatarSize?: "md" | "lg" | "xl" | "2xl";
  roleLabel?: string;
  joinedLabel?: string;
  /** Profile pages: the person's role, shown as the first badge. */
  roleBadge?: string;
  /** Profile pages: short facts worth a badge ("Invited", "Not in daily reports"). */
  notes?: string[];
  interactive?: boolean;
  /** Settings only: the avatar opens Customise buddy. */
  onCustomise?: () => void;
  /** Warm the customise dialog before the pencil or Customise is clicked. */
  onCustomisePrefetch?: () => void;
}) {
  const showDetailPills = Boolean(roleLabel);
  const avatarNode = (
    <MemberAvatar
      userId={userId}
      name={name}
      avatar={avatar}
      size={avatarSize}
      interactive={interactive}
    />
  );

  return (
    <div className="flex w-full items-center gap-4 py-2">
      {onCustomise ? (
        <div className="flex shrink-0 flex-col items-center gap-1">
          <button
            type="button"
            onClick={onCustomise}
            onPointerEnter={onCustomisePrefetch}
            onFocus={onCustomisePrefetch}
            aria-label="Customise buddy"
            className="relative cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {avatarNode}
            <span
              aria-hidden
              className="absolute right-0 bottom-0 flex size-5 items-center justify-center rounded-full bg-card text-foreground ring-1 ring-line-strong"
            >
              <Pencil className="size-2.5" />
            </span>
          </button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2"
            onClick={onCustomise}
            onPointerEnter={onCustomisePrefetch}
            onFocus={onCustomisePrefetch}
          >
            Customise
          </Button>
        </div>
      ) : (
        <div className="relative shrink-0">{avatarNode}</div>
      )}

      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <h2
            className={cn(
              "min-w-0 font-semibold tracking-tight break-words sm:truncate",
              showDetailPills ? "text-lg" : "text-2xl",
            )}
          >
            {name}
          </h2>
          {showDetailPills && roleLabel && <RoleChip label={roleLabel} />}
        </div>
        {showDetailPills ? (
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {designation && <Badge variant="neutral">{designation}</Badge>}
            {departmentNames?.map((department) => (
              <Badge key={department} variant="neutral">
                {department}
              </Badge>
            ))}
            <PersonTags
              variant="badges"
              remote={isRemote}
              partTime={employmentType === "part_time"}
            />
            {joinedLabel && (
              <span className="ml-auto text-xs text-muted-foreground">
                {joinedLabel}
              </span>
            )}
          </div>
        ) : (
          <>
            {(designation || departmentNames?.length) && (
              <p className="text-sm text-muted-foreground sm:truncate">
                {[designation, departmentNames?.join(", ")]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
            {/* Words, not letter codes: a profile has the room. */}
            <div className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5 empty:hidden">
              {roleBadge && <Badge variant="neutral">{roleBadge}</Badge>}
              <PersonTags
                variant="badges"
                remote={isRemote}
                partTime={employmentType === "part_time"}
              />
              {notes?.map((note) => (
                <Badge
                  key={note}
                  variant="outline"
                  className="text-muted-foreground"
                >
                  {note}
                </Badge>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
