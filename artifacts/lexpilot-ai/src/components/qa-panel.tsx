import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListDocumentMessages,
  getListDocumentMessagesQueryKey,
  useAskDocumentQuestion,
  useClearDocumentMessages,
} from "@workspace/api-client-react";
import type { QaMessageItem, CitationItem } from "@workspace/api-client-react";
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

const STARTER_QUESTIONS = [
  "Who are the parties and what is the effective date?",
  "What is the governing law and venue or dispute resolution process?",
  "What are the termination notice periods?",
];

function CitationCard({
  citation,
  onSelect,
}: {
  citation: CitationItem;
  onSelect: (pageNumber: number, quote: string) => void;
}) {
  const canJump = typeof citation.pageNumber === "number" && citation.pageNumber > 0;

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
        "group w-full rounded-sm border p-2.5 text-left transition-colors",
        citation.verified
          ? "border-border bg-background/70 hover:border-primary/50 hover:bg-background"
          : "border-destructive/40 bg-destructive/5 hover:border-destructive/70",
        !canJump && "cursor-default",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-accent">
          <BookMarked className="h-3 w-3" />
          {canJump ? `Page ${citation.pageNumber}` : "No page cited"}
        </span>
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-wider",
            citation.verified
              ? "bg-primary/10 text-primary"
              : "bg-destructive/15 text-destructive",
          )}
        >
          {citation.verified ? (
            <>
              <CheckCircle2 className="h-3 w-3" /> Text verified
            </>
          ) : (
            <>
              <XCircle className="h-3 w-3" /> Unverified
            </>
          )}
        </span>
      </div>
      <p className="mt-1.5 font-display text-[13.5px] italic leading-relaxed text-foreground/90">
        “{citation.quote}”
      </p>
      {citation.verificationNote && !citation.verified && (
        <p className="mt-1.5 font-mono text-[10px] leading-snug text-destructive">
          {citation.verificationNote}
        </p>
      )}
      {canJump && (
        <p className="mt-1 font-mono text-[9.5px] uppercase tracking-wider text-muted-foreground group-hover:text-primary">
          Jump to Page {citation.pageNumber}
        </p>
      )}
    </button>
  );
}

