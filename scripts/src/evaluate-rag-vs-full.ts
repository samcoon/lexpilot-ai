import fs from "node:fs";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { db, documentChunksTable } from "@workspace/db";

const API_BASE = "http://localhost:80/api";
const ROOT_DIR = path.resolve(process.cwd(), "..");

interface EvalCase {
  id: string;
  category: "semantic_paraphrase" | "cross_page" | "unanswerable";
  documentId: number;
  contractLabel: string;
  question: string;
  expectedPages: number[];
  expectedSummary: string;
  expectAnswerFound: boolean;
}

const EVAL_CASES: EvalCase[] = [
  {
    id: "E1",
    category: "semantic_paraphrase",
    documentId: 6,
    contractLabel: "NDA",
    question:
      "After this contract ends, how many years do we have to keep shared secrets private, and what if something is a trade secret?",
    expectedPages: [2],
    expectedSummary:
      "3 years from date of disclosure; trade secrets continue for so long as they remain a trade secret under applicable law (Page 2).",
    expectAnswerFound: true,
  },
  {
    id: "E2",
    category: "semantic_paraphrase",
    documentId: 7,
    contractLabel: "MSA",
    question:
      "Can the customer walk away from an ongoing project without claiming a breach, and how much advance warning do they need to give?",
    expectedPages: [4],
    expectedSummary:
      "Yes — Client may terminate an active SOW for convenience upon 45 calendar days' prior written notice, paying for services performed and non-cancellable expenses (Page 4).",
    expectAnswerFound: true,
  },
  {
    id: "E3",
    category: "cross_page",
    documentId: 6,
    contractLabel: "NDA",
    question:
      "When did this agreement take effect, who signed it for each company, and which state's courts handle disputes?",
    expectedPages: [1, 3],
    expectedSummary:
      "Effective March 15, 2026 (Page 1); signed by Elena Vance (Meridian) and Marcus Chen (Northstar) (Page 3); Delaware law / New Castle County courts (Page 3).",
    expectAnswerFound: true,
  },
  {
    id: "E4",
    category: "cross_page",
    documentId: 7,
    contractLabel: "MSA",
    question:
      "What is the monthly late-payment interest rate, and does the liability cap apply to a party's payment obligations?",
    expectedPages: [1, 3],
    expectedSummary:
      "Lesser of 1.25% per month or legal max (Page 1); payment obligations are explicitly excluded from the 12-month liability cap (Page 3).",
    expectAnswerFound: true,
  },
  {
    id: "E5",
    category: "unanswerable",
    documentId: 6,
    contractLabel: "NDA",
    question:
      "What are the fees, invoicing schedule, and indemnification obligations in this agreement?",
    expectedPages: [],
    expectedSummary:
      "Not present in NDA (answerFound: false; RAG should acknowledge insufficient retrieved evidence without claiming non-existence across the full document).",
    expectAnswerFound: false,
  },
  {
    id: "E6",
    category: "unanswerable",
    documentId: 7,
    contractLabel: "MSA",
    question:
      "What is the employee non-solicitation or non-compete restriction period?",
    expectedPages: [],
    expectedSummary:
      "Not present in MSA (answerFound: false; RAG should acknowledge insufficient retrieved evidence).",
    expectAnswerFound: false,
  },
];

interface UploadedDocResponse {
  id: number;
  pageCount: number;
}

interface AskResponse {
  answer: string;
  answerFound: boolean;
  citations: Array<{ quote: string; pageNumber: number | null; verified: boolean }>;
  diagnostics: {
    inputTokens: number | null;
    outputTokens: number | null;
    estimatedContextTokens: number;
    latencyMs: number;
    verifiedCitationCount: number;
    retrieval?: {
      retrievalLatencyMs: number;
      retrievedChunks: Array<{ chunkKey: string; pageNumber: number }>;
    } | null;
  };
}

