"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { setOpeningStatus } from "@/lib/actions/admin/hiring";

// Open or pause a role from the list. A role whose form isn't published
// can't take applications yet, so its switch is off and explains why.
export function RoleSwitch({ openingId, open, published, title }: { openingId: string; open: boolean; published: boolean; title: string }) {
  const router = useRouter();
  const [on, setOn] = useState(open);
  const [pending, startTransition] = useTransition();
  return (
    <span className="relative z-10 flex items-center" title={published ? undefined : "Publish this role's form first"}>
      <Switch
        checked={on}
        disabled={!published || pending}
        aria-label={`${title}: taking applications`}
        onCheckedChange={(checked) => {
          setOn(checked);
          startTransition(async () => {
            const result = await setOpeningStatus(openingId, checked ? "open" : "paused");
            if (!result.ok) {
              setOn(!checked);
              return void toast.error(result.error);
            }
            toast.success(checked ? `${title} is taking applications.` : `${title} is paused.`);
            router.refresh();
          });
        }}
      />
    </span>
  );
}