function DiagnosticsDrawer({ message }: { message: QaMessageItem }) {
  const [open, setOpen] = useState(false);
  const d = message.diagnostics;
  if (!d) return null;

  return (
    <div className="mt-3 border-t border-dashed border-border pt-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        data-testid={`button-diagnostics-${message.id}`}
        className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground hover:text-foreground"
      >
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        Developer diagnostics · {d.modelUsed} · {(d.latencyMs / 1000).toFixed(2)}s
      </button>
      {open && (
        <div
          data-testid={`panel-diagnostics-${message.id}`}
          className="mt-2 space-y-1.5 rounded-sm border border-border bg-background/80 p-2.5 font-mono text-[10.5px] text-muted-foreground"
        >
          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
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
            <span>Doc context (est.)</span>
            <span className="text-right text-foreground">
              {formatNum(d.estimatedContextTokens)} tok
            </span>
            <span>Latency</span>
            <span className="text-right text-foreground">{formatNum(d.latencyMs)} ms</span>
            <span>Citations verified</span>
            <span className="text-right text-foreground">
              {d.verifiedCitationCount} verified / {d.unverifiedCitationCount} unverified
            </span>
            <span>Estimated cost</span>
            <span className="text-right text-foreground">
              {d.estimatedCostUsd !== null ? `$${d.estimatedCostUsd.toFixed(6)}` : "Not exposed"}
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
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const { data, isLoading, isError, refetch } = useListDocumentMessages(documentId, {
    query: {
      enabled: !!documentId,
      queryKey: getListDocumentMessagesQueryKey(documentId),
    },
  });

  const askMutation = useAskDocumentQuestion();
  const clearMutation = useClearDocumentMessages();

  const messages = data?.messages ?? [];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, askMutation.isPending]);

  function submitQuestion(textToAsk: string) {
    const trimmed = textToAsk.trim();
    if (!trimmed || askMutation.isPending) return;
    setErrorMsg(null);
    askMutation.mutate(
      { id: documentId, data: { question: trimmed } },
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
      className="flex h-full w-full flex-col border-t border-border bg-card/60 xl:sticky xl:top-0 xl:h-[100dvh] xl:w-[440px] xl:shrink-0 xl:border-l xl:border-t-0"
    >
      <header className="flex items-center justify-between border-b border-border px-5 py-4">
        <div className="min-w-0">
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-accent">
            Grounded Analysis
          </p>
          <h2 className="mt-0.5 truncate font-display text-xl leading-tight">
            Contract Q&amp;A
          </h2>
        </div>
        {messages.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="button-clear-qa"
            disabled={clearMutation.isPending}
            onClick={handleClearHistory}
            className="h-8 px-2 font-mono text-[10.5px] uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
            Clear
          </Button>
        )}
      </header>

      <div className="flex-1 overflow-y-auto px-5 py-4">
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
          <div className="space-y-5 py-4">
            <div>
              <p className="font-display text-lg leading-snug text-foreground">
                Ask about “{documentTitle}”
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                Every answer is grounded strictly in this contract’s stored pages and paired with verbatim excerpts checked against the original text.
              </p>
            </div>
            <div className="space-y-2">
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                Sample questions
              </p>
              {STARTER_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => submitQuestion(q)}
                  className="block w-full rounded-sm border border-border bg-background/80 px-3 py-2 text-left text-xs leading-relaxed text-foreground transition-colors hover:border-primary/50 hover:bg-background"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {messages.map((msg) => {
              const unverifiedCount = msg.citations.filter((c) => !c.verified).length;
              const isUnsupported =
                msg.diagnostics?.hasUnsupportedAnswer ??
                (msg.answerFound && msg.citations.filter((c) => c.verified).length === 0);

              return (
                <div
                  key={msg.id}
                  data-testid={`card-qa-message-${msg.id}`}
                  className="rise space-y-2.5"
                >
                  <div className="rounded-sm bg-primary px-3.5 py-2.5 text-sm text-primary-foreground">
                    <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-primary-foreground/65">
                      Question
                    </p>
                    <p className="mt-0.5 leading-relaxed">{msg.question}</p>
                  </div>

                  <div className="rounded-sm border border-card-border bg-card p-3.5 shadow-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-muted-foreground">
                        LexPilot Finding
                      </span>
                      {!msg.answerFound ? (
                        <span
                          data-testid={`badge-not-found-${msg.id}`}
                          className="inline-flex items-center gap-1 rounded-sm bg-muted px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-wider text-muted-foreground"
                        >
                          <Info className="h-3 w-3" /> Not stated in contract
                        </span>
                      ) : isUnsupported ? (
                        <span
                          data-testid={`badge-unsupported-${msg.id}`}
                          className="inline-flex items-center gap-1 rounded-sm bg-destructive/15 px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-wider text-destructive"
                        >
                          <FileWarning className="h-3 w-3" /> Unsupported answer
                        </span>
                      ) : null}
                    </div>

                    <p
                      data-testid={`text-qa-answer-${msg.id}`}
                      className="mt-2 whitespace-pre-wrap text-[13.5px] leading-relaxed text-card-foreground"
                    >
                      {msg.answer}
                    </p>

                    {isUnsupported && (
                      <div className="mt-2.5 flex items-start gap-2 rounded-sm border border-destructive/40 bg-destructive/5 p-2.5 text-xs text-destructive">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>
                          Warning: This answer could not be backed by any verified verbatim excerpt from the stored contract pages.
                        </span>
                      </div>
                    )}

                    {unverifiedCount > 0 && !isUnsupported && (
                      <div className="mt-2.5 flex items-start gap-2 rounded-sm border border-destructive/40 bg-destructive/5 p-2.5 text-xs text-destructive">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>
                          {unverifiedCount} citation{unverifiedCount === 1 ? "" : "s"} failed verbatim text verification and {unverifiedCount === 1 ? "is" : "are"} flagged below.
                        </span>
                      </div>
                    )}

                    {msg.citations.length > 0 && (
                      <div className="mt-3 space-y-2">
                        <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-muted-foreground">
                          Supporting Excerpts ({msg.citations.length})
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

                    <DiagnosticsDrawer message={msg} />
                  </div>
                </div>
              );
            })}

            {askMutation.isPending && (
              <div
                data-testid="status-qa-loading"
                className="flex items-center gap-2.5 rounded-sm border border-border bg-card p-3.5 text-xs text-muted-foreground"
              >
                <Loader2 className="h-4 w-4 animate-spin text-accent" />
                <span>Analyzing contract pages and verifying citations…</span>
              </div>
            )}

            <div ref={bottomRef} />
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitQuestion(question);
        }}
        className="border-t border-border bg-background/80 p-4"
      >
        {errorMsg && (
          <div
            data-testid="status-qa-error"
            className="mb-2.5 flex items-start gap-2 rounded-sm border border-destructive/40 bg-destructive/5 p-2.5 text-xs text-destructive"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex items-end gap-2">
          <Textarea
            data-testid="input-qa-question"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submitQuestion(question);
              }
            }}
            placeholder="Ask a question about this contract…"
            rows={2}
            disabled={askMutation.isPending}
            className="min-h-[60px] resize-none bg-card text-sm"
          />
          <Button
            type="submit"
            data-testid="button-ask-question"
            disabled={!question.trim() || askMutation.isPending}
            className="h-[60px] px-4"
            aria-label="Send question"
          >
            {askMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </Button>
        </div>

        <p className="mt-2 font-mono text-[9.5px] leading-relaxed text-muted-foreground">
          Scoped to this contract only. Citation checks confirm text presence, not legal accuracy.
        </p>
      </form>
    </section>
  );
}
