// The invoice PDF: a rebuild of Inoma's Illustrator invoice (and the Vault's
// make_invoice.py) in React PDF. A4 in points, every position measured from
// the originals: logo and contact block, the blue INVOICE banner, bill from /
// to / number, the dark table bar, ruled rows, totals in Bebas Kai with the
// total in large blue Poppins, the pattern bottom left and payment terms.
//
// Up to 8 lines it is the original single page. Longer invoices continue on
// further pages (table bar repeated); totals, pattern and payment terms are
// always on the last page. Server only. Plain data in, so it renders the same
// from the app, the public link and tests.
import fs from "node:fs";
import path from "node:path";
import type { ReactNode } from "react";
import { Document, Font, Image, Page, Text, View } from "@react-pdf/renderer";
import { POPPINS_CHARS, POPPINS_WIDTHS } from "./invoice-metrics";

// ---- design values (points; A4 = 595.28 × 841.89) ----
const W = 595.28;
const NAVY = "#1a214c";
const BLUE = "#0277b5";
const BAR = "#2f3335";
const TOTAL_BLUE = "#268ecb";
const ROW_H = 37.5;
const SHIFT_FEW = 50; // one or two lines sit 50pt lower, as in the 1-line original
// Where React PDF puts the baseline below a line box's top, per font size.
const K_POPPINS = 1.05;
const K_BEBAS = 0.9;

/** Fonts and the pattern, next to this file (traced into the routes in next.config.ts). */
export const INVOICE_ASSET_DIR = path.join(process.cwd(), "lib/exports/clients/invoice-assets");

export interface InvoiceTemplateData {
  /** Folder holding Poppins-400/600/700.ttf, BebasKai.otf and pattern.png. */
  assetDir: string;
  from: {
    name: string;
    /** data: URI of a PNG or JPEG, or null for the name in text. */
    logo: string | null;
    email: string;
    phone: string;
    website: string;
    /** One line, e.g. "Sheridan, Wyoming, USA". */
    address: string;
  };
  billTo: { text: string; bold?: boolean }[];
  number: string;
  /** YYYY-MM-DD */
  issueDate: string;
  dueDate: string | null;
  period: string | null;
  currency: string;
  items: { description: string; quantity: number; unitPrice: number; amount: number }[];
  subtotal: number;
  discount: number;
  taxRate: number;
  taxAmount: number;
  total: number;
  status: "draft" | "sent" | "paid" | "void";
  /** "Pay to" lines: holder, bank, details. Empty for none. */
  payTo: string[];
  notes: string | null;
  showPattern: boolean;
}

// The pattern, read once per server instance and handed over as bytes (a
// path string would be fetched as a URL).
const patterns = new Map<string, Buffer>();
function pattern(dir: string): { data: Buffer; format: "png" } {
  let data = patterns.get(dir);
  if (!data) {
    data = fs.readFileSync(path.join(dir, "pattern.png"));
    patterns.set(dir, data);
  }
  return { data, format: "png" };
}

let registeredFor: string | null = null;
function registerFonts(dir: string) {
  if (registeredFor === dir) return;
  Font.register({
    family: "Poppins",
    fonts: [
      { src: path.join(dir, "Poppins-400.ttf"), fontWeight: 400 },
      { src: path.join(dir, "Poppins-600.ttf"), fontWeight: 600 },
      { src: path.join(dir, "Poppins-700.ttf"), fontWeight: 700 },
    ],
  });
  // A subset rebuilt from the original PDF: it holds only the letters of the
  // template's labels (INVOICE, DESCRIPTION, QTY, Unit PRICE, SUBtotal, TAX,
  // DISCOUNT, Total Due, PAID, VOID). Never put other text in it.
  Font.register({ family: "BebasKai", src: path.join(dir, "BebasKai.otf") });
  Font.registerHyphenationCallback((word) => [word]);
  registeredFor = dir;
}

