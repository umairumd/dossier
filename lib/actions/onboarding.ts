"use server";

import { firstName } from "@/lib/helpers/text";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import { getMyPeopleDirectory } from "@/lib/supabase/queries/member/people";
import { getMyPersonalDetails } from "@/lib/supabase/queries/personal-details";
import type { PersonalDetails } from "@/types/personal-details";

export interface OnboardingContext {
  id: string;
  /** Their buddy, for the welcome screen. */
  avatar: unknown;
  firstName: string;
  hasOnboarded: boolean;
  dateOfBirth: string | null;
  details: PersonalDetails | null;
  /** Who they report to, for the last screen. */
  managers: string[];
}

/** What the first-sign-in setup needs to know about the person. */
export async function getOnboardingContext(): Promise<OnboardingContext | null> {
  const me = await getCurrentProfile();
  if (!me) return null;
  const [details, directory] = await Promise.all([
    getMyPersonalDetails().catch(() => null),
    getMyPeopleDirectory().catch(() => null),
  ]);
  return {
    id: me.id,
    avatar: me.avatar,
    firstName: firstName(me.full_name),
    hasOnboarded: me.has_onboarded,
    dateOfBirth: me.date_of_birth ?? null,
    details,
    managers: [
      ...(directory?.managers ?? []),
      ...(directory?.supervisors ?? []),
    ].map((person) => person.full_name),
  };
}
