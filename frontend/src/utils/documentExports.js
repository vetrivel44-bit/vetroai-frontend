import { exportDocument, safeFileName } from "../lib/documentExport.js";

const clean = (value) => String(value ?? "").trim();
const safeName = (name) => (clean(name) || "vetroai-response").replace(/[^a-z0-9_-]+/gi, "-").replace(/^-|-$/g, "");

const normalizedFormat = (format) => {
  const kind = String(format || "txt").toLowerCase();
  if (kind === "word" || kind === "doc") return "docx";
  if (kind === "excel" || kind === "spreadsheet") return "xlsx";
  if (kind === "text") return "txt";
  if (kind === "markdown") return "md";
  return kind;
};

export const exportResponse = async ({ content, format, filename = "vetroai-response" }) => {
  const text = clean(content);
  if (!text) throw new Error("There is no response content to export.");
  const kind = normalizedFormat(format);
  if (!["pdf", "docx", "xlsx", "csv", "txt", "md", "html", "json"].includes(kind)) {
    throw new Error(`Unsupported format: ${format}`);
  }
  const outputName = safeFileName(safeName(filename), kind === "md" ? "md" : kind);
  return exportDocument(kind, text, { filename: outputName });
};
