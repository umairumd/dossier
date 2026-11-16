"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { AuthCard, AuthNotice } from "@/components/auth/auth-card";
import {
  ContactFields,
  EmergencyFields,
  EMPTY_DRAFT,
  toDraft,
  type PersonalDetailsDraft,
} from "@/components/personal/personal-details-fields";
import { DateField, toDateKey } from "@/components/shared/date-picker";
import { Field } from "@/components/shared/form-field";
import { BuddyScene } from "@/components/shared/buddy-scene";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { markOnboarded } from "@/lib/actions/auth";
import { getOnboardingContext } from "@/lib/actions/onboarding";
import { saveMyPersonalDetails } from "@/lib/actions/personal-details";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { PersonalDetailsErrors } from "@/lib/validations/personal-details";

// First sign-in, in three short steps and a welcome:
//   1. Password        required
//   2. About you       birthday, phone, home city; can be skipped
//   3. Emergency       an emergency contact is required; the rest is optional
//   4. All set
// The account only counts as set up (has_onboarded) after step 3, so someone
// who closes the tab half-way is brought back here and carries on from the
// step they reached: a password they already chose is not asked for again.

const MIN_PASSWORD_LENGTH = 8;
const STEPS = ["Password", "About you", "Emergency"] as const;

type Step = 1 | 2 | 3 | 4;