// ---- money, as the originals print it: "$2000", "$75.50", "£0.00" ----
const SYMBOLS: Record<string, string> = { USD: "$", GBP: "£", EUR: "€", PKR: "Rs ", AED: "AED ", CAD: "C$", AUD: "A$", INR: "Rs ", SAR: "SAR " };
export function invoiceMoney(currency: string, value: number, forceDecimals = false): string {
  const symbol = SYMBOLS[currency] ?? `${currency} `;
  const negative = value < 0;
  const abs = Math.abs(value);
  const whole = Math.abs(abs - Math.round(abs)) < 0.005;
  let text = forceDecimals || !whole ? abs.toFixed(2) : String(Math.round(abs));
  // Thousands separators from five digits on (Rs 20,000); the originals' $2000 stays as it was.
  const [int, dec] = text.split(".");
  if (int.length >= 5) text = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (dec ? `.${dec}` : "");
  return `${negative ? "−" : ""}${symbol}${text}`;
}

// ---- measuring, to fit text into fixed columns ----
const CHAR_INDEX = new Map([...POPPINS_CHARS].map((c, i) => [c, i]));
export function textWidth(text: string, size: number, weight: 400 | 600 | 700 = 400): number {
  const table = POPPINS_WIDTHS[weight];
  let units = 0;
  for (const c of text) units += table[CHAR_INDEX.get(c) ?? CHAR_INDEX.get("n") ?? 0] ?? 600;
  return (units * size) / 1000;
}
/** The text, cut with an ellipsis so it fits in maxWidth. */
export function fitText(text: string, maxWidth: number, size = 13, weight: 400 | 600 | 700 = 400): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (textWidth(clean, size, weight) <= maxWidth) return clean;
  let cut = clean;
  while (cut.length > 1 && textWidth(`${cut}…`, size, weight) > maxWidth) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}
/** The largest size up to `size` (not below `min`) at which the text fits. */
function fitSize(text: string, maxWidth: number, size: number, min: number, weight: 400 | 600 | 700 = 400): number {
  const w = textWidth(text, size, weight);
  return w <= maxWidth ? size : Math.max(min, (size * maxWidth) / w);
}

function dmy(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

// ---- text placed by its baseline, like the script's T() ----
type Align = "left" | "right" | "center";
function T({
  x, base, children, size = 13, weight = 400, bebas = false, color = NAVY, align = "left", width,
}: {
  x: number; base: number; children: ReactNode; size?: number; weight?: number; bebas?: boolean;
  color?: string; align?: Align; width?: number;
}) {
  const top = base - (bebas ? K_BEBAS : K_POPPINS) * size;
  const pos =
    align === "left" ? { left: x, ...(width ? { width } : {}) }
    : align === "right" ? { right: W - x, ...(width ? { width } : {}), textAlign: "right" as const }
    : { left: x - (width ?? 300) / 2, width: width ?? 300, textAlign: "center" as const };
  return (
    <Text
      style={{ position: "absolute", top, ...pos, fontFamily: bebas ? "BebasKai" : "Poppins", fontSize: size, fontWeight: bebas ? 400 : weight, color, lineHeight: 1 }}
    >
      {children}
    </Text>
  );
}

function wrap(text: string, perLine: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      if ((line + " " + word).trim().length > perLine && line) {
        out.push(line);
        line = word;
      } else line = (line + " " + word).trim();
    }
    out.push(line);
  }
  return out;
}

// ---- pagination: which lines go on which page ----
interface PagePlan { first: boolean; barY: number | null; rows: InvoiceTemplateData["items"]; startIndex: number; last: boolean }
function plan(data: InvoiceTemplateData): { pages: PagePlan[]; shift: number } {
  const n = data.items.length;
  const lastLineLimit = 641.95; // 8 lines on the original page: totals still fit below
  const pageLimit = 800;
  const shift = n <= 2 ? SHIFT_FEW : 0;
  const pages: PagePlan[] = [];
  let i = 0;
  let first = true;
  while (i < n) {
    const barY = first ? 312.8 + shift : 40;
    const firstLine = barY + 66.6;
    const withTotals = Math.floor((lastLineLimit - firstLine) / ROW_H) + 1;
    const withoutTotals = Math.floor((pageLimit - firstLine) / ROW_H) + 1;
    const remaining = n - i;
    if (remaining <= withTotals) {
      pages.push({ first, barY, rows: data.items.slice(i), startIndex: i, last: true });
      return { pages, shift };
    }
    const take = Math.min(remaining, withoutTotals);
    pages.push({ first, barY, rows: data.items.slice(i, i + take), startIndex: i, last: false });
    i += take;
    first = false;
  }
  // Every line placed but the totals did not fit: they get a page of their own.
  pages.push({ first: false, barY: null, rows: [], startIndex: n, last: true });
  return { pages, shift };
}

