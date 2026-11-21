import type { Metadata } from "next";
import Link from "next/link";
import { Footer, Header } from "@/components/chrome";
import { getOpenings } from "@/lib/dossier";
import { t } from "@/lib/theme";

export const metadata: Metadata = { title: "Application received" };

export default async function Thanks({ searchParams }: { searchParams: Promise<{ role?: string; again?: string }> }) {
  const [{ role, again }, { site }] = await Promise.all([searchParams, getOpenings()]);
  const roleName = typeof role === "string" ? role.slice(0, 120) : null;
  const steps = (["thanksStep1", "thanksStep2", "thanksStep3"] as const).map((key) => t(site, key)).filter(Boolean);
  return (
    <>
      <Header site={site} />
      <main>
        <div className="wrap narrow thanks">
          <span className="tick" aria-hidden>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          </span>
          <h1>{t(site, "thanksTitle")}</h1>
          <p className="lead">
            {again ? t(site, "thanksAgain") : t(site, "thanksMessage", { role: roleName ?? "this role" })}
          </p>
          {steps.length > 0 && (
            <div className="next">
              {steps.map((text, index) => (
                <div key={index}>
                  <b>{index + 1}</b>
                  <span>{text}</span>
                </div>
              ))}
            </div>
          )}
          <p style={{ marginTop: 32 }}>
            <Link href="/" className="btn secondary">
              {t(site, "thanksButton")}
            </Link>
          </p>
        </div>
      </main>
      <Footer site={site} />
    </>
  );
}
