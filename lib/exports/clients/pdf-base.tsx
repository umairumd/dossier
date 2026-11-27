// Shared bits of the client-facing PDFs (invoices, proposals, agreements):
// fonts, colours and the letterhead. A4, Geist, the same grey scale as the
// employee record so everything Dossier prints looks like one family.
import path from "node:path";
import { Font, Image, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { BillingSettings } from "@/lib/clients/types";

const FONT_DIR = path.join(process.cwd(), "node_modules/geist/dist/fonts/geist-sans");

let fontsReady = false;
export function registerPdfFonts() {
  if (fontsReady) return;
  Font.register({
    family: "Geist",
    fonts: [
      { src: path.join(FONT_DIR, "Geist-Regular.ttf"), fontWeight: 400 },
      { src: path.join(FONT_DIR, "Geist-Medium.ttf"), fontWeight: 500 },
      { src: path.join(FONT_DIR, "Geist-SemiBold.ttf"), fontWeight: 600 },
    ],
  });
  Font.registerHyphenationCallback((word) => [word]);
  fontsReady = true;
}

export const C = {
  ink: "#18181b",
  body: "#27272a",
  muted: "#71717a",
  faint: "#a1a1aa",
  line: "#e4e4e7",
  hair: "#f1f1f3",
  panel: "#fafafa",
};

export const base = StyleSheet.create({
  page: {
    fontFamily: "Geist",
    fontSize: 9.5,
    lineHeight: 1.5,
    color: C.body,
    paddingTop: 40,
    paddingBottom: 52,
    paddingHorizontal: 44,
  },
  foot: {
    position: "absolute",
    left: 44,
    right: 44,
    bottom: 22,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 7,
    color: C.faint,
    borderTopWidth: 1,
    borderTopColor: C.hair,
    paddingTop: 6,
  },
  label: { fontSize: 7, color: C.faint, textTransform: "uppercase", letterSpacing: 0.5 },
  small: { fontSize: 8, color: C.muted },
});

/** The organization's name and contact lines, top of page one. */
export function Letterhead({ billing, orgName, logo = null }: { billing: BillingSettings; orgName: string; logo?: string | null }) {
  const lines = [billing.address, [billing.email, billing.phone].filter(Boolean).join(" · "), billing.taxId ? `Reg. ${billing.taxId}` : ""].filter(Boolean);
  return (
    <View>
      {logo ? (
        <View style={{ flexDirection: "row", marginBottom: 8 }}>
          {/* eslint-disable-next-line jsx-a11y/alt-text */}
          <Image src={logo} style={{ height: 30, maxWidth: 180, objectFit: "contain" }} />
        </View>
      ) : null}
      <Text style={{ fontSize: 13, fontWeight: 600, color: C.ink }}>{billing.businessName || orgName}</Text>
      {lines.map((line, i) => (
        <Text key={i} style={base.small}>{line}</Text>
      ))}
    </View>
  );
}

export function Footer({ left }: { left: string }) {
  return (
    <View style={base.foot} fixed>
      <Text>{left}</Text>
      <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
    </View>
  );
}
