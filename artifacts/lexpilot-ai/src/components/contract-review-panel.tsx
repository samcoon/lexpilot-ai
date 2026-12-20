import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListReviewPlaybooks,
  useListDocumentReviews,
  getListDocumentReviewsQueryKey,
  useRunDocumentReview,
  useDeleteDocumentReview,
} from "@workspace/api-client-react";
import type {
  ContractReviewFindingItem,
  ContractReviewItem,
  RunContractReviewInputMode,
} from "@workspace/api-client-react";
import {
  ClipboardCheck,
  Play,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  BookMarked,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Trash2,
  ShieldAlert,
  HelpCircle,
  Layers,
  Clock,
  FileWarning,
  BookOpenCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { formatNum } from "@/lib/format";

interface ContractReviewPanelProps {
  documentId: number;
  documentTitle: string;
  onSelectCitation: (pageNumber: number, quote: string) => void;
}

const WORKFLOW_STEPS = [
  { key: "load_document_and_select_strategy", label: "Load Contract & Select Strategy" },
  { key: "identify_review_criteria", label: "Identify 7 Playbook Criteria" },
  { key: "gather_source_evidence", label: "Gather Source Evidence" },
  { key: "analyze_provisions", label: "Analyze Provisions Against Playbook" },
  { key: "verify_citations", label: "Verify Citations Verbatim" },
  { key: "compile_and_save_report", label: "Compile & Save Structured Report" },
] as const;

const PRIORITY_STYLES: Record<string, { label: string; badge: string }> = {
  high: {
    label: "High Priority",
    badge: "bg-destructive/15 text-destructive border border-destructive/30",
  },
  medium: {
    label: "Medium Priority",
    badge: "bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30",
  },
  low: {
    label: "Low Priority",
    badge: "bg-secondary text-foreground border border-border",
  },
  aligned: {
    label: "Aligned",
    badge: "bg-primary/10 text-primary border border-primary/25",
  },
  insufficient_evidence: {
    label: "Insufficient Evidence",
    badge: "bg-muted text-muted-foreground border border-border",
  },
};

const COMPARISON_LABELS: Record<string, string> = {
  aligned: "Aligned with Policy",
  partial_deviation: "Partial Deviation",
  material_deviation: "Material Deviation",
  ambiguous: "Ambiguous Clause",
  conflicting_terms: "Conflicting Terms Across Pages",
  missing_provision: "Missing Provision",
  insufficient_evidence: "Insufficient Retrieved Evidence",
};

function FindingCard({
  finding,
  onSelectCitation,
}: {
  finding: ContractReviewFindingItem;
  onSelectCitation: (pageNumber: number, quote: string) => void;
}) {
  const priorityStyle =
    PRIORITY_STYLES[finding.reviewPriority] ?? PRIORITY_STYLES.low;
  const comparisonLabel =
    COMPARISON_LABELS[finding.playbookComparison] ?? finding.playbookComparison;

  return (
    <div
      data-testid={`card-finding-${finding.category}`}
      className="rounded-sm border border-card-border bg-card p-3 shadow-xs space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {finding.reviewPriority === "high" ? (
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-destructive" />
          ) : finding.reviewPriority === "insufficient_evidence" ? (
            <HelpCircle className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          ) : finding.reviewPriority === "aligned" ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-primary" />
          ) : (
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
          )}
          <h4 className="font-sans text-sm font-semibold text-foreground">
            {finding.categoryLabel}
          </h4>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-sm bg-secondary px-1.5 py-0.5 font-mono text-[9.5px] text-muted-foreground">
            {comparisonLabel}
          </span>
          <span
            className={cn(
              "rounded-sm px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-wider",
              priorityStyle.badge,
            )}
          >
            {priorityStyle.label}
          </span>
        </div>
      </div>

      <div className="space-y-1.5 text-xs leading-relaxed">
        <div>
          <p className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">
            Observed Contract Terms
          </p>
          <p className="mt-0.5 text-foreground">{finding.observedTerms}</p>
        </div>

        <div>
          <p className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">
            Playbook Comparison
          </p>
          <p className="mt-0.5 text-muted-foreground">{finding.explanation}</p>
        </div>
      </div>

      {finding.hasUnsupportedFinding && (
        <div className="flex items-start gap-2 rounded-sm border border-destructive/40 bg-destructive/5 p-2 text-[11px] text-destructive">
          <FileWarning className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            Warning: No verified verbatim excerpt backed this finding in the stored pages.
          </span>
        </div>
      )}

      {finding.citations.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <p className="font-mono text-[9px] uppercase tracking-[0.15em] text-muted-foreground">
            Supporting Citations ({finding.verifiedCitationCount}/{finding.citations.length} verified)
          </p>
          {finding.citations.map((cit, idx) => {
            const canJump =
              typeof cit.pageNumber === "number" && cit.pageNumber > 0;
            return (
              <button
                key={`${finding.criterionId}-cit-${idx}`}
                type="button"
                disabled={!canJump}
                onClick={() => {
                  if (canJump && cit.pageNumber !== null) {
                    onSelectCitation(cit.pageNumber, cit.quote);
                  }
                }}
                className={cn(
                  "group w-full rounded-sm border px-2.5 py-1.5 text-left transition-colors",
                  cit.verified
                    ? "border-border bg-background/75 hover:border-primary/50 hover:bg-background"
                    : "border-destructive/40 bg-destructive/5",
                  !canJump && "cursor-default",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-accent">
                      <BookMarked className="h-3 w-3" />
                      {canJump ? `Page ${cit.pageNumber}` : "No page"}
                    </span>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-sm px-1.5 py-px font-mono text-[9px] uppercase tracking-wider",
                        cit.verified
                          ? "bg-primary/10 text-primary"
                          : "bg-destructive/15 text-destructive",
                      )}
                    >
                      {cit.verified ? (
                        <>
                          <CheckCircle2 className="h-2.5 w-2.5" /> Verified
                        </>
                      ) : (
                        <>
                          <XCircle className="h-2.5 w-2.5" /> Unverified
                        </>
                      )}
                    </span>
                  </div>
                  {canJump && (
                    <span className="inline-flex items-center gap-0.5 font-mono text-[9.5px] text-muted-foreground group-hover:text-primary">
                      View <ArrowUpRight className="h-3 w-3" />
                    </span>
                  )}
                </div>
                <p className="mt-1 font-display text-[12.5px] italic leading-snug text-foreground/90">
                  “{cit.quote}”
                </p>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function WorkflowDiagnosticsDrawer({ review }: { review: ContractReviewItem }) {
  const [open, setOpen] = useState(false);
  const d = review.workflowDiagnostics;
  if (!d) return null;

  return (
    <div className="rounded-sm border border-border bg-background/80 p-2.5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        data-testid={`button-workflow-diagnostics-${review.id}`}
        className="flex w-full items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground hover:text-foreground"
      >
        <span className="inline-flex items-center gap-1.5">
          {open ? (
            <ChevronDown className="h-3 w-3" />
          ) : (
            <ChevronRight className="h-3 w-3" />
          )}
          <Layers className="h-3 w-3 text-accent" />
          Workflow Diagnostics · {d.totalModelCalls} call(s) ·{" "}
          {(d.totalLatencyMs / 1000).toFixed(2)}s
        </span>
        <span className="text-foreground">
          {d.strategyUsed === "rag" ? "Targeted RAG" : "Full Document"}
        </span>
      </button>

      {open && (
        <div className="mt-2.5 space-y-2.5 border-t border-border pt-2.5 font-mono text-[10.5px] text-muted-foreground">
          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
            <span>Model</span>
            <span className="text-right text-foreground">{d.modelUsed}</span>
            <span>Strategy</span>
            <span className="text-right text-foreground">
              {d.strategyUsed === "rag" ? "Targeted RAG" : "Full Document"}
            </span>
            <span>Model calls (cap)</span>
            <span className="text-right text-foreground">
              {d.totalModelCalls} / {d.maxModelCallsAllowed}
            </span>
            <span>Retries (cap)</span>
            <span className="text-right text-foreground">
              {d.totalRetries} / {d.maxRetriesAllowed}
            </span>
            <span>Input / Output tokens</span>
            <span className="text-right text-foreground">
              {d.totalInputTokens !== null ? formatNum(d.totalInputTokens) : "n/a"} /{" "}
              {d.totalOutputTokens !== null ? formatNum(d.totalOutputTokens) : "n/a"}
            </span>
            <span>Total latency</span>
            <span className="text-right text-foreground">
              {formatNum(d.totalLatencyMs)} ms
            </span>
            <span>Estimated cost</span>
            <span className="text-right text-foreground">
              {d.estimatedCostUsd !== null
                ? `$${d.estimatedCostUsd.toFixed(6)}`
                : "Not exposed"}
            </span>
          </div>

          <p className="text-[10px] leading-snug text-muted-foreground/90">
            {d.strategyReason}
          </p>
          <p className="text-[10px] leading-snug text-muted-foreground/90">
            {d.costNote}
          </p>

          <div className="space-y-1.5 border-t border-border pt-2">
            <p className="text-[9.5px] uppercase tracking-[0.14em] text-foreground">
              Step-by-Step Execution Trace ({d.steps.length} steps)
            </p>
            {d.steps.map((step, idx) => (
              <div
                key={`${step.stepName}-${idx}`}
                className="rounded-sm border border-border/80 bg-card/75 p-2"
              >
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-semibold text-foreground">
                    {idx + 1}. {step.label}
                  </span>
                  <span
                    className={cn(
                      "uppercase",
                      step.status === "completed"
                        ? "text-primary"
                        : step.status === "failed"
                          ? "text-destructive"
                          : "text-muted-foreground",
                    )}
                  >
                    {step.status} · {step.durationMs} ms
                  </span>
                </div>
                <p className="mt-1 font-sans text-[11px] leading-snug text-muted-foreground">
                  {step.summary}
                </p>
                {step.error && (
                  <p className="mt-1 text-[10px] text-destructive">
                    Error: {step.error}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function ContractReviewPanel({
  documentId,
  documentTitle,
  onSelectCitation,
}: ContractReviewPanelProps) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<RunContractReviewInputMode>("auto");
  const [selectedReviewId, setSelectedReviewId] = useState<number | null>(null);
  const [playbookOpen, setPlaybookOpen] = useState(false);
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: playbooksData } = useListReviewPlaybooks();
  const playbook = playbooksData?.playbooks?.[0] ?? null;

  const {
    data: reviewsData,
    isLoading,
    isError,
    refetch,
  } = useListDocumentReviews(documentId, {
    query: {
      enabled: !!documentId,
      queryKey: getListDocumentReviewsQueryKey(documentId),
    },
  });

  const runReviewMutation = useRunDocumentReview();
  const deleteReviewMutation = useDeleteDocumentReview();

  const reviews = reviewsData?.reviews ?? [];
  const activeReview =
    reviews.find((r) => r.id === selectedReviewId) ?? reviews[0] ?? null;

  // Reset selected review when switching contracts
  useEffect(() => {
    setSelectedReviewId(null);
    setErrorMsg(null);
  }, [documentId]);

  // Animate visual step progress while the multi-step workflow executes
  useEffect(() => {
    if (!runReviewMutation.isPending) {
      setActiveStepIdx(0);
      return;
    }
    setActiveStepIdx(0);
    const id = window.setInterval(() => {
      setActiveStepIdx((prev) =>
        prev < WORKFLOW_STEPS.length - 1 ? prev + 1 : prev,
      );
    }, 1800);
    return () => window.clearInterval(id);
  }, [runReviewMutation.isPending]);

  function handleRunReview() {
    if (runReviewMutation.isPending) return;
    setErrorMsg(null);
    runReviewMutation.mutate(
      {
        id: documentId,
        data: {
          playbookId: playbook?.id,
          mode,
        },
      },
      {
        onSuccess: (created) => {
          setSelectedReviewId(created.id);
          qc.invalidateQueries({
            queryKey: getListDocumentReviewsQueryKey(documentId),
          });
        },
        onError: (err) => {
          const msg =
            (err as { data?: { error?: string } })?.data?.error ??
            "Automated review failed. Please check workflow diagnostics.";
          setErrorMsg(msg);
          qc.invalidateQueries({
            queryKey: getListDocumentReviewsQueryKey(documentId),
          });
        },
      },
    );
  }

  function handleDeleteReview(reviewId: number) {
    if (deleteReviewMutation.isPending) return;
    deleteReviewMutation.mutate(
      { id: documentId, reviewId },
      {
        onSuccess: () => {
          if (selectedReviewId === reviewId) {
            setSelectedReviewId(null);
          }
          qc.invalidateQueries({
            queryKey: getListDocumentReviewsQueryKey(documentId),
          });
        },
      },
    );
  }

  const counts = activeReview
    ? {
        high: activeReview.findings.filter((f) => f.reviewPriority === "high").length,
        medium: activeReview.findings.filter((f) => f.reviewPriority === "medium").length,
        low: activeReview.findings.filter((f) => f.reviewPriority === "low").length,
        aligned: activeReview.findings.filter((f) => f.reviewPriority === "aligned").length,
        insufficient: activeReview.findings.filter(
          (f) => f.reviewPriority === "insufficient_evidence",
        ).length,
      }
    : null;

  return (
    <section
      aria-label="Automated Contract Review"
      className="flex h-full min-h-0 w-full flex-col bg-card/60 font-sans"
    >
      {/* Header */}
      <header className="shrink-0 border-b border-border bg-background/85 px-4 py-3 backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">
              Multi-Step Playbook Workflow
            </p>
            <h2 className="mt-0.5 truncate font-sans text-base font-semibold tracking-tight text-foreground">
              Contract Review
            </h2>
          </div>

          <div
            role="group"
            aria-label="Review evidence strategy"
            className="inline-flex rounded-sm border border-border bg-card p-0.5"
          >
            {(
              [
                { value: "auto", label: "Auto" },
                { value: "full_document", label: "Full Doc" },
                { value: "rag", label: "RAG" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                data-testid={`button-review-mode-${opt.value}`}
                onClick={() => setMode(opt.value)}
                disabled={runReviewMutation.isPending}
                className={cn(
                  "rounded-sm px-2 py-1 font-sans text-[11px] font-medium transition-colors",
                  mode === opt.value
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Run Controls & Playbook Inspector */}
      <div className="shrink-0 border-b border-border bg-background/70 px-4 py-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-foreground">
              {playbook?.name ?? "Commercial Contract Baseline (Educational)"}
            </p>
            <p className="font-mono text-[10px] text-muted-foreground">
              {playbook?.criteria.length ?? 7} criteria · explicit initiation · max 2 AI calls / 1 retry
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            data-testid="button-run-contract-review"
            disabled={runReviewMutation.isPending}
            onClick={handleRunReview}
            className="bg-sidebar-primary font-sans text-xs font-semibold text-sidebar-primary-foreground hover:bg-sidebar-primary/90"
          >
            {runReviewMutation.isPending ? (
              <>
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                Running Review…
              </>
            ) : (
              <>
                <Play className="mr-1.5 h-3.5 w-3.5" />
                Run Automated Review
              </>
            )}
          </Button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setPlaybookOpen((v) => !v)}
            data-testid="button-toggle-playbook"
            className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.12em] text-accent hover:text-foreground"
          >
            {playbookOpen ? (
              <ChevronDown className="h-3 w-3" />
            ) : (
              <ChevronRight className="h-3 w-3" />
            )}
            <BookOpenCheck className="h-3 w-3" />
            {playbookOpen ? "Hide Playbook Criteria" : "Inspect Playbook Criteria (7)"}
          </button>
          <span className="font-sans text-[10.5px] text-muted-foreground">
            Read-only analysis · no contract edits
          </span>
        </div>

        {playbookOpen && playbook && (
          <div
            data-testid="panel-playbook-criteria"
            className="max-h-48 overflow-y-auto space-y-1.5 rounded-sm border border-border bg-card p-2.5"
          >
            {playbook.criteria.map((c) => (
              <div
                key={c.id}
                className="border-b border-border/60 pb-1.5 last:border-b-0 last:pb-0"
              >
                <p className="text-xs font-semibold text-foreground">{c.label}</p>
                <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                  <span className="font-medium text-foreground/80">Policy:</span>{" "}
                  {c.preferredPolicy}
                </p>
              </div>
            ))}
          </div>
        )}

        {errorMsg && (
          <div
            data-testid="status-review-error"
            className="flex items-start gap-2 rounded-sm border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Main Scrollable Content */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {/* Live Progress Indicator */}
        {runReviewMutation.isPending && (
          <div
            data-testid="panel-review-progress"
            className="rounded-sm border border-primary/30 bg-card p-3.5 space-y-2.5"
          >
            <div className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-accent" />
              <p className="text-xs font-semibold text-foreground">
                Orchestrating Automated Review for “{documentTitle}”
              </p>
            </div>
            <ol className="space-y-1.5">
              {WORKFLOW_STEPS.map((st, idx) => {
                const isDone = idx < activeStepIdx;
                const isActive = idx === activeStepIdx;
                return (
                  <li
                    key={st.key}
                    className={cn(
                      "flex items-center gap-2 font-mono text-[10.5px]",
                      isDone
                        ? "text-primary"
                        : isActive
                          ? "font-semibold text-foreground"
                          : "text-muted-foreground/60",
                    )}
                  >
                    {isDone ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    ) : isActive ? (
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-accent" />
                    ) : (
                      <Clock className="h-3.5 w-3.5 shrink-0" />
                    )}
                    <span>
                      {idx + 1}. {st.label}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        )}

        {/* Saved Review History Bar */}
        {reviews.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-border bg-background/75 px-2.5 py-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-muted-foreground">
                Saved Reviews ({reviews.length}):
              </span>
              {reviews.map((rev, idx) => (
                <button
                  key={rev.id}
                  type="button"
                  data-testid={`button-select-review-${rev.id}`}
                  onClick={() => setSelectedReviewId(rev.id)}
                  className={cn(
                    "rounded-sm px-2 py-0.5 font-mono text-[10px] transition-colors",
                    activeReview?.id === rev.id
                      ? "bg-primary text-primary-foreground"
                      : "bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  #{reviews.length - idx} · {rev.strategyUsed === "rag" ? "RAG" : "Full"}
                  {rev.status === "failed" ? " (Failed)" : ""}
                </button>
              ))}
            </div>

            {activeReview && (
              <button
                type="button"
                data-testid={`button-delete-review-${activeReview.id}`}
                onClick={() => handleDeleteReview(activeReview.id)}
                disabled={deleteReviewMutation.isPending}
                title="Delete saved review"
                className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Report Body */}
        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-20 w-full bg-muted" />
            <Skeleton className="h-32 w-full bg-muted" />
          </div>
        ) : isError ? (
          <div className="rounded-sm border border-destructive/30 bg-destructive/5 p-4 text-center">
            <AlertTriangle className="mx-auto h-5 w-5 text-destructive" />
            <p className="mt-2 text-sm text-foreground">
              Saved reviews could not be loaded.
            </p>
            <Button
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => refetch()}
            >
              Retry
            </Button>
          </div>
        ) : !activeReview ? (
          <div className="rounded-sm border border-dashed border-border bg-card/50 p-6 text-center space-y-2">
            <ClipboardCheck className="mx-auto h-6 w-6 text-accent" />
            <p className="font-sans text-sm font-semibold text-foreground">
              No automated review saved for “{documentTitle}” yet
            </p>
            <p className="mx-auto max-w-sm text-xs leading-relaxed text-muted-foreground">
              Click <span className="font-semibold text-foreground">Run Automated Review</span> above to initiate a read-only multi-step playbook review. Auto mode uses Full Document review for short contracts and Targeted RAG for longer ones.
            </p>
          </div>
        ) : (
          <div className="space-y-3.5">
            {/* Executive Summary Card */}
            <div
              data-testid="card-review-summary"
              className="rounded-sm border border-card-border bg-card p-3.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-accent">
                  Executive Summary ·{" "}
                  {activeReview.strategyUsed === "rag"
                    ? "Targeted RAG"
                    : "Full Document"}
                </span>
                <span className="font-mono text-[10px] text-muted-foreground">
                  {new Date(activeReview.createdAt).toLocaleString()}
                </span>
              </div>

              {activeReview.status === "failed" ? (
                <div className="flex items-start gap-2 rounded-sm border border-destructive/40 bg-destructive/5 p-2.5 text-xs text-destructive">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    This review run failed:{" "}
                    {activeReview.workflowDiagnostics?.failureReason ??
                      "Unexpected workflow error."}
                  </span>
                </div>
              ) : (
                <p className="text-[13px] leading-relaxed text-card-foreground">
                  {activeReview.executiveSummary}
                </p>
              )}

              {counts && activeReview.status === "completed" && (
                <div className="flex flex-wrap gap-1.5 pt-1 font-mono text-[10px]">
                  <span className="rounded-sm bg-destructive/15 px-2 py-0.5 text-destructive">
                    High: {counts.high}
                  </span>
                  <span className="rounded-sm bg-amber-500/15 px-2 py-0.5 text-amber-800 dark:text-amber-300">
                    Medium: {counts.medium}
                  </span>
                  <span className="rounded-sm bg-secondary px-2 py-0.5 text-foreground">
                    Low: {counts.low}
                  </span>
                  <span className="rounded-sm bg-primary/10 px-2 py-0.5 text-primary">
                    Aligned: {counts.aligned}
                  </span>
                  {counts.insufficient > 0 && (
                    <span className="rounded-sm bg-muted px-2 py-0.5 text-muted-foreground">
                      Insufficient Evidence: {counts.insufficient}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Workflow Diagnostics */}
            <WorkflowDiagnosticsDrawer review={activeReview} />

            {/* Findings List */}
            {activeReview.findings.length > 0 && (
              <div className="space-y-2.5">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                  Structured Findings ({activeReview.findings.length})
                </p>
                {activeReview.findings.map((finding) => (
                  <FindingCard
                    key={finding.criterionId}
                    finding={finding}
                    onSelectCitation={onSelectCitation}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
