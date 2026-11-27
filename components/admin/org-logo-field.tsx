"use client";

import { useRef, useState, useTransition } from "react";
import { ImageUp, Link2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { updateOrgLogo, updateOrgLogoFromLink } from "@/lib/actions/admin/organization-settings";

const MAX_BYTES = 500 * 1024;

/**
 * The organization's logo, as printed on invoices, proposals and agreements.
 * Saved as soon as a file is picked (no Save button): it is one decision.
 */
export function OrgLogoField({ initialLogo }: { initialLogo: string | null }) {
  const [logo, setLogo] = useState(initialLogo);
  const [pending, startTransition] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [link, setLink] = useState("");

  const applyLink = () => {
    if (!link.trim()) return;
    startTransition(async () => {
      const result = await updateOrgLogoFromLink(link);
      if (!result.success || !result.logo) {
        toast.error(result.error ?? "Couldn't use that link.");
        return;
      }
      setLogo(result.logo);
      setLink("");
      setLinkOpen(false);
      toast.success("Logo added from the link.");
    });
  };

  const save = (next: string | null, message: string) => {
    startTransition(async () => {
      const result = await updateOrgLogo(next);
      if (!result.success) {
        toast.error(result.error ?? "Couldn't save the logo.");
        return;
      }
      setLogo(next);
      toast.success(message);
    });
  };

  const pick = (file: File | undefined) => {
    if (!file) return;
    if (file.type !== "image/png" && file.type !== "image/jpeg") {
      toast.error("Use a PNG or JPEG image. For an SVG logo, export it as PNG first.");
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.error("That image is over 500 KB. Export it smaller (about 650 pixels wide is plenty).");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => save(String(reader.result), logo ? "Logo replaced." : "Logo added.");
    reader.onerror = () => toast.error("Couldn't read that file.");
    reader.readAsDataURL(file);
  };

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[13px] font-medium">Logo</p>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        {/* White like the paper it prints on, so a dark or transparent logo shows as it will look. */}
        <div className="flex h-16 w-56 shrink-0 items-center rounded-lg bg-white px-3 ring-1 ring-inset ring-edge">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt="Organization logo" className="max-h-11 max-w-full object-contain" />
          ) : (
            <span className="text-xs" style={{ color: "#71717a" }}>No logo: the name is printed instead</span>
          )}
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={() => input.current?.click()}>
            <ImageUp data-icon="inline-start" />
            {logo ? "Replace" : "Upload"}
          </Button>
          <Button type="button" variant="ghost" disabled={pending} aria-expanded={linkOpen} onClick={() => setLinkOpen((v) => !v)}>
            <Link2 data-icon="inline-start" />
            Use a link
          </Button>
          {logo ? (
            <Button type="button" variant="ghost" className="text-muted-foreground" disabled={pending} onClick={() => save(null, "Logo removed.")}>
              <Trash2 data-icon="inline-start" />
              Remove
            </Button>
          ) : null}
        </div>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg"
          className="hidden"
          onChange={(event) => {
            pick(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </div>
      {linkOpen ? (
        <div className="flex max-w-xl gap-2">
          <Input
            type="url"
            inputMode="url"
            value={link}
            placeholder="https://example.com/logo.png"
            aria-label="Logo link"
            autoFocus
            onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) => {
              // Inside the Identity form: Enter uses the link instead of submitting the name.
              if (e.key === "Enter") {
                e.preventDefault();
                applyLink();
              }
            }}
          />
          <Button type="button" disabled={pending || !link.trim()} onClick={applyLink}>
            {pending ? "Fetching…" : "Use"}
          </Button>
        </div>
      ) : null}
      <p className="text-xs text-muted-foreground">
        Printed on invoices, proposals and agreements. PNG with a transparent background, up to 500 KB. A link is downloaded once and kept, so the PDFs don&apos;t depend on that site.
      </p>
    </div>
  );
}
