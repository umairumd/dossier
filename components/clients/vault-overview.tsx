"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { KeyRound, Search } from "lucide-react";
import { NewVaultEntryButton, VaultRow } from "@/components/clients/vault";
import { EmptyState } from "@/components/shared/empty-state";
import { Input } from "@/components/ui/input";
import type { VaultGroup } from "@/lib/supabase/queries/clients/clients";

/** Every vault this person may open, grouped by client, with one search across them. */
export function VaultOverview({ groups }: { groups: VaultGroup[] }) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return groups;
    return groups
      .map((group) =>
        group.client.name.toLowerCase().includes(q)
          ? group
          : { ...group, entries: group.entries.filter((e) => [e.label, e.username ?? "", e.url ?? ""].some((v) => v.toLowerCase().includes(q))) },
      )
      .filter((group) => group.entries.length > 0);
  }, [groups, query]);

  if (groups.length === 0) {
    return (
      <EmptyState
        icon={<KeyRound className="size-5" />}
        title="No logins yet."
        description="Logins are added on each client's Vault tab. They show here for everyone with vault access to that client."
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by client, login, username or address…" className="pl-9" aria-label="Search the vault" />
      </div>
      {shown.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Nothing matches “{query}”.</p>
      ) : (
        shown.map((group) => (
          <section key={group.client.id} className="surface-card overflow-hidden rounded-xl bg-card">
            <header className="flex items-center justify-between gap-3 border-b border-edge bg-fill-subtle px-4 py-2.5">
              <Link href={`/clients/${group.client.id}/vault`} className="truncate text-sm font-medium hover:text-muted-foreground">
                {group.client.name}
              </Link>
              <span className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground">
                {group.entries.length === 1 ? "1 login" : `${group.entries.length} logins`}
                <NewVaultEntryButton clientId={group.client.id} compact />
              </span>
            </header>
            {group.entries.length === 0 ? (
              <p className="px-4 py-4 text-[13px] text-muted-foreground">No logins for this client yet.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-line px-4">
                {group.entries.map((entry) => (
                  <VaultRow key={entry.id} clientId={group.client.id} entry={entry} />
                ))}
              </ul>
            )}
          </section>
        ))
      )}
    </div>
  );
}
