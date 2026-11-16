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
import { saveMyAvatar } from "@/lib/actions/avatar";
import { saveMyPersonalDetails } from "@/lib/actions/personal-details";
import { createClient } from "@/lib/supabase/client";
import { BuddyStep } from "@/components/onboarding/buddy-step";
import { sanitizeAvatar, type AvatarConfig } from "@/lib/mascot";
import { cn } from "@/lib/utils";
import type { PersonalDetailsErrors } from "@/lib/validations/personal-details";

// First sign-in, in three short steps and a welcome:
//   1. Password        required
//   2. About you       birthday, phone, home city (optional) and an
//                      emergency contact (required)
//   3. Your buddy      colour, shape and eyes; can be left as it is
//   4. All set
// The account only counts as set up (has_onboarded) after step 3, so someone
// who closes the tab half-way is brought back here and carries on from the
// step they reached: a password they already chose is not asked for again.

const MIN_PASSWORD_LENGTH = 8;
const STEPS = ["Password", "About you", "Your buddy"] as const;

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
  const [buddy, setBuddy] = useState<{ id: string; avatar: AvatarConfig } | null>(null);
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
      if (context) setBuddy({ id: context.id, avatar: sanitizeAvatar(context.avatar, context.id) });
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
    const result = await saveMyPersonalDetails(draft, { requireEmergencyContact: true });
    setBusy(false);
    if (!result.success) {
      setErrors(result.fieldErrors ?? {});
      setFormError(result.error);
      return;
    }
    setErrors({});
    setStep(3);
  };

  // The last step: keep the buddy as chosen (or as it was) and mark the
  // account set up.
  const finish = async () => {
    setFormError("");
    setBusy(true);
    if (buddy) {
      const saved = await saveMyAvatar(buddy.avatar);
      if (!saved.ok) console.error("Failed to save the buddy:", saved.error);
    }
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
          description="Let's set up your account. Start by creating the password you'll use to sign in."
        >
          <form onSubmit={submitPassword} className="flex flex-col gap-4">
            {formError && <AuthNotice tone="danger">{formError}</AuthNotice>}
            <Field label="Password" required htmlFor="password" hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}>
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
            <Field label="Confirm password" required htmlFor="confirm">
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
          description="These details help your team reach you and know who to contact in an emergency."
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

            <div className="mt-1 flex flex-col gap-1 border-t border-line pt-4">
              <p className="text-sm font-medium">Emergency contact</p>
              <p className="text-xs text-muted-foreground">
                The person we should contact if something happens at work. Visible to owners and admins only.
              </p>
            </div>
            <EmergencyFields
              value={draft}
              onChange={setDraft}
              errors={errors}
              idPrefix="onboard"
              contactRequired
            />

            <p className="text-xs text-muted-foreground">
              <span className="text-destructive">*</span> Required
            </p>
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Saving…" : "Continue"}
            </Button>
          </form>
        </AuthCard>
      ) : null}

      {step === 3 && buddy ? (
        <AuthCard
          title="Make your buddy yours"
          description="Your buddy represents you across Dossier. Choose a colour, a shape and a pair of eyes. You can change it at any time."
        >
          <div className="flex flex-col gap-4">
            {formError && <AuthNotice tone="danger">{formError}</AuthNotice>}
            <BuddyStep avatar={buddy.avatar} onChange={(avatar) => setBuddy({ ...buddy, avatar })} />
            <div className="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
              <Button type="button" variant="ghost" disabled={busy} onClick={() => setStep(2)}>
                Back
              </Button>
              <Button type="button" disabled={busy} onClick={finish}>
                {busy ? "Finishing…" : "Finish setup"}
              </Button>
            </div>
          </div>
        </AuthCard>
      ) : null}
    </div>
  );
}