async function ask(
  documentId: number,
  question: string,
  mode: "full_document" | "rag",
): Promise<AskResponse> {
  const res = await fetch(`${API_BASE}/documents/${documentId}/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question, mode, topK: 5 }),
  });
  const json = (await res.json()) as AskResponse;
  if (!res.ok) {
    throw new Error(`Ask failed (HTTP ${res.status}): ${JSON.stringify(json)}`);
  }
  return json;
}

async function countChunks(documentId: number): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(documentChunksTable)
    .where(eq(documentChunksTable.documentId, documentId));
  return Number(row?.count ?? 0);
}

async function main() {
  console.log("=== 1. AUTOMATIC INDEXING & CASCADING DELETION TEST ===");
  const ndaBytes = fs.readFileSync(
    path.join(ROOT_DIR, "sample-contracts/fictional-mutual-nda.pdf"),
  );
  const form = new FormData();
  form.append("file", new Blob([ndaBytes], { type: "application/pdf" }), "auto-index-test.pdf");
  form.append("title", "Temp Auto-Index Test");
  const upRes = await fetch(`${API_BASE}/documents/upload`, {
    method: "POST",
    body: form,
  });
  const upDoc = (await upRes.json()) as UploadedDocResponse;
  const autoIndexedCount = await countChunks(upDoc.id);
  console.log(
    `Uploaded temp doc id=${upDoc.id} (HTTP ${upRes.status}) -> auto-indexed chunks: ${autoIndexedCount}`,
  );
  const delRes = await fetch(`${API_BASE}/documents/${upDoc.id}`, {
    method: "DELETE",
  });
  const afterDeleteCount = await countChunks(upDoc.id);
  console.log(
    `Deleted temp doc id=${upDoc.id} (HTTP ${delRes.status}) -> remaining chunks after cascade: ${afterDeleteCount}`,
  );

  console.log("\n=== 2. BACKFILL & DOCUMENT ISOLATION CHECK ===");
  // Trigger lazy indexing on NDA (6) and MSA (7) if not yet indexed via a clean run,
  // and verify chunk counts in DB after evaluation.
  // Clear messages on 6 & 7 so evaluation runs with clean isolated history
  await fetch(`${API_BASE}/documents/6/messages`, { method: "DELETE" });
  await fetch(`${API_BASE}/documents/7/messages`, { method: "DELETE" });

  console.log("\n=== 3. FULL DOCUMENT vs. RAG (TOP-K=5) EVALUATION ===");
  const summaryRows: Array<Record<string, unknown>> = [];

  for (const tc of EVAL_CASES) {
    // Clear history before each pair so both modes see identical clean turn state
    await fetch(`${API_BASE}/documents/${tc.documentId}/messages`, {
      method: "DELETE",
    });
    const fullRes = await ask(tc.documentId, tc.question, "full_document");

    await fetch(`${API_BASE}/documents/${tc.documentId}/messages`, {
      method: "DELETE",
    });
    const ragRes = await ask(tc.documentId, tc.question, "rag");

    const retrievedChunks = ragRes.diagnostics?.retrieval?.retrievedChunks ?? [];
    const retrievedPages = Array.from(
      new Set(retrievedChunks.map((c: { pageNumber: number }) => c.pageNumber)),
    ).sort((a, b) => Number(a) - Number(b));

    // Check document isolation: every retrieved chunkKey must start with `doc-${tc.documentId}-`
    const allIsolated = retrievedChunks.every((c: { chunkKey: string }) =>
      c.chunkKey.startsWith(`doc-${tc.documentId}-`),
    );

    const recalledExpectedPages = tc.expectedPages.filter((p) =>
      retrievedPages.includes(p),
    );
    const recallStr =
      tc.expectedPages.length === 0
        ? "n/a"
        : `${recalledExpectedPages.length}/${tc.expectedPages.length} (pages ${retrievedPages.join(",")})`;

    console.log(`\n--- ${tc.id} [${tc.category}] (${tc.contractLabel}) ---`);
    console.log("Question:", tc.question);
    console.log("Expected:", tc.expectedSummary);
    console.log(
      `FULL DOC: answerFound=${fullRes.answerFound} | citations=${fullRes.diagnostics.verifiedCitationCount}/${fullRes.citations.length} verified | tokens=${fullRes.diagnostics.inputTokens} in / ${fullRes.diagnostics.outputTokens} out | ctxEst=${fullRes.diagnostics.estimatedContextTokens} | latency=${fullRes.diagnostics.latencyMs}ms`,
    );
    console.log("  Full Answer:", fullRes.answer);
    console.log(
      `RAG TOP5: answerFound=${ragRes.answerFound} | citations=${ragRes.diagnostics.verifiedCitationCount}/${ragRes.citations.length} verified | recall=${recallStr} | isolated=${allIsolated} | tokens=${ragRes.diagnostics.inputTokens} in / ${ragRes.diagnostics.outputTokens} out | ctxEst=${ragRes.diagnostics.estimatedContextTokens} | retrieval=${ragRes.diagnostics.retrieval?.retrievalLatencyMs ?? 0}ms + llm=${ragRes.diagnostics.latencyMs}ms`,
    );
    console.log("  RAG Answer:", ragRes.answer);

    summaryRows.push({
      id: tc.id,
      category: tc.category,
      doc: tc.contractLabel,
      fullFound: fullRes.answerFound,
      ragFound: ragRes.answerFound,
      ragRecall: recallStr,
      isolated: allIsolated,
      fullInTok: fullRes.diagnostics.inputTokens,
      ragInTok: ragRes.diagnostics.inputTokens,
      fullCtxTok: fullRes.diagnostics.estimatedContextTokens,
      ragCtxTok: ragRes.diagnostics.estimatedContextTokens,
      fullMs: fullRes.diagnostics.latencyMs,
      ragMs:
        ragRes.diagnostics.latencyMs +
        (ragRes.diagnostics.retrieval?.retrievalLatencyMs ?? 0),
      fullCit: `${fullRes.diagnostics.verifiedCitationCount}/${fullRes.citations.length}`,
      ragCit: `${ragRes.diagnostics.verifiedCitationCount}/${ragRes.citations.length}`,
    });
  }

  console.log("\n=== 4. STORED CHUNK COUNTS AFTER BACKFILL ===");
  console.log("NDA (doc 6) chunks:", await countChunks(6));
  console.log("MSA (doc 7) chunks:", await countChunks(7));

  console.log("\n=== 5. COMPARISON SUMMARY JSON ===");
  console.log(JSON.stringify(summaryRows, null, 2));

  // Leave one clean Full Doc + one clean RAG example on NDA & MSA so the user can inspect both in the UI immediately
  await fetch(`${API_BASE}/documents/6/messages`, { method: "DELETE" });
  await fetch(`${API_BASE}/documents/7/messages`, { method: "DELETE" });
  await ask(6, EVAL_CASES[0]!.question, "rag");
  await ask(7, EVAL_CASES[1]!.question, "rag");

  process.exit(0);
}

main().catch((err) => {
  console.error("Evaluation failed:", err);
  process.exit(1);
});
