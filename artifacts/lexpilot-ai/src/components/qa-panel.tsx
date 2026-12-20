import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListDocumentMessages,
  getListDocumentMessagesQueryKey,
  useAskDocumentQuestion,
  useClearDocumentMessages,
} from "@workspace/api-client-react";
import type {
  QaMessageItem,
  CitationItem,
  QuestionInputMode,
} from "@workspace/api-client-react";
import {
  Send,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  BookMarked,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  FileWarning,
  Info,
  Copy,
  Check,
  ArrowUpRight,
  Layers,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { formatNum } from "@/lib/format";

interface QaPanelProps {
  documentId: number;
  documentTitle: string;
  onSelectCitation: (pageNumber: number, quote: string) => void;
}

const QUESTION_SHORTCUTS = [
  {
    label: "Summarize Agreement",
    prompt:
      "Provide a concise summary of this agreement, including the parties, effective date, business purpose, and primary terms.",
  },
  {
    label: "Identify Potential Risks",
    prompt:
      "Identify potential risks, notable restrictions, penalties, or one-sided terms stated in this agreement.",
  },
  {
    label: "Extract Key Obligations",
    prompt:
      "Extract the key obligations and deadlines for each party under this agreement.",
  },
  {
    label: "Review Termination Provisions",
    prompt:
      "Review the term, renewal, and termination provisions, including all required notice periods.",
  },
  {
    label: "Review Liability Terms",
    prompt:
      "Review the limitation of liability, indirect damages exclusions, liability caps, and indemnification terms in this agreement.",
  },
] as const;

function CitationCard({
  citation,
  onSelect,
}: {
  citation: CitationItem;
  onSelect: (pageNumber: number, quote: string) => void;
}) {
  const canJump =
    typeof citation.pageNumber === "number" && citation.pageNumber > 0;

  return (
    <button
      type="button"
      disabled={!canJump}
      onClick={() => {
        if (canJump && citation.pageNumber !== null) {
          onSelect(citation.pageNumber, citation.quote);
        }
      }}
      data-testid={`button-citation-page-${citation.pageNumber ?? "none"}`}
      className={cn(
        "group w-full rounded-sm border px-2.5 py-1.5 text-left transition-colors",
        citation.verified
          ? "border-border bg-background/75 hover:border-primary/50 hover:bg-background"
          : "border-destructive/40 bg-destructive/5 hover:border-destructive/70",
        !canJump && "cursor-default",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-accent">
            <BookMarked className="h-3 w-3" />
            {canJump ? `Page ${citation.pageNumber}` : "No page"}
          </span>
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-sm px-1.5 py-px font-mono text-[9px] uppercase tracking-wider",
              citation.verified
                ? "bg-primary/10 text-primary"
                : "bg-destructive/15 text-destructive",
            )}
          >
            {citation.verified ? (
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
            View
            <ArrowUpRight className="h-3 w-3" />
          </span>
        )}
      </div>

      <p className="mt-1 font-display text-[13px] italic leading-snug text-foreground/90">
        “{citation.quote}”
      </p>

      {citation.verificationNote && !citation.verified && (
        <p className="mt-1 font-mono text-[10px] leading-snug text-destructive">
          {citation.verificationNote}
        </p>
      )}
    </button>
  );
}

function CopyAnswerButton({
  text,
  messageId,
}: {
  text: string;
  messageId: number;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked */
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      data-testid={`button-copy-answer-${messageId}`}
      aria-label="Copy answer"
      className="inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 font-sans text-[11px] font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
    >
      {copied ? (
        <>
          <Check className="h-3 w-3 text-primary" /> Copied
        </>
      ) : (
        <>
          <Copy className="h-3 w-3" /> Copy
        </>
      )}
    </button>
  );
}

function RetrievalInspectorDrawer({
  message,
  onSelectChunk,
}: {
  message: QaMessageItem;
  onSelectChunk: (pageNumber: number, excerpt: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const retrieval = message.diagnostics?.retrieval;
  if (!retrieval) return null;

  return (
    <div className="mt-2.5 border-t border-dashed border-border pt-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        data-testid={`button-retrieval-inspector-${message.id}`}
        className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.12em] text-accent hover:text-foreground"
      >
        {open ? (
          <ChevronDown className="h-3 w-3" />
        ) : (
          <ChevronRight className="h-3 w-3" />
        )}
        <Layers className="h-3 w-3" />
        Retrieval Inspector · {retrieval.chunksRetrievedCount} chunks ·{" "}
        {retrieval.retrievalLatencyMs} ms
      </button>

      {open && (
        <div
          data-testid={`panel-retrieval-inspector-${message.id}`}
          className="mt-2 space-y-2 rounded-sm border border-border bg-background/85 p-2.5"
        >
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[10px] text-muted-foreground">
            <span>Embedding model</span>
            <span className="truncate text-right text-foreground">
              {retrieval.embeddingModel}
            </span>
            <span>Vector space</span>
            <span className="text-right text-foreground">
              {retrieval.embeddingDimensions}d · {retrieval.similarityMetric}
            </span>
            <span>Top-K retrieved</span>
            <span className="text-right text-foreground">
              {retrieval.chunksRetrievedCount} / {retrieval.topKRequested}
            </span>
            <span>Retrieval latency</span>
            <span className="text-right text-foreground">
              {formatNum(retrieval.retrievalLatencyMs)} ms
            </span>
          </div>

          <div className="space-y-1.5 border-t border-border pt-2">
            {retrieval.retrievedChunks.map((chunk, idx) => (
              <button
                key={chunk.chunkId}
                type="button"
                onClick={() =>
                  onSelectChunk(chunk.pageNumber, chunk.excerpt.slice(0, 120))
                }
                className="w-full rounded-sm border border-border/80 bg-card/80 p-2 text-left transition-colors hover:border-primary/50 hover:bg-card"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[9.5px]">
                  <span className="text-accent">
                    #{idx + 1} · Page {chunk.pageNumber} · {chunk.chunkKey}
                  </span>
                  <span className="text-foreground">
                    sim {chunk.similarityScore.toFixed(3)} · ~
                    {chunk.estimatedTokens} tok
                  </span>
                </div>
                <p className="mt-1 line-clamp-3 font-sans text-[11px] leading-snug text-muted-foreground">
                  {chunk.excerpt}
                </p>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function DiagnosticsDrawer({ message }: { message: QaMessageItem }) {
  const [open, setOpen] = useState(false);
  const d = message.diagnostics;
  if (!d) return null;

  return (
    <div className="mt-2 border-t border-dashed border-border pt-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        data-testid={`button-diagnostics-${message.id}`}
        className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground hover:text-foreground"
      >
        {open ? (
          <ChevronDown className="h-3 w-3" />
        ) : (
          <ChevronRight className="h-3 w-3" />
        )}
        Diagnostics · {d.modelUsed} · {(d.latencyMs / 1000).toFixed(2)}s
      </button>
      {open && (
        <div
          data-testid={`panel-diagnostics-${message.id}`}
          className="mt-2 space-y-1.5 rounded-sm border border-border bg-background/80 p-2.5 font-mono text-[10.5px] text-muted-foreground"
        >
          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
            <span>Mode</span>
            <span className="text-right text-foreground">
              {d.mode === "rag" ? "RAG (Semantic Top-K)" : "Full Document"}
            </span>
            <span>Model</span>
            <span className="text-right text-foreground">{d.modelUsed}</span>
            <span>Input tokens</span>
            <span className="text-right text-foreground">
              {d.inputTokens !== null ? formatNum(d.inputTokens) : "n/a"}
            </span>
            <span>Output tokens</span>
            <span className="text-right text-foreground">
              {d.outputTokens !== null ? formatNum(d.outputTokens) : "n/a"}
            </span>
            <span>Total tokens</span>
            <span className="text-right text-foreground">
              {d.totalTokens !== null ? formatNum(d.totalTokens) : "n/a"}
            </span>
            <span>Context sent (est.)</span>
            <span className="text-right text-foreground">
              {formatNum(d.estimatedContextTokens)} tok
            </span>
            <span>LLM latency</span>
            <span className="text-right text-foreground">
              {formatNum(d.latencyMs)} ms
            </span>
            <span>Citations verified</span>
            <span className="text-right text-foreground">
              {d.verifiedCitationCount} verified / {d.unverifiedCitationCount}{" "}
              unverified
            </span>
            <span>Estimated cost</span>
            <span className="text-right text-foreground">
              {d.estimatedCostUsd !== null
                ? `$${d.estimatedCostUsd.toFixed(6)}`
                : "Not exposed"}
            </span>
          </div>
          <p className="border-t border-border pt-1.5 text-[10px] leading-snug text-muted-foreground/90">
            {d.costNote}
          </p>
        </div>
      )}
    </div>
  );
}

export function QaPanel({
  documentId,
  documentTitle,
  onSelectCitation,
}: QaPanelProps) {
  const qc = useQueryClient();
  const [question, setQuestion] = useState("");
  const [mode, setMode] = useState<QuestionInputMode>("full_document");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const { data, isLoading, isError, refetch } = useListDocumentMessages(
    documentId,
    {
      query: {
        enabled: !!documentId,
        queryKey: getListDocumentMessagesQueryKey(documentId),
      },
    },
  );

  const askMutation = useAskDocumentQuestion();
  const clearMutation = useClearDocumentMessages();

  const messages = data?.messages ?? [];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, askMutation.isPending]);

  function populateShortcut(promptText: string) {
    setQuestion(promptText);
    setErrorMsg(null);
    textareaRef.current?.focus();
  }

  function submitQuestion(textToAsk: string) {
    const trimmed = textToAsk.trim();
    if (!trimmed || askMutation.isPending) return;
    setErrorMsg(null);
    askMutation.mutate(
      { id: documentId, data: { question: trimmed, mode } },
      {
        onSuccess: () => {
          setQuestion("");
          qc.invalidateQueries({
            queryKey: getListDocumentMessagesQueryKey(documentId),
          });
        },
        onError: (err) => {
          const msg =
            (err as { data?: { error?: string } })?.data?.error ??
            "Could not analyze this question. Please try again.";
          setErrorMsg(msg);
        },
      },
    );
  }

  function handleClearHistory() {
    if (clearMutation.isPending || messages.length === 0) return;
    clearMutation.mutate(
      { id: documentId },
      {
        onSuccess: () => {
          setErrorMsg(null);
          qc.invalidateQueries({
            queryKey: getListDocumentMessagesQueryKey(documentId),
          });
        },
      },
    );
  }

  return (
    <section
      aria-label="Contract Q&A"
      className="flex h-full min-h-0 w-full flex-col bg-card/60 font-sans"
    >
      <header className="shrink-0 border-b border-border bg-background/85 px-4 py-3 backdrop-blur">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">
              Grounded Analysis
            </p>
            <h2 className="mt-0.5 truncate font-sans text-base font-semibold tracking-tight text-foreground">
              Contract Q&amp;A
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label="Analysis mode"
              className="inline-flex rounded-sm border border-border bg-card p-0.5"
            >
              <button
                type="button"
                data-testid="button-mode-full"
                onClick={() => setMode("full_document")}
                className={cn(
                  "rounded-sm px-2 py-1 font-sans text-[11px] font-medium transition-colors",
                  mode === "full_document"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Full Document
              </button>
              <button
                type="button"
                data-testid="button-mode-rag"
                onClick={() => setMode("rag")}
                className={cn(
                  "rounded-sm px-2 py-1 font-sans text-[11px] font-medium transition-colors",
                  mode === "rag"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                RAG
              </button>
            </div>

            {messages.length > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                data-testid="button-clear-qa"
                disabled={clearMutation.isPending}
                onClick={handleClearHistory}
                className="h-7 px-2 font-sans text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="sr-only sm:not-sr-only sm:ml-1">Clear</span>
              </Button>
            )}
          </div>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-20 w-full bg-muted" />
            <Skeleton className="h-28 w-full bg-muted" />
          </div>
        ) : isError ? (
          <div className="rounded-sm border border-destructive/30 bg-destructive/5 p-4 text-center">
            <AlertTriangle className="mx-auto h-5 w-5 text-destructive" />
            <p className="mt-2 text-sm text-foreground">
              Conversation history could not be loaded.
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
        ) : messages.length === 0 && !askMutation.isPending ? (
          <div className="space-y-3 py-4">
            <p className="font-sans text-base font-semibold leading-snug text-foreground">
              Ask about “{documentTitle}”
            </p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {mode === "rag"
                ? "RAG mode embeds your question locally, retrieves the top 5 semantically similar chunks from pgvector, and verifies every citation against the original contract pages."
                : "Full Document mode sends all extracted pages of this contract and verifies every citation verbatim against the stored pages."}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {messages.map((msg) => {
              const unverifiedCount = msg.citations.filter(
                (c) => !c.verified,
              ).length;
              const isUnsupported =
                msg.diagnostics?.hasUnsupportedAnswer ??
                (msg.answerFound &&
                  msg.citations.filter((c) => c.verified).length === 0);
              const msgMode = msg.diagnostics?.mode ?? "full_document";

              return (
                <div
                  key={msg.id}
                  data-testid={`card-qa-message-${msg.id}`}
                  className="rise space-y-2"
                >
                  <div className="rounded-sm bg-primary px-3 py-2 text-[13px] text-primary-foreground">
                    <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-primary-foreground/65">
                      Question
                    </p>
                    <p className="mt-0.5 leading-relaxed">{msg.question}</p>
                  </div>

                  <div className="rounded-sm border border-card-border bg-card p-3 shadow-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-muted-foreground">
                          LexPilot Finding
                        </span>
                        <span
                          className={cn(
                            "rounded-sm px-1.5 py-px font-mono text-[9px] uppercase tracking-wider",
                            msgMode === "rag"
                              ? "bg-accent/15 text-accent"
                              : "bg-secondary text-muted-foreground",
                          )}
                        >
                          {msgMode === "rag"
                            ? `RAG · Top ${msg.diagnostics?.retrieval?.chunksRetrievedCount ?? 5}`
                            : "Full Doc"}
                        </span>
                        {!msg.answerFound ? (
                          <span
                            data-testid={`badge-not-found-${msg.id}`}
                            className="inline-flex items-center gap-1 rounded-sm bg-muted px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-muted-foreground"
                          >
                            <Info className="h-2.5 w-2.5" />{" "}
                            {msgMode === "rag"
                              ? "Insufficient excerpts"
                              : "Not stated"}
                          </span>
                        ) : isUnsupported ? (
                          <span
                            data-testid={`badge-unsupported-${msg.id}`}
                            className="inline-flex items-center gap-1 rounded-sm bg-destructive/15 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-destructive"
                          >
                            <FileWarning className="h-2.5 w-2.5" /> Unsupported
                          </span>
                        ) : null}
                      </div>
                      <CopyAnswerButton text={msg.answer} messageId={msg.id} />
                    </div>

                    <p
                      data-testid={`text-qa-answer-${msg.id}`}
                      className="mt-2 whitespace-pre-wrap text-[13.5px] leading-relaxed text-card-foreground"
                    >
                      {msg.answer}
                    </p>

                    {isUnsupported && (
                      <div className="mt-2 flex items-start gap-2 rounded-sm border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>
                          Warning: This answer could not be backed by any
                          verified verbatim excerpt from the stored contract
                          pages.
                        </span>
                      </div>
                    )}

                    {unverifiedCount > 0 && !isUnsupported && (
                      <div className="mt-2 flex items-start gap-2 rounded-sm border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>
                          {unverifiedCount} citation
                          {unverifiedCount === 1 ? "" : "s"} failed verbatim
                          text verification and{" "}
                          {unverifiedCount === 1 ? "is" : "are"} flagged below.
                        </span>
                      </div>
                    )}

                    {msg.citations.length > 0 && (
                      <div className="mt-2.5 space-y-1.5">
                        <p className="font-mono text-[9px] uppercase tracking-[0.15em] text-muted-foreground">
                          Citations ({msg.citations.length})
                        </p>
                        {msg.citations.map((cit, idx) => (
                          <CitationCard
                            key={`${msg.id}-cit-${idx}`}
                            citation={cit}
                            onSelect={onSelectCitation}
                          />
                        ))}
                      </div>
                    )}

                    <RetrievalInspectorDrawer
                      message={msg}
                      onSelectChunk={onSelectCitation}
                    />
                    <DiagnosticsDrawer message={msg} />
                  </div>
                </div>
              );
            })}

            {askMutation.isPending && (
              <div
                data-testid="status-qa-loading"
                className="flex items-center gap-2.5 rounded-sm border border-border bg-card p-3 text-xs text-muted-foreground"
              >
                <Loader2 className="h-4 w-4 animate-spin text-accent" />
                <span>
                  {mode === "rag"
                    ? "Retrieving semantic chunks and verifying citations…"
                    : "Analyzing full contract pages and verifying citations…"}
                </span>
              </div>
            )}

            <div ref={bottomRef} />
          </div>
        )}
      </div>

      <div className="shrink-0 border-t border-border bg-background/90 px-4 py-3">
        <div
          className="mb-2.5 flex flex-wrap gap-1.5"
          aria-label="Suggested question shortcuts"
        >
          {QUESTION_SHORTCUTS.map((s) => (
            <button
              key={s.label}
              type="button"
              disabled={askMutation.isPending}
              data-testid={`button-shortcut-${s.label.toLowerCase().replace(/\s+/g, "-")}`}
              onClick={() => populateShortcut(s.prompt)}
              className="rounded-sm border border-border bg-card px-2 py-1 font-sans text-[11px] font-medium text-foreground/85 transition-colors hover:border-sidebar-primary hover:bg-secondary hover:text-foreground disabled:opacity-50"
            >
              {s.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitQuestion(question);
          }}
        >
          {errorMsg && (
            <div
              data-testid="status-qa-error"
              className="mb-2 flex items-start gap-2 rounded-sm border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-end gap-2">
            <Textarea
              ref={textareaRef}
              data-testid="input-qa-question"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submitQuestion(question);
                }
              }}
              placeholder={
                mode === "rag"
                  ? "Ask a question (RAG semantic retrieval)…"
                  : "Ask a question (Full Document mode)…"
              }
              rows={2}
              disabled={askMutation.isPending}
              className="min-h-[56px] max-h-[120px] resize-none bg-card font-sans text-sm"
            />
            <Button
              type="submit"
              data-testid="button-ask-question"
              disabled={!question.trim() || askMutation.isPending}
              className="h-[56px] px-4"
              aria-label="Send question"
            >
              {askMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </Button>
          </div>

          <p className="mt-1.5 font-sans text-[10.5px] leading-snug text-muted-foreground">
            Scoped to this contract only. Shortcuts fill the box without sending. Citation checks confirm text presence, not legal accuracy.
          </p>
        </form>
      </div>
    </section>
  );
}
