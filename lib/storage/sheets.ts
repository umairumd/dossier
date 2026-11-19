import { strFromU8, unzipSync } from "fflate";

// Reads spreadsheets in the browser, for the file viewer. Nothing is sent
// anywhere: the file is already on the person's screen.
//
// .xlsx is a zip of XML files; this reads the sheets, shared text and date
// formats, which is what a quick look needs. Formulas show their last saved
// value. Charts, colours and merged cells are not drawn.

export interface SheetTable {
  name: string;
  rows: string[][];
  /** True when rows or columns past the limits were left out. */
  truncated: boolean;
}

export const MAX_ROWS = 500;
export const MAX_COLS = 50;

/** Built-in Excel number formats that are dates or times. */
const DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

function xml(text: string): Document {
  return new DOMParser().parseFromString(text, "application/xml");
}

function all(node: Document | Element, name: string): Element[] {
  return Array.from(node.getElementsByTagNameNS("*", name));
}

function columnIndex(ref: string): number {
  let index = 0;
  for (const char of ref.replace(/[0-9]/g, ""))
    index = index * 26 + (char.charCodeAt(0) - 64);
  return index - 1;
}

function serialToDate(serial: number, withTime: boolean): string {
  const date = new Date(Date.UTC(1899, 11, 30) + Math.round(serial * 86400000));
  const day = date.toISOString().slice(0, 10);
  return withTime && serial % 1 !== 0
    ? `${day} ${date.toISOString().slice(11, 16)}`
    : day;
}

export function readXlsx(data: Uint8Array): SheetTable[] {
  const files = unzipSync(data, {
    filter: (file) => file.name.startsWith("xl/"),
  });
  const text = (path: string) => (files[path] ? strFromU8(files[path]) : null);

  const workbook = text("xl/workbook.xml");
  if (!workbook) throw new Error("Not a spreadsheet");
  const rels = new Map<string, string>();
  for (const rel of all(
    xml(text("xl/_rels/workbook.xml.rels") ?? "<r/>"),
    "Relationship",
  )) {
    const target = rel.getAttribute("Target") ?? "";
    rels.set(
      rel.getAttribute("Id") ?? "",
      target.startsWith("/") ? target.slice(1) : `xl/${target}`,
    );
  }

  const shared = all(xml(text("xl/sharedStrings.xml") ?? "<sst/>"), "si").map(
    (item) =>
      all(item, "t")
        .map((node) => node.textContent ?? "")
        .join(""),
  );

  // Which cell styles are dates.
  const styles = xml(text("xl/styles.xml") ?? "<styleSheet/>");
  const customDates = new Set(
    all(styles, "numFmt")
      .filter((format) =>
        /[dmy]/i.test(
          (format.getAttribute("formatCode") ?? "").replace(
            /"[^"]*"|\[[^\]]*\]/g,
            "",
          ),
        ),
      )
      .map((format) => Number(format.getAttribute("numFmtId"))),
  );
  const cellXfs = all(styles, "cellXfs")[0];
  const dateStyles = (cellXfs ? all(cellXfs, "xf") : []).map((xf) => {
    const id = Number(xf.getAttribute("numFmtId") ?? 0);
    return DATE_FORMATS.has(id) || customDates.has(id);
  });

  return all(xml(workbook), "sheet").map((sheet) => {
    const id =
      sheet.getAttribute("r:id") ?? sheet.getAttributeNS("*", "id") ?? "";
    const path = rels.get(id);
    const doc = xml((path && text(path)) || "<worksheet/>");
    const rows: string[][] = [];
    let truncated = false;
    for (const row of all(doc, "row")) {
      const rowIndex = Number(row.getAttribute("r") ?? rows.length + 1) - 1;
      if (rowIndex >= MAX_ROWS) {
        truncated = true;
        break;
      }
      for (const cell of all(row, "c")) {
        const col = columnIndex(cell.getAttribute("r") ?? "A1");
        if (col >= MAX_COLS) {
          truncated = true;
          continue;
        }
        const type = cell.getAttribute("t");
        const raw = all(cell, "v")[0]?.textContent ?? "";
        let value = raw;
        if (type === "s") value = shared[Number(raw)] ?? "";
        else if (type === "inlineStr")
          value = all(cell, "t")
            .map((node) => node.textContent ?? "")
            .join("");
        else if (type === "b") value = raw === "1" ? "TRUE" : "FALSE";
        else if (
          raw &&
          !type &&
          dateStyles[Number(cell.getAttribute("s") ?? -1)]
        )
          value = serialToDate(Number(raw), true);
        else if (raw && !type && /^-?\d+\.\d{6,}$/.test(raw))
          value = String(Math.round(Number(raw) * 1e6) / 1e6);
        while (rows.length <= rowIndex) rows.push([]);
        const line = rows[rowIndex];
        while (line.length < col) line.push("");
        line[col] = value;
      }
    }
    return { name: sheet.getAttribute("name") ?? "Sheet", rows, truncated };
  });
}

/** A CSV file as rows; quoted fields and commas inside quotes are kept. */
export function readCsv(textContent: string): SheetTable {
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
      rows.push(row.slice(0, MAX_COLS));
      row = [];
      field = "";
      if (rows.length >= MAX_ROWS) {
        truncated = true;
        break;
      }
    } else field += char;
  }
  if (field || row.length) rows.push([...row, field].slice(0, MAX_COLS));
  return { name: "CSV", rows, truncated };
}
