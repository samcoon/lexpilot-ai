import path from "node:path";
import {
  AutoTokenizer,
  env,
  pipeline,
  type FeatureExtractionPipeline,
  type PreTrainedTokenizer,
} from "@huggingface/transformers";
import { logger } from "../lib/logger";

export const DEFAULT_EMBEDDING_MODEL = "Xenova/all-MiniLM-L6-v2";
export const EMBEDDING_DIMENSIONS = 384;

/**
 * Xenova/all-MiniLM-L6-v2 architecture limits (verified directly against its
 * Hugging Face config and tokenizer):
 * - BERT max_position_embeddings / tokenizer.model_max_length: 512 tokens
 *   (inputs > 512 tokens are SILENTLY truncated by the tokenizer).
 * - SentenceTransformers optimal training max_seq_length: 256 WordPiece tokens.
 * Keeping every chunk <= 250 WordPiece tokens (targeting 220-240 tokens)
 * prevents both silent truncation and pooling degradation.
 */
export const EMBEDDING_OPTIMAL_MAX_TOKENS = 256;
export const EMBEDDING_HARD_MAX_TOKENS = 512;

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
let tokenizerPromise: Promise<PreTrainedTokenizer> | null = null;
let loadedModelId: string | null = null;

export async function getEmbeddingTokenizer(): Promise<PreTrainedTokenizer> {
  const modelId = getConfiguredEmbeddingModel();
  if (!tokenizerPromise || loadedModelId !== modelId) {
    tokenizerPromise = AutoTokenizer.from_pretrained(modelId).catch((err) => {
      tokenizerPromise = null;
      throw err;
    });
  }
  return tokenizerPromise;
}

/**
 * Returns the exact WordPiece token count (including [CLS] and [SEP]) using
 * the active embedding model's tokenizer, without truncation.
 */
export async function countEmbeddingTokens(text: string): Promise<number> {
  const tokenizer = await getEmbeddingTokenizer();
  const encoded = await tokenizer(text, { truncation: false });
  return Number(encoded.input_ids.dims[1] ?? 0);
}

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
 *
 * Explicitly checks token length against the model's hard limit so chunks are
 * never silently truncated during embedding.
 */
export async function embedText(text: string): Promise<number[]> {
  const tokenCount = await countEmbeddingTokens(text);
  if (tokenCount > EMBEDDING_HARD_MAX_TOKENS) {
    throw new Error(
      `Text has ${tokenCount} WordPiece tokens, which exceeds ${getConfiguredEmbeddingModel()}'s ${EMBEDDING_HARD_MAX_TOKENS}-token limit and would be silently truncated.`,
    );
  }
  if (tokenCount > EMBEDDING_OPTIMAL_MAX_TOKENS) {
    logger.warn(
      { tokenCount, optimalMax: EMBEDDING_OPTIMAL_MAX_TOKENS },
      "Input exceeds MiniLM 256-token optimal window",
    );
  }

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
