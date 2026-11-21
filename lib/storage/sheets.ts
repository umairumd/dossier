import { strFromU8, unzipSync } from "fflate";

// Reads spreadsheets in the browser, for the file viewer. Nothing is sent
// anywhere: the file is already on the person's screen.
//
// .xlsx is a zip of XML files; this reads the sheets, shared text, and the
// number formats that turn numbers into dates and times. Formulas show their
// last saved value. Colours, charts and merged cells are not drawn (the
// viewer says so).

export interface SheetTable {
  name: string;
  rows: string[][];
  /** True when rows or columns past the limits were left out. */
  truncated: boolean;
}

export const MAX_ROWS = 500;
export const MAX_COLS = 50;

/** Built-in Excel number formats: dates, times, and both. */
const BUILT_IN_DATES = new Set([14, 15, 16, 17]);
const BUILT_IN_TIMES = new Set([18, 19, 20, 21, 45, 46, 47]);
const BUILT_IN_DATE_TIMES = new Set([22]);

export type CellStyle = "date" | "time" | "datetime" | null;

/** What a custom number format shows: a date, a time, both, or a plain number. */
export function formatKind(code: string): CellStyle {
  // Quoted text, escaped characters and [Red]-style sections don't count;
  // [h], [m] and [s] (elapsed time) do.
  const elapsed = /\[(h+|m+|s+)\]/i.test(code);
  const bare = code
    .replace(/"[^"]*"/g, "")
    .replace(/\\./g, "")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/am\/pm|a\/p/gi, "h");
  const hasDay = /[dy]/i.test(bare);
  const hasClock = /[hs]/i.test(bare) || elapsed;
  // "m" next to h or s is minutes; otherwise it is the month.
  const hasMonth = /m/i.test(bare.replace(/h+[^a-z]*m+|m+[^a-z]*s+/gi, ""));
  const isDate = hasDay || hasMonth;
  if (isDate && hasClock) return "datetime";
  if (isDate) return "date";
  if (hasClock) return "time";
  return null;
}

/** Excel keeps dates and times as days since 1899-12-30; a time alone is a fraction of a day. */
export function serialToText(serial: number, style: Exclude<CellStyle, null>): string {
  // To the nearest second: stored times are fractions that rarely land exactly.
  const date = new Date(Date.UTC(1899, 11, 30) + Math.round(serial * 86400) * 1000);
  const day = date.toISOString().slice(0, 10);
  const minutes = String(date.getUTCMinutes()).padStart(2, "0");
  const seconds = date.getUTCSeconds();
  const clock = `${date.getUTCHours()}:${minutes}${seconds ? `:${String(seconds).padStart(2, "0")}` : ""}`;
  if (style === "time") {
    // A total of hours past a day ([h]:mm) shows its hours whole.
    return serial >= 1 ? `${Math.floor(serial * 24)}:${minutes}` : clock;
  }
  if (style === "datetime") return serial % 1 === 0 ? day : `${day} ${clock}`;
  return day;
}

/** A stored number as a person reads it: 1, not 1.0; 0.1, not 0.1000000000001. */
export function numberText(raw: string): string {
  if (!/^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(raw.trim())) return raw;
  const value = Number(raw);
  if (!Number.isFinite(value)) return raw;
  return String(Math.round(value * 1e9) / 1e9);
}

function xml(text: string): Document {
  return new DOMParser().parseFromString(text, "application/xml");
}

function all(node: Document | Element, name: string): Element[] {
  return Array.from(node.getElementsByTagNameNS("*", name));
}

function columnIndex(ref: string): number {
  let index = 0;
  for (const char of ref.replace(/[0-9]/g, "")) index = index * 26 + (char.charCodeAt(0) - 64);
  return index - 1;
}

/** How much of a sheet to read. The viewer shows the first 500 rows; an import reads more. */
export interface SheetLimits {
  rows: number;
  cols: number;
}

const VIEWER_LIMITS: SheetLimits = { rows: MAX_ROWS, cols: MAX_COLS };

