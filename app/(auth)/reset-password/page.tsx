"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { finishPasswordReset } from "@/lib/actions/auth";
import { createClient } from "@/lib/supabase/client";
import { AuthCard, AuthNotice } from "@/components/auth/auth-card";
import { Field } from "@/components/shared/settings-section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// Recovery emails must use the token_hash confirm route (see Supabase
// Authentication > Email Templates > Reset Password):
//   {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password
// Also allow {SITE_URL}/auth/confirm and {SITE_URL}/reset-password in Redirect URLs.

type VerifyStatus = "verifying" | "ready" | "error";

const MIN_PASSWORD_LENGTH = 8;

async function exchangeResetToken(): Promise<{ error?: string }> {
  const supabase = createClient();

  const hash = window.location.hash.startsWith("#")
    ? window.location.hash.slice(1)
    : window.location.hash;
  const hashParams = new URLSearchParams(hash);
  const searchParams = new URLSearchParams(window.location.search);

  const queryError = searchParams.get("error");
  if (queryError) {
    return { error: queryError };
  }

  const errorDescription =
    hashParams.get("error_description") ??
    searchParams.get("error_description");
  if (errorDescription) {
    return { error: decodeURIComponent(errorDescription.replace(/\+/g, " ")) };
  }

  // Session already established by /auth/confirm (verifyOtp / code exchange).
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (session) {
    return {};
  }

  // Legacy PKCE emails that still land here with ?code= — hand off to the
  // server confirm route (still requires a code_verifier cookie).
  const code = searchParams.get("code");
  if (code) {
    window.location.replace(
      `/auth/confirm?code=${encodeURIComponent(code)}&next=/reset-password`,
    );
    return {};
  }

  const tokenHash =
    searchParams.get("token_hash") ?? hashParams.get("token_hash");
  const type = searchParams.get("type") ?? hashParams.get("type");
  if (tokenHash && type) {
    window.location.replace(
      `/auth/confirm?token_hash=${encodeURIComponent(tokenHash)}&type=${encodeURIComponent(type)}&next=/reset-password`,
    );
    return {};
  }

  const accessToken = hashParams.get("access_token");
  const refreshToken = hashParams.get("refresh_token");

  if (!accessToken || !refreshToken) {
    return {
      error: "This link has expired or has already been used. Request a new one to continue.",
    };
  }

  const { error } = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken,
  });

  if (error) {
    return { error: "This link has expired or has already been used. Request a new one to continue." };
  }

  return {};
}

export default function ResetPasswordPage() {
  const [status, setStatus] = useState<VerifyStatus>("verifying");
  const [errorMessage, setErrorMessage] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    exchangeResetToken().then((result) => {
      if (result.error) {
        setErrorMessage(result.error);
        setStatus("error");
        return;
      }

      window.history.replaceState(null, "", window.location.pathname);
      setStatus("ready");
    });
  }, []);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (password.length < MIN_PASSWORD_LENGTH) {
      setFieldError(
        `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
      );
      return;
    }
    if (password !== confirmPassword) {
      setFieldError("Passwords do not match.");
      return;
    }
    setFieldError("");
    setIsSubmitting(true);

    let result: { success: boolean; error?: string };
    try {
      result = await finishPasswordReset(password);
    } catch {
      result = { success: false, error: "Something went wrong. Please try again." };
    }
    if (!result.success) {
      setFieldError(result.error ?? "Something went wrong. Please try again.");
      setIsSubmitting(false);
      return;
    }

    window.location.href =
      "/login?message=" +
      encodeURIComponent(
        "Your password has been changed. Sign in with your new password.",
      );
  };

  if (status === "verifying") {
    return (
      <AuthCard
        title="Verifying your link…"
        description="This only takes a moment."
      />
    );
  }

  if (status === "error") {
    return (
      <AuthCard
        title="This reset link is no longer valid"
        description={errorMessage}
        footer={<Link href="/login">Back to sign in</Link>}
      >
        <Button asChild className="w-full">
          <Link href="/forgot-password">Request a new link</Link>
        </Button>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Choose a new password"
      description={`Use at least ${MIN_PASSWORD_LENGTH} characters. You'll be signed out on all devices and asked to sign in again.`}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {fieldError && <AuthNotice tone="danger">{fieldError}</AuthNotice>}

        <Field label="New password" htmlFor="password">
          <Input
            id="password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
            required
          />
        </Field>

        <Field label="Confirm new password" htmlFor="confirm-password">
          <Input
            id="confirm-password"
            type="password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            autoComplete="new-password"
            required
          />
        </Field>

        <Button type="submit" className="mt-1 w-full" disabled={isSubmitting}>
          {isSubmitting ? "Saving…" : "Change password"}
        </Button>
      </form>
    </AuthCard>
  );
}
