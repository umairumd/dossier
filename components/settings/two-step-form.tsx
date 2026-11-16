"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { TwoStepSetup } from "@/components/settings/two-step-setup";
import { SettingsSection } from "@/components/shared/settings-section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { syncTwoStepFlag } from "@/lib/actions/mfa";
import { createClient } from "@/lib/supabase/client";

/** Settings: turn two-step sign-in on or off for your own account. */
export function TwoStepForm({ required }: { required: boolean }) {
  const router = useRouter();
  const [factorId, setFactorId] = useState<string | null | undefined>(undefined);
  const [settingUp, setSettingUp] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const [busy, setBusy] = useState(false);

  // Bumped to read the factors again after setup finishes.
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    createClient()
      .auth.mfa.listFactors()
      .then(({ data }) => {
        if (!cancelled) setFactorId(data?.totp?.[0]?.id ?? null);
      });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  const turnOff = async () => {
    if (!factorId) return;
    setBusy(true);
    const supabase = createClient();
    const { error } = await supabase.auth.mfa.unenroll({ factorId });
    if (error) {
      setBusy(false);
      toast.error("Couldn't turn it off. Sign out, sign in again with your code, and retry.");
      return;
    }
    await syncTwoStepFlag();
    await supabase.auth.refreshSession();
    setBusy(false);
    setFactorId(null);
    toast.success("Two-step sign-in is off.");
    router.refresh();
  };

  const on = Boolean(factorId);

  return (
    <SettingsSection
      title="Two-step sign-in"
      description="After your password, Dossier asks for a 6-digit code from an authenticator app on your phone. A stolen password alone can't get in."
    >
      {factorId === undefined ? (
        <p className="text-sm text-muted-foreground">Checking…</p>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-fill-active">
              <ShieldCheck className="size-4" aria-hidden />
            </span>
            <div className="flex min-w-0 flex-col gap-0.5">
              <p className="flex items-center gap-2 text-sm font-medium">
                Authenticator app
                <Badge variant={on ? "success" : "neutral"}>{on ? "On" : "Off"}</Badge>
              </p>
              <p className="text-xs text-muted-foreground">
                {on
                  ? required
                    ? "Required for owners and admins."
                    : "You'll be asked for a code each time you sign in."
                  : "Takes about a minute. You'll need your phone."}
              </p>
            </div>
          </div>
          {on ? (
            required ? null : (
              <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirmOff(true)}>
                Turn off
              </Button>
            )
          ) : (
            <Button type="button" onClick={() => setSettingUp(true)}>
              Turn on
            </Button>
          )}
        </div>
      )}

      {/* Setup opens in its own window so the QR code is large enough to scan.
          It closes only through Cancel or finishing, never by a stray click. */}
      <Dialog open={settingUp}>
        <DialogContent
          className="sm:max-w-md"
          showCloseButton={false}
          onEscapeKeyDown={(event) => event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle>Set up two-step sign-in</DialogTitle>
            <DialogDescription>You&apos;ll need your phone. It takes about a minute.</DialogDescription>
          </DialogHeader>
          <DialogBody>
            {settingUp ? (
              <TwoStepSetup
                onCancel={() => setSettingUp(false)}
                onDone={() => {
                  setSettingUp(false);
                  setReload((count) => count + 1);
                  toast.success("Two-step sign-in is on. Other devices were signed out.");
                  router.refresh();
                }}
              />
            ) : null}
          </DialogBody>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmOff} onOpenChange={setConfirmOff}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Turn off two-step sign-in?</AlertDialogTitle>
            <AlertDialogDescription>
              Your password alone will be enough to sign in. You can turn it back on at any time.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it on</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={turnOff}>
              Turn off
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsSection>
  );
}
