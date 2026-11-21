import type { Metadata } from "next";
import { getOpenings } from "@/lib/dossier";
import { cssVars, fontsHref } from "@/lib/theme";
import "./globals.css";

export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const { site } = await getOpenings();
  return {
    title: { default: site.seo.title, template: `%s · ${site.brandName} Careers` },
    description: site.seo.description,
    openGraph: { title: site.seo.title, description: site.seo.description, type: "website" },
  };
}

// Colours and fonts come from Dossier with the open roles, so the look
// changes when it's saved there, without a redeploy.
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { site } = await getOpenings();
  return (
    <html lang="en" style={cssVars(site) as React.CSSProperties}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link rel="stylesheet" href={fontsHref(site)} />
      </head>
      <body>{children}</body>
    </html>
  );
}
