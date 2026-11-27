import Link from "next/link";
import { notFound } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { NewVaultEntryButton, VaultList } from "@/components/clients/vault";
import { EmptyState } from "@/components/shared/empty-state";
import { TabPage } from "@/components/shared/tab-page";
import { Button } from "@/components/ui/button";
import { isVaultConfigured } from "@/lib/clients/vault-crypto";
import { getClientVault } from "@/lib/supabase/queries/clients/clients";
import { getAuthAssurance } from "@/lib/supabase/server";

export const metadata = { title: "Client · Vault" };

export default async function ClientVaultPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [entries, assurance] = await Promise.all([getClientVault(id), getAuthAssurance()]);
  if (entries === null) notFound();
  if (!isVaultConfigured()) {
    return (
      <TabPage description="The vault isn't set up on this deployment: VAULT_KEY is missing.">
        <span />
      </TabPage>
    );
  }
  // The secrets are only ever decrypted for a session that entered its
  // authenticator code (lib/actions/clients/vault.ts); say so up front.
  if (!assurance?.twoStep || !assurance.aal2) {
    return (
      <TabPage description={`${entries.length} ${entries.length === 1 ? "entry" : "entries"} · two-step sign-in required`}>
        <EmptyState
          icon={<ShieldCheck className="size-5" />}
          title={assurance?.twoStep ? "Sign in again with your authenticator code." : "The vault needs two-step sign-in."}
          description={
            assurance?.twoStep
              ? "This session was opened without the code, so the vault stays closed. Sign out, sign in, enter the code."
              : "Logins kept here open only for sessions that entered an authenticator code. Turn two-step on for your account, then come back."
          }
          action={
            assurance?.twoStep ? null : (
              <Button asChild variant="outline">
                <Link href="/settings">Open Settings</Link>
              </Button>
            )
          }
        />
      </TabPage>
    );
  }
  return (
    <TabPage description={`${entries.length} ${entries.length === 1 ? "entry" : "entries"} · owners, admins and this client's account managers · every reveal is logged`} action={<NewVaultEntryButton clientId={id} />}>
      <VaultList clientId={id} entries={entries} />
    </TabPage>
  );
}
