import { countEmbeddingTokens } from "./embeddings";

export interface ChunkerConfig {
  targetTokens: number;
  overlapTokens: number;
  maxSafeTokens: number;
  version: string;
}

export interface PageRecordInput {
  id: number;
  pageNumber: number;
  content: string;
}

export interface GeneratedChunk {
  documentId: number;
  pageId: number;
  pageNumber: number;
  chunkIndex: number;
  chunkKey: string;
  content: string;
  charCount: number;
  estimatedTokens: number;
  chunkConfigVersion: string;
}

/**
 * Tokenizer-aware chunking defaults for Xenova/all-MiniLM-L6-v2:
 * - Target: 230 WordPiece tokens (within the 220-240 token sweet spot)
 * - Overlap: 35 WordPiece tokens (~15% sentence overlap)
 * - Hard safe ceiling: 250 WordPiece tokens (including [CLS] & [SEP]),
 *   strictly within MiniLM's 256-token SentenceTransformers training window
 *   and far below BERT's 512-token silent-truncation ceiling.
 */
export const DEFAULT_CHUNK_TARGET_TOKENS = 230;
export const DEFAULT_CHUNK_OVERLAP_TOKENS = 35;
export const DEFAULT_CHUNK_MAX_SAFE_TOKENS = 250;

export function getChunkerConfig(): ChunkerConfig {
  const target = Number(process.env.LEXPILOT_CHUNK_TARGET_TOKENS);
  const overlap = Number(process.env.LEXPILOT_CHUNK_OVERLAP_TOKENS);

  const targetTokens =
    Number.isFinite(target) && target >= 80 && target <= DEFAULT_CHUNK_MAX_SAFE_TOKENS
      ? Math.floor(target)
      : DEFAULT_CHUNK_TARGET_TOKENS;

  const overlapTokens =
    Number.isFinite(overlap) && overlap >= 0 && overlap < targetTokens / 2
      ? Math.floor(overlap)
      : DEFAULT_CHUNK_OVERLAP_TOKENS;

  const version = `v2-minilm-wp${targetTokens}-ov${overlapTokens}`;

  return {
    targetTokens,
    overlapTokens,
    maxSafeTokens: DEFAULT_CHUNK_MAX_SAFE_TOKENS,
    version,
  };
}

interface TextSpan {
  start: number;
  end: number;
}

/**
 * Finds sentence-level [start, end) character offsets inside a page's exact
 * source text. Because every chunk is sliced directly from `page.content`,
 * exact punctuation, line wraps, and verbatim wording are preserved for
 * deterministic citation verification.
 */
