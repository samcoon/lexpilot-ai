import {
  pgTable,
  serial,
  integer,
  text,
  boolean,
  jsonb,
  timestamp,
  index,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { documentsTable } from "./documents";

/**
 * A single supporting excerpt returned by the AI and checked by the server.
 * `verified: true` only confirms that the quoted text actually appears in the
 * stored contract text — it is NOT a guarantee of legal accuracy.
 */
export interface CitationRecord {
  quote: string;
  pageNumber: number | null;
  verified: boolean;
  verificationNote?: string;
}

export interface RetrievedChunkDiagnostic {
  chunkId: number;
  chunkKey: string;
  pageNumber: number;
  chunkIndex: number;
  similarityScore: number;
  estimatedTokens: number;
  excerpt: string;
}

export interface RetrievalDiagnostics {
  embeddingModel: string;
  embeddingDimensions: number;
  similarityMetric: "cosine";
  topKRequested: number;
  chunksRetrievedCount: number;
  retrievalLatencyMs: number;
  retrievedChunks: RetrievedChunkDiagnostic[];
}

export type QaMode = "full_document" | "rag";

/**
 * Developer diagnostics captured per Q&A turn so token usage, latency,
 * citation verification counts, retrieval metadata, and billing transparency
 * are always inspectable.
 */
export interface QaDiagnostics {
  mode?: QaMode;
  modelUsed: string;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  estimatedContextTokens: number;
  latencyMs: number;
  verifiedCitationCount: number;
  unverifiedCitationCount: number;
  hasUnsupportedAnswer: boolean;
  estimatedCostUsd: number | null;
  costNote: string;
  retrieval?: RetrievalDiagnostics | null;
}

/**
 * Stores every natural-language question asked about a contract, the AI's
 * grounded answer, whether the contract contained enough information to answer,
 * the verified citations, which OpenAI model produced the response, and
 * developer diagnostics.
 */
export const qaMessagesTable = pgTable(
  "qa_messages",
  {
    id: serial("id").primaryKey(),
    documentId: integer("document_id")
      .notNull()
      .references(() => documentsTable.id, { onDelete: "cascade" }),
    question: text("question").notNull(),
    answer: text("answer").notNull(),
    answerFound: boolean("answer_found").notNull().default(true),
    citations: jsonb("citations").$type<CitationRecord[]>().notNull().default([]),
    modelUsed: text("model_used").notNull(),
    diagnostics: jsonb("diagnostics").$type<QaDiagnostics | null>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("qa_messages_doc_created_idx").on(table.documentId, table.createdAt),
  ],
);

export const insertQaMessageSchema = createInsertSchema(qaMessagesTable).omit({
  id: true,
  createdAt: true,
});

export type InsertQaMessage = z.infer<typeof insertQaMessageSchema>;
export type QaMessage = typeof qaMessagesTable.$inferSelect;
