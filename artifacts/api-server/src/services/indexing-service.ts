import { and, asc, eq, sql } from "drizzle-orm";
import {
  db,
  documentsTable,
  documentPagesTable,
  documentChunksTable,
} from "@workspace/db";
import { logger } from "../lib/logger";
import { chunkDocumentPages, getChunkerConfig } from "./chunker";
import {
  EMBEDDING_DIMENSIONS,
  embedTexts,
  getConfiguredEmbeddingModel,
} from "./embeddings";

export interface IndexDocumentResult {
  documentId: number;
  skipped: boolean;
  reindexedForVersionChange: boolean;
  chunkCount: number;
  embeddingModel: string;
  embeddingDimensions: number;
  chunkConfigVersion: string;
  indexingLatencyMs: number;
}

/**
 * Chunks and embeds a ready document's pages into `document_chunks` using
 * tokenizer-aware chunking and PostgreSQL pgvector.
 *
 * Automatically skips re-indexing if the document already has indexed chunks
 * matching BOTH the active `embeddingModel` AND `chunkConfigVersion`.
 * Automatically re-indexes whenever either the model or chunking config version
 * changes (or when `force: true`).
 */
export async function indexDocumentChunks(
  documentId: number,
  options?: { force?: boolean },
): Promise<IndexDocumentResult> {
  const startedAt = Date.now();
  const embeddingModel = getConfiguredEmbeddingModel();
  const config = getChunkerConfig();

  let hadExistingChunks = false;

  if (!options?.force) {
    const [existingAll] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(documentChunksTable)
      .where(eq(documentChunksTable.documentId, documentId));
    hadExistingChunks = Number(existingAll?.count ?? 0) > 0;

    const [existingMatching] = await db
      .select({
        count: sql<number>`count(*)::int`,
      })
      .from(documentChunksTable)
      .where(
        and(
          eq(documentChunksTable.documentId, documentId),
          eq(documentChunksTable.indexingStatus, "indexed"),
          eq(documentChunksTable.embeddingModel, embeddingModel),
          eq(documentChunksTable.chunkConfigVersion, config.version),
        ),
      );

    if (
      existingMatching &&
      Number(existingMatching.count) > 0 &&
      Number(existingMatching.count) === Number(existingAll?.count ?? 0)
    ) {
      return {
        documentId,
        skipped: true,
        reindexedForVersionChange: false,
        chunkCount: Number(existingMatching.count),
        embeddingModel,
        embeddingDimensions: EMBEDDING_DIMENSIONS,
        chunkConfigVersion: config.version,
        indexingLatencyMs: Date.now() - startedAt,
      };
    }
  }

  const pages = await db
    .select({
      id: documentPagesTable.id,
      pageNumber: documentPagesTable.pageNumber,
      content: documentPagesTable.content,
    })
    .from(documentPagesTable)
    .where(eq(documentPagesTable.documentId, documentId))
    .orderBy(asc(documentPagesTable.pageNumber));

  const chunks = await chunkDocumentPages(documentId, pages, config);

  if (chunks.length === 0) {
    return {
      documentId,
      skipped: false,
      reindexedForVersionChange: hadExistingChunks,
      chunkCount: 0,
      embeddingModel,
      embeddingDimensions: EMBEDDING_DIMENSIONS,
      chunkConfigVersion: config.version,
      indexingLatencyMs: Date.now() - startedAt,
    };
  }

  const vectors = await embedTexts(chunks.map((c) => c.content));

  await db.transaction(async (tx) => {
    await tx
      .delete(documentChunksTable)
      .where(eq(documentChunksTable.documentId, documentId));

    await tx.insert(documentChunksTable).values(
      chunks.map((chunk, i) => ({
        documentId: chunk.documentId,
        pageId: chunk.pageId,
        pageNumber: chunk.pageNumber,
        chunkIndex: chunk.chunkIndex,
        chunkKey: chunk.chunkKey,
        content: chunk.content,
        charCount: chunk.charCount,
        estimatedTokens: chunk.estimatedTokens,
        embedding: vectors[i]!,
        embeddingModel,
        embeddingDimensions: EMBEDDING_DIMENSIONS,
        chunkConfigVersion: config.version,
        indexingStatus: "indexed",
      })),
    );
  });

  const indexingLatencyMs = Date.now() - startedAt;
  logger.info(
    {
      documentId,
      chunkCount: chunks.length,
      embeddingModel,
      chunkConfigVersion: config.version,
      reindexedForVersionChange: hadExistingChunks,
      indexingLatencyMs,
    },
    "Indexed contract chunks with tokenizer-aware chunker",
  );

  return {
    documentId,
    skipped: false,
    reindexedForVersionChange: hadExistingChunks,
    chunkCount: chunks.length,
    embeddingModel,
    embeddingDimensions: EMBEDDING_DIMENSIONS,
    chunkConfigVersion: config.version,
    indexingLatencyMs,
  };
}

/**
 * Backfills or re-indexes all ready contracts whose chunks are missing or were
 * generated under an older embedding model or chunking config version.
 */
export async function backfillUnindexedDocuments(): Promise<IndexDocumentResult[]> {
  const readyDocs = await db
    .select({ id: documentsTable.id })
    .from(documentsTable)
    .where(eq(documentsTable.status, "ready"))
    .orderBy(asc(documentsTable.id));

  const results: IndexDocumentResult[] = [];
  for (const doc of readyDocs) {
    results.push(await indexDocumentChunks(doc.id));
  }
  return results;
}
