// ============================================================================
// CareerPilot AI — Resume Document Text Extraction (Phase 3)
// ============================================================================
// Server-side text extraction for uploaded resumes. This is the "Tika layer"
// of the original spec, implemented with serverless-friendly equivalents:
//   PDF  -> unpdf (bundled pdf.js build, pure JS, no native deps)
//   DOCX -> mammoth (OOXML -> raw text)
//   TXT/MD -> direct decode
// The Next.js backend owns binary extraction; the AI service only ever
// receives plain text (mirrors the Tika-delegation contract).
// ============================================================================

import { Errors } from "@/lib/api/errors";
import {
  RESUME_UPLOAD,
  type ExtractResumeTextResult,
} from "@/lib/services/resumes";

const EXTENSION_BY_MIME: Record<string, string> = {
  "application/pdf": ".pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
  "text/plain": ".txt",
  "text/markdown": ".md",
};

function fileExtension(fileName: string): string {
  const idx = fileName.lastIndexOf(".");
  return idx === -1 ? "" : fileName.slice(idx).toLowerCase();
}

export function isAcceptedResumeFile(fileName: string, mimeType: string | null): boolean {
  const ext = fileExtension(fileName);
  if (RESUME_UPLOAD.ACCEPTED_EXTENSIONS.includes(ext as (typeof RESUME_UPLOAD.ACCEPTED_EXTENSIONS)[number])) {
    return true;
  }
  if (mimeType && EXTENSION_BY_MIME[mimeType]) {
    return true;
  }
  // Some browsers send generic mimes; accept only when the extension is right.
  return false;
}

async function extractPdf(buffer: Buffer): Promise<string> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const { text } = await extractText(pdf, { mergePages: true });
  // unpdf's return type drifts between string and string[] across versions;
  // narrow through `unknown` so both shapes are handled safely.
  const raw: unknown = text;
  return typeof raw === "string" ? raw : Array.isArray(raw) ? raw.join("\n") : "";
}

async function extractDocx(buffer: Buffer): Promise<string> {
  const mammoth = (await import("mammoth")).default;
  const { value } = await mammoth.extractRawText({ buffer });
  return value ?? "";
}

/**
 * Validates and extracts raw text from an uploaded resume file.
 * Throws AppError(422) for unsupported types, oversized files and documents
 * with no extractable text (e.g. scanned images without OCR).
 */
export async function extractResumeText(
  fileName: string,
  mimeType: string | null,
  buffer: Buffer
): Promise<ExtractResumeTextResult> {
  if (buffer.byteLength === 0) {
    throw Errors.unprocessable("The uploaded file is empty.");
  }
  if (buffer.byteLength > RESUME_UPLOAD.MAX_FILE_SIZE) {
    throw Errors.unprocessable(
      `File exceeds the ${Math.round(RESUME_UPLOAD.MAX_FILE_SIZE / (1024 * 1024))} MB upload limit.`
    );
  }
  if (!isAcceptedResumeFile(fileName, mimeType)) {
    throw Errors.unprocessable(
      "Unsupported file type. Accepted formats: PDF, DOCX, TXT or Markdown."
    );
  }

  const ext = fileExtension(fileName) || EXTENSION_BY_MIME[mimeType ?? ""] || "";
  let extractor: ExtractResumeTextResult["extractor"];
  let text = "";

  try {
    if (ext === ".pdf") {
      extractor = "pdf";
      text = await extractPdf(buffer);
    } else if (ext === ".docx") {
      extractor = "docx";
      text = await extractDocx(buffer);
    } else {
      extractor = "text";
      text = buffer.toString("utf8");
    }
  } catch (error) {
    throw Errors.unprocessable(
      "Could not read the document. It may be corrupted or password-protected.",
      error instanceof Error ? error.message : undefined
    );
  }

  // Normalize whitespace/line-endings; collapse CRLF.
  text = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();

  if (text.length < RESUME_UPLOAD.MIN_TEXT_LENGTH) {
    throw Errors.unprocessable(
      "No readable text could be extracted. Scanned/image-only PDFs are not supported yet (OCR ships later)."
    );
  }

  return { text, extractor, mimeType: mimeType ?? null };
}

/** Word count used for the Resume.wordCount column (whitespace tokenization). */
export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}
