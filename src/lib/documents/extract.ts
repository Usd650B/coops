import "server-only";
import { strFromU8, unzipSync } from "fflate";

export const DOCUMENT_TYPES = [
  "pdf",
  "docx",
  "xlsx",
  "csv",
  "txt",
  "md",
] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

/** Largest file accepted, and the most text kept from one document. */
export const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;
export const MAX_DOCUMENT_CHARS = 60_000;

export class ExtractError extends Error {}

/** The document type from a file name, or null when Coops can't read that kind of file. */
export function documentType(fileName: string): DocumentType | null {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  if (ext === "markdown") return "md";
  return (DOCUMENT_TYPES as readonly string[]).includes(ext)
    ? (ext as DocumentType)
    : null;
}

/** Plain text from an uploaded reference document, tidied and capped at MAX_DOCUMENT_CHARS. */
export async function extractDocumentText(
  type: DocumentType,
  bytes: Uint8Array,
): Promise<{ text: string; truncated: boolean }> {
  let raw: string;
  switch (type) {
    case "pdf":
      raw = await pdfText(bytes);
      break;
    case "docx":
      raw = docxText(bytes);
      break;
    case "xlsx":
      raw = await xlsxText(bytes);
      break;
    default:
      raw = new TextDecoder("utf-8").decode(bytes);
  }
  const text = tidy(raw);
  if (!text)
    throw new ExtractError(
      "No text was found in this file. Scanned PDFs (pictures of pages) can't be read yet.",
    );
  return text.length > MAX_DOCUMENT_CHARS
    ? { text: text.slice(0, MAX_DOCUMENT_CHARS), truncated: true }
    : { text, truncated: false };
}

export function tidy(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function pdfText(bytes: Uint8Array): Promise<string> {
  try {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(bytes);
    const { text } = await extractText(pdf, { mergePages: false });
    return text.join("\n\n");
  } catch {
    throw new ExtractError(
      "This PDF couldn't be read. It may be damaged or password-protected.",
    );
  }
}

/** Word: the paragraphs of word/document.xml, one per line. */
export function docxText(bytes: Uint8Array): string {
  let files;
  try {
    files = unzipSync(bytes, { filter: (f) => f.name === "word/document.xml" });
  } catch {
    throw new ExtractError(
      "This Word file couldn't be opened. Save it as .docx and try again.",
    );
  }
  const xml = files["word/document.xml"];
  if (!xml)
    throw new ExtractError("This doesn't look like a Word (.docx) file.");
  return decodeXml(
    strFromU8(xml)
      .replace(/<w:tab\/>/g, "\t")
      .replace(/<w:br\/>|<\/w:p>/g, "\n")
      .replace(/<[^>]+>/g, ""),
  );
}

function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");
}

/** Excel: every sheet, one row per line with cells separated by " | ". */
async function xlsxText(bytes: Uint8Array): Promise<string> {
  try {
    const { default: readXlsxFile } = await import("read-excel-file/node");
    const sheets = await readXlsxFile(Buffer.from(bytes));
    return sheets
      .map(({ sheet, data }) => {
        const rows = data
          .map((row) =>
            row
              .map((cell) =>
                cell == null
                  ? ""
                  : cell instanceof Date
                    ? cell.toISOString().slice(0, 10)
                    : String(cell),
              )
              .join(" | ")
              .replace(/( \| )+$/, ""),
          )
          .filter((r) => r.replace(/[ |]/g, ""));
        return `Sheet: ${sheet}\n${rows.join("\n")}`;
      })
      .join("\n\n");
  } catch {
    throw new ExtractError(
      "This Excel file couldn't be read. Save it as .xlsx and try again.",
    );
  }
}

/** Spreadsheet rows (one list per sheet) for xlsx and csv files; null for other types. */
export async function documentSheets(
  type: DocumentType,
  bytes: Uint8Array,
): Promise<string[][][] | null> {
  if (type === "csv") {
    const { parseCsv } = await import("@/lib/scorecards/import");
    return [parseCsv(new TextDecoder("utf-8").decode(bytes))];
  }
  if (type !== "xlsx") return null;
  try {
    const { default: readXlsxFile } = await import("read-excel-file/node");
    const sheets = await readXlsxFile(Buffer.from(bytes));
    return sheets.map(({ data }) =>
      data.map((row) => row.map((cell) => (cell == null ? "" : String(cell)))),
    );
  } catch {
    return null;
  }
}
