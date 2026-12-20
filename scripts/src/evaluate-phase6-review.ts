import PDFDocument from "pdfkit";
import { eq } from "drizzle-orm";
import { db, documentChunksTable } from "@workspace/db";

const API_BASE = "http://localhost:80/api";

function buildPdfBuffer(title: string, pages: string[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "LETTER", margin: 54 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    pages.forEach((pageText, idx) => {
      if (idx > 0) doc.addPage();
      doc.font("Helvetica-Bold").fontSize(13).text(title);
      doc.moveDown(0.5);
      doc.font("Helvetica").fontSize(10).text(pageText, { lineGap: 3 });
    });

    doc.end();
  });
}

async function uploadPdf(
  buffer: Buffer,
  filename: string,
  title: string,
): Promise<{ id: number; pageCount: number }> {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(buffer)], { type: "application/pdf" }), filename);
  form.append("title", title);
  const res = await fetch(`${API_BASE}/documents/upload`, {
    method: "POST",
    body: form,
  });
  const json = (await res.json()) as { id: number; pageCount: number; error?: string };
  if (!res.ok) throw new Error(`Upload failed (${res.status}): ${JSON.stringify(json)}`);
  return json;
}

async function deleteDoc(id: number): Promise<void> {
  const res = await fetch(`${API_BASE}/documents/${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`Delete failed (${res.status})`);
}

interface ReviewResponse {
  id: number;
  documentId: number;
  strategyUsed: "full_document" | "rag";
  status: string;
  executiveSummary: string;
  findings: Array<{
    criterionId: string;
    category: string;
    categoryLabel: string;
    playbookComparison: string;
    reviewPriority: string;
    observedTerms: string;
    explanation: string;
    verifiedCitationCount: number;
    unverifiedCitationCount: number;
    citations: Array<{ quote: string; pageNumber: number | null; verified: boolean }>;
  }>;
  workflowDiagnostics: {
    modelUsed: string;
    strategyUsed: string;
    totalModelCalls: number;
    totalRetries: number;
    maxModelCallsAllowed: number;
    maxRetriesAllowed: number;
    totalInputTokens: number | null;
    totalOutputTokens: number | null;
    totalLatencyMs: number;
    steps: Array<{ stepName: string; status: string; durationMs: number; summary: string }>;
  };
}

async function runReview(
  documentId: number,
  mode: "auto" | "full_document" | "rag" = "auto",
): Promise<ReviewResponse> {
  const res = await fetch(`${API_BASE}/documents/${documentId}/reviews`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode }),
  });
  const json = (await res.json()) as ReviewResponse;
  if (!res.ok) throw new Error(`Review failed (${res.status}): ${JSON.stringify(json)}`);
  return json;
}

async function main() {
  console.log("================================================================");
  console.log("PART A: TOKENIZER-AWARE CHUNKING, VERSIONING & END-OF-CHUNK TEST");
  console.log("================================================================");

  // 1. Trigger reindexing of existing fictional contracts (6 & 7) via RAG ask
  //    (they currently have v1-char400-ov60; should auto-reindex to v2-minilm-wp230-ov35!)
  await fetch(`${API_BASE}/documents/6/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      question: "What is the confidentiality survival period?",
      mode: "rag",
    }),
  });
  await fetch(`${API_BASE}/documents/7/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      question: "What is the late payment interest rate?",
      mode: "rag",
    }),
  });

  const ndaChunks = await db
    .select()
    .from(documentChunksTable)
    .where(eq(documentChunksTable.documentId, 6));
  const msaChunks = await db
    .select()
    .from(documentChunksTable)
    .where(eq(documentChunksTable.documentId, 7));

  const maxNdaTok = Math.max(...ndaChunks.map((c) => c.estimatedTokens));
  const maxMsaTok = Math.max(...msaChunks.map((c) => c.estimatedTokens));
  console.log(
    `NDA (doc 6): ${ndaChunks.length} chunks | version=${ndaChunks[0]?.chunkConfigVersion} | max WordPiece tokens=${maxNdaTok} (<=250: ${maxNdaTok <= 250})`,
  );
  console.log(
    `MSA (doc 7): ${msaChunks.length} chunks | version=${msaChunks[0]?.chunkConfigVersion} | max WordPiece tokens=${maxMsaTok} (<=250: ${maxMsaTok <= 250})`,
  );

  // 2. End-of-chunk retrieval test: put ~180 tokens of standard boilerplate first,
  //    followed by a critical distinct clause right near the end (~token 185-225),
  //    plus a second section after it, and verify RAG retrieves the end-of-chunk clause!
  const endOfChunkPage = [
    "1. General Administrative Governance. The Parties agree to maintain accurate operational logs, designate primary project coordinators, hold quarterly status meetings, archive routine correspondence in standard electronic repositories, follow mutually agreed scheduling procedures for non-material administrative updates, and exchange routine compliance certificates on an annual calendar basis. All standard operational notices shall be delivered electronically during normal business hours to the designated administrative contacts listed on the cover sheet. Neither Party shall unreasonably delay routine administrative approvals that do not alter pricing, scope, risk allocation, or legal obligations under this Agreement.",
    "2. Special Data Residency and Escrow Clause. Notwithstanding any general hosting provision, all customer backups must be stored exclusively inside encrypted sovereign data centers located in Zurich, Switzerland, and source code escrow releases require a 14-day independent verification audit by Alpine Escrow Services.",
    "3. Routine Facility Access and Parking. Visiting personnel shall comply with posted building security badge procedures, visitor sign-in logs, standard reception escort rules, and designated guest parking zones whenever attending in-person quarterly business reviews at either Party's corporate headquarters.",
  ].join("\n\n");

  const eocBuf = await buildPdfBuffer(
    "FICTIONAL END-OF-CHUNK RETRIEVAL TEST AGREEMENT",
    [endOfChunkPage],
  );
  const eocDoc = await uploadPdf(
    eocBuf,
    "temp-end-of-chunk-test.pdf",
    "Temp End-of-Chunk Retrieval Test",
  );
  const eocChunks = await db
    .select()
    .from(documentChunksTable)
    .where(eq(documentChunksTable.documentId, eocDoc.id));
  console.log(
    `End-of-chunk test doc id=${eocDoc.id}: ${eocChunks.length} chunks, token counts=[${eocChunks.map((c) => c.estimatedTokens).join(", ")}]`,
  );

  const eocAskRes = await fetch(`${API_BASE}/documents/${eocDoc.id}/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      question:
        "Where must customer backups be stored, and who conducts the source code escrow audit?",
      mode: "rag",
      topK: 2,
    }),
  });
  const eocAsk = (await eocAskRes.json()) as {
    answerFound: boolean;
    answer: string;
    citations: Array<{ verified: boolean }>;
    diagnostics: {
      retrieval: {
        retrievedChunks: Array<{ chunkKey: string; similarityScore: number; excerpt: string }>;
      };
    };
  };
  const topRetrievedContainsZurich =
    eocAsk.diagnostics.retrieval.retrievedChunks[0]?.excerpt.includes("Zurich, Switzerland") ?? false;
  console.log(
    `End-of-chunk RAG result: answerFound=${eocAsk.answerFound} | topChunkHasZurich=${topRetrievedContainsZurich} | verifiedCitations=${eocAsk.citations.filter((c) => c.verified).length}/${eocAsk.citations.length}`,
  );
  console.log(`  Answer: ${eocAsk.answer}`);
  await deleteDoc(eocDoc.id);
  console.log(`Cleaned up temp doc id=${eocDoc.id}.`);

  console.log("\n================================================================");
  console.log("PART B: AUTOMATED CONTRACT REVIEW ON FICTIONAL NDA (id=6)");
  console.log("================================================================");
  const ndaReview = await runReview(6, "auto");
  console.log(
    `NDA Review id=${ndaReview.id} | strategy=${ndaReview.strategyUsed} | calls=${ndaReview.workflowDiagnostics.totalModelCalls}/${ndaReview.workflowDiagnostics.maxModelCallsAllowed} | tokens=${ndaReview.workflowDiagnostics.totalInputTokens}in/${ndaReview.workflowDiagnostics.totalOutputTokens}out | latency=${ndaReview.workflowDiagnostics.totalLatencyMs}ms`,
  );
  console.log(`Summary: ${ndaReview.executiveSummary}`);
  for (const f of ndaReview.findings) {
    console.log(
      `  - ${f.categoryLabel}: comparison=${f.playbookComparison} | priority=${f.reviewPriority} | citations=${f.verifiedCitationCount}/${f.citations.length} verified`,
    );
  }

  console.log("\n================================================================");
  console.log("PART C: AUTOMATED CONTRACT REVIEW ON FICTIONAL MSA (id=7) — AUTO & RAG");
  console.log("================================================================");
  const msaReview = await runReview(7, "auto");
  console.log(
    `MSA Full Review id=${msaReview.id} | strategy=${msaReview.strategyUsed} | calls=${msaReview.workflowDiagnostics.totalModelCalls}/${msaReview.workflowDiagnostics.maxModelCallsAllowed} | tokens=${msaReview.workflowDiagnostics.totalInputTokens}in/${msaReview.workflowDiagnostics.totalOutputTokens}out | latency=${msaReview.workflowDiagnostics.totalLatencyMs}ms`,
  );
  console.log(`Summary: ${msaReview.executiveSummary}`);
  for (const f of msaReview.findings) {
    console.log(
      `  - ${f.categoryLabel}: comparison=${f.playbookComparison} | priority=${f.reviewPriority} | citations=${f.verifiedCitationCount}/${f.citations.length} verified`,
    );
  }

  const msaRagReview = await runReview(7, "rag");
  const ragUsedMissingProvision = msaRagReview.findings.some(
    (f) => f.playbookComparison === "missing_provision",
  );
  console.log(
    `MSA RAG Review id=${msaRagReview.id} | strategy=${msaRagReview.strategyUsed} | usedForbiddenMissingProvision=${ragUsedMissingProvision} | latency=${msaRagReview.workflowDiagnostics.totalLatencyMs}ms`,
  );

  console.log("\n================================================================");
  console.log("PART D: EDGE-CASE CONTRACT (AMBIGUOUS + MISSING + CONFLICTING PAGES)");
  console.log("================================================================");
  const edgePdf = await buildPdfBuffer(
    "FICTIONAL EDGE-CASE COMMERCIAL SERVICES AGREEMENT",
    [
      [
        "1. Parties and Term. This fictional Agreement between Beacon Logistics Corp. ('Client') and Cobalt Software Labs LLC ('Provider') begins on June 1, 2026 for an initial term of one (1) year. Upon expiration, this Agreement automatically renews for successive one-year periods unless a Party gives notice at some reasonable time prior to renewal.",
        "2. Payment Terms. Provider shall invoice Client monthly in arrears. All undisputed invoices shall be paid by Client within thirty (30) calendar days of the invoice date (Net 30). Late undisputed balances accrue interest at 1.0% per month.",
      ].join("\n\n"),
      [
        "3. Delivery, Ambiguous Acceptance, and Intellectual Property. Provider shall use commercially reasonable efforts to deliver custom analytics scripts within a reasonable timeframe, with final acceptance standards and ownership of any joint improvements to be mutually agreed in good faith at a later date. Each Party retains its pre-existing background intellectual property.",
        "4. Confidentiality. Each Party shall protect the other Party's Confidential Information for three (3) years from disclosure, with standard exclusions for public domain, prior possession, and independent development.",
      ].join("\n\n"),
      [
        "5. Limitation of Liability. Neither Party shall be liable for indirect or consequential damages. Each Party's aggregate liability shall not exceed total fees paid during the preceding twelve (12) months.",
        "6. Termination and Special Billing Addendum. Either Party may terminate for material breach upon thirty (30) calendar days written notice and cure period. Notwithstanding Section 2 or anything else to the contrary in this Agreement, all invoices issued by Provider shall be due and payable within sixty (60) calendar days of receipt (Net 60), and overdue amounts shall incur a late fee of 3.5% per month.",
      ].join("\n\n"),
    ],
  );

  const edgeDoc = await uploadPdf(
    edgePdf,
    "temp-edge-case-review.pdf",
    "Temp Edge-Case Services Agreement",
  );
  const edgeReview = await runReview(edgeDoc.id, "full_document");
  console.log(
    `Edge-Case Review id=${edgeReview.id} | calls=${edgeReview.workflowDiagnostics.totalModelCalls} | latency=${edgeReview.workflowDiagnostics.totalLatencyMs}ms`,
  );
  console.log(`Summary: ${edgeReview.executiveSummary}`);
  for (const f of edgeReview.findings) {
    const pages = Array.from(
      new Set(f.citations.map((c) => c.pageNumber).filter(Boolean)),
    ).join(",");
    console.log(
      `  - ${f.categoryLabel}: comparison=${f.playbookComparison} | priority=${f.reviewPriority} | pages=[${pages}] | citations=${f.verifiedCitationCount}/${f.citations.length} verified`,
    );
  }
  await deleteDoc(edgeDoc.id);
  console.log(`Cleaned up temp edge-case doc id=${edgeDoc.id}.`);

  process.exit(0);
}

main().catch((err) => {
  console.error("Phase 6 evaluation failed:", err);
  process.exit(1);
});
