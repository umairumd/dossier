"use client";

import { useMemo, useState, type ReactNode } from "react";
import { FilePen } from "lucide-react";
import { DataList, DataListChevron, DataListRow } from "@/components/shared/data-list";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterSearchInput } from "@/components/shared/filter-toolbar";
import { ListToolbar } from "@/components/shared/list-toolbar";
import type { ClientDocument } from "@/lib/clients/types";
import { formatDaysAgoShort } from "@/lib/helpers/dates";
import { DocumentKindBadge, DocumentStatusBadge } from "./document-badge";

export const DOCUMENT_COLUMNS = "minmax(0,1.6fr) minmax(0,1fr) 7rem 8rem 2rem";

export function DocumentList({ documents, emptyTitle, emptyDescription, phoneAction, showClient = true }: { documents: ClientDocument[]; emptyTitle: string; emptyDescription?: string; phoneAction?: ReactNode; showClient?: boolean }) {
  const [query, setQuery] = useState("");
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return documents;
    return documents.filter((d) => [d.title, d.clientName, d.kind].some((v) => v.toLowerCase().includes(q)));
  }, [documents, query]);
  return (
    <div className="flex flex-col gap-4">
      <ListToolbar trailing={phoneAction} active={query ? 1 : 0}>
        <FilterSearchInput value={query} onChange={setQuery} placeholder="Search by title or client…" />
      </ListToolbar>
      {rows.length === 0 ? (
        <EmptyState icon={<FilePen className="size-5" />} title={query ? "Nothing matches." : emptyTitle} description={query ? "Try another word." : emptyDescription} />
      ) : (
        <DataList columns={DOCUMENT_COLUMNS} header={["Document", showClient ? "Client" : "By", "Kind", "Updated", ""]}>
          {rows.map((doc) => (
            <DataListRow key={doc.id} href={`/documents/${doc.id}`} label={`Open ${doc.title}`}>
              <span className="flex min-w-0 items-center gap-2">
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">{doc.title}</span>
                  <span className="truncate text-[13px] text-muted-foreground md:hidden">{showClient ? doc.clientName : doc.createdByName ?? ""}</span>
                </span>
                <DocumentStatusBadge status={doc.status} />
              </span>
              <span className="truncate text-[13px] text-muted-foreground max-md:hidden">{showClient ? doc.clientName : doc.createdByName ?? "—"}</span>
              <span className="flex justify-end md:justify-start"><DocumentKindBadge kind={doc.kind} /></span>
              <span className="text-[13px] text-muted-foreground max-md:hidden">{formatDaysAgoShort(doc.updatedAt.slice(0, 10))}</span>
              <DataListChevron />
            </DataListRow>
          ))}
        </DataList>
      )}
    </div>
  );
}