export function InvoiceTemplate({ data }: { data: InvoiceTemplateData }) {
  registerFonts(data.assetDir);
  const { pages, shift } = plan(data);
  const money = (v: number, force = false) => invoiceMoney(data.currency, v, force);
  // Long amounts (Rs 150,000.00) outgrow the original columns: then both money
  // columns are right-aligned to their edges instead of starting at fixed points.
  // Original columns: unit price from 430.6 (up to the SUBTOTAL column at 515)
  // and subtotal from 519 to the page margin at 567.
  const fitsOriginal = data.items.every((it) => textWidth(money(it.unitPrice), 13) <= 82 && textWidth(money(it.amount), 13) <= 48);
  const wideAmounts = !fitsOriginal;
  // Wide: right edges at 492 and 567, 80 and 66 points of room; one size for all rows.
  const moneySize = Math.min(
    ...data.items.flatMap((it) => [fitSize(money(it.unitPrice), 80, 13, 9.5), fitSize(money(it.amount), 66, 13, 9.5)]),
  );

  return (
    <Document title={`Invoice ${data.number}`} author={data.from.name}>
      {pages.map((pg, pageIndex) => {
        const s = pg.first ? shift : 0;
        const lastRowLine = pg.barY !== null && pg.rows.length > 0 ? pg.barY + 66.6 + ROW_H * (pg.rows.length - 1) : null;
        // Totals: right below the last line, or near the top of a page of their own.
        const sb = lastRowLine !== null ? lastRowLine + (shift && pg.first ? 50.9 : 46.2) : 120;
        // A discount adds a row to the totals, so everything below moves down by one.
        const tb = sb + 74.2 + (data.discount > 0 ? 22.3 : 0);
        const totalText = money(data.total);
        const totalSize = totalText.length <= 7 ? 41.8 : Math.max(24, (41.8 * 7) / totalText.length);
        const extraLines = pg.last ? [...(data.payTo.length ? ["__head__Payment details", ...data.payTo] : []), ...(data.notes ? [...(data.payTo.length ? [""] : []), ...wrap(data.notes, 52)] : [])] : [];
        const blockTop = tb + 30;
        const room = Math.floor((790 - blockTop) / 13);
        const blockFits = extraLines.length <= room;
        return (
          <Page key={pageIndex} size="A4" style={{ backgroundColor: "#fff", position: "relative" }}>
            {pg.first ? (
              <>
                {/* header: logo (or name) and the contact block */}
                {data.from.logo ? (
                  <View style={{ position: "absolute", left: 28.3, top: 28.3, width: 230, height: 45.6, flexDirection: "row" }}>
                    {/* eslint-disable-next-line jsx-a11y/alt-text */}
                    <Image src={data.from.logo} style={{ height: 45.6, maxWidth: 230, objectFit: "contain" }} />
                  </View>
                ) : (
                  <T x={28.3} base={60} size={22} weight={700}>{fitText(data.from.name, 250, 22, 700)}</T>
                )}
                {[data.from.name, data.from.email, data.from.phone, data.from.website].filter(Boolean).map((line, i) => (
                  <T key={i} x={566.8} base={[38.2, 53.0, 69.7, 83.5][i]} align="right" width={300}>{fitText(line, 290)}</T>
                ))}

                {/* INVOICE banner */}
                <View style={{ position: "absolute", left: 0, top: 132.23 + s, width: 237.8, height: 55.5, backgroundColor: BLUE, borderTopRightRadius: 26.2, borderBottomRightRadius: 28.5 }} />
                <T x={53.2} base={178.0 + s} size={52.03} bebas color="#fff">INVOICE</T>
                {data.status === "paid" || data.status === "void" ? (
                  <T x={258} base={170 + s} size={30} bebas color={data.status === "paid" ? "#15803d" : "#b91c1c"}>{data.status === "paid" ? "PAID" : "VOID"}</T>
                ) : null}

                {/* bill from / to / number */}
                <T x={28.3} base={230.8 + s} weight={600}>BILL FROM:</T>
                {[data.from.name, data.from.address, data.from.phone].filter(Boolean).map((line, i) => (
                  <T key={i} x={28.3} base={230.8 + s + 19 * (i + 1)}>{fitText(line, 200)}</T>
                ))}
                <T x={297.64} base={230.8 + s} weight={600} align="center" width={170}>BILL TO:</T>
                {data.billTo.slice(0, 3).map((line, i) => (
                  <T key={i} x={297.64} base={230.8 + s + 19 * (i + 1)} weight={line.bold ? 700 : 400} align="center" width={170}>{fitText(line.text, 166, 13, line.bold ? 700 : 400)}</T>
                ))}
                <T x={567} base={230.8 + s} weight={600} align="right" width={200}>{fitText(`INVOICE NO: ${data.number}`, 196, 13, 600)}</T>
                <T x={567} base={230.8 + s + 19} align="right" width={200}>{`Date: ${dmy(data.issueDate)}`}</T>
                {data.period ? (
                  <>
                    <T x={567} base={230.8 + s + 40.5} weight={600} align="right" width={200}>Billing Period:</T>
                    <T x={567} base={230.8 + s + 56.1} align="right" width={200}>{fitText(data.period, 196)}</T>
                  </>
                ) : data.dueDate ? (
                  <>
                    <T x={567} base={230.8 + s + 40.5} weight={600} align="right" width={200}>Due Date:</T>
                    <T x={567} base={230.8 + s + 56.1} align="right" width={200}>{dmy(data.dueDate)}</T>
                  </>
                ) : null}
              </>
            ) : null}

            {/* table bar and lines */}
            {pg.barY !== null ? (
              <>
                <View style={{ position: "absolute", left: 0, top: pg.barY, width: W, height: 31.8, backgroundColor: BAR }} />
                <T x={28.1} base={pg.barY + 22.4} size={20} bebas color="#fff">DESCRIPTION</T>
                <T x={356.3} base={pg.barY + 22.4} size={20} bebas color="#fff">QTY</T>
                <T x={409.0} base={pg.barY + 22.4} size={20} bebas color="#fff">Unit PRICE</T>
                <T x={504.3} base={pg.barY + 22.4} size={20} bebas color="#fff">SUBtotal</T>
                {pg.rows.map((it, i) => {
                  const lineY = (pg.barY as number) + 66.6 + ROW_H * i;
                  const base = lineY - 14.9;
                  const qty = Number.isInteger(it.quantity) ? String(it.quantity) : String(Number(it.quantity.toFixed(2)));
                  return (
                    <View key={i}>
                      <T x={28.1} base={base + 0.7}>{fitText(it.description, 318)}</T>
                      <T x={366.15} base={base} align="center" width={40}>{qty}</T>
                      {wideAmounts ? (
                        <>
                          <T x={492} base={base} align="right" size={moneySize}>{money(it.unitPrice)}</T>
                          <T x={567} base={base} align="right" size={moneySize}>{money(it.amount)}</T>
                        </>
                      ) : (
                        <>
                          <T x={430.6} base={base}>{money(it.unitPrice)}</T>
                          <T x={519.0} base={base}>{money(it.amount)}</T>
                        </>
                      )}
                      <View style={{ position: "absolute", left: 28.1, top: lineY - 0.5, width: 539.1, height: 0, borderTopWidth: 1, borderTopColor: NAVY }} />
                    </View>
                  );
                })}
              </>
            ) : null}

            {pg.last ? (
              <>
                {/* totals: Bebas labels, Poppins values, right edge at 550 */}
                <View style={{ position: "absolute", right: W - 550, top: sb - 18.58, flexDirection: "column", alignItems: "flex-start" }}>
                  {[
                    ["SUBTOTAL:", money(data.subtotal)],
                    ...(data.discount > 0 ? [["DISCOUNT:", money(-data.discount)]] : []),
                    ["TAX:", money(data.taxAmount, data.taxAmount === 0)],
                  ].map(([label, value]) => (
                    <View key={label} style={{ flexDirection: "row", height: 22.3 }}>
                      <Text style={{ width: 82.5, marginTop: 18.58 - K_BEBAS * 18.57, fontFamily: "BebasKai", fontSize: 18.57, lineHeight: 1, color: NAVY }}>{label}</Text>
                      <Text style={{ marginTop: 18.58 - 2.7 - K_POPPINS * 13, fontFamily: "Poppins", fontSize: 13, lineHeight: 1, color: NAVY }}>{value}</Text>
                    </View>
                  ))}
                </View>
                <View style={{ position: "absolute", right: W - 550.5, top: tb - K_POPPINS * totalSize, flexDirection: "row", alignItems: "flex-start" }}>
                  <Text style={{ marginTop: K_POPPINS * totalSize - K_BEBAS * 29.19 - 0.3, marginRight: 15.8, fontFamily: "BebasKai", fontSize: 29.19, lineHeight: 1, color: TOTAL_BLUE }}>
                    {data.status === "paid" ? "Total:" : "Total Due:"}
                  </Text>
                  <Text style={{ fontFamily: "Poppins", fontWeight: 700, fontSize: totalSize, lineHeight: 1, color: TOTAL_BLUE }}>{totalText}</Text>
                </View>

                {/* payment details and notes, under the totals when they fit */}
                {extraLines.length > 0 && blockFits
                  ? extraLines.map((line, i) => (
                      <T key={i} x={300} base={blockTop + 13 * i} size={9.5} weight={line.startsWith("__head__") ? 600 : 400}>
                        {fitText(line.replace("__head__", ""), 265, 9.5, line.startsWith("__head__") ? 600 : 400)}
                      </T>
                    ))
                  : null}

                {data.showPattern ? (
                  // eslint-disable-next-line jsx-a11y/alt-text
                  <Image src={pattern(data.assetDir)} style={{ position: "absolute", left: 0, top: 652.28, width: 251.67, height: 189.5 }} />
                ) : null}
                <Text style={{ position: "absolute", right: W - 562.7, top: 813.8 - K_POPPINS * 12.14, fontFamily: "Poppins", fontSize: 12.14, lineHeight: 1, color: NAVY }}>
                  <Text style={{ fontWeight: 600 }}>Payment Terms:</Text>
                  {`  ${data.dueDate ? `Payment due by ${dmy(data.dueDate)}` : "Payment due upon receipt"}`}
                </Text>
              </>
            ) : null}

            {pages.length > 1 ? (
              <Text style={{ position: "absolute", right: W - 567, top: pg.last ? 826 : 812, fontFamily: "Poppins", fontSize: 8, lineHeight: 1, color: "#6b7280" }}>
                {`Page ${pageIndex + 1} of ${pages.length}`}
              </Text>
            ) : null}
          </Page>
        );
      })}
      {/* Payment details that did not fit under the totals get a short page of their own. */}
      {(() => {
        const last = pages[pages.length - 1];
        const lastRow = last.barY !== null && last.rows.length > 0 ? last.barY + 66.6 + ROW_H * (last.rows.length - 1) : null;
        const sb = lastRow !== null ? lastRow + (shift && last.first ? 50.9 : 46.2) : 120;
        const blockTop = sb + 74.2 + (data.discount > 0 ? 22.3 : 0) + 30;
        const lines = [...(data.payTo.length ? ["__head__Payment details", ...data.payTo] : []), ...(data.notes ? [...(data.payTo.length ? [""] : []), ...wrap(data.notes, 90)] : [])];
        const room = Math.floor((790 - blockTop) / 13);
        const linesAsOnPage = [...(data.payTo.length ? ["h", ...data.payTo] : []), ...(data.notes ? [...(data.payTo.length ? [""] : []), ...wrap(data.notes, 52)] : [])];
        if (lines.length === 0 || linesAsOnPage.length <= room) return null;
        return (
          <Page size="A4" style={{ backgroundColor: "#fff" }}>
            {lines.slice(0, 55).map((line, i) => (
              <T key={i} x={28.3} base={60 + 13.5 * i} size={10} weight={line.startsWith("__head__") ? 600 : 400}>
                {fitText(line.replace("__head__", ""), 539, 10, line.startsWith("__head__") ? 600 : 400)}
              </T>
            ))}
          </Page>
        );
      })()}
    </Document>
  );
}
