import Link from "next/link";

/**
 * The careers site as it will look on its own address, drawn inside Dossier
 * for owners and admins until it's live. The address bar shows the real
 * public link.
 */
export function CareersFrame({ address, children }: { address: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <Link href="/hiring" className="text-muted-foreground underline-offset-4 hover:underline">
          ← Hiring
        </Link>
        <span className="flex items-center gap-3">
          <span className="rounded-full bg-fill-active px-2.5 py-1 text-xs text-muted-foreground">Test view · only owners and admins see this · nothing is sent</span>
          <Link href="/hiring/site" className="text-xs font-medium underline-offset-4 hover:underline">
            Customise the site
          </Link>
        </span>
      </div>
      <div className="overflow-hidden rounded-2xl ring-1 ring-edge">
        <div className="flex items-center gap-3 border-b border-edge bg-fill-subtle px-4 py-2.5">
          <span className="flex gap-1.5" aria-hidden>
            <span className="size-2.5 rounded-full bg-fill-active" />
            <span className="size-2.5 rounded-full bg-fill-active" />
            <span className="size-2.5 rounded-full bg-fill-active" />
          </span>
          <span className="min-w-0 flex-1 truncate rounded-md bg-background px-3 py-1 font-mono text-xs text-muted-foreground">{address}</span>
        </div>
        <div className="bg-background">
          <header className="flex items-center justify-between border-b border-edge px-6 py-4">
            <Link href="/hiring/careers" className="text-sm font-semibold tracking-tight">
              Inoma Digital <span className="font-normal text-muted-foreground">· Careers</span>
            </Link>
            <Link href="/hiring/careers" className="text-[13px] text-muted-foreground hover:text-foreground">
              Open roles
            </Link>
          </header>
          <div className="px-6 py-10">{children}</div>
          <footer className="border-t border-edge px-6 py-4 text-center text-xs text-muted-foreground">Inoma Digital · Okara, Pakistan</footer>
        </div>
      </div>
    </div>
  );
}
