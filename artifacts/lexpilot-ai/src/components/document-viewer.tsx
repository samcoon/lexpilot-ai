import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useGetDocument, getGetDocumentQueryKey } from "@workspace/api-client-react";
import type { DocumentPageItem } from "@workspace/api-client-react";
import { Search, Trash2, AlertTriangle, RotateCw, X, BookMarked } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatBytes, formatDate, formatNum, escapeRegExp } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface CitationJumpTarget {
  pageNumber: number;
  quote?: string;
  nonce: number;
}

/**
 * Highlights literal matches in page text. For cited quotes that may span a
 * PDF line break, whitespace in the quote matches any whitespace run in the
 * source page so verbatim excerpts highlight cleanly.
 */
function highlight(text: string, q: string, flexibleWhitespace = false): ReactNode {
  if (!q) return text;
  const pattern = flexibleWhitespace
    ? q
        .trim()
        .split(/\s+/)
        .map((token) => escapeRegExp(token))
        .join("\\s+")
    : escapeRegExp(q);
  if (!pattern) return text;
  const parts = text.split(new RegExp(`(${pattern})`, "gi"));
  return parts.map((p, i) => (i % 2 === 1 ? <mark key={i} className="hit">{p}</mark> : p));
}

function countHits(text: string, q: string): number {
  if (!q) return 0;
  return (text.match(new RegExp(escapeRegExp(q), "gi")) ?? []).length;
}

function PageSheet({
  page,
  total,
  query,
  citedQuote,
}: {
  page: DocumentPageItem;
  total: number;
  query: string;
  citedQuote: string | null;
}) {
  const activeHighlight = query || citedQuote || "";
  const isCitationHighlight = !query && !!citedQuote;

  return (
    <article data-testid={`card-page-${page.pageNumber}`} className="page-sheet rise rounded-sm border border-card-border">
      <header className="flex items-center justify-between border-b border-dashed border-border px-5 py-2">
        <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
          Page <span className="text-foreground">{page.pageNumber}</span> of {total}
        </span>
        <span className="font-mono text-[11px] text-muted-foreground" data-testid={`text-page-chars-${page.pageNumber}`}>
          {formatNum(page.charCount)} chars
        </span>
      </header>
      <div className="px-5 py-6 sm:px-9 sm:py-7">
        {page.content.trim() ? (
          <p className="whitespace-pre-wrap font-display text-[16px] leading-[1.78] text-card-foreground">
            {highlight(page.content, activeHighlight, isCitationHighlight)}
          </p>
        ) : (
          <p className="font-display italic text-muted-foreground">No extractable text on this page.</p>
        )}
      </div>
      <footer className="pb-3.5 text-center font-mono text-[10px] text-muted-foreground/70">— {page.pageNumber} —</footer>
    </article>
  );
}

