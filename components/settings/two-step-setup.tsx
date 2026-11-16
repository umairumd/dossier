"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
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
  // Bumped by "Try again" to start setup over.
  const [attempt, setAttempt] = useState(0);

  // One enrolment per attempt, however many times the effect runs. In
  // development React runs effects twice; two enrolments at once collide
  // ("a factor with that name already exists") and setup looked broken.
  const started = useRef<{ attempt: number; result: Promise<Enrolment | null> } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const begin = async (): Promise<Enrolment | null> => {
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
        // Unique, so a leftover with the same name can never block this one.
        friendlyName: `Authenticator ${new Date().toISOString().slice(0, 19)} ${Math.random().toString(36).slice(2, 8)}`,
      });
      if (enrolError || !data) {
        console.error("[two-step] Could not start setup:", enrolError?.message);
        return null;
      }
      return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
    };
    if (started.current?.attempt !== attempt) {
      started.current = { attempt, result: begin() };
    }
    void started.current.result.then((enrolled) => {
      if (cancelled) return;
      if (!enrolled) {
        setError(
          "We couldn't start setup. Your session may have expired: sign out, sign in again and try once more.",
        );
        return;
      }
      setError("");
      setEnrolment(enrolled);
    });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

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

  const copySecret = async () => {
    if (!enrolment) return;
    try {
      await navigator.clipboard.writeText(enrolment.secret);
      toast.success("Key copied");
    } catch {
      toast.error("Couldn't copy. Select the key and copy it yourself.");
    }
  };

  const cancel = async () => {
    if (enrolment) {
      await createClient().auth.mfa.unenroll({ factorId: enrolment.factorId });
    }
    onCancel?.();
  };

  if (!enrolment) {
    if (!error) {
      return <p className="py-6 text-center text-sm text-muted-foreground">Preparing your code…</p>;
    }
    return (
      <div className="flex flex-col gap-4">
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-[13px] leading-relaxed text-destructive">
          {error}
        </p>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          {onCancel ? (
            <Button type="button" variant="outline" onClick={() => onCancel()}>
              Close
            </Button>
          ) : null}
          <Button
            type="button"
            onClick={() => {
              setError("");
              setAttempt((count) => count + 1);
            }}
          >
            Try again
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <ol className="flex flex-col gap-5 text-sm">
        <li className="flex flex-col gap-3">
          <p>
            <span className="font-medium">1. Scan this code with an authenticator app</span>
            <span className="text-muted-foreground"> such as Google Authenticator, Authy or 1Password.</span>
          </p>
          {/* Large, on white with a quiet margin, so a phone camera reads it first time. */}
          <div className="flex justify-center">
            {/* The QR code comes from Supabase as an SVG data URL. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={enrolment.qr}
              alt="QR code to scan with your authenticator app"
              width={240}
              height={240}
              className="size-60 rounded-xl bg-white p-3"
            />
          </div>
          <div className="flex flex-col items-center gap-1.5 text-center">
            <p className="text-xs text-muted-foreground">Can&apos;t scan it? Enter this key in the app instead:</p>
            <button
              type="button"
              onClick={copySecret}
              title="Copy key"
              className="max-w-full rounded-md bg-fill-hover px-2.5 py-1.5 font-mono text-xs break-all hover:bg-fill-active"
            >
              {enrolment.secret.replace(/(.{4})/g, "$1 ").trim()}
            </button>
          </div>
        </li>
        <li>
          <Field
            label="2. Enter the 6-digit code from the app"
            htmlFor="two-step-code"
            error={error || undefined}
          >
            <Input
              id="two-step-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              placeholder="123456"
              className="font-mono text-base tracking-[0.3em]"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              aria-invalid={!!error}
            />
          </Field>
        </li>
      </ol>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {onCancel ? (
          <Button type="button" variant="outline" disabled={busy} onClick={cancel}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" disabled={busy}>
          {busy ? "Checking…" : "Turn on two-step sign-in"}
        </Button>
      </div>
    </form>
  );
}
