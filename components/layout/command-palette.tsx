"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Briefcase, CheckSquare, FileText, Megaphone, Plus, UserRound, Users } from "lucide-react";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command";
import type { NavSection } from "@/components/layout/nav-config";
import { searchEverything, type SearchHit, type SearchResults } from "@/lib/actions/search";

/** Anyone can ask the palette to open: the search button in the top bar does. */
export const OPEN_PALETTE_EVENT = "command-palette-open";

const NO_RESULTS: SearchResults = { people: [], applicants: [], tasks: [], handbook: [], clients: [] };

type QuickAction = { label: string; href: string; icon: ReactNode };

function actionsFor(sections: NavSection[], canPost: boolean): QuickAction[] {
  const hrefs = new Set(sections.flatMap((section) => section.items.map((item) => item.href)));
  const actions: QuickAction[] = [];
  if (hrefs.has("/reports")) {
    actions.push({ label: "Write today's report", href: "/reports", icon: <FileText className="size-4" /> });
  }
  if (hrefs.has("/tasks")) {
    actions.push({ label: "New task", href: "/tasks?new=1", icon: <Plus className="size-4" /> });
  }
  if (hrefs.has("/announcements") && canPost) {
    actions.push({ label: "New announcement", href: "/announcements?new=1", icon: <Megaphone className="size-4" /> });
  }
  return actions;
}

function matches(label: string, query: string): boolean {
  return label.toLowerCase().includes(query.toLowerCase());
}

/**
 * ⌘K / Ctrl+K: jump to any page, person, applicant, task or Handbook doc.
 * Pages and quick actions are filtered here; everything else comes from
 * the server after a short pause in typing, already role-checked.
 */
/** canPost: may write announcements (owners, admins, department managers). */
export function CommandPalette({ sections, canPost }: { sections: NavSection[]; canPost: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResults>(NO_RESULTS);
  const [searching, setSearching] = useState(false);
  const latest = useRef(0);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_PALETTE_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_PALETTE_EVENT, onOpen);
    };
  }, []);

  // Fresh every time it opens.
  const changeOpen = useCallback((value: boolean) => {
    setOpen(value);
    if (!value) {
      setQuery("");
      setResults(NO_RESULTS);
      setSearching(false);
      latest.current += 1;
    }
  }, []);

  const changeQuery = useCallback((value: string) => {
    setQuery(value);
    // Old hits never sit under a new query.
    setResults(NO_RESULTS);
    setSearching(value.trim().length >= 2);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) return;
    const id = ++latest.current;
    const timer = setTimeout(() => {
      searchEverything(trimmed)
        .then((found) => {
          if (latest.current === id) setResults(found);
        })
        .catch(() => {
          if (latest.current === id) setResults(NO_RESULTS);
        })
        .finally(() => {
          if (latest.current === id) setSearching(false);
        });
    }, 180);
    return () => clearTimeout(timer);
  }, [query]);

  const go = useCallback(
    (href: string) => {
      changeOpen(false);
      router.push(href);
    },
    [router, changeOpen],
  );

  const trimmed = query.trim();
  const pages = sections.flatMap((section) => section.items).filter((item) => !trimmed || matches(item.label, trimmed));
  const actions = actionsFor(sections, canPost).filter((action) => !trimmed || matches(action.label, trimmed));
  const hits = results.people.length + results.applicants.length + results.tasks.length + results.handbook.length + results.clients.length;
  const nothing = !searching && pages.length === 0 && actions.length === 0 && hits === 0;

  return (
    <CommandDialog
      open={open}
      onOpenChange={changeOpen}
      title="Search"
      description="Jump to a page, person, applicant, task or Handbook doc"
      className="sm:max-w-lg"
    >
      <Command shouldFilter={false} loop>
      <CommandInput
        placeholder="Search pages, people, clients, tasks, Handbook…"
        value={query}
        onValueChange={changeQuery}
      />
      <CommandList className="max-h-[min(24rem,70dvh)]">
        {nothing ? <CommandEmpty>Nothing matches “{trimmed}”.</CommandEmpty> : null}
        {searching && hits === 0 ? (
          <div className="px-3 py-2 text-xs text-muted-foreground">Searching…</div>
        ) : null}

        {actions.length > 0 ? (
          <CommandGroup heading="Actions">
            {actions.map((action) => (
              <CommandItem key={action.href} value={`action ${action.label}`} onSelect={() => go(action.href)}>
                {action.icon}
                <span>{action.label}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}

        <HitGroup heading="People" icon={<UserRound className="size-4" />} hits={results.people} onPick={go} />
        <HitGroup heading="Clients" icon={<Briefcase className="size-4" />} hits={results.clients} onPick={go} />
        <HitGroup heading="Applicants" icon={<Users className="size-4" />} hits={results.applicants} onPick={go} />
        <HitGroup heading="Tasks" icon={<CheckSquare className="size-4" />} hits={results.tasks} onPick={go} />
        <HitGroup heading="Handbook" icon={<BookOpen className="size-4" />} hits={results.handbook} onPick={go} />

        {pages.length > 0 ? (
          <CommandGroup heading="Pages">
            {pages.map((item) => (
              <CommandItem key={item.href} value={`page ${item.label}`} onSelect={() => go(item.href)}>
                {item.icon}
                <span>{item.label}</span>
                {item.tag ? <CommandShortcut>{item.tag}</CommandShortcut> : null}
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
      </CommandList>
      </Command>
      <div className="flex items-center gap-3 border-t px-3 py-1.5 text-xs text-muted-foreground">
        <span>
          <Key>↑</Key> <Key>↓</Key> move
        </span>
        <span>
          <Key>↵</Key> open
        </span>
        <span className="ml-auto">
          <Key>esc</Key> close
        </span>
      </div>
    </CommandDialog>
  );
}

function HitGroup({
  heading,
  icon,
  hits,
  onPick,
}: {
  heading: string;
  icon: ReactNode;
  hits: SearchHit[];
  onPick: (href: string) => void;
}) {
  if (hits.length === 0) return null;
  return (
    <CommandGroup heading={heading}>
      {hits.map((hit) => (
        <CommandItem key={hit.id} value={`${heading} ${hit.id}`} onSelect={() => onPick(hit.href)}>
          {icon}
          <span className="truncate">{hit.title}</span>
          {hit.detail ? <span className="ml-auto shrink-0 pl-3 text-xs text-muted-foreground">{hit.detail}</span> : null}
        </CommandItem>
      ))}
    </CommandGroup>
  );
}

function Key({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border bg-muted px-1 font-sans text-[10px] text-muted-foreground">{children}</kbd>
  );
}
