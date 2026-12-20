import { Router, type IRouter } from "express";
import { asc, eq } from "drizzle-orm";
import { db, documentsTable, qaMessagesTable } from "@workspace/db";
import {
  AskDocumentQuestionBody,
  AskDocumentQuestionParams,
  AskDocumentQuestionResponse,
  ClearDocumentMessagesParams,
  ClearDocumentMessagesResponse,
  ListDocumentMessagesParams,
  ListDocumentMessagesResponse,
} from "@workspace/api-zod";
import { askQuestionAboutDocument, QaServiceError } from "../services/qa-service";

const router: IRouter = Router();

/**
 * GET /api/documents/:id/messages
 * Returns chronological Q&A history strictly for the selected document.
 */
router.get("/documents/:id/messages", async (req, res) => {
  const parsedParams = ListDocumentMessagesParams.safeParse({
    id: Number(req.params.id),
  });
  if (!parsedParams.success || !Number.isInteger(parsedParams.data.id)) {
    res.status(400).json({ error: "Invalid document ID." });
    return;
  }

  try {
    const [doc] = await db
      .select({ id: documentsTable.id, status: documentsTable.status })
      .from(documentsTable)
      .where(eq(documentsTable.id, parsedParams.data.id));

    if (!doc || doc.status !== "ready") {
      res.status(404).json({ error: "Document not found.", code: "NOT_FOUND" });
      return;
    }

    const rows = await db
      .select()
      .from(qaMessagesTable)
      .where(eq(qaMessagesTable.documentId, doc.id))
      .orderBy(asc(qaMessagesTable.createdAt), asc(qaMessagesTable.id));

    const payload = ListDocumentMessagesResponse.parse({
      documentId: doc.id,
      messages: rows.map((row) => ({
        id: row.id,
        documentId: row.documentId,
        question: row.question,
        answer: row.answer,
        answerFound: row.answerFound,
        citations: row.citations,
        modelUsed: row.modelUsed,
        diagnostics: row.diagnostics ?? null,
        createdAt: row.createdAt.toISOString(),
      })),
    });

    res.json(payload);
  } catch (err) {
    req.log.error({ err }, "Failed to load document Q&A messages");
    res.status(500).json({ error: "Failed to load conversation history." });
  }
});

/**
 * POST /api/documents/:id/ask
 * Grounded Q&A endpoint for a single selected contract.
 */
router.post("/documents/:id/ask", async (req, res) => {
  const parsedParams = AskDocumentQuestionParams.safeParse({
    id: Number(req.params.id),
  });
  if (!parsedParams.success || !Number.isInteger(parsedParams.data.id)) {
    res.status(400).json({ error: "Invalid document ID." });
    return;
  }

  const parsedBody = AskDocumentQuestionBody.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(400).json({
      error: "Please enter a question between 1 and 2,000 characters.",
      code: "INVALID_QUESTION",
    });
    return;
  }

  try {
    const result = await askQuestionAboutDocument(
      parsedParams.data.id,
      parsedBody.data.question,
      {
        mode: parsedBody.data.mode,
        topK: parsedBody.data.topK,
      },
    );

    req.log.info(
      {
        documentId: result.documentId,
        messageId: result.id,
        mode: result.diagnostics.mode,
        modelUsed: result.modelUsed,
        answerFound: result.answerFound,
        verifiedCitations: result.diagnostics.verifiedCitationCount,
        unverifiedCitations: result.diagnostics.unverifiedCitationCount,
        latencyMs: result.diagnostics.latencyMs,
      },
      "Contract Q&A turn completed",
    );

    const payload = AskDocumentQuestionResponse.parse(result);
    res.status(201).json(payload);
  } catch (err) {
    if (err instanceof QaServiceError) {
      req.log.warn(
        { code: err.code, statusCode: err.statusCode },
        `Contract Q&A error: ${err.message}`,
      );
      res.status(err.statusCode).json({
        error: err.message,
        code: err.code,
      });
      return;
    }

    req.log.error({ err }, "Unexpected error in contract Q&A");
    res.status(500).json({
      error: "An unexpected error occurred while analyzing the contract.",
    });
  }
});

/**
 * DELETE /api/documents/:id/messages
 * Clears Q&A history for a single document.
 */
router.delete("/documents/:id/messages", async (req, res) => {
  const parsedParams = ClearDocumentMessagesParams.safeParse({
    id: Number(req.params.id),
  });
  if (!parsedParams.success || !Number.isInteger(parsedParams.data.id)) {
    res.status(400).json({ error: "Invalid document ID." });
    return;
  }

  try {
    const [doc] = await db
      .select({ id: documentsTable.id, status: documentsTable.status })
      .from(documentsTable)
      .where(eq(documentsTable.id, parsedParams.data.id));

    if (!doc || doc.status !== "ready") {
      res.status(404).json({ error: "Document not found.", code: "NOT_FOUND" });
      return;
    }

    const deleted = await db
      .delete(qaMessagesTable)
      .where(eq(qaMessagesTable.documentId, doc.id))
      .returning({ id: qaMessagesTable.id });

    const payload = ClearDocumentMessagesResponse.parse({
      cleared: true,
      documentId: doc.id,
      deletedCount: deleted.length,
    });

    res.json(payload);
  } catch (err) {
    req.log.error({ err }, "Failed to clear document Q&A messages");
    res.status(500).json({ error: "Failed to clear conversation history." });
  }
});

export default router;
