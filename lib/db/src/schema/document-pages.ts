import {
  pgTable,
  serial,
  integer,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { documentsTable } from "./documents";

/**
 * Stores the extracted plain text of each PDF page separately.
 * Keeping one row per page preserves page numbers for source citations and
 * makes it easy to add chunking + embeddings in a future RAG phase.
 *
 * Security note: `content` is untrusted document data and must never be
 * treated as system instructions when passed to the AI model.
 */
export const documentPagesTable = pgTable(
  "document_pages",
  {
    id: serial("id").primaryKey(),
    documentId: integer("document_id")
      .notNull()
      .references(() => documentsTable.id, { onDelete: "cascade" }),
    pageNumber: integer("page_number").notNull(),
    content: text("content").notNull(),
    charCount: integer("char_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("document_pages_doc_page_idx").on(
      table.documentId,
      table.pageNumber,
    ),
  ],
);

export const insertDocumentPageSchema = createInsertSchema(
  documentPagesTable,
).omit({
  id: true,
  createdAt: true,
});

export type InsertDocumentPage = z.infer<typeof insertDocumentPageSchema>;
export type DocumentPage = typeof documentPagesTable.$inferSelect;
