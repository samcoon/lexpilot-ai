import path from "node:path";
import { env, pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";
import { logger } from "../lib/logger";

export const DEFAULT_EMBEDDING_MODEL = "Xenova/all-MiniLM-L6-v2";
export const EMBEDDING_DIMENSIONS = 384;

export function getConfiguredEmbeddingModel(): string {
  const configured = process.env.LEXPILOT_EMBEDDING_MODEL?.trim();
  return configured && configured.length > 0
    ? configured
    : DEFAULT_EMBEDDING_MODEL;
}

// Keep downloaded model weights cached inside the workspace so restarts stay fast.
env.cacheDir = path.resolve(process.cwd(), ".cache/huggingface");
env.allowLocalModels = true;

let extractorPromise: Promise<FeatureExtractionPipeline> | null = null;
let loadedModelId: string | null = null;

async function getExtractor(): Promise<FeatureExtractionPipeline> {
  const modelId = getConfiguredEmbeddingModel();
  if (!extractorPromise || loadedModelId !== modelId) {
    loadedModelId = modelId;
    logger.info({ modelId }, "Loading local neural embedding model");
    extractorPromise = (
      pipeline("feature-extraction", modelId, {
        dtype: "q8",
      }) as unknown as Promise<FeatureExtractionPipeline>
    ).catch((err) => {
      extractorPromise = null;
      loadedModelId = null;
      throw err;
    });
  }
  return extractorPromise;
}

/**
 * Generates a normalized 384-dimensional semantic embedding vector for a single
 * text string using the local Xenova/all-MiniLM-L6-v2 neural model.
 */
export async function embedText(text: string): Promise<number[]> {
  const extractor = await getExtractor();
  const output = await extractor(text, {
    pooling: "mean",
    normalize: true,
  });

  const vector = Array.from(output.data as Float32Array).map((v) => Number(v));
  if (vector.length !== EMBEDDING_DIMENSIONS) {
    throw new Error(
      `Expected ${EMBEDDING_DIMENSIONS}-dimensional embedding, received ${vector.length}.`,
    );
  }
  return vector;
}

/**
 * Embeds a list of chunk texts sequentially to keep memory usage predictable.
 */
export async function embedTexts(texts: string[]): Promise<number[][]> {
  const results: number[][] = [];
  for (const text of texts) {
    results.push(await embedText(text));
  }
  return results;
}
