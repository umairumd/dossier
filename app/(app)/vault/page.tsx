import Link from "next/link";
import { notFound } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { VaultOverview } from "@/components/clients/vault-overview";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { isVaultConfigured } from "@/lib/clients/vault-crypto";
import { getVaultOverview } from "@/lib/supabase/queries/clients/clients";
import { getAuthAssurance } from "@/lib/supabase/server";

export const metadata = { title: "Vault" };

/**
 * Every client's logins this person may open, in one place: owners and
 * admins, and crew members with the vault switch. Same rules as each
 * client's Vault tab: two-step sign-in to open, every reveal logged.
 */
export default async function VaultPage() {
  const [groups, assurance] = await Promise.all([getVaultOverview(), getAuthAssurance()]);
  if (groups === null) notFound();
  const total = groups.reduce((sum, g) => sum + g.entries.length, 0);
  const description = `${total} ${total === 1 ? "login" : "logins"} across ${groups.length} ${groups.length === 1 ? "client" : "clients"} · every reveal is logged`;

  let body: React.ReactNode;
  if (!isVaultConfigured()) {
    body = <EmptyState icon={<ShieldCheck className="size-5" />} title="The vault isn't set up." description="VAULT_KEY is missing on this deployment." />;
  } else if (!assurance?.twoStep || !assurance.aal2) {
    body = (
      <EmptyState
        icon={<ShieldCheck className="size-5" />}
        title={assurance?.twoStep ? "Sign in again with your authenticator code." : "The vault needs two-step sign-in."}
        description={
          assurance?.twoStep
            ? "This session was opened without the code, so the vault stays closed. Sign out, sign in, enter the code."
            : "Logins open only for sessions that entered an authenticator code. Turn two-step on for your account, then come back."
        }
        action={
          assurance?.twoStep ? null : (
            <Button asChild variant="outline">
              <Link href="/settings">Open Settings</Link>
            </Button>
          )
        }
      />
    );
  } else {
    body = <VaultOverview groups={groups} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Vault" description={description} />
      {body}
    </div>
  );
}