export function readXlsx(data: Uint8Array, limits: SheetLimits = VIEWER_LIMITS): SheetTable[] {
  const files = unzipSync(data, { filter: (file) => file.name.startsWith("xl/") });
  const text = (path: string) => (files[path] ? strFromU8(files[path]) : null);

  const workbook = text("xl/workbook.xml");
  if (!workbook) throw new Error("Not a spreadsheet");
  const rels = new Map<string, string>();
  for (const rel of all(xml(text("xl/_rels/workbook.xml.rels") ?? "<r/>"), "Relationship")) {
    const target = rel.getAttribute("Target") ?? "";
    rels.set(rel.getAttribute("Id") ?? "", target.startsWith("/") ? target.slice(1) : `xl/${target}`);
  }

  const shared = all(xml(text("xl/sharedStrings.xml") ?? "<sst/>"), "si").map((item) =>
    all(item, "t")
      .map((node) => node.textContent ?? "")
      .join(""),
  );

  // Which cell styles show a date, a time, or both.
  const styles = xml(text("xl/styles.xml") ?? "<styleSheet/>");
  const custom = new Map(
    all(styles, "numFmt").map((format) => [
      Number(format.getAttribute("numFmtId")),
      formatKind(format.getAttribute("formatCode") ?? ""),
    ]),
  );
  const cellXfs = all(styles, "cellXfs")[0];
  const cellStyles: CellStyle[] = (cellXfs ? all(cellXfs, "xf") : []).map((xf) => {
    const id = Number(xf.getAttribute("numFmtId") ?? 0);
    if (custom.has(id)) return custom.get(id) ?? null;
    if (BUILT_IN_DATES.has(id)) return "date";
    if (BUILT_IN_TIMES.has(id)) return "time";
    if (BUILT_IN_DATE_TIMES.has(id)) return "datetime";
    return null;
  });

  return all(xml(workbook), "sheet").map((sheet) => {
    const id = sheet.getAttribute("r:id") ?? sheet.getAttributeNS("*", "id") ?? "";
    const path = rels.get(id);
    const doc = xml((path && text(path)) || "<worksheet/>");
    const rows: string[][] = [];
    let truncated = false;
    for (const row of all(doc, "row")) {
      const rowIndex = Number(row.getAttribute("r") ?? rows.length + 1) - 1;
      if (rowIndex >= limits.rows) {
        truncated = true;
        break;
      }
      for (const cell of all(row, "c")) {
        const col = columnIndex(cell.getAttribute("r") ?? "A1");
        if (col >= limits.cols) {
          truncated = true;
          continue;
        }
        const type = cell.getAttribute("t");
        const raw = all(cell, "v")[0]?.textContent ?? "";
        let value = raw;
        if (type === "s") value = shared[Number(raw)] ?? "";
        else if (type === "inlineStr") value = all(cell, "t").map((node) => node.textContent ?? "").join("");
        else if (type === "b") value = raw === "1" ? "TRUE" : "FALSE";
        else if (raw && (!type || type === "n")) {
          const style = cellStyles[Number(cell.getAttribute("s") ?? -1)] ?? null;
          value = style && Number.isFinite(Number(raw)) ? serialToText(Number(raw), style) : numberText(raw);
        }
        while (rows.length <= rowIndex) rows.push([]);
        const line = rows[rowIndex];
        while (line.length < col) line.push("");
        line[col] = value;
      }
    }
    return { name: sheet.getAttribute("name") ?? "Sheet", rows, truncated };
  });
}

export function readCsv(textContent: string, limits: SheetLimits = VIEWER_LIMITS): SheetTable {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let truncated = false;
  for (let i = 0; i < textContent.length; i += 1) {
    const char = textContent[i];
    if (quoted) {
      if (char === '"' && textContent[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else field += char;
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && textContent[i + 1] === "\n") i += 1;
      row.push(field);
      rows.push(row.slice(0, limits.cols));
      row = [];
      field = "";
      if (rows.length >= limits.rows) {
        truncated = true;
        break;
      }
    } else field += char;
  }
  if (field || row.length) rows.push([...row, field].slice(0, limits.cols));
  return { name: "CSV", rows, truncated };
}
