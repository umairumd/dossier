import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { formatMoney } from "@/lib/clients/money";
import type { BillingSettings, ClientDocument } from "@/lib/clients/types";
import { formatDate } from "@/lib/helpers/dates";
import { base, C, Footer, Letterhead, registerPdfFonts } from "./pdf-base";

const s = StyleSheet.create({
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 30 },
  kind: { fontSize: 8, letterSpacing: 1, textTransform: "uppercase", color: C.faint, textAlign: "right" },
  title: { fontSize: 20, fontWeight: 600, color: C.ink, letterSpacing: -0.3, marginBottom: 2 },
  sub: { color: C.muted, marginBottom: 20 },
  h2: { fontSize: 12, fontWeight: 600, color: C.ink, marginTop: 14, marginBottom: 4 },
  p: { marginBottom: 8, fontSize: 9.5 },
  li: { flexDirection: "row", marginBottom: 2, paddingLeft: 4 },
  bullet: { width: 10 },
  table: { marginTop: 6, marginBottom: 10, borderWidth: 1, borderColor: C.line, borderRadius: 4 },
  tr: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 5, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: C.hair },
  tt: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 6, paddingHorizontal: 8, backgroundColor: C.panel, fontWeight: 600, color: C.ink },
  note: { fontSize: 8, color: C.muted, marginTop: -6, marginBottom: 10 },
  sign: { marginTop: 36, flexDirection: "row", gap: 40 },
  signBox: { flex: 1, borderTopWidth: 1, borderTopColor: C.ink, paddingTop: 6 },
});

const KIND: Record<ClientDocument["kind"], string> = { proposal: "Proposal", agreement: "Agreement" };

export function ClientDocumentPdf({ document, billing, orgName, logo = null }: { document: ClientDocument; billing: BillingSettings; orgName: string; logo?: string | null }) {
  registerPdfFonts();
  const from = billing.businessName || orgName;
  return (
    <Document title={`${KIND[document.kind]} · ${document.title}`} author={from}>
      <Page size="A4" style={base.page}>
        <View style={s.top}>
          <Letterhead billing={billing} orgName={orgName} logo={logo} />
          <View>
            <Text style={s.kind}>{KIND[document.kind]}</Text>
            <Text style={[base.small, { textAlign: "right" }]}>{formatDate((document.sentAt ?? document.updatedAt).slice(0, 10))}</Text>
          </View>
        </View>
        <Text style={s.title}>{document.title}</Text>
        <Text style={s.sub}>Prepared for {document.clientName} by {from}</Text>

        {document.blocks.map((block) => {
          switch (block.type) {
            case "heading":
              return <Text key={block.id} style={s.h2} minPresenceAhead={40}>{block.text}</Text>;
            case "paragraph":
              return <Text key={block.id} style={s.p}>{block.text}</Text>;
            case "list":
              return (
                <View key={block.id} style={{ marginBottom: 8 }}>
                  {block.items.map((item, i) => (
                    <View key={i} style={s.li}>
                      <Text style={s.bullet}>•</Text>
                      <Text style={{ flex: 1 }}>{item}</Text>
                    </View>
                  ))}
                </View>
              );
            case "pricing": {
              const total = block.rows.reduce((sum, r) => sum + r.amount, 0);
              return (
                <View key={block.id} wrap={false}>
                  <View style={s.table}>
                    {block.rows.map((row, i) => (
                      <View key={i} style={s.tr}>
                        <Text>{row.label}</Text>
                        <Text>{formatMoney(row.amount, block.currency)}</Text>
                      </View>
                    ))}
                    <View style={s.tt}>
                      <Text>Total</Text>
                      <Text>{formatMoney(total, block.currency)}</Text>
                    </View>
                  </View>
                  {block.note ? <Text style={s.note}>{block.note}</Text> : null}
                </View>
              );
            }
          }
        })}

        {document.kind === "agreement" ? (
          <View style={s.sign} wrap={false}>
            <View style={s.signBox}>
              <Text style={base.label}>For {from}</Text>
              <Text style={[base.small, { marginTop: 18 }]}>Name, signature, date</Text>
            </View>
            <View style={s.signBox}>
              <Text style={base.label}>For {document.clientName}</Text>
              <Text style={[base.small, { marginTop: 18 }]}>Name, signature, date</Text>
            </View>
          </View>
        ) : null}

        <Footer left={`${KIND[document.kind]} · ${document.title} · v${document.version}`} />
      </Page>
    </Document>
  );
}
