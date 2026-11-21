import type { Metadata } from "next";
import Link from "next/link";
import { GeistSans } from "geist/font/sans";
import { getOpenings } from "@/lib/dossier";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Careers", template: "%s · Careers" },
  description: "Open roles and how to apply.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { organization } = await getOpenings();
  return (
    <html lang="en" className={GeistSans.variable}>
      <body>
        <header className="top">
          <div className="wrap">
            <Link href="/" className="brand">
              {organization ?? "Careers"} <small>Careers</small>
            </Link>
          </div>
        </header>
        {children}
        <footer className="foot">
          <div className="wrap">
            <span>© {organization ?? ""}</span>
            <span>We use your details only to review your application.</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
