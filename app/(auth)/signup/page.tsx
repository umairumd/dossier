import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard } from "@/components/auth/auth-card";
import { SignupForm } from "@/components/auth/signup-form";
import { BuddyScene } from "@/components/shared/buddy-scene";
import { signupsOpen } from "@/lib/actions/signup";

export const metadata: Metadata = { title: "Create your organization" };

export default async function SignupPage() {
  const open = await signupsOpen();
  return (
    <>
      <BuddyScene name="team" className="mx-auto lg:hidden" />
      {open ? (
        <AuthCard
          title="Start on Dossier"
          description="Create your organization and your owner account. Invite your team from People afterwards."
          footer={
            <>
              Already have an account? <Link href="/login">Sign in</Link>
            </>
          }
        >
          <SignupForm />
        </AuthCard>
      ) : (
        <AuthCard
          title="Sign-up is by invitation"
          description="Dossier isn't taking self-serve sign-ups right now. Ask the organization you work with to invite you."
          footer={
            <>
              Already invited? <Link href="/login">Sign in</Link>
            </>
          }
        />
      )}
    </>
  );
}
