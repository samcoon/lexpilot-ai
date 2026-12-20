import {
  pgTable,
  serial,
  integer,
  text,
  jsonb,
  timestamp,
  index,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { documentsTable } from "./documents";
import type { CitationRecord } from "./qa-messages";

export type ReviewCategory =
  | "payment_terms"
  | "liability"
  | "indemnification"
  | "confidentiality"
  | "termination"
  | "renewal"
  | "intellectual_property";

export type ReviewPriority =
  | "high"
  | "medium"
  | "low"
  | "aligned"
  | "insufficient_evidence";

export type PlaybookComparisonStatus =
  | "aligned"
  | "partial_deviation"
  | "material_deviation"
  | "ambiguous"
  | "conflicting_terms"
  | "missing_provision"
  | "insufficient_evidence";

export interface ContractReviewFinding {
  criterionId: string;
  category: ReviewCategory;
  categoryLabel: string;
  preferredPolicy: string;
  observedTerms: string;
  playbookComparison: PlaybookComparisonStatus;
  reviewPriority: ReviewPriority;
  explanation: string;
  citations: CitationRecord[];
  verifiedCitationCount: number;
  unverifiedCitationCount: number;
  hasUnsupportedFinding: boolean;
}

export interface WorkflowStepDiagnostic {
  stepName: string;
  label: string;
  status: "completed" | "failed" | "skipped";
  startedAt: string;
  durationMs: number;
  modelCalls: number;
  retriesUsed: number;
  inputTokens: number | null;
  outputTokens: number | null;
  summary: string;
  error?: string;
}

export interface WorkflowDiagnostics {
  modelUsed: string;
  strategyUsed: "full_document" | "rag";
  strategyReason: string;
  maxModelCallsAllowed: number;
  maxRetriesAllowed: number;
  totalModelCalls: number;
  totalRetries: number;
  totalInputTokens: number | null;
  totalOutputTokens: number | null;
  totalTokens: number | null;
  totalLatencyMs: number;
  estimatedCostUsd: number | null;
  costNote: string;
  failureReason?: string | null;
  steps: WorkflowStepDiagnostic[];
}

export const contractReviewsTable = pgTable(
  "contract_reviews",
  {
    id: serial("id").primaryKey(),
    documentId: integer("document_id")
      .notNull()
      .references(() => documentsTable.id, { onDelete: "cascade" }),
    playbookId: text("playbook_id").notNull(),
    playbookName: text("playbook_name").notNull(),
    requestedMode: text("requested_mode").notNull().default("auto"),
    strategyUsed: text("strategy_used").notNull(),
    status: text("status").notNull().default("running"),
    currentStep: text("current_step")
      .notNull()
      .default("load_document_and_select_strategy"),
    executiveSummary: text("executive_summary").notNull().default(""),
    findings: jsonb("findings")
      .$type<ContractReviewFinding[]>()
      .notNull()
      .default([]),
    workflowDiagnostics: jsonb("workflow_diagnostics").$type<WorkflowDiagnostics | null>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [
    index("contract_reviews_doc_created_idx").on(
      table.documentId,
      table.createdAt,
    ),
  ],
);

export const insertContractReviewSchema = createInsertSchema(
  contractReviewsTable,
).omit({
  id: true,
  createdAt: true,
});

export type InsertContractReview = z.infer<typeof insertContractReviewSchema>;
export type ContractReview = typeof contractReviewsTable.$inferSelect;
