import type { CitationRecord } from "@workspace/db";
import type { PageTextInput } from "./qa-prompts";

export interface RawModelCitation {
  quote: string;
  pageNumber: number | null;
}

export interface CitationVerificationSummary {
  citations: CitationRecord[];
  verifiedCitationCount: number;
  unverifiedCitationCount: number;
  hasUnsupportedAnswer: boolean;
}

const MIN_VERIFIABLE_QUOTE_CHARS = 4;

/**
 * Collapses runs of whitespace (including PDF line-wrap newlines) into single
 * spaces so exact wording matches reliably even across line breaks, while still
 * requiring every word and punctuation mark to match verbatim.
 */
function normalizeWhitespace(input: string): string {
  return input.replace(/\s+/g, " ").trim();
}

/**
 * Independently verifies every citation returned by the AI against the stored
 * page text in PostgreSQL.
 *
 * Important: `verified: true` confirms ONLY that the quoted wording exists
 * verbatim on the cited page — it is NOT a guarantee of legal accuracy.
 */
export function verifyCitations(
  rawCitations: RawModelCitation[],
  pages: PageTextInput[],
  answerFound: boolean,
): CitationVerificationSummary {
  const normalizedPages = new Map<number, string>();
  for (const page of pages) {
    normalizedPages.set(page.pageNumber, normalizeWhitespace(page.content));
  }

  const verifiedList: CitationRecord[] = rawCitations.map((item) => {
    const rawQuote = (item.quote ?? "").trim();
    const citedPage =
      typeof item.pageNumber === "number" && Number.isInteger(item.pageNumber)
        ? item.pageNumber
        : null;

    const normalizedQuote = normalizeWhitespace(rawQuote);

    if (normalizedQuote.length < MIN_VERIFIABLE_QUOTE_CHARS) {
      return {
        quote: rawQuote,
        pageNumber: citedPage,
        verified: false,
        verificationNote: "Quoted excerpt is too short to verify reliably.",
      };
    }

    // Check exact verbatim match on the cited page first
    if (citedPage !== null) {
      const pageText = normalizedPages.get(citedPage);
      if (pageText && pageText.includes(normalizedQuote)) {
        return {
          quote: rawQuote,
          pageNumber: citedPage,
          verified: true,
          verificationNote: `Verbatim text match confirmed on Page ${citedPage} (confirms quote presence only; not legal advice).`,
        };
      }
    }

    // Check whether the quote exists on a different page than cited
    let foundOnPage: number | null = null;
    for (const [pageNumber, pageText] of normalizedPages.entries()) {
      if (pageText.includes(normalizedQuote)) {
        foundOnPage = pageNumber;
        break;
      }
    }

    if (foundOnPage !== null && citedPage !== null) {
      return {
        quote: rawQuote,
        pageNumber: citedPage,
        verified: false,
        verificationNote: `Quote not found on cited Page ${citedPage}; matching wording appears on Page ${foundOnPage} instead.`,
      };
    }

    if (foundOnPage !== null && citedPage === null) {
      return {
        quote: rawQuote,
        pageNumber: null,
        verified: false,
        verificationNote: `No page number was cited; matching wording appears on Page ${foundOnPage}.`,
      };
    }

    return {
      quote: rawQuote,
      pageNumber: citedPage,
      verified: false,
      verificationNote:
        "Quoted excerpt was not found verbatim in the stored contract text.",
    };
  });

  const verifiedCitationCount = verifiedList.filter((c) => c.verified).length;
  const unverifiedCitationCount = verifiedList.length - verifiedCitationCount;

  // Flag an answer as unsupported if the AI claimed to find an answer in the
  // contract yet produced zero verified supporting citations.
  const hasUnsupportedAnswer = answerFound && verifiedCitationCount === 0;

  return {
    citations: verifiedList,
    verifiedCitationCount,
    unverifiedCitationCount,
    hasUnsupportedAnswer,
  };
}