function findSentenceSpans(text: string): TextSpan[] {
  const spans: TextSpan[] = [];
  const len = text.length;
  let start = 0;

  while (start < len && /\s/.test(text[start]!)) start++;

  let i = start;
  while (i < len) {
    if (text[i] === "\n" && i + 1 < len && text[i + 1] === "\n") {
      let end = i;
      while (end > start && /\s/.test(text[end - 1]!)) end--;
      if (end > start) {
        spans.push({ start, end });
      }
      while (i < len && /\s/.test(text[i]!)) i++;
      start = i;
      continue;
    }

    const ch = text[i]!;
    if ((ch === "." || ch === "?" || ch === "!") && i + 1 < len) {
      let j = i + 1;
      while (j < len && /["')\]”]/.test(text[j]!)) j++;

      if (j < len && /\s/.test(text[j]!)) {
        const before = text.slice(Math.max(start, i - 10), i + 1);
        const isNumberedHeading = /\b\d+\.$/.test(before);
        const isAbbreviation = /\b(Inc|Corp|Ltd|LLC|Co|Mr|Ms|Dr|No|Sec|Art|St|vs|etc)\.$/.test(
          before,
        );

        if (!isNumberedHeading && !isAbbreviation) {
          spans.push({ start, end: j });
          while (j < len && /\s/.test(text[j]!)) j++;
          start = j;
          i = j;
          continue;
        }
      }
    }

    i++;
  }

  let end = len;
  while (end > start && /\s/.test(text[end - 1]!)) end--;
  if (end > start) {
    spans.push({ start, end });
  }

  return spans;
}

/**
 * Splits an unusually long single sentence along word boundaries directly on
 * original page offsets so even a giant run-on legal clause never exceeds
 * `maxSafeTokens` and never gets silently truncated.
 */
async function splitOversizedSpan(
  raw: string,
  span: TextSpan,
  maxTokens: number,
): Promise<TextSpan[]> {
  const words: TextSpan[] = [];
  const regex = /\S+/g;
  const sub = raw.slice(span.start, span.end);
  let match: RegExpExecArray | null;
  while ((match = regex.exec(sub)) !== null) {
    words.push({
      start: span.start + match.index,
      end: span.start + match.index + match[0].length,
    });
  }
  if (words.length <= 1) return [span];

  const out: TextSpan[] = [];
  let i = 0;
  while (i < words.length) {
    const startOffset = words[i]!.start;
    let endIdx = i;
    while (endIdx + 1 < words.length) {
      const candidate = raw.slice(startOffset, words[endIdx + 1]!.end);
      const tokCount = await countEmbeddingTokens(candidate);
      if (tokCount > maxTokens) break;
      endIdx++;
    }
    out.push({ start: startOffset, end: words[endIdx]!.end });
    i = endIdx + 1;
  }
  return out;
}

/**
 * Tokenizer-aware sentence-level page chunker.
 *
 * Uses the actual Xenova/all-MiniLM-L6-v2 WordPiece tokenizer to pack whole
 * sentences on each page up to ~230 tokens (strictly <= 250 tokens), with ~35
 * tokens of sentence overlap. Never crosses page boundaries and always slices
 * exact verbatim substrings from `page.content`.
 */
export async function chunkDocumentPages(
  documentId: number,
  pages: PageRecordInput[],
  config: ChunkerConfig = getChunkerConfig(),
): Promise<GeneratedChunk[]> {
  const chunks: GeneratedChunk[] = [];
  let globalChunkIndex = 0;

  for (const page of pages) {
    const raw = page.content;
    if (!raw || raw.trim().length === 0) continue;

    const rawSpans = findSentenceSpans(raw);
    if (rawSpans.length === 0) continue;

    // Ensure no single span exceeds maxSafeTokens before packing
    const spans: TextSpan[] = [];
    for (const sp of rawSpans) {
      const text = raw.slice(sp.start, sp.end);
      const tok = await countEmbeddingTokens(text);
      if (tok > config.maxSafeTokens) {
        const subSpans = await splitOversizedSpan(raw, sp, config.targetTokens);
        spans.push(...subSpans);
      } else {
        spans.push(sp);
      }
    }

    let idx = 0;
    while (idx < spans.length) {
      const chunkStartIdx = idx;
      const chunkStartOffset = spans[chunkStartIdx]!.start;
      let chunkEndIdx = chunkStartIdx;
      let currentContent = raw
        .slice(chunkStartOffset, spans[chunkEndIdx]!.end)
        .trim();
      let currentTokens = await countEmbeddingTokens(currentContent);

      while (chunkEndIdx + 1 < spans.length) {
        const candidate = raw
          .slice(chunkStartOffset, spans[chunkEndIdx + 1]!.end)
          .trim();
        const candidateTokens = await countEmbeddingTokens(candidate);
        if (
          candidateTokens > config.targetTokens ||
          candidateTokens > config.maxSafeTokens
        ) {
          break;
        }
        chunkEndIdx++;
        currentContent = candidate;
        currentTokens = candidateTokens;
      }

      if (currentContent.length > 0) {
        chunks.push({
          documentId,
          pageId: page.id,
          pageNumber: page.pageNumber,
          chunkIndex: globalChunkIndex,
          chunkKey: `doc-${documentId}-p${page.pageNumber}-c${globalChunkIndex}`,
          content: currentContent,
          charCount: currentContent.length,
          estimatedTokens: currentTokens,
          chunkConfigVersion: config.version,
        });
        globalChunkIndex++;
      }

      if (chunkEndIdx >= spans.length - 1) {
        break;
      }

      // Step back trailing sentences up to overlapTokens (always advancing >= 1 span)
      let nextIdx = chunkEndIdx + 1;
      if (config.overlapTokens > 0) {
        const chunkEndOffset = spans[chunkEndIdx]!.end;
        let overlapStart = chunkEndIdx;
        while (overlapStart > chunkStartIdx + 1) {
          const overlapCandidate = raw
            .slice(spans[overlapStart - 1]!.start, chunkEndOffset)
            .trim();
          const overlapTok = await countEmbeddingTokens(overlapCandidate);
          if (overlapTok > config.overlapTokens) break;
          overlapStart--;
        }
        if (overlapStart > chunkStartIdx) {
          // Verify the single chosen overlap span itself isn't larger than targetTokens/2
          const tailCandidate = raw
            .slice(spans[overlapStart]!.start, chunkEndOffset)
            .trim();
          const tailTok = await countEmbeddingTokens(tailCandidate);
          if (tailTok <= Math.max(config.overlapTokens * 2, 80)) {
            nextIdx = overlapStart;
          }
        }
      }

      idx = nextIdx;
    }
  }

  return chunks;
}
