"use client";

import { useEffect, useState } from "react";
import { Field } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { syncTwoStepFlag } from "@/lib/actions/mfa";
import { createClient } from "@/lib/supabase/client";

// Turning two-step sign-in on: scan the QR code with an authenticator app,
// then type the 6-digit code it shows to prove it worked. Used in Settings
// and on /mfa/setup (owners and admins who are required to have it).

type Enrolment = { factorId: string; qr: string; secret: string };

export function TwoStepSetup({ onDone, onCancel }: { onDone: () => void; onCancel?: () => void }) {
  const [enrolment, setEnrolment] = useState<Enrolment | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const begin = async () => {
      const supabase = createClient();
      // A setup that was started and abandoned leaves an unverified factor
      // behind, which would block a new one. Clear those first.
      const { data: existing } = await supabase.auth.mfa.listFactors();
      for (const factor of existing?.all ?? []) {
        if (factor.status !== "verified") {
          await supabase.auth.mfa.unenroll({ factorId: factor.id });
        }
      }
      const { data, error: enrolError } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `Authenticator ${new Date().toISOString().slice(0, 16)}`,
      });
      if (cancelled) return;
      if (enrolError || !data) {
        setError(enrolError?.message ?? "Couldn't start setup. Try again.");
        return;
      }
      setEnrolment({ factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    };
    void begin();
    return () => {
      cancelled = true;
    };
  }, []);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!enrolment) return;
    const digits = code.replace(/\D/g, "");
    if (digits.length !== 6) {
      setError("Enter the 6-digit code from your app.");
      return;
    }
    setError("");
    setBusy(true);
    const supabase = createClient();
    const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({
      factorId: enrolment.factorId,
      code: digits,
    });
    if (verifyError) {
      setBusy(false);
      setCode("");
      setError("That code didn't match. Check the app and try the newest code.");
      return;
    }
    // Record it on the account, pick up a token that carries the change, and
    // sign out every other device so none stays on a password-only session.
    await syncTwoStepFlag();
    await supabase.auth.refreshSession();
    await supabase.auth.signOut({ scope: "others" });
    setBusy(false);
    onDone();
  };

  const cancel = async () => {
    if (enrolment) {
      await createClient().auth.mfa.unenroll({ factorId: enrolment.factorId });
    }
    onCancel?.();
  };

  if (!enrolment) {
    return <p className="text-sm text-muted-foreground">{error || "Preparing your code…"}</p>;
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <ol className="flex flex-col gap-4 text-sm">
        <li className="flex flex-col gap-2">
          <p>
            <span className="font-medium">1. Scan this with an authenticator app</span>
            <span className="text-muted-foreground"> (Google Authenticator, Authy, 1Password).</span>
          </p>
          <div className="flex flex-wrap items-center gap-4">
            {/* The QR code comes from Supabase as an SVG data URL. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={enrolment.qr}
              alt="QR code to scan with your authenticator app"
              width={148}
              height={148}
              className="rounded-lg bg-white p-2"
            />
            <div className="flex min-w-0 flex-col gap-1">
              <p className="text-xs text-muted-foreground">Can&apos;t scan? Type this key into the app:</p>
              <code className="rounded-md bg-fill-hover px-2 py-1 font-mono text-xs break-all select-all">
                {enrolment.secret}
              </code>
            </div>
          </div>
        </li>
        <li>
          <Field
            label="2. Enter the 6-digit code the app shows"
            htmlFor="two-step-code"
            error={error || undefined}
          >
            <Input
              id="two-step-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              placeholder="123456"
              className="max-w-40 font-mono tracking-widest"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              aria-invalid={!!error}
            />
          </Field>
        </li>
      </ol>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? "Checking…" : "Turn on two-step sign-in"}
        </Button>
        {onCancel ? (
          <Button type="button" variant="ghost" disabled={busy} onClick={cancel}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}
