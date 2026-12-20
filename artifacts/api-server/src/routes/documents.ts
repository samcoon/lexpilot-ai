import { Router, type IRouter, type Request, type Response } from "express";
import multer from "multer";
import { asc, desc, eq, sql } from "drizzle-orm";
import { db, documentsTable, documentPagesTable } from "@workspace/db";
import {
  DeleteDocumentParams,
  DeleteDocumentResponse,
  GetDocumentParams,
  GetDocumentResponse,
  ListDocumentsResponse,
} from "@workspace/api-zod";
import {
  extractPdfPages,
  MAX_PDF_BYTES,
  PdfValidationError,
  validatePdfBuffer,
} from "../services/pdf-extractor";
import { indexDocumentChunks } from "../services/indexing-service";

const router: IRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PDF_BYTES,
    files: 1,
  },
});

function deriveDocumentTitle(
  explicitTitle: unknown,
  originalFilename: string,
): string {
  if (typeof explicitTitle === "string" && explicitTitle.trim().length > 0) {
    return explicitTitle.trim().slice(0, 200);
  }

  const baseName = originalFilename
    .replace(/\.pdf$/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return baseName.length > 0 ? baseName.slice(0, 200) : "Untitled Contract";
}

function handleMulterUpload(req: Request, res: Response): Promise<void> {
  return new Promise((resolve, reject) => {
    upload.single("file")(req, res, (err: unknown) => {
      if (!err) {
        resolve();
        return;
      }

      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          reject(
            new PdfValidationError(
              "FILE_TOO_LARGE",
              "This file exceeds the 10 MB upload limit. Please upload a smaller PDF.",
              413,
            ),
          );
          return;
        }
        reject(
          new PdfValidationError(
            "INVALID_FILE_TYPE",
            `Upload failed: ${err.message}`,
            400,
          ),
        );
        return;
      }

      reject(err);
    });
  });
}

/**
 * GET /api/documents
 * Lists all ready contracts ordered newest first, with summary counts.
 * Partially processed ("processing") or "failed" rows are never returned as ready.
 */
router.get("/documents", async (req, res) => {
  try {
    const docs = await db
      .select({
        id: documentsTable.id,
        title: documentsTable.title,
        originalFilename: documentsTable.originalFilename,
        mimeType: documentsTable.mimeType,
        fileSizeBytes: documentsTable.fileSizeBytes,
        pageCount: documentsTable.pageCount,
        status: documentsTable.status,
        createdAt: documentsTable.createdAt,
        totalChars: sql<number>`coalesce(sum(${documentPagesTable.charCount}), 0)::int`,
      })
      .from(documentsTable)
      .leftJoin(
        documentPagesTable,
        eq(documentPagesTable.documentId, documentsTable.id),
      )
      .where(eq(documentsTable.status, "ready"))
      .groupBy(documentsTable.id)
      .orderBy(desc(documentsTable.createdAt), desc(documentsTable.id));

    const documents = docs.map((doc) => ({
      id: doc.id,
      title: doc.title,
      originalFilename: doc.originalFilename,
      mimeType: doc.mimeType,
      fileSizeBytes: doc.fileSizeBytes,
      pageCount: doc.pageCount,
      totalChars: Number(doc.totalChars ?? 0),
      status: doc.status,
      createdAt: doc.createdAt.toISOString(),
    }));

    const totalPages = documents.reduce((sum, doc) => sum + doc.pageCount, 0);

    const payload = ListDocumentsResponse.parse({
      documents,
      totalDocuments: documents.length,
      totalPages,
    });

    res.json(payload);
  } catch (err) {
    req.log.error({ err }, "Failed to list documents");
    res.status(500).json({ error: "Failed to load documents." });
  }
});

/**
 * POST /api/documents/upload
 * Accepts a multipart/form-data PDF upload, validates the file, extracts text
 * page by page, and stores the document + pages atomically so partially
 * processed documents can never appear as ready.
 */
