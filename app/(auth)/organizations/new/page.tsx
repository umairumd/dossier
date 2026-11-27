import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCard, AuthSignOut } from "@/components/auth/auth-card";
import { NewOrganizationForm } from "@/components/auth/new-organization-form";
import { BuddyScene } from "@/components/shared/buddy-scene";
import { getAuthUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Create your organization" };

/** An account with no organization yet (sign-up that stopped halfway, or everything it belonged to is gone). */
export default async function NewOrganizationPage() {
  const user = await getAuthUser();
  if (!user) redirect("/login");
  return (
    <>
      <BuddyScene name="team" className="mx-auto lg:hidden" />
      <AuthCard title="Create your organization" description="Your account isn't part of an organization yet. Name yours to get started; you'll be its owner." footer={<AuthSignOut />}>
        <NewOrganizationForm />
      </AuthCard>
    </>
  );
}
