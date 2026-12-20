import { and, cosineDistance, eq, isNotNull, sql } from "drizzle-orm";
import { db, documentChunksTable } from "@workspace/db";
import {
  EMBEDDING_DIMENSIONS,
  embedText,
  getConfiguredEmbeddingModel,
} from "./embeddings";
import { indexDocumentChunks } from "./indexing-service";

export const DEFAULT_RAG_TOP_K = 5;

export function getDefaultTopK(): number {
  const configured = Number(process.env.LEXPILOT_RAG_TOP_K);
  if (Number.isFinite(configured) && configured >= 1 && configured <= 15) {
    return Math.floor(configured);
  }
  return DEFAULT_RAG_TOP_K;
}

export interface RetrievedChunk {
  chunkId: number;
  chunkKey: string;
  pageNumber: number;
  chunkIndex: number;
  content: string;
  estimatedTokens: number;
  similarityScore: number;
}

export interface RetrievalResult {
  documentId: number;
  embeddingModel: string;
  embeddingDimensions: number;
  similarityMetric: "cosine";
  topKRequested: number;
  retrievalLatencyMs: number;
  chunks: RetrievedChunk[];
}

/**
 * Embeds the user's question and retrieves the top-k most semantically similar
 * chunks using PostgreSQL pgvector cosine distance (`<=>`), strictly scoped to
 * `documentId` so chunks from other contracts can never leak.
 */
export async function retrieveRelevantChunks(
  documentId: number,
  question: string,
  requestedTopK?: number,
): Promise<RetrievalResult> {
  const topK =
    typeof requestedTopK === "number" &&
    Number.isInteger(requestedTopK) &&
    requestedTopK >= 1 &&
    requestedTopK <= 15
      ? requestedTopK
      : getDefaultTopK();

  // Ensure the contract is indexed (no-op if already indexed with current model)
  await indexDocumentChunks(documentId);

  const startedAt = Date.now();
  const queryVector = await embedText(question);
  const embeddingModel = getConfiguredEmbeddingModel();

  const distanceExpr = cosineDistance(documentChunksTable.embedding, queryVector);
  const similarityExpr = sql<number>`(1 - (${distanceExpr}))::float`;

  const rows = await db
    .select({
      chunkId: documentChunksTable.id,
      chunkKey: documentChunksTable.chunkKey,
      pageNumber: documentChunksTable.pageNumber,
      chunkIndex: documentChunksTable.chunkIndex,
      content: documentChunksTable.content,
      estimatedTokens: documentChunksTable.estimatedTokens,
      similarityScore: similarityExpr,
    })
    .from(documentChunksTable)
    .where(
      and(
        eq(documentChunksTable.documentId, documentId),
        eq(documentChunksTable.indexingStatus, "indexed"),
        isNotNull(documentChunksTable.embedding),
      ),
    )
    .orderBy(distanceExpr)
    .limit(topK);

  const retrievalLatencyMs = Date.now() - startedAt;

  return {
    documentId,
    embeddingModel,
    embeddingDimensions: EMBEDDING_DIMENSIONS,
    similarityMetric: "cosine",
    topKRequested: topK,
    retrievalLatencyMs,
    chunks: rows.map((r) => ({
      chunkId: r.chunkId,
      chunkKey: r.chunkKey,
      pageNumber: r.pageNumber,
      chunkIndex: r.chunkIndex,
      content: r.content,
      estimatedTokens: r.estimatedTokens,
      similarityScore: Number(Number(r.similarityScore).toFixed(4)),
    })),
  };
}
