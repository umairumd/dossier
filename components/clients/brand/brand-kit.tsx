"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Download, ExternalLink, FileText, History, Loader2, MoreHorizontal, Pencil, Plus, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/shared/form-field";
import { UploadProgressList, useUploads } from "@/components/shared/upload-progress";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardTitleHeader } from "@/components/ui/card";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { getFileLink, getFileLinks } from "@/lib/actions/files";
import { addBrandAssets, removeBrandAsset, restoreBrandVersion, saveBrandKit, updateBrandAsset } from "@/lib/actions/clients/brand";
import { BRAND_ASSET_KINDS, MAX_BRAND_ASSETS, normalizeHex, type BrandAsset, type BrandAssetKind, type BrandKit as Kit } from "@/lib/clients/brand";
import { ALLOWED_TYPES, formatBytes, isImageType } from "@/lib/storage/rules";
import type { ClientBrand } from "@/lib/supabase/queries/clients/knowledge";
import { cn } from "@/lib/utils";

const ACCEPT = Object.values(ALLOWED_TYPES).flatMap((type) => type.extensions.map((extension) => `.${extension}`)).join(",");

/** Light or dark text on a swatch, by its brightness. */
function onColor(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? "#111111" : "#ffffff";
}

function linesOf(text: string, max: number): string[] {
  return text.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, max);
}

/* ---------------- files (logos, references, guide) ---------------- */

