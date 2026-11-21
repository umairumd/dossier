"use client";

import { useMemo } from "react";
import { MemberAvatar } from "@/components/mascot/member-avatar";
import { hashString } from "@/lib/mascot";
import { randomAvatar } from "@/lib/mascot/avatar";

// Applicants get a buddy like everyone in Dossier: a shape, a colour, eyes
// and cheeks picked from their name, so the same person always looks the
// same. Buddies aren't people, so nobody is shown as someone they're not.

const SIZE = { 28: "sm", 32: "md", 40: "lg", 44: "lg", 56: "card", 64: "xl" } as const;

/** A small seeded random number source, so a name always gives the same buddy. */
function seeded(seed: string): () => number {
  let state = hashString(seed) >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function ApplicantAvatar({ name, size = 28, className }: { name: string; size?: keyof typeof SIZE; className?: string }) {
  const seed = name.trim().toLowerCase() || "applicant";
  const avatar = useMemo(() => randomAvatar(seeded(seed)), [seed]);
  return <MemberAvatar name={name} userId={seed} avatar={avatar} size={SIZE[size]} className={className} />;
}
