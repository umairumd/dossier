import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Application received" };

export default async function Thanks({ searchParams }: { searchParams: Promise<{ role?: string; again?: string }> }) {
  const { role, again } = await searchParams;
  const roleName = typeof role === "string" ? role.slice(0, 120) : null;
  return (
    <main>
      <div className="wrap" style={{ maxWidth: 560, textAlign: "center" }}>
        <h1>Application received</h1>
        <p className="lead" style={{ margin: "0 auto" }}>
          {again ? "We already have your application for this role, so there's nothing more to do." : `Thanks for applying${roleName ? ` for ${roleName}` : ""}. We've sent a confirmation to your email.`}
        </p>
        <div className="card" style={{ textAlign: "left", marginTop: 28, display: "flex", flexDirection: "column", gap: 12 }}>
          <h2>What happens next</h2>
          <div className="step"><span className="muted">1</span><span>Our team reviews every application.</span></div>
          <div className="step"><span className="muted">2</span><span>If you&apos;re shortlisted, we&apos;ll contact you on WhatsApp or by email.</span></div>
        </div>
        <p style={{ marginTop: 24 }}>
          <Link href="/" className="btn secondary">
            See other roles
          </Link>
        </p>
      </div>
    </main>
  );
}
