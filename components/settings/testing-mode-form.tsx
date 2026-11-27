"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FlaskConical } from "lucide-react";
import { toast } from "sonner";
import { SettingsSection } from "@/components/shared/settings-section";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { setTestingMode } from "@/lib/actions/testing-mode";

/** Settings, owners only: stop recording my own actions while I try things. */
export function TestingModeForm({ initialOn }: { initialOn: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(initialOn);
  const [pending, startTransition] = useTransition();

  const toggle = (next: boolean) => {
    setOn(next);
    startTransition(async () => {
      const result = await setTestingMode(next);
      if (!result.ok) {
        setOn(!next);
        toast.error(result.error);
        return;
      }
      toast.success(next ? "Testing mode on: your actions are not recorded." : "Testing mode off: your actions are recorded again.");
      router.refresh();
    });
  };

  return (
    <SettingsSection
      title="Testing mode"
      description="While it's on, nothing you do is written to the activity log, so trying a feature doesn't show up as real activity for the team. Notifications and emails still go out."
    >
      <div className="flex items-center justify-between gap-4 rounded-lg p-3 ring-1 ring-inset ring-edge">
        <div className="flex items-center gap-3">
          <span className="flex size-8 items-center justify-center rounded-lg bg-fill-active text-muted-foreground">
            <FlaskConical className="size-4" />
          </span>
          <div className="flex flex-col gap-0.5">
            <Label htmlFor="testing-mode">Don&apos;t record my activity</Label>
            <span className="text-xs text-muted-foreground">A pill in the top bar reminds you while it&apos;s on.</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {on ? <Badge variant="warning">On</Badge> : null}
          <Switch id="testing-mode" checked={on} disabled={pending} onCheckedChange={toggle} />
        </div>
      </div>
    </SettingsSection>
  );
}
