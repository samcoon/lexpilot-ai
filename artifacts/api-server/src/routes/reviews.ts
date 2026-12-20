import { Router, type IRouter } from "express";
import { and, desc, eq } from "drizzle-orm";
import { db, documentsTable, contractReviewsTable } from "@workspace/db";
import {
  DeleteDocumentReviewParams,
  DeleteDocumentReviewResponse,
  ListDocumentReviewsParams,
  ListDocumentReviewsResponse,
  ListReviewPlaybooksResponse,
  RunDocumentReviewBody,
  RunDocumentReviewParams,
  RunDocumentReviewResponse,
} from "@workspace/api-zod";
import { REVIEW_PLAYBOOKS } from "../config/review-playbook";
import {
  ContractReviewError,
  runContractReviewWorkflow,
} from "../services/contract-review-workflow";

const router: IRouter = Router();

/**
 * GET /api/review-playbooks
 * Lists configurable fictional educational contract review playbooks.
 */
router.get("/review-playbooks", (_req, res) => {
  const payload = ListReviewPlaybooksResponse.parse({
    playbooks: REVIEW_PLAYBOOKS.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      version: p.version,
      criteria: p.criteria.map((c) => ({
        id: c.id,
        category: c.category,
        label: c.label,
        preferredPolicy: c.preferredPolicy,
        priorityRules: c.priorityRules,
      })),
    })),
  });
  res.json(payload);
});

/**
 * GET /api/documents/:id/reviews
 * Returns saved contract review reports for a document, newest first.
 */
router.get("/documents/:id/reviews", async (req, res) => {
  const parsedParams = ListDocumentReviewsParams.safeParse({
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
      .from(contractReviewsTable)
      .where(eq(contractReviewsTable.documentId, doc.id))
      .orderBy(desc(contractReviewsTable.createdAt), desc(contractReviewsTable.id));

    const payload = ListDocumentReviewsResponse.parse({
      documentId: doc.id,
      reviews: rows.map((row) => ({
        id: row.id,
        documentId: row.documentId,
        playbookId: row.playbookId,
        playbookName: row.playbookName,
        requestedMode: row.requestedMode,
        strategyUsed: row.strategyUsed,
        status: row.status,
        currentStep: row.currentStep,
        executiveSummary: row.executiveSummary,
        findings: row.findings,
        workflowDiagnostics: row.workflowDiagnostics ?? null,
        createdAt: row.createdAt.toISOString(),
        completedAt: row.completedAt ? row.completedAt.toISOString() : null,
      })),
    });

    res.json(payload);
  } catch (err) {
    req.log.error({ err }, "Failed to list contract reviews");
    res.status(500).json({ error: "Failed to load saved contract reviews." });
  }
});

/**
 * POST /api/documents/:id/reviews
 * Explicitly user-initiated automated contract review workflow.
 */
router.post("/documents/:id/reviews", async (req, res) => {
  const parsedParams = RunDocumentReviewParams.safeParse({
    id: Number(req.params.id),
  });
  if (!parsedParams.success || !Number.isInteger(parsedParams.data.id)) {
    res.status(400).json({ error: "Invalid document ID." });
    return;
  }

  const parsedBody = RunDocumentReviewBody.safeParse(req.body ?? {});
  if (!parsedBody.success) {
    res.status(400).json({
      error: "Invalid review configuration.",
      code: "INVALID_REVIEW_REQUEST",
    });
    return;
  }

  try {
    const result = await runContractReviewWorkflow(parsedParams.data.id, {
      playbookId: parsedBody.data.playbookId,
      mode: parsedBody.data.mode,
    });

    req.log.info(
      {
        documentId: result.documentId,
        reviewId: result.id,
        strategyUsed: result.strategyUsed,
        findingsCount: result.findings.length,
        totalModelCalls: result.workflowDiagnostics?.totalModelCalls,
        totalLatencyMs: result.workflowDiagnostics?.totalLatencyMs,
      },
      "Automated contract review workflow completed",
    );

    const payload = RunDocumentReviewResponse.parse(result);
    res.status(201).json(payload);
  } catch (err) {
    if (err instanceof ContractReviewError) {
      req.log.warn(
        { code: err.code, statusCode: err.statusCode, reviewId: err.reviewId },
        `Contract review error: ${err.message}`,
      );
      res.status(err.statusCode).json({
        error: err.message,
        code: err.code,
      });
      return;
    }

    req.log.error({ err }, "Unexpected error running contract review workflow");
    res.status(500).json({
      error: "An unexpected error occurred while running the contract review.",
    });
  }
});

/**
 * DELETE /api/documents/:id/reviews/:reviewId
 * Deletes a saved contract review report.
 */
router.delete("/documents/:id/reviews/:reviewId", async (req, res) => {
  const parsedParams = DeleteDocumentReviewParams.safeParse({
    id: Number(req.params.id),
    reviewId: Number(req.params.reviewId),
  });
  if (!parsedParams.success) {
    res.status(400).json({ error: "Invalid document or review ID." });
    return;
  }

  try {
    const deleted = await db
      .delete(contractReviewsTable)
      .where(
        and(
          eq(contractReviewsTable.id, parsedParams.data.reviewId),
          eq(contractReviewsTable.documentId, parsedParams.data.id),
        ),
      )
      .returning({ id: contractReviewsTable.id });

    if (deleted.length === 0) {
      res.status(404).json({ error: "Review not found.", code: "NOT_FOUND" });
      return;
    }

    const payload = DeleteDocumentReviewResponse.parse({
      deleted: true,
      id: deleted[0]!.id,
    });
    res.json(payload);
  } catch (err) {
    req.log.error({ err }, "Failed to delete contract review");
    res.status(500).json({ error: "Failed to delete contract review." });
  }
});

export default router;
