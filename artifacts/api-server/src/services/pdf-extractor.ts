import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { TextItem } from "pdfjs-dist/types/src/display/api";

export const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_PDF_PAGES = 50;
export const MIN_EXTRACTED_CHARS = 20;

export type PdfValidationErrorCode =
  | "MISSING_FILE"
  | "EMPTY_FILE"
  | "FILE_TOO_LARGE"
  | "INVALID_FILE_TYPE"
  | "ENCRYPTED_PDF"
  | "CORRUPTED_PDF"
  | "PAGE_LIMIT_EXCEEDED"
  | "IMAGE_ONLY_PDF";

export class PdfValidationError extends Error {
  readonly code: PdfValidationErrorCode;
  readonly statusCode: number;

  constructor(
    code: PdfValidationErrorCode,
    message: string,
    statusCode = 400,
  ) {
    super(message);
    this.name = "PdfValidationError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface ExtractedPage {
  pageNumber: number;
  content: string;
  charCount: number;
}

export interface PdfExtractionResult {
  pageCount: number;
  totalChars: number;
  pages: ExtractedPage[];
}

/**
 * Checks raw file bytes before parsing.
 * Looking for the "%PDF-" magic header catches renamed non-PDF files
 * (for example, a .txt or .docx file renamed to .pdf).
 */
export function validatePdfBuffer(buffer: Buffer): void {
  if (!buffer || buffer.length === 0) {
    throw new PdfValidationError(
      "EMPTY_FILE",
      "The uploaded file is empty. Please upload a valid text-based PDF contract.",
      400,
    );
  }

  if (buffer.length > MAX_PDF_BYTES) {
    throw new PdfValidationError(
      "FILE_TOO_LARGE",
      "This file exceeds the 10 MB upload limit. Please upload a smaller PDF.",
      413,
    );
  }

  const headerWindow = buffer.subarray(0, Math.min(buffer.length, 16)).toString("latin1");
  if (!headerWindow.includes("%PDF-")) {
    throw new PdfValidationError(
      "INVALID_FILE_TYPE",
      "Invalid file type. Only genuine text-based PDF files are accepted.",
      400,
    );
  }
}

function isTextItem(item: unknown): item is TextItem {
  return (
    typeof item === "object" &&
    item !== null &&
    "str" in item &&
    typeof (item as TextItem).str === "string"
  );
}

/**
 * Joins pdf.js text items into readable lines and paragraphs while preserving
 * the exact wording of the source page.
 */
function buildPageText(items: unknown[]): string {
  const lines: string[] = [];
  let currentLine = "";
  let lastY: number | null = null;

  for (const rawItem of items) {
    if (!isTextItem(rawItem)) continue;

    const text = rawItem.str;
    const transform = rawItem.transform;
    const currentY = Array.isArray(transform) && typeof transform[5] === "number"
      ? transform[5]
      : null;

    if (lastY !== null && currentY !== null) {
      const yDelta = Math.abs(currentY - lastY);
      if (yDelta > 18) {
        if (currentLine.trim().length > 0) {
          lines.push(currentLine.trimEnd());
          currentLine = "";
        }
        if (lines.length > 0 && lines[lines.length - 1] !== "") {
          lines.push("");
        }
      } else if (yDelta > 4) {
        if (currentLine.trim().length > 0) {
          lines.push(currentLine.trimEnd());
          currentLine = "";
        }
      }
    }

    if (text.length > 0) {
      if (
        currentLine.length > 0 &&
        !currentLine.endsWith(" ") &&
        !text.startsWith(" ")
      ) {
        currentLine += " ";
      }
      currentLine += text;
    }

    if (rawItem.hasEOL) {
      if (currentLine.trim().length > 0) {
        lines.push(currentLine.trimEnd());
      }
      currentLine = "";
    }

    if (currentY !== null) {
      lastY = currentY;
    }
  }

  if (currentLine.trim().length > 0) {
    lines.push(currentLine.trimEnd());
  }

  return lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Parses a text-based PDF in memory and extracts text page by page while
 * preserving original 1-based page numbers.
 */
export async function extractPdfPages(
  buffer: Buffer,
): Promise<PdfExtractionResult> {
  validatePdfBuffer(buffer);

  const loadingTask = getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  });

  let pdfDocument: Awaited<typeof loadingTask.promise> | null = null;

  try {
    pdfDocument = await loadingTask.promise;
  } catch (err: unknown) {
    await loadingTask.destroy().catch(() => {});
    const errorName =
      err instanceof Error ? err.name : String((err as { name?: string })?.name ?? "");
    const errorMessage =
      err instanceof Error ? err.message : String(err ?? "");

    if (
      errorName === "PasswordException" ||
      /password|encrypted/i.test(errorMessage)
    ) {
      throw new PdfValidationError(
        "ENCRYPTED_PDF",
        "This PDF is password-protected or encrypted. Please remove the password and upload an unlocked text-based PDF.",
        400,
      );
    }

    throw new PdfValidationError(
      "CORRUPTED_PDF",
      "This PDF appears to be corrupted or malformed and could not be read.",
      400,
    );
  }

  try {
    const pageCount = pdfDocument.numPages;

    if (!pageCount || pageCount < 1) {
      throw new PdfValidationError(
        "CORRUPTED_PDF",
        "This PDF contains no readable pages.",
        400,
      );
    }

    if (pageCount > MAX_PDF_PAGES) {
      throw new PdfValidationError(
        "PAGE_LIMIT_EXCEEDED",
        `This PDF has ${pageCount} pages, which exceeds the ${MAX_PDF_PAGES}-page limit for this prototype.`,
        400,
      );
    }

    const pages: ExtractedPage[] = [];
    let totalChars = 0;
    let totalNonWhitespaceChars = 0;

    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
      const page = await pdfDocument.getPage(pageNumber);
      const textContent = await page.getTextContent();
      const content = buildPageText(textContent.items);
      const charCount = content.length;

      totalChars += charCount;
      totalNonWhitespaceChars += content.replace(/\s+/g, "").length;

      pages.push({
        pageNumber,
        content,
        charCount,
      });
    }

    if (totalNonWhitespaceChars < MIN_EXTRACTED_CHARS) {
      throw new PdfValidationError(
        "IMAGE_ONLY_PDF",
        "No selectable text was found in this PDF. Image-only or scanned PDFs are not supported — please upload a text-based PDF.",
        400,
      );
    }

    return {
      pageCount,
      totalChars,
      pages,
    };
  } catch (err) {
    if (err instanceof PdfValidationError) {
      throw err;
    }
    throw new PdfValidationError(
      "CORRUPTED_PDF",
      "An error occurred while reading the pages of this PDF. The file may be corrupted.",
      400,
    );
  } finally {
    await loadingTask.destroy().catch(() => {});
  }
}
