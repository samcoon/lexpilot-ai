import {
  pgTable,
  serial,
  integer,
  text,
  timestamp,
  vector,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { documentsTable } from "./documents";
import { documentPagesTable } from "./document-pages";

export const DEFAULT_EMBEDDING_DIMENSIONS = 384;

/**
 * Stores sentence-aware page-level text chunks and their pgvector embeddings
 * for semantic retrieval (RAG).
 *
 * Linked to both `documents` and `document_pages` with ON DELETE CASCADE so
 * deleting a contract automatically removes its chunks and embeddings.
 */
export const documentChunksTable = pgTable(
  "document_chunks",
  {
    id: serial("id").primaryKey(),
    documentId: integer("document_id")
      .notNull()
      .references(() => documentsTable.id, { onDelete: "cascade" }),
    pageId: integer("page_id")
      .notNull()
      .references(() => documentPagesTable.id, { onDelete: "cascade" }),
    pageNumber: integer("page_number").notNull(),
    chunkIndex: integer("chunk_index").notNull(),
    chunkKey: text("chunk_key").notNull(),
    content: text("content").notNull(),
    charCount: integer("char_count").notNull().default(0),
    estimatedTokens: integer("estimated_tokens").notNull().default(0),
    embedding: vector("embedding", { dimensions: DEFAULT_EMBEDDING_DIMENSIONS }),
    embeddingModel: text("embedding_model").notNull(),
    embeddingDimensions: integer("embedding_dimensions")
      .notNull()
      .default(DEFAULT_EMBEDDING_DIMENSIONS),
    chunkConfigVersion: text("chunk_config_version")
      .notNull()
      .default("v1-char400-ov60"),
    indexingStatus: text("indexing_status").notNull().default("indexed"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("document_chunks_doc_idx_unique").on(
      table.documentId,
      table.chunkIndex,
    ),
    index("document_chunks_doc_status_idx").on(
      table.documentId,
      table.indexingStatus,
    ),
  ],
);

export const insertDocumentChunkSchema = createInsertSchema(
  documentChunksTable,
).omit({
  id: true,
  createdAt: true,
});

export type InsertDocumentChunk = z.infer<typeof insertDocumentChunkSchema>;
export type DocumentChunk = typeof documentChunksTable.$inferSelect;
