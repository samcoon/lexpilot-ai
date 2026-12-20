import { estimateTokenCount } from "./qa-prompts";

export interface ChunkerConfig {
  targetTokens: number;
  overlapTokens: number;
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
}

export const DEFAULT_CHUNK_TARGET_TOKENS = 400;
export const DEFAULT_CHUNK_OVERLAP_TOKENS = 60;

export function getChunkerConfig(): ChunkerConfig {
  const target = Number(process.env.LEXPILOT_CHUNK_TARGET_TOKENS);
  const overlap = Number(process.env.LEXPILOT_CHUNK_OVERLAP_TOKENS);
  const targetTokens =
    Number.isFinite(target) && target >= 100 && target <= 2000
      ? Math.floor(target)
      : DEFAULT_CHUNK_TARGET_TOKENS;
  const overlapTokens =
    Number.isFinite(overlap) && overlap >= 0 && overlap < targetTokens / 2
      ? Math.floor(overlap)
      : DEFAULT_CHUNK_OVERLAP_TOKENS;

  return { targetTokens, overlapTokens };
}

interface TextSpan {
  start: number;
  end: number;
}

/**
 * Finds sentence-level [start, end) character offsets inside a page's exact
 * source text. Because every chunk is sliced directly from the original page
 * string (`page.content.slice(start, end)`), exact punctuation, line wraps,
 * and verbatim wording are preserved for citation verification.
 */
function findSentenceSpans(text: string): TextSpan[] {
  const spans: TextSpan[] = [];
  const len = text.length;
  let start = 0;

  // Skip leading whitespace
  while (start < len && /\s/.test(text[start]!)) start++;

  let i = start;
  while (i < len) {
    // Paragraph break (\n\n) is always a clean boundary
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

    // Sentence ending punctuation followed by whitespace (avoiding section
    // numbers like "1.1" or common abbreviations like "Inc.", "Corp.", "LLC.")
    const ch = text[i]!;
    if ((ch === "." || ch === "?" || ch === "!") && i + 1 < len) {
      let j = i + 1;
      // Include closing quotes/parens right after punctuation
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
 * Chunks a contract's pages into sentence-aware page-level chunks targeting
 * ~400 tokens (~1,600 chars) with ~60 tokens (~240 chars) of sentence overlap.
 * Chunks never cross page boundaries so every chunk has one exact pageNumber.
 */
export function chunkDocumentPages(
  documentId: number,
  pages: PageRecordInput[],
  config: ChunkerConfig = getChunkerConfig(),
): GeneratedChunk[] {
  const targetChars = config.targetTokens * 4;
  const overlapChars = config.overlapTokens * 4;

  const chunks: GeneratedChunk[] = [];
  let globalChunkIndex = 0;

  for (const page of pages) {
    const raw = page.content;
    if (!raw || raw.trim().length === 0) continue;

    const spans = findSentenceSpans(raw);
    if (spans.length === 0) continue;

    let idx = 0;
    while (idx < spans.length) {
      const chunkStartIdx = idx;
      const chunkStartOffset = spans[chunkStartIdx]!.start;
      let chunkEndIdx = chunkStartIdx;

      while (chunkEndIdx + 1 < spans.length) {
        const nextEndOffset = spans[chunkEndIdx + 1]!.end;
        if (nextEndOffset - chunkStartOffset > targetChars) {
          break;
        }
        chunkEndIdx++;
      }

      const chunkEndOffset = spans[chunkEndIdx]!.end;
      const content = raw.slice(chunkStartOffset, chunkEndOffset).trim();

      if (content.length > 0) {
        chunks.push({
          documentId,
          pageId: page.id,
          pageNumber: page.pageNumber,
          chunkIndex: globalChunkIndex,
          chunkKey: `doc-${documentId}-p${page.pageNumber}-c${globalChunkIndex}`,
          content,
          charCount: content.length,
          estimatedTokens: estimateTokenCount(content),
        });
        globalChunkIndex++;
      }

      // If we reached the last sentence on the page, stop
      if (chunkEndIdx >= spans.length - 1) {
        break;
      }

      // Compute next starting sentence by stepping back up to overlapChars
      // from the end of the current chunk, always advancing by at least 1 span.
      let nextIdx = chunkEndIdx + 1;
      if (overlapChars > 0) {
        let overlapStart = chunkEndIdx;
        while (
          overlapStart > chunkStartIdx + 1 &&
          chunkEndOffset - spans[overlapStart - 1]!.start <= overlapChars
        ) {
          overlapStart--;
        }
        if (overlapStart > chunkStartIdx) {
          nextIdx = overlapStart;
        }
      }

      idx = nextIdx;
    }
  }

  return chunks;
}
