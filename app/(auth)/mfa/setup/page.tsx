"use client";

import { useEffect, useState } from "react";
import { AuthCard, AuthSignOut } from "@/components/auth/auth-card";
import { TwoStepSetup } from "@/components/settings/two-step-setup";
import { syncTwoStepFlag } from "@/lib/actions/mfa";
import { createClient } from "@/lib/supabase/client";

// Owners and admins must have two-step sign-in once MFA_REQUIRED_FOR_ADMINS
// is on: the app sends them here until it is set up.

export default function TwoStepRequiredPage() {
  const [ready, setReady] = useState(false);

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
      const { data } = await supabase.auth.mfa.listFactors();
      if (data?.totp?.length) {
        // Already on; the token just hasn't caught up.
        await syncTwoStepFlag();
        await supabase.auth.refreshSession();
        window.location.replace("/");
        return;
      }
      setReady(true);
    };
    void start();
  }, []);

  if (!ready) {
    return <AuthCard title="Two-step sign-in" description="One moment…" />;
  }

  return (
    <div data-auth-wide className="flex flex-col gap-4">
      <AuthCard
        title="Set up two-step sign-in"
        description="Owners and admins can see everyone's records, so your account needs a second step. It takes about a minute."
        footer={<AuthSignOut />}
      >
        <TwoStepSetup
          onDone={() => {
            window.location.replace("/");
          }}
        />
      </AuthCard>
    </div>
  );
}