router.post("/documents/upload", async (req, res) => {
  let createdDocumentId: number | null = null;

  try {
    await handleMulterUpload(req, res);

    const file = req.file;
    if (!file) {
      throw new PdfValidationError(
        "MISSING_FILE",
        "No PDF file was uploaded. Please choose a text-based PDF file.",
        400,
      );
    }

    // Step 1: Validate raw bytes (non-empty, <= 10 MB, genuine %PDF- header)
    // before inserting any database row.
    validatePdfBuffer(file.buffer);

    const title = deriveDocumentTitle(req.body?.title, file.originalname);

    // Step 2: Create the document record in "processing" status so ingestion
    // state is tracked explicitly.
    const [inserted] = await db
      .insert(documentsTable)
      .values({
        title,
        originalFilename: file.originalname,
        mimeType: "application/pdf",
        fileSizeBytes: file.size,
        pageCount: 0,
        status: "processing",
      })
      .returning();

    createdDocumentId = inserted.id;

    // Step 3: Extract text page by page (enforces 50-page limit and rejects
    // corrupted, encrypted, or image-only PDFs).
    const extraction = await extractPdfPages(file.buffer);

    // Step 4: Store all pages and transition status to "ready" atomically in a
    // single PostgreSQL transaction.
    const readyDoc = await db.transaction(async (tx) => {
      await tx.insert(documentPagesTable).values(
        extraction.pages.map((page) => ({
          documentId: inserted.id,
          pageNumber: page.pageNumber,
          content: page.content,
          charCount: page.charCount,
        })),
      );

      const [updated] = await tx
        .update(documentsTable)
        .set({
          pageCount: extraction.pageCount,
          status: "ready",
        })
        .where(eq(documentsTable.id, inserted.id))
        .returning();

      return updated;
    });

    req.log.info(
      {
        documentId: readyDoc.id,
        filename: readyDoc.originalFilename,
        pageCount: readyDoc.pageCount,
        totalChars: extraction.totalChars,
      },
      "PDF contract ingested successfully",
    );

    // Step 5: Automatically index chunks & pgvector embeddings for RAG mode.
    try {
      await indexDocumentChunks(readyDoc.id);
    } catch (indexErr) {
      req.log.error(
        { err: indexErr, documentId: readyDoc.id },
        "Automatic RAG chunk indexing failed after upload; Full Document mode remains available",
      );
    }

    res.status(201).json({
      id: readyDoc.id,
      title: readyDoc.title,
      originalFilename: readyDoc.originalFilename,
      mimeType: readyDoc.mimeType,
      fileSizeBytes: readyDoc.fileSizeBytes,
      pageCount: readyDoc.pageCount,
      totalChars: extraction.totalChars,
      status: readyDoc.status,
      createdAt: readyDoc.createdAt.toISOString(),
    });
  } catch (err) {
    // If a document row was created before extraction failed, mark it "failed"
    // and ensure no partial pages remain.
    if (createdDocumentId !== null) {
      try {
        await db.transaction(async (tx) => {
          await tx
            .delete(documentPagesTable)
            .where(eq(documentPagesTable.documentId, createdDocumentId!));
          await tx
            .update(documentsTable)
            .set({ status: "failed", pageCount: 0 })
            .where(eq(documentsTable.id, createdDocumentId!));
        });
      } catch (cleanupErr) {
        req.log.error(
          { err: cleanupErr, documentId: createdDocumentId },
          "Failed to mark errored document as failed",
        );
      }
    }

    if (err instanceof PdfValidationError) {
      req.log.warn(
        { code: err.code, statusCode: err.statusCode },
        `PDF upload rejected: ${err.message}`,
      );
      res.status(err.statusCode).json({
        error: err.message,
        code: err.code,
      });
      return;
    }

    req.log.error({ err }, "Unexpected error while uploading PDF");
    res.status(500).json({
      error: "An unexpected server error occurred while processing the PDF.",
    });
  }
});

/**
 * GET /api/documents/:id
 * Returns metadata and all extracted pages for a ready document.
 */
router.get("/documents/:id", async (req, res) => {
  const parsedParams = GetDocumentParams.safeParse({
    id: Number(req.params.id),
  });
  if (!parsedParams.success || !Number.isInteger(parsedParams.data.id)) {
    res.status(400).json({ error: "Invalid document ID." });
    return;
  }

  try {
    const [doc] = await db
      .select()
      .from(documentsTable)
      .where(eq(documentsTable.id, parsedParams.data.id));

    if (!doc || doc.status !== "ready") {
      res.status(404).json({ error: "Document not found.", code: "NOT_FOUND" });
      return;
    }

    const pages = await db
      .select({
        id: documentPagesTable.id,
        pageNumber: documentPagesTable.pageNumber,
        content: documentPagesTable.content,
        charCount: documentPagesTable.charCount,
      })
      .from(documentPagesTable)
      .where(eq(documentPagesTable.documentId, doc.id))
      .orderBy(asc(documentPagesTable.pageNumber));

    const totalChars = pages.reduce((sum, page) => sum + page.charCount, 0);

    const payload = GetDocumentResponse.parse({
      id: doc.id,
      title: doc.title,
      originalFilename: doc.originalFilename,
      mimeType: doc.mimeType,
      fileSizeBytes: doc.fileSizeBytes,
      pageCount: doc.pageCount,
      totalChars,
      status: doc.status,
      createdAt: doc.createdAt.toISOString(),
      pages,
    });

    res.json(payload);
  } catch (err) {
    req.log.error({ err }, "Failed to fetch document details");
    res.status(500).json({ error: "Failed to load document details." });
  }
});

/**
 * DELETE /api/documents/:id
 * Deletes a document; PostgreSQL ON DELETE CASCADE automatically removes all
 * associated document_pages and qa_messages rows.
 */
router.delete("/documents/:id", async (req, res) => {
  const parsedParams = DeleteDocumentParams.safeParse({
    id: Number(req.params.id),
  });
  if (!parsedParams.success || !Number.isInteger(parsedParams.data.id)) {
    res.status(400).json({ error: "Invalid document ID." });
    return;
  }

  try {
    const deletedRows = await db
      .delete(documentsTable)
      .where(eq(documentsTable.id, parsedParams.data.id))
      .returning({ id: documentsTable.id });

    if (deletedRows.length === 0) {
      res.status(404).json({ error: "Document not found.", code: "NOT_FOUND" });
      return;
    }

    const payload = DeleteDocumentResponse.parse({
      deleted: true,
      id: deletedRows[0].id,
    });

    res.json(payload);
  } catch (err) {
    req.log.error({ err }, "Failed to delete document");
    res.status(500).json({ error: "Failed to delete document." });
  }
});

export default router;
