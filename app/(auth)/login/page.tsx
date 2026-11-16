import { AuthCard } from "@/components/auth/auth-card";
import { LoginForm } from "@/components/auth/login-form";
import { BuddyScene } from "@/components/shared/buddy-scene";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string }>;
}) {
  const { error, message } = await searchParams;

  return (
    <>
      {/* The wide layout shows the buddies in its left panel. */}
      <BuddyScene name="team" className="mx-auto lg:hidden" />
      <AuthCard
        title="Sign in"
        description="Use the email your organization invited."
      >
        <LoginForm initialError={error} initialMessage={message} />
      </AuthCard>
    </>
  );
}
