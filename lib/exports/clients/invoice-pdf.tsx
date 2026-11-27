import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { formatMoney } from "@/lib/clients/money";
import type { BankAccount, BillingSettings, Invoice } from "@/lib/clients/types";
import { formatDate } from "@/lib/helpers/dates";
import { base, C, Footer, Letterhead, registerPdfFonts } from "./pdf-base";

const s = StyleSheet.create({
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 28 },
  title: { fontSize: 22, fontWeight: 600, color: C.ink, letterSpacing: -0.3, textAlign: "right" },
  number: { fontSize: 10, color: C.muted, textAlign: "right" },
  meta: { flexDirection: "row", gap: 28, marginBottom: 24 },
  metaBlock: { flexDirection: "column", gap: 1 },
  strong: { fontWeight: 500, color: C.ink },
  head: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: C.ink, paddingBottom: 5, marginBottom: 2 },
  row: { flexDirection: "row", paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: C.hair },
  cDesc: { flex: 1, paddingRight: 8 },
  cQty: { width: 44, textAlign: "right" },
  cPrice: { width: 84, textAlign: "right" },
  cAmt: { width: 90, textAlign: "right" },
  totals: { marginTop: 10, alignSelf: "flex-end", width: 230 },
  tRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 },
  tTotal: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 6, marginTop: 3, borderTopWidth: 1, borderTopColor: C.ink, fontSize: 11.5, fontWeight: 600, color: C.ink },
  box: { marginTop: 26, padding: 10, backgroundColor: C.panel, borderRadius: 4, flexDirection: "column", gap: 1 },
  notes: { marginTop: 18, color: C.muted },
  status: { position: "absolute", top: 40, left: 44, fontSize: 8, fontWeight: 500, letterSpacing: 1, color: C.faint, textTransform: "uppercase" },
});

export function InvoiceDocument({ invoice, billing, account, orgName }: { invoice: Invoice; billing: BillingSettings; account: BankAccount | null; orgName: string }) {
  registerPdfFonts();
  const m = (n: number) => formatMoney(n, invoice.currency);
  return (
    <Document title={`${invoice.number} · ${invoice.clientName}`} author={billing.businessName || orgName}>
      <Page size="A4" style={base.page}>
        <View style={s.top}>
          <Letterhead billing={billing} orgName={orgName} />
          <View>
            <Text style={s.title}>Invoice</Text>
            <Text style={s.number}>{invoice.number}</Text>
            {invoice.status === "paid" ? <Text style={[s.number, { color: "#166534", fontWeight: 500 }]}>Paid</Text> : null}
            {invoice.status === "void" ? <Text style={[s.number, { color: "#991b1b", fontWeight: 500 }]}>Void</Text> : null}
          </View>
        </View>

        <View style={s.meta}>
          <View style={[s.metaBlock, { flex: 1 }]}>
            <Text style={base.label}>Billed to</Text>
            <Text style={s.strong}>{invoice.clientName}</Text>
          </View>
          <View style={s.metaBlock}>
            <Text style={base.label}>Issued</Text>
            <Text>{formatDate(invoice.issueDate)}</Text>
          </View>
          <View style={s.metaBlock}>
            <Text style={base.label}>Due</Text>
            <Text>{invoice.dueDate ? formatDate(invoice.dueDate) : "On receipt"}</Text>
          </View>
          <View style={s.metaBlock}>
            <Text style={base.label}>Currency</Text>
            <Text>{invoice.currency}</Text>
          </View>
        </View>

        <View style={s.head}>
          <Text style={[s.cDesc, base.label]}>Description</Text>
          <Text style={[s.cQty, base.label]}>Qty</Text>
          <Text style={[s.cPrice, base.label]}>Unit price</Text>
          <Text style={[s.cAmt, base.label]}>Amount</Text>
        </View>
        {invoice.items.map((item) => (
          <View key={item.id} style={s.row} wrap={false}>
            <Text style={s.cDesc}>{item.description}</Text>
            <Text style={s.cQty}>{item.quantity}</Text>
            <Text style={s.cPrice}>{m(item.unitPrice)}</Text>
            <Text style={s.cAmt}>{m(item.amount)}</Text>
          </View>
        ))}

        <View style={s.totals} wrap={false}>
          <View style={s.tRow}><Text style={{ color: C.muted }}>Subtotal</Text><Text>{m(invoice.subtotal)}</Text></View>
          {invoice.discountAmount > 0 ? <View style={s.tRow}><Text style={{ color: C.muted }}>Discount</Text><Text>−{m(invoice.discountAmount)}</Text></View> : null}
          {invoice.taxAmount > 0 ? <View style={s.tRow}><Text style={{ color: C.muted }}>Tax ({invoice.taxRate}%)</Text><Text>{m(invoice.taxAmount)}</Text></View> : null}
          <View style={s.tTotal}><Text>Total due</Text><Text>{m(invoice.total)}</Text></View>
        </View>

        {account ? (
          <View style={s.box} wrap={false}>
            <Text style={base.label}>Pay to</Text>
            <Text style={s.strong}>{account.holder || account.label}</Text>
            <Text>{account.bank}</Text>
            {account.details.split("\n").filter(Boolean).map((line, i) => (
              <Text key={i}>{line}</Text>
            ))}
          </View>
        ) : null}

        {invoice.notes ? <Text style={s.notes}>{invoice.notes}</Text> : null}

        <Footer left={`${invoice.number} · ${billing.businessName || orgName}`} />
      </Page>
    </Document>
  );
}
