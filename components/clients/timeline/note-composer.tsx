"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Paperclip, X } from "lucide-react";
import { toast } from "sonner";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { UploadProgressList, useUploads } from "@/components/shared/upload-progress";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { postClientNote } from "@/lib/actions/clients/timeline";
import { NOTE_KINDS, type NoteKind, type TimelinePerson } from "@/lib/clients/model";
import { ALLOWED_TYPES } from "@/lib/storage/rules";
import { cn } from "@/lib/utils";

const ACCEPT = Object.values(ALLOWED_TYPES).flatMap((type) => type.extensions.map((extension) => `.${extension}`)).join(",");

/** The @name being typed at the cursor, if any. */
function mentionQuery(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const match = /(^|\s)@([\p{L}\p{M}.'-]{0,30})$/u.exec(before);
  if (!match) return null;
  return { start: caret - match[2].length - 1, query: match[2].toLowerCase() };
}

/**
 * Posting an update: a type (meeting notes, client feedback …), the text
 * with @mentions of people who can see the client, files, and whether to
 * tell the whole crew.
 */
export function NoteComposer({
  clientId,
  me,
  audience,
  onPosted,
  placeholder = "Post an update, a meeting note or the client's feedback…",
  startOpen = false,
}: {
  clientId: string;
  me: TimelinePerson;
  audience: TimelinePerson[];
  onPosted?: () => void;
  placeholder?: string;
  startOpen?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(startOpen);
  const [kind, setKind] = useState<NoteKind>("general");
  const [body, setBody] = useState("");
  const [mentions, setMentions] = useState<TimelinePerson[]>([]);
  const [files, setFiles] = useState<{ id: string; name: string }[]>([]);
  const [notifyCrew, setNotifyCrew] = useState(false);
  const [caret, setCaret] = useState(0);
  const [pending, startTransition] = useTransition();
  const uploads = useUploads();
  const area = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const query = open ? mentionQuery(body, caret) : null;
  const suggestions = useMemo(
    () => (query ? audience.filter((p) => p.id !== me.id && p.name.toLowerCase().includes(query.query)).slice(0, 6) : []),
    [query, audience, me.id],
  );

  const pick = (person: TimelinePerson) => {
    if (!query) return;
    const next = `${body.slice(0, query.start)}@${person.name} ${body.slice(caret)}`;
    setBody(next);
    setMentions((list) => (list.some((p) => p.id === person.id) ? list : [...list, person]));
    const position = query.start + person.name.length + 2;
    requestAnimationFrame(() => {
      area.current?.focus();
      area.current?.setSelectionRange(position, position);
      setCaret(position);
    });
  };

  const attach = async (picked: File[]) => {
    if (picked.length === 0) return;
    if (files.length + picked.length > 10) {
      toast.error("An update can hold 10 files.");
      return;
    }
    const outcomes = await uploads.run("client_note", null, picked, { keepOriginal: true });
    for (const outcome of outcomes) {
      if (outcome.ok) setFiles((list) => [...list, { id: outcome.stored.id, name: outcome.stored.name }]);
      else toast.error(`${outcome.file.name}: ${outcome.error}`);
    }
  };

  const reset = () => {
    setBody("");
    setMentions([]);
    setFiles([]);
    setKind("general");
    setNotifyCrew(false);
    setOpen(startOpen);
  };

  const post = () =>
    startTransition(async () => {
      // A mention whose @name was deleted from the text doesn't count.
      const kept = mentions.filter((p) => body.includes(`@${p.name}`));
      const result = await postClientNote(clientId, { kind, body, mentionIds: kept.map((p) => p.id), fileIds: files.map((f) => f.id), notifyCrew });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(kept.length ? `Posted. ${kept.length === 1 ? kept[0].name : `${kept.length} people`} will be notified.` : "Posted.");
      reset();
      onPosted?.();
      router.refresh();
    });

  return (
    <div className={cn("rounded-xl bg-background ring-1 ring-inset ring-edge transition-shadow", open && "ring-line-strong")}>
      <div className="flex items-start gap-2.5 p-3">
        <MemberAvatar userId={me.id} name={me.name} avatar={me.avatar} size="xs" className="mt-0.5" />
        <div className="relative min-w-0 flex-1">
          <Textarea
            ref={area}
            value={body}
            rows={open ? 3 : 1}
            maxLength={5000}
            placeholder={placeholder}
            aria-label="Update"
            onFocus={() => setOpen(true)}
            onChange={(event) => {
              setBody(event.target.value);
              setCaret(event.target.selectionStart ?? event.target.value.length);
            }}
            onSelect={(event) => setCaret((event.target as HTMLTextAreaElement).selectionStart ?? 0)}
            onKeyDown={(event) => {
              if (suggestions.length && (event.key === "Enter" || event.key === "Tab")) {
                event.preventDefault();
                pick(suggestions[0]);
              } else if ((event.metaKey || event.ctrlKey) && event.key === "Enter" && body.trim()) {
                event.preventDefault();
                post();
              }
            }}
            className={cn("min-h-0 resize-none border-0 bg-transparent p-0 shadow-none focus-visible:ring-0 dark:bg-transparent", open ? "min-h-20" : "h-6")}
          />
          {suggestions.length ? (
            <ul role="listbox" aria-label="Mention someone" className="absolute top-full left-0 z-20 mt-1 w-64 overflow-hidden rounded-lg bg-popover p-1 shadow-lg ring-1 ring-edge">
              {suggestions.map((person) => (
                <li key={person.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={false}
                    onMouseDown={(event) => {
                      event.preventDefault();
                      pick(person);
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-fill-hover"
                  >
                    <MemberAvatar userId={person.id} name={person.name} avatar={person.avatar} size="xs" />
                    <span className="truncate">{person.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
      {open ? (
        <div className="flex flex-col gap-2 border-t border-edge p-3">
          {files.length ? (
            <ul className="flex flex-wrap gap-1.5">
              {files.map((file) => (
                <li key={file.id} className="flex h-7 max-w-56 items-center gap-1.5 rounded-md bg-fill-subtle pr-1 pl-2 text-xs ring-1 ring-inset ring-edge">
                  <Paperclip className="size-3 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="truncate">{file.name}</span>
                  <Button type="button" variant="ghost" size="icon-xs" aria-label={`Remove ${file.name}`} title="Remove" onClick={() => setFiles((list) => list.filter((f) => f.id !== file.id))}>
                    <X />
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          <UploadProgressList uploads={uploads.list} />
          <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Type of update">
            {NOTE_KINDS.map((k) => (
              <button
                key={k.key}
                type="button"
                role="radio"
                aria-checked={kind === k.key}
                onClick={() => setKind(k.key)}
                className={cn(
                  "h-7 rounded-full px-2.5 text-xs ring-1 ring-inset transition-colors",
                  kind === k.key ? "bg-fill-active text-foreground ring-line-strong" : "text-muted-foreground ring-edge hover:text-foreground",
                )}
              >
                {k.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-[13px] text-muted-foreground">
              <Checkbox checked={notifyCrew} onCheckedChange={(v) => setNotifyCrew(v === true)} />
              Notify the crew
            </label>
            <span className="flex-1" />
            <Button type="button" variant="ghost" size="sm" onClick={() => fileInput.current?.click()} disabled={uploads.busy || pending}>
              {uploads.busy ? <Loader2 className="animate-spin" data-icon="inline-start" /> : <Paperclip data-icon="inline-start" />}
              Attach
            </Button>
            <input
              ref={fileInput}
              type="file"
              multiple
              accept={ACCEPT}
              className="hidden"
              onChange={(event) => {
                const picked = [...(event.target.files ?? [])];
                event.target.value = "";
                void attach(picked);
              }}
            />
            {!startOpen ? (
              <Button type="button" variant="ghost" size="sm" onClick={reset} disabled={pending}>
                Cancel
              </Button>
            ) : null}
            <Button type="button" size="sm" onClick={post} disabled={pending || uploads.busy || !body.trim()}>
              {pending ? "Posting…" : "Post"}
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground">Type @ to mention someone on the crew. ⌘ Enter posts.</p>
        </div>
      ) : null}
    </div>
  );
}