function Progress({ step }: { step: Step }) {
  return (
    <ol className="flex items-center gap-2" aria-label={`Step ${Math.min(step, 3)} of 3`}>
      {STEPS.map((label, index) => {
        const number = index + 1;
        const done = step > number;
        const current = step === number;
        return (
          <li key={label} className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span
              className={cn(
                "h-1 rounded-full transition-colors",
                done || current ? "bg-primary" : "bg-fill-active",
              )}
            />
            <span
              className={cn(
                "flex items-center gap-1 truncate text-xs",
                current ? "font-medium text-foreground" : "text-muted-foreground",
              )}
            >
              {done ? <Check className="size-3 text-ok" aria-hidden /> : null}
              {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export default function OnboardingPage() {
  const [step, setStep] = useState<Step | null>(null);
  const [name, setName] = useState("");
  const [managers, setManagers] = useState<string[]>([]);
  const [buddy, setBuddy] = useState<{ id: string; avatar: unknown } | null>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [hadBirthday, setHadBirthday] = useState(false);
  const [draft, setDraft] = useState<PersonalDetailsDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<PersonalDetailsErrors>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const start = async () => {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        window.location.replace("/login");
        return;
      }
      const context = await getOnboardingContext();
      if (context?.hasOnboarded) {
        window.location.replace("/");
        return;
      }
      setName(context?.firstName ?? "");
      setManagers(context?.managers ?? []);
      if (context) setBuddy({ id: context.id, avatar: context.avatar });
      setDateOfBirth(context?.dateOfBirth ?? "");
      setHadBirthday(Boolean(context?.dateOfBirth));
      setDraft(toDraft(context?.details));
      // Came back after choosing a password: carry on from the next step.
      setStep(user.user_metadata?.password_set ? 2 : 1);
    };
    void start();
  }, []);

  const submitPassword = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (password.length < MIN_PASSWORD_LENGTH) {
      setFormError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (password !== confirmPassword) {
      setFormError("Passwords do not match.");
      return;
    }
    setFormError("");
    setBusy(true);
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password, data: { password_set: true } });
    setBusy(false);
    if (error) {
      setFormError(error.message);
      return;
    }
    setPassword("");
    setConfirmPassword("");
    setStep(2);
  };

  const saveBirthday = async () => {
    if (hadBirthday || !dateOfBirth.trim()) return;
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    const { error } = await supabase
      .from("profiles")
      .update({ date_of_birth: dateOfBirth })
      .eq("id", user.id);
    if (error) console.error("Failed to save date of birth:", error);
    else setHadBirthday(true);
  };

  const submitAbout = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError("");
    setBusy(true);
    await saveBirthday();
    // The emergency contact is asked for, and required, on the next step.
    const result = await saveMyPersonalDetails(draft);
    setBusy(false);
    if (!result.success) {
      setErrors(result.fieldErrors ?? {});
      setFormError(result.error);
      return;
    }
    setErrors({});
    setStep(3);
  };

  const submitEmergency = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError("");
    setBusy(true);
    const result = await saveMyPersonalDetails(draft, { requireEmergencyContact: true });
    if (!result.success) {
      setBusy(false);
      setErrors(result.fieldErrors ?? {});
      setFormError(result.error);
      return;
    }
    setErrors({});
    const onboarded = await markOnboarded();
    setBusy(false);
    if (onboarded?.error) {
      setFormError("Couldn't finish setting up your account. Try again.");
      return;
    }
    setStep(4);
  };

  if (step === null) {
    return <AuthCard title="Welcome to Dossier" description="Getting things ready…" />;
  }

  if (step === 4) {
    return (
      <AuthCard
        title={name ? `You're all set, ${name}` : "You're all set"}
        description="Your account is ready. Here is what happens next."
      >
        <div className="flex flex-col gap-4">
          <BuddyScene name="welcome" avatar={buddy?.avatar} seed={buddy?.id} className="mx-auto" />
          <ul className="flex flex-col gap-2.5 text-sm">
            {[
              "Home shows today's report and anything waiting for you.",
              managers.length > 0
                ? `You report to ${managers.slice(0, 2).join(" and ")}.`
                : "Your manager will show on Home once you are added to a team.",
              "You can change any of these details later in Settings.",
            ].map((line) => (
              <li key={line} className="flex items-start gap-2.5">
                <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-ok/15 text-ok">
                  <Check className="size-3" aria-hidden />
                </span>
                <span className="text-foreground/85">{line}</span>
              </li>
            ))}
          </ul>
          <Button
            type="button"
            className="w-full"
            onClick={() => {
              window.location.href = "/";
            }}
          >
            Go to Dossier
          </Button>
        </div>
      </AuthCard>
    );
  }

  return (
    <div data-auth-wide className="flex flex-col gap-4">
      <Progress step={step} />

      {step === 1 ? (
        <AuthCard
          title={name ? `Welcome, ${name}` : "Welcome to Dossier"}
          description="Three short steps to set up your account. First, choose the password you'll sign in with."
        >
          <form onSubmit={submitPassword} className="flex flex-col gap-4">
            {formError && <AuthNotice tone="danger">{formError}</AuthNotice>}
            <Field label="Password" htmlFor="password" hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}>
              <Input
                id="password"
                type="password"
                autoFocus
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="new-password"
                required
              />
            </Field>
            <Field label="Confirm password" htmlFor="confirm">
              <Input
                id="confirm"
                type="password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                autoComplete="new-password"
                required
              />
            </Field>
            <Button type="submit" className="mt-1 w-full" disabled={busy}>
              {busy ? "Saving…" : "Continue"}
            </Button>
          </form>
        </AuthCard>
      ) : null}

      {step === 2 ? (
        <AuthCard
          title="About you"
          description="So your team can celebrate your birthday and reach you when needed. All of this is optional."
        >
          <form onSubmit={submitAbout} className="flex flex-col gap-4">
            {formError && <AuthNotice tone="danger">{formError}</AuthNotice>}
            <Field
              label="Date of birth"
              htmlFor="dob"
              optional
              hint="Teammates see the day and month only."
            >
              <DateField
                id="dob"
                name="date_of_birth"
                birthday
                clearable={!hadBirthday}
                placeholder="Add your birthday"
                value={dateOfBirth}
                onChange={setDateOfBirth}
                max={toDateKey(new Date())}
              />
            </Field>
            <ContactFields value={draft} onChange={setDraft} errors={errors} idPrefix="onboard" />
            <AuthNotice>Your phone number is visible to the owner, admins and your manager only.</AuthNotice>
            <div className="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="ghost" disabled={busy} onClick={() => setStep(3)}>
                Skip for now
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Saving…" : "Continue"}
              </Button>
            </div>
          </form>
        </AuthCard>
      ) : null}

      {step === 3 ? (
        <AuthCard
          title="In case of emergency"
          description="Who should we call if something happens at work? Only the owner and admins can see this."
        >
          <form onSubmit={submitEmergency} className="flex flex-col gap-4">
            {formError && <AuthNotice tone="danger">{formError}</AuthNotice>}
            <EmergencyFields
              value={draft}
              onChange={setDraft}
              errors={errors}
              idPrefix="onboard"
              contactRequired
            />
            <div className="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
              <Button type="button" variant="ghost" disabled={busy} onClick={() => setStep(2)}>
                Back
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Finishing…" : "Finish setup"}
              </Button>
            </div>
          </form>
        </AuthCard>
      ) : null}
    </div>
  );
}
