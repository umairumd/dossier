"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createOpening } from "@/lib/actions/admin/hiring";
import { POSITION_TYPES, WORK_TYPES, type PositionType, type WorkType } from "@/lib/hiring/schema";
import { cn } from "@/lib/utils";

// A new opening starts as a draft with the standard questions; the form
// builder opens next so the role's own questions can be added.
export function NewOpeningDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [workType, setWorkType] = useState<WorkType>("onsite");
  const [positions, setPositions] = useState<PositionType[]>(["full_time"]);
  const [pending, startTransition] = useTransition();

  function togglePosition(value: PositionType, on: boolean) {
    setPositions((current) => (on ? [...new Set([...current, value])] : current.filter((item) => item !== value)));
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim()) return toast.error("Give the role a name.");
    if (positions.length === 0) return toast.error("Choose at least one position type.");
    startTransition(async () => {
      const result = await createOpening({ title, workType, positionTypes: positions });
      if (!result.ok) return void toast.error(result.error);
      setOpen(false);
      router.push(`/hiring/${result.id}/form`);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus data-icon="inline-start" />
          New role
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>New role</DialogTitle>
            <DialogDescription>It stays private until you publish its form.</DialogDescription>
          </DialogHeader>
          <DialogBody className="gap-5">
          <div className="flex flex-col gap-2">
            <Label htmlFor="opening-title">Role</Label>
            <Input id="opening-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Assistant HR" maxLength={120} autoFocus />
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">Work type</legend>
            <div role="radiogroup" className="grid grid-cols-2 gap-2">
              {(Object.keys(WORK_TYPES) as WorkType[]).map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={workType === value}
                  onClick={() => setWorkType(value)}
                  className={cn(
                    "flex flex-col items-start gap-0.5 rounded-lg border px-3 py-2.5 text-left text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                    workType === value ? "border-foreground bg-fill-subtle" : "border-input hover:bg-fill-subtle",
                  )}
                >
                  <span className="font-medium">{WORK_TYPES[value]}</span>
                  <span className="text-xs text-muted-foreground">
                    {value === "onsite" ? "Works from the office" : "Works from anywhere"}
                  </span>
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">Position types</legend>
            <div className="flex flex-wrap gap-4">
              {(Object.keys(POSITION_TYPES) as PositionType[]).map((value) => (
                <label key={value} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={positions.includes(value)} onCheckedChange={(checked) => togglePosition(value, checked === true)} />
                  {POSITION_TYPES[value]}
                </label>
              ))}
            </div>
          </fieldset>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Creating…" : "Create"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
