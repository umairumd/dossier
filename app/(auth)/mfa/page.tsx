"use client";

import { useEffect, useState } from "react";
import { AuthCard, AuthNotice, AuthSignOut } from "@/components/auth/auth-card";
import { Field } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";

// The second step of signing in: the 6-digit code from the person's
// authenticator app. The proxy sends a session here when the account has
// two-step sign-in on and the session has only given a password.

/** Only a path on this site. */
function safeNext(raw: string | null): string {
  return raw && /^\/(?![\/\\])/.test(raw) && !raw.startsWith("/mfa") ? raw : "/";
}

export default function TwoStepChallengePage() {
  const [factorId, setFactorId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const start = async () => {
      const supabase = createClient();
      const next = safeNext(new URLSearchParams(window.location.search).get("next"));
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        window.location.replace("/login");
        return;
      }
      const [{ data: level }, { data: factors }] = await Promise.all([
        supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
        supabase.auth.mfa.listFactors(),
      ]);
      const factor = factors?.totp?.[0];
      // Nothing to ask for: already entered, or two-step sign-in is off.
      if (!factor || level?.currentLevel === "aal2") {
        // Pick up a token that matches, so the proxy stops sending them here.
        await supabase.auth.refreshSession();
        window.location.replace(next);
        return;
      }
      setFactorId(factor.id);
      setReady(true);
    };
    void start();
  }, []);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!factorId) return;
    const digits = code.replace(/\D/g, "");
    if (digits.length !== 6) {
      setError("Enter the 6-digit code from your app.");
      return;
    }
    setError("");
    setBusy(true);
    const supabase = createClient();
    const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: digits });
    if (verifyError) {
      setBusy(false);
      setCode("");
      setError("That code didn't match. Try the newest code in your app.");
      return;
    }
    window.location.replace(safeNext(new URLSearchParams(window.location.search).get("next")));
  };

  if (!ready) {
    return <AuthCard title="Two-step sign-in" description="One moment…" />;
  }

  return (
    <AuthCard
      title="Enter your code"
      description="Open your authenticator app and type the 6-digit code for Dossier."
      footer={<AuthSignOut />}
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="6-digit code" htmlFor="code" error={error || undefined}>
          <Input
            id="code"
            autoFocus
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            placeholder="123456"
            className="font-mono tracking-widest"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            aria-invalid={!!error}
          />
        </Field>
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? "Checking…" : "Continue"}
        </Button>
        <AuthNotice>Lost your phone? Ask an owner or admin to reset two-step sign-in for you.</AuthNotice>
      </form>
    </AuthCard>
  );
}
