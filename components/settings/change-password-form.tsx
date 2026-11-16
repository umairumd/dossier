"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Field, SaveBar, SettingsSection } from "@/components/shared/settings-section";
import { changeMyPassword } from "@/lib/actions/auth";

const MIN_PASSWORD_LENGTH = 8;

export function ChangePasswordForm() {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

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
      result = await changeMyPassword(password);
    } catch {
      result = { success: false, error: "Something went wrong. Please try again." };
    }

    setIsSubmitting(false);

    if (!result.success) {
      setFieldError(result.error ?? "Something went wrong. Please try again.");
      return;
    }

    setPassword("");
    setConfirmPassword("");
    toast.success("Password changed. Your other devices were signed out.");
  };

  return (
    <SettingsSection
      title="Password"
      description={`Use at least ${MIN_PASSWORD_LENGTH} characters. Your other devices are signed out, and we email you to confirm the change.`}
      onSubmit={handleSubmit}
      footer={
        <SaveBar
          dirty={password.length > 0 && confirmPassword.length > 0}
          pending={isSubmitting}
          onReset={() => {
            setPassword("");
            setConfirmPassword("");
            setFieldError("");
          }}
          label="Change password"
          pendingLabel="Saving…"
        />
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="New password" htmlFor="new-password">
          <Input
            id="new-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
          />
        </Field>
        <Field label="Confirm new password" htmlFor="confirm-new-password">
          <Input
            id="confirm-new-password"
            type="password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            autoComplete="new-password"
          />
        </Field>
      </div>
      {fieldError && <p className="text-sm text-destructive">{fieldError}</p>}
    </SettingsSection>
  );
}