export function DocumentViewer({
  id,
  onDelete,
  citationJump,
}: {
  id: number;
  onDelete: () => void;
  citationJump?: CitationJumpTarget | null;
}) {
  const { data: doc, isLoading, isError, error, refetch } = useGetDocument(id, {
    query: { enabled: !!id, queryKey: getGetDocumentQueryKey(id) },
  });
  const [page, setPage] = useState<number | "all">("all");
  const [query, setQuery] = useState("");
  const [citedFocus, setCitedFocus] = useState<{ pageNumber: number; quote: string } | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const q = query.trim();

  useEffect(() => {
    if (!citationJump) return;
    setPage(citationJump.pageNumber);
    if (citationJump.quote) {
      setQuery("");
      setCitedFocus({
        pageNumber: citationJump.pageNumber,
        quote: citationJump.quote,
      });
    } else {
      setCitedFocus(null);
    }
    scrollAreaRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [citationJump]);

  const hits = useMemo(() => {
    const m = new Map<number, number>();
    if (!doc || !q) return m;
    for (const p of doc.pages) m.set(p.pageNumber, countHits(p.content, q));
    return m;
  }, [doc, q]);
  const totalHits = useMemo(() => Array.from(hits.values()).reduce((a, b) => a + b, 0), [hits]);

  if (isLoading) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 p-6">
        <Skeleton className="h-8 w-2/3 bg-muted" />
        <Skeleton className="h-4 w-1/2 bg-muted" />
        <div className="flex gap-2 pt-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-8 w-10 bg-muted" />)}</div>
        <Skeleton className="h-[420px] w-full bg-muted" />
      </div>
    );
  }

  if (isError || !doc) {
    const msg = (error as { data?: { error?: string } } | null)?.data?.error ?? "This document could not be loaded.";
    return (
      <div className="flex h-full items-center justify-center p-8 font-sans">
        <div className="max-w-sm text-center" data-testid="status-document-error">
          <AlertTriangle className="mx-auto h-7 w-7 text-accent" />
          <h3 className="mt-3 text-lg font-semibold">The file would not open</h3>
          <p className="mt-1.5 text-sm text-muted-foreground">{msg}</p>
          <Button data-testid="button-retry-document" variant="outline" className="mt-4" onClick={() => refetch()}>
            <RotateCw className="mr-2 h-4 w-4" /> Try again
          </Button>
        </div>
      </div>
    );
  }

  const shown = page === "all" ? doc.pages : doc.pages.filter((p) => p.pageNumber === page);
  const visible = q && page === "all" ? shown.filter((p) => (hits.get(p.pageNumber) ?? 0) > 0) : shown;

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col font-sans">
      <div className="shrink-0 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto max-w-4xl px-5 pt-4 sm:px-7">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">
                Matter No. {String(doc.id).padStart(4, "0")}
              </p>
              <h1
                className="mt-0.5 truncate font-sans text-xl font-semibold leading-snug tracking-tight text-foreground sm:text-2xl"
                data-testid="text-document-title"
                title={doc.title}
              >
                {doc.title}
              </h1>
              <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[11px] text-muted-foreground">
                <span data-testid="text-document-filename">{doc.originalFilename}</span>
                <span>{formatBytes(doc.fileSizeBytes)}</span>
                <span>{doc.pageCount} pp</span>
                <span>{formatNum(doc.totalChars)} chars</span>
                <span>{formatDate(doc.createdAt)}</span>
              </p>
            </div>
            <Button
              data-testid="button-delete-document"
              variant="ghost"
              size="sm"
              onClick={onDelete}
              className="shrink-0 font-sans text-xs font-medium text-accent hover:bg-accent/10 hover:text-accent"
            >
              <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Delete
            </Button>
          </div>

          <div className="mt-3.5 flex flex-wrap items-center gap-2.5 pb-2.5">
            <div className="relative w-full sm:w-60">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                data-testid="input-search-pages"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (e.target.value.trim()) setCitedFocus(null);
                }}
                placeholder="Search this contract"
                className="h-8 bg-card pl-8 pr-8 text-xs"
              />
              {query && (
                <button
                  data-testid="button-clear-search"
                  onClick={() => setQuery("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            {q && (
              <span className="font-mono text-[11px] text-muted-foreground" data-testid="text-search-hits">
                {totalHits} match{totalHits === 1 ? "" : "es"} across {Array.from(hits.values()).filter((n) => n > 0).length} page(s)
              </span>
            )}
            {citedFocus && !q && (
              <span className="inline-flex items-center gap-1.5 rounded-sm border border-accent/30 bg-accent/10 px-2 py-0.5 font-sans text-[11px] font-medium text-accent">
                <BookMarked className="h-3 w-3" />
                Cited excerpt on Page {citedFocus.pageNumber}
                <button
                  type="button"
                  onClick={() => setCitedFocus(null)}
                  className="ml-0.5 hover:text-foreground"
                  aria-label="Clear citation highlight"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )}
          </div>

          <nav className="-mx-1 flex gap-1 overflow-x-auto pb-2.5" aria-label="Pages">
            <button
              data-testid="button-page-all"
              onClick={() => setPage("all")}
              className={cn(
                "shrink-0 rounded px-2.5 py-1 font-sans text-xs font-medium transition-colors",
                page === "all"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-secondary hover:text-foreground",
              )}
            >
              All Pages
            </button>
            {doc.pages.map((p) => {
              const h = hits.get(p.pageNumber) ?? 0;
              return (
                <button
                  key={p.id}
                  data-testid={`button-page-${p.pageNumber}`}
                  onClick={() => setPage(p.pageNumber)}
                  title={`${formatNum(p.charCount)} characters`}
                  className={cn(
                    "relative shrink-0 min-w-8 rounded px-2 py-1 font-mono text-xs tabular-nums transition-colors",
                    page === p.pageNumber
                      ? "bg-primary text-primary-foreground"
                      : "text-foreground/80 hover:bg-secondary",
                    q && h === 0 && page !== p.pageNumber && "opacity-40",
                  )}
                >
                  {p.pageNumber}
                  {q && h > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-accent" />
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      <div ref={scrollAreaRef} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-4xl space-y-5 px-5 py-6 sm:px-7">
          {doc.pages.length === 0 ? (
            <p className="text-center text-sm text-muted-foreground">
              No pages were stored for this document.
            </p>
          ) : visible.length === 0 ? (
            <div className="py-16 text-center" data-testid="status-no-matches">
              <p className="text-lg font-semibold">Nothing found for “{q}”</p>
              <p className="mt-1.5 text-sm text-muted-foreground">
                Search is literal and case-insensitive. Try a shorter phrase.
              </p>
            </div>
          ) : (
            visible.map((p) => (
              <PageSheet
                key={p.id}
                page={p}
                total={doc.pageCount}
                query={q}
                citedQuote={
                  citedFocus && citedFocus.pageNumber === p.pageNumber
                    ? citedFocus.quote
                    : null
                }
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
}