function Assets({ clientId, brand, version, onVersion }: { clientId: string; brand: ClientBrand; version: number; onVersion: (v: number) => void }) {
  const router = useRouter();
  const uploads = useUploads();
  const input = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<BrandAssetKind>("logo");
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<BrandAsset | null>(null);
  const [pending, startTransition] = useTransition();
  const assets = brand.kit.assets;
  const imageIds = assets.filter((a) => isImageType(brand.files[a.fileId]?.contentType ?? "")).map((a) => a.fileId).join(",");

  useEffect(() => {
    if (!imageIds) return;
    let alive = true;
    void getFileLinks(imageIds.split(",")).then((links) => {
      if (!alive) return;
      setPreviews(Object.fromEntries(Object.entries(links).map(([id, l]) => [id, l.previewUrl ?? l.url])));
    });
    return () => {
      alive = false;
    };
  }, [imageIds]);

  const add = async (picked: File[]) => {
    if (!picked.length) return;
    if (assets.length + picked.length > MAX_BRAND_ASSETS) {
      toast.error(`The brand kit holds ${MAX_BRAND_ASSETS} files.`);
      return;
    }
    // Logos stay exactly as given (no resizing).
    const outcomes = await uploads.run("client_brand", clientId, picked, { keepOriginal: true });
    const done = outcomes.flatMap((o) => (o.ok ? [o.stored.id] : []));
    for (const o of outcomes) if (!o.ok) toast.error(`${o.file.name}: ${o.error}`);
    if (!done.length) return;
    const result = await addBrandAssets(clientId, done, kind, version);
    if (!result.ok) toast.error(result.error);
    else {
      onVersion(result.version);
      toast.success(done.length === 1 ? "File added." : `${done.length} files added.`);
    }
    router.refresh();
  };

  const open = async (fileId: string, mode: "view" | "download") => {
    const link = await getFileLink(fileId, mode);
    if (link.ok) window.open(link.url, "_blank", "noopener");
    else toast.error(link.error);
  };

  const remove = (asset: BrandAsset) =>
    startTransition(async () => {
      const result = await removeBrandAsset(clientId, asset.fileId, version);
      if (!result.ok) toast.error(result.error);
      else {
        onVersion(result.version);
        toast.success("File removed.");
      }
      router.refresh();
    });

  const saveAsset = () =>
    startTransition(async () => {
      if (!editing) return;
      const result = await updateBrandAsset(clientId, editing.fileId, { kind: editing.kind, label: editing.label ?? "" }, version);
      if (!result.ok) toast.error(result.error);
      else {
        onVersion(result.version);
        setEditing(null);
      }
      router.refresh();
    });

  const groups = BRAND_ASSET_KINDS.map((k) => ({ ...k, items: assets.filter((a) => a.kind === k.key) })).filter((g) => g.items.length);

  return (
    <Card>
      <CardTitleHeader
        title="Logos and files"
        aside={
          <span className="flex items-center gap-2">
            <Select value={kind} onValueChange={(v) => setKind(v as BrandAssetKind)}>
              <SelectTrigger size="sm" className="w-32" aria-label="Add as"><SelectValue /></SelectTrigger>
              <SelectContent>
                {BRAND_ASSET_KINDS.map((k) => <SelectItem key={k.key} value={k.key}>{k.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button size="sm" variant="outline" disabled={uploads.busy} onClick={() => input.current?.click()}>
              {uploads.busy ? <Loader2 className="animate-spin" data-icon="inline-start" /> : <Upload data-icon="inline-start" />}
              Upload
            </Button>
          </span>
        }
      />
      <CardContent className="flex flex-col gap-4">
        <input ref={input} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => { const picked = [...(e.target.files ?? [])]; e.target.value = ""; void add(picked); }} />
        <UploadProgressList uploads={uploads.list} />
        {assets.length === 0 ? (
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(["logo", "icon", "guide", "reference"] as const).map((k) => (
              <li key={k}>
                <button
                  type="button"
                  disabled={uploads.busy}
                  onClick={() => {
                    setKind(k);
                    // Let the kind settle, then open the picker.
                    setTimeout(() => input.current?.click(), 0);
                  }}
                  className="flex h-24 w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-strong text-center text-xs text-muted-foreground transition-colors hover:bg-fill-hover hover:text-foreground"
                >
                  <Upload className="size-4" aria-hidden />
                  {BRAND_ASSET_KINDS.find((x) => x.key === k)?.label}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          groups.map((group) => (
            <section key={group.key} className="flex flex-col gap-2">
              <h3 className="text-xs font-medium text-muted-foreground">{group.label}</h3>
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {group.items.map((asset) => {
                  const file = brand.files[asset.fileId];
                  const preview = previews[asset.fileId];
                  return (
                    <li key={asset.fileId} className="group flex min-w-0 flex-col overflow-hidden rounded-xl ring-1 ring-inset ring-edge">
                      <button type="button" onClick={() => void open(asset.fileId, "view")} className="grid aspect-[4/3] place-items-center bg-[repeating-conic-gradient(var(--color-fill-subtle)_0_25%,transparent_0_50%)] bg-[length:16px_16px]" aria-label={`Open ${asset.label ?? file?.name ?? "file"}`}>
                        {preview ? (
                          // eslint-disable-next-line @next/next/no-img-element -- signed storage link
                          <img src={preview} alt="" className="max-h-full max-w-full object-contain p-3" />
                        ) : (
                          <FileText className="size-8 text-muted-foreground" aria-hidden />
                        )}
                      </button>
                      <div className="flex items-center gap-1 border-t border-edge px-2.5 py-2">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px]">{asset.label ?? file?.name}</span>
                          <span className="block truncate text-[11px] text-muted-foreground">{file ? formatBytes(file.sizeBytes) : ""}</span>
                        </span>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon-xs" aria-label="File actions" title="More" disabled={pending} className="text-muted-foreground">
                              <MoreHorizontal />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => void open(asset.fileId, "download")}><Download className="size-4" />Download</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setEditing({ ...asset })}><Pencil className="size-4" />Rename or move</DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="destructive" onSelect={() => remove(asset)}><Trash2 className="size-4" />Remove</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </CardContent>
      <Dialog open={editing !== null} onOpenChange={(o) => (o ? null : setEditing(null))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename or move</DialogTitle>
            <DialogDescription>A clear name helps: “Logo, white, for dark backgrounds”.</DialogDescription>
          </DialogHeader>
          {editing ? (
            <DialogBody>
              <Field label="Name" htmlFor="asset-label">
                <Input id="asset-label" value={editing.label ?? ""} maxLength={80} onChange={(e) => setEditing({ ...editing, label: e.target.value })} />
              </Field>
              <Field label="Kind" htmlFor="asset-kind">
                <Select value={editing.kind} onValueChange={(v) => setEditing({ ...editing, kind: v as BrandAssetKind })}>
                  <SelectTrigger id="asset-kind" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {BRAND_ASSET_KINDS.map((k) => <SelectItem key={k.key} value={k.key}>{k.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
            </DialogBody>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)} disabled={pending}>Cancel</Button>
            <Button onClick={saveAsset} disabled={pending}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

/* ---------------- the rest of the kit ---------------- */

type Draft = {
  colors: { hex: string; name: string; role: string }[];
  fonts: { name: string; usage: string; url: string }[];
  summary: string;
  doText: string;
  dontText: string;
  notes: string;
  imagery: string;
  links: { label: string; url: string }[];
};

function toDraft(kit: Kit): Draft {
  return {
    colors: kit.colors.map((c) => ({ hex: c.hex, name: c.name ?? "", role: c.role ?? "" })),
    fonts: kit.fonts.map((f) => ({ name: f.name, usage: f.usage ?? "", url: f.url ?? "" })),
    summary: kit.voice.summary ?? "",
    doText: kit.voice.do.join("\n"),
    dontText: kit.voice.dont.join("\n"),
    notes: kit.voice.notes ?? "",
    imagery: kit.imagery ?? "",
    links: kit.links.map((l) => ({ label: l.label, url: l.url })),
  };
}

function fromDraft(d: Draft) {
  return {
    colors: d.colors.filter((c) => normalizeHex(c.hex)).map((c) => ({ hex: c.hex, name: c.name, role: c.role })),
    fonts: d.fonts.filter((f) => f.name.trim()),
    voice: { summary: d.summary, do: linesOf(d.doText, 20), dont: linesOf(d.dontText, 20), notes: d.notes },
    imagery: d.imagery,
    links: d.links.filter((l) => l.url.trim()),
  };
}

function Swatch({ color }: { color: { hex: string; name: string | null; role: string | null } }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(color.hex);
          setCopied(true);
          setTimeout(() => setCopied(false), 1200);
        } catch {
          toast.error("Couldn't copy.");
        }
      }}
      className="group flex min-w-0 flex-col overflow-hidden rounded-xl text-left ring-1 ring-inset ring-edge"
      aria-label={`Copy ${color.hex}`}
    >
      <span className="flex h-20 items-end justify-end p-2" style={{ background: color.hex, color: onColor(color.hex) }}>
        <span className="opacity-0 transition-opacity group-hover:opacity-100">{copied ? <Check className="size-4" /> : <Copy className="size-4" />}</span>
      </span>
      <span className="flex flex-col px-2.5 py-2">
        <span className="truncate text-[13px] font-medium">{color.name ?? color.hex}</span>
        <span className="truncate font-mono text-[11px] text-muted-foreground">{color.hex}{color.role ? ` · ${color.role}` : ""}</span>
      </span>
    </button>
  );
}

export function BrandKitView({ clientId, brand, split = false }: { clientId: string; brand: ClientBrand; /** Files and colours side by side on wide screens. */ split?: boolean }) {
  const router = useRouter();
  const [version, setVersion] = useState(brand.version);
  const [seen, setSeen] = useState(brand.version);
  if (brand.version !== seen) {
    setSeen(brand.version);
    setVersion(brand.version);
  }
  const [draft, setDraft] = useState<Draft | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const kit = brand.kit;
  const nothing = !kit.colors.length && !kit.fonts.length && !kit.voice.summary && !kit.voice.do.length && !kit.voice.dont.length && !kit.voice.notes && !kit.imagery && !kit.links.length;

  const save = () =>
    startTransition(async () => {
      if (!draft) return;
      const bad = draft.colors.find((c) => c.hex.trim() && !normalizeHex(c.hex));
      if (bad) {
        toast.error(`${bad.hex} isn't a colour code. Use #RRGGBB.`);
        return;
      }
      const result = await saveBrandKit(clientId, fromDraft(draft), version);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setVersion(result.version);
      setDraft(null);
      toast.success("Brand kit saved. The crew will be asked to read the briefing again.");
      router.refresh();
    });

  const restore = (from: number) =>
    startTransition(async () => {
      const result = await restoreBrandVersion(clientId, from, version);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setVersion(result.version);
      setHistoryOpen(false);
      toast.success(`Version ${from} restored.`);
      router.refresh();
    });

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => (d ? { ...d, [key]: value } : d));

  return (
    <div className={split ? "grid items-start gap-4 lg:grid-cols-2" : "flex flex-col gap-4"}>
      <Assets clientId={clientId} brand={brand} version={version} onVersion={setVersion} />

      <Card className={cn(split && draft && "lg:col-span-2")}>
        <CardTitleHeader
          title="Colours, type and voice"
          aside={
            draft ? null : (
              <span className="flex items-center gap-2">
                {brand.versions.length ? (
                  <Button size="sm" variant="ghost" onClick={() => setHistoryOpen(true)}>
                    <History data-icon="inline-start" />
                    History
                  </Button>
                ) : null}
                <Button size="sm" variant="outline" onClick={() => setDraft(toDraft(kit))}>
                  <Pencil data-icon="inline-start" />
                  Edit
                </Button>
              </span>
            )
          }
        />
        <CardContent className="flex flex-col gap-6">
          {draft ? (
            <>
              <section className="flex flex-col gap-2">
                <h3 className="text-sm font-medium">Colours</h3>
                {draft.colors.map((c, i) => (
                  <div key={i} className="grid grid-cols-[2.25rem_minmax(0,7rem)_minmax(0,1fr)_minmax(0,1fr)_2rem] items-center gap-2 max-sm:grid-cols-[2.25rem_minmax(0,1fr)_2rem]">
                    <input type="color" aria-label="Pick colour" value={normalizeHex(c.hex) ?? "#000000"} onChange={(e) => set("colors", draft.colors.map((x, j) => (j === i ? { ...x, hex: e.target.value.toUpperCase() } : x)))} className="h-9 w-9 cursor-pointer rounded-md border-0 bg-transparent p-0" />
                    <Input aria-label="Hex" value={c.hex} maxLength={7} placeholder="#0B5FA5" className={cn("font-mono", c.hex && !normalizeHex(c.hex) && "ring-1 ring-danger")} onChange={(e) => set("colors", draft.colors.map((x, j) => (j === i ? { ...x, hex: e.target.value } : x)))} />
                    <Input aria-label="Name" value={c.name} maxLength={60} placeholder="Brand blue" className="max-sm:col-start-2" onChange={(e) => set("colors", draft.colors.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                    <Input aria-label="Use" value={c.role} maxLength={40} placeholder="Primary, accent, text…" className="max-sm:col-start-2" onChange={(e) => set("colors", draft.colors.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)))} />
                    <Button variant="ghost" size="icon-sm" aria-label="Remove colour" title="Remove" className="max-sm:col-start-3 max-sm:row-start-1" onClick={() => set("colors", draft.colors.filter((_, j) => j !== i))}><X /></Button>
                  </div>
                ))}
                <Button variant="outline" size="sm" className="self-start" disabled={draft.colors.length >= 24} onClick={() => set("colors", [...draft.colors, { hex: "", name: "", role: "" }])}>
                  <Plus data-icon="inline-start" />
                  Add colour
                </Button>
              </section>

              <section className="flex flex-col gap-2">
                <h3 className="text-sm font-medium">Typography</h3>
                {draft.fonts.map((f, i) => (
                  <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)_2rem] items-center gap-2 max-sm:grid-cols-[minmax(0,1fr)_2rem]">
                    <Input aria-label="Font" value={f.name} maxLength={80} placeholder="Nunito Sans" onChange={(e) => set("fonts", draft.fonts.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                    <Input aria-label="Used for" value={f.usage} maxLength={80} placeholder="Headings" className="max-sm:col-start-1" onChange={(e) => set("fonts", draft.fonts.map((x, j) => (j === i ? { ...x, usage: e.target.value } : x)))} />
                    <Input aria-label="Where to get it" value={f.url} maxLength={500} placeholder="https://fonts.google.com/…" className="max-sm:col-start-1" onChange={(e) => set("fonts", draft.fonts.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
                    <Button variant="ghost" size="icon-sm" aria-label="Remove font" title="Remove" className="max-sm:col-start-2 max-sm:row-start-1" onClick={() => set("fonts", draft.fonts.filter((_, j) => j !== i))}><X /></Button>
                  </div>
                ))}
                <Button variant="outline" size="sm" className="self-start" disabled={draft.fonts.length >= 12} onClick={() => set("fonts", [...draft.fonts, { name: "", usage: "", url: "" }])}>
                  <Plus data-icon="inline-start" />
                  Add font
                </Button>
              </section>

              <section className="grid gap-4 md:grid-cols-2">
                <Field label="Voice" htmlFor="brand-voice" hint="How they sound, in a sentence or two." className="md:col-span-2">
                  <Textarea id="brand-voice" value={draft.summary} rows={2} maxLength={1000} placeholder="Warm and plain-spoken. Short sentences, no jargon." onChange={(e) => set("summary", e.target.value)} />
                </Field>
                <Field label="Do" htmlFor="brand-do" hint="One per line.">
                  <Textarea id="brand-do" value={draft.doText} rows={4} onChange={(e) => set("doText", e.target.value)} />
                </Field>
                <Field label="Don't" htmlFor="brand-dont" hint="One per line.">
                  <Textarea id="brand-dont" value={draft.dontText} rows={4} onChange={(e) => set("dontText", e.target.value)} />
                </Field>
                <Field label="Imagery" htmlFor="brand-imagery" hint="Photography and illustration style.">
                  <Textarea id="brand-imagery" value={draft.imagery} rows={3} maxLength={1500} onChange={(e) => set("imagery", e.target.value)} />
                </Field>
                <Field label="Other notes" htmlFor="brand-notes">
                  <Textarea id="brand-notes" value={draft.notes} rows={3} maxLength={2000} onChange={(e) => set("notes", e.target.value)} />
                </Field>
              </section>

              <section className="flex flex-col gap-2">
                <h3 className="text-sm font-medium">Links</h3>
                {draft.links.map((l, i) => (
                  <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)_2rem] items-center gap-2">
                    <Input aria-label="Label" value={l.label} maxLength={80} placeholder="Canva templates" onChange={(e) => set("links", draft.links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                    <Input aria-label="Link" value={l.url} maxLength={500} placeholder="https://…" onChange={(e) => set("links", draft.links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
                    <Button variant="ghost" size="icon-sm" aria-label="Remove link" title="Remove" onClick={() => set("links", draft.links.filter((_, j) => j !== i))}><X /></Button>
                  </div>
                ))}
                <Button variant="outline" size="sm" className="self-start" disabled={draft.links.length >= 20} onClick={() => set("links", [...draft.links, { label: "", url: "" }])}>
                  <Plus data-icon="inline-start" />
                  Add link
                </Button>
              </section>

              <div className="flex justify-end gap-2 border-t border-edge pt-4">
                <Button variant="outline" onClick={() => setDraft(null)} disabled={pending}>Cancel</Button>
                <Button onClick={save} disabled={pending}>{pending ? "Saving…" : "Save brand kit"}</Button>
              </div>
            </>
          ) : nothing ? (
            <p className="text-sm text-muted-foreground">No colours, type or voice yet. Edit to add them: designers and writers work from this.</p>
          ) : (
            <>
              {kit.colors.length ? (
                <section className="flex flex-col gap-2">
                  <h3 className="text-xs font-medium text-muted-foreground">Colours · click to copy</h3>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                    {kit.colors.map((c) => <Swatch key={c.hex} color={c} />)}
                  </div>
                </section>
              ) : null}
              {kit.fonts.length ? (
                <section className="flex flex-col gap-2">
                  <h3 className="text-xs font-medium text-muted-foreground">Typography</h3>
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {kit.fonts.map((f, i) => (
                      <li key={i} className="flex items-center gap-3 rounded-xl px-3 py-2.5 ring-1 ring-inset ring-edge">
                        <span className="text-2xl leading-none font-semibold" aria-hidden>Aa</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{f.name}</span>
                          {f.usage ? <span className="block truncate text-xs text-muted-foreground">{f.usage}</span> : null}
                        </span>
                        {f.url ? (
                          <Button asChild variant="ghost" size="icon-sm" className="text-muted-foreground">
                            <a href={f.url} target="_blank" rel="noreferrer" aria-label={`Get ${f.name}`} title="Where to get it"><ExternalLink /></a>
                          </Button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              {kit.voice.summary || kit.voice.do.length || kit.voice.dont.length || kit.voice.notes ? (
                <section className="flex flex-col gap-3">
                  <h3 className="text-xs font-medium text-muted-foreground">Voice and tone</h3>
                  {kit.voice.summary ? <p className="text-sm">{kit.voice.summary}</p> : null}
                  {kit.voice.do.length || kit.voice.dont.length ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {kit.voice.do.length ? (
                        <ul className="flex flex-col gap-1.5 rounded-xl bg-ok/6 p-3 text-[13px] ring-1 ring-inset ring-ok/25">
                          <li className="text-xs font-medium text-ok">Do</li>
                          {kit.voice.do.map((line, i) => <li key={i} className="flex gap-2"><Check className="mt-0.5 size-3.5 shrink-0 text-ok" aria-hidden />{line}</li>)}
                        </ul>
                      ) : null}
                      {kit.voice.dont.length ? (
                        <ul className="flex flex-col gap-1.5 rounded-xl bg-danger/6 p-3 text-[13px] ring-1 ring-inset ring-danger/25">
                          <li className="text-xs font-medium text-danger">Don&apos;t</li>
                          {kit.voice.dont.map((line, i) => <li key={i} className="flex gap-2"><X className="mt-0.5 size-3.5 shrink-0 text-danger" aria-hidden />{line}</li>)}
                        </ul>
                      ) : null}
                    </div>
                  ) : null}
                  {kit.voice.notes ? <p className="text-[13px] whitespace-pre-wrap text-muted-foreground">{kit.voice.notes}</p> : null}
                </section>
              ) : null}
              {kit.imagery ? (
                <section className="flex flex-col gap-1.5">
                  <h3 className="text-xs font-medium text-muted-foreground">Imagery</h3>
                  <p className="text-sm whitespace-pre-wrap">{kit.imagery}</p>
                </section>
              ) : null}
              {kit.links.length ? (
                <section className="flex flex-col gap-1.5">
                  <h3 className="text-xs font-medium text-muted-foreground">Links</h3>
                  <ul className="flex flex-wrap gap-2">
                    {kit.links.map((l, i) => (
                      <li key={i}>
                        <a href={l.url} target="_blank" rel="noreferrer" className="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] ring-1 ring-inset ring-edge hover:bg-fill-hover">
                          {l.label}
                          <ExternalLink className="size-3.5 text-muted-foreground" aria-hidden />
                        </a>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </>
          )}
          {brand.updatedAt && !draft ? (
            <p className="text-xs text-muted-foreground">
              Version {version}
              {brand.updatedBy ? ` · last saved by ${brand.updatedBy}` : ""} · {new Date(brand.updatedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Earlier versions</DialogTitle>
            <DialogDescription>Restoring brings back the colours, type, voice and links of that version. Files stay as they are now.</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <ul className="flex flex-col divide-y divide-edge">
              {brand.versions.map((v) => (
                <li key={v.version} className="flex items-center gap-3 py-2">
                  <span className="min-w-0 flex-1 text-sm">
                    Version {v.version}
                    <span className="block text-xs text-muted-foreground">
                      {new Date(v.savedAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                      {v.savedBy ? ` · replaced by ${v.savedBy}` : ""}
                    </span>
                  </span>
                  <Button size="sm" variant="outline" disabled={pending} onClick={() => restore(v.version)}>Restore</Button>
                </li>
              ))}
            </ul>
          </DialogBody>
        </DialogContent>
      </Dialog>
    </div>
  );
}
