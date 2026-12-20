import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListDocuments,
  getListDocumentsQueryKey,
  useDeleteDocument,
  getGetDocumentQueryKey,
  getListDocumentMessagesQueryKey,
} from "@workspace/api-client-react";
import type { DocumentSummary } from "@workspace/api-client-react";
import { Scale, RotateCw, BookOpen } from "lucide-react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { UploadPanel } from "@/components/upload-panel";
import { DocumentViewer, type CitationJumpTarget } from "@/components/document-viewer";
import { QaPanel } from "@/components/qa-panel";
import { formatBytes, formatNum } from "@/lib/format";
import { cn } from "@/lib/utils";

export default function Workspace() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data, isLoading, isError, refetch } = useListDocuments();
  const deleteDocument = useDeleteDocument();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [pendingDelete, setPendingDelete] = useState<DocumentSummary | null>(null);
  const [citationJump, setCitationJump] = useState<CitationJumpTarget | null>(null);

  const docs = data?.documents ?? [];
  const selectedDoc = docs.find((d) => d.id === selectedId) ?? null;

  useEffect(() => {
    if (selectedId && data && !data.documents.some((d) => d.id === selectedId)) {
      setSelectedId(null);
      setCitationJump(null);
    }
  }, [data, selectedId]);

  function selectDocument(id: number) {
    setSelectedId(id);
    setCitationJump(null);
  }

  function confirmDelete() {
    if (!pendingDelete) return;
    const target = pendingDelete;
    deleteDocument.mutate({ id: target.id }, {
      onSuccess: () => {
        qc.removeQueries({ queryKey: getGetDocumentQueryKey(target.id) });
        qc.removeQueries({ queryKey: getListDocumentMessagesQueryKey(target.id) });
        qc.invalidateQueries({ queryKey: getListDocumentsQueryKey() });
        if (selectedId === target.id) {
          setSelectedId(null);
          setCitationJump(null);
        }
        setPendingDelete(null);
        toast({ title: "Contract removed", description: `"${target.title}" and its pages and Q&A history were deleted.` });
      },
      onError: (err) => {
        const msg = (err as { data?: { error?: string } })?.data?.error ?? "Delete failed. Please try again.";
        toast({ title: "Could not delete", description: msg, variant: "destructive" });
      },
    });
  }

  return (
    <div className="flex min-h-[100dvh] flex-col md:flex-row">
      <aside className="flex w-full shrink-0 flex-col bg-sidebar text-sidebar-foreground md:sticky md:top-0 md:h-[100dvh] md:w-[320px]">
        <div className="flex items-center gap-2.5 px-5 pb-4 pt-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-sm bg-sidebar-primary text-sidebar-primary-foreground">
            <Scale className="h-4 w-4" />
          </div>
          <div>
            <p className="font-display text-xl leading-none">LexPilot</p>
            <p className="mt-0.5 font-mono text-[9px] uppercase tracking-[0.25em] text-sidebar-foreground/50">Contract reading desk</p>
          </div>
        </div>

        <div className="px-4"><UploadPanel onUploaded={(d) => selectDocument(d.id)} /></div>

        <div className="mt-5 grid grid-cols-2 border-y border-sidebar-border">
          <div className="border-r border-sidebar-border px-5 py-3">
            <p className="font-display text-2xl tabular-nums" data-testid="text-total-documents">{isLoading ? "–" : formatNum(data?.totalDocuments ?? 0)}</p>
            <p className="font-mono text-[9px] uppercase tracking-[0.2em] text-sidebar-foreground/50">Contracts</p>
          </div>
          <div className="px-5 py-3">
            <p className="font-display text-2xl tabular-nums" data-testid="text-total-pages">{isLoading ? "–" : formatNum(data?.totalPages ?? 0)}</p>
            <p className="font-mono text-[9px] uppercase tracking-[0.2em] text-sidebar-foreground/50">Pages on file</p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-2 py-3 max-h-[50vh] md:max-h-none">
          {isLoading ? (
            <div className="space-y-2 px-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 bg-sidebar-accent" />)}</div>
          ) : isError ? (
            <div className="px-3 py-6 text-center text-sm" data-testid="status-list-error">
              <p className="text-sidebar-foreground/80">The library could not be loaded.</p>
              <button data-testid="button-retry-list" onClick={() => refetch()} className="mt-3 inline-flex items-center gap-1.5 text-sidebar-primary hover:underline">
                <RotateCw className="h-3.5 w-3.5" /> Retry
              </button>
            </div>
          ) : docs.length === 0 ? (
            <p className="px-4 py-6 text-center font-display italic text-sidebar-foreground/50">The shelf is empty.</p>
          ) : (
            <ul className="space-y-0.5">
              {docs.map((d, i) => (
                <li key={d.id} className="rise" style={{ animationDelay: `${i * 40}ms` }}>
                  <button
                    data-testid={`card-document-${d.id}`}
                    onClick={() => selectDocument(d.id)}
                    className={cn("group relative w-full rounded px-3 py-2.5 text-left transition-colors",
                      selectedId === d.id ? "bg-sidebar-accent" : "hover:bg-sidebar-accent/50")}
                  >
                    <span className={cn("absolute left-0 top-2 bottom-2 w-0.5 rounded bg-sidebar-primary transition-transform origin-center",
                      selectedId === d.id ? "scale-y-100" : "scale-y-0")} />
                    <div className="flex items-start justify-between gap-2">
                      <p className="line-clamp-2 font-display text-[15px] leading-snug">{d.title}</p>
                      <span className={cn("mt-0.5 shrink-0 rounded-sm px-1.5 py-px font-mono text-[9px] uppercase tracking-wider",
                        d.status === "ready" ? "bg-sidebar-primary/15 text-sidebar-primary" : "bg-sidebar-foreground/10 text-sidebar-foreground/70")}
                        data-testid={`status-document-${d.id}`}>{d.status}</span>
                    </div>
                    <p className="mt-1 truncate font-mono text-[10.5px] text-sidebar-foreground/50">{d.originalFilename}</p>
                    <p className="mt-0.5 font-mono text-[10.5px] text-sidebar-foreground/50">
                      {d.pageCount} pp · {formatNum(d.totalChars)} ch · {formatBytes(d.fileSizeBytes)} · {new Date(d.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <p className="border-t border-sidebar-border px-5 py-3 text-[11px] leading-relaxed text-sidebar-foreground/45">
          Educational prototype for fictional contracts — not legal advice. Citation checks confirm text presence, not legal accuracy.
        </p>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col xl:flex-row">
        {selectedId && selectedDoc ? (
          <>
            <DocumentViewer
              key={`viewer-${selectedId}`}
              id={selectedId}
              citationJump={citationJump}
              onDelete={() => setPendingDelete(selectedDoc)}
            />
            <QaPanel
              key={`qa-${selectedId}`}
              documentId={selectedId}
              documentTitle={selectedDoc.title}
              onSelectCitation={(pageNumber, quote) =>
                setCitationJump({ pageNumber, quote, nonce: Date.now() })
              }
            />
          </>
        ) : (
          <div className="flex min-h-[60vh] h-full flex-1 items-center justify-center p-8">
            <div className="rise max-w-md text-center">
              <BookOpen className="mx-auto h-8 w-8 text-accent" strokeWidth={1.5} />
              <h2 className="mt-4 font-display text-4xl leading-tight">
                {docs.length ? "Select a contract to analyze" : "An empty reading desk"}
              </h2>
              <p className="mt-3 text-muted-foreground">
                {docs.length
                  ? "Inspect every extracted page alongside grounded Q&A with clickable, text-verified citations."
                  : "File a text-based PDF on the left. LexPilot extracts each page so you can read, search, and ask grounded questions."}
              </p>
              <div className="mx-auto mt-6 h-px w-24 bg-accent/40" />
            </div>
          </div>
        )}
      </main>

      <AlertDialog open={!!pendingDelete} onOpenChange={(o) => { if (!o && !deleteDocument.isPending) setPendingDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-2xl font-normal">Delete this contract?</AlertDialogTitle>
            <AlertDialogDescription>
              “{pendingDelete?.title}” will be permanently removed, along with its {pendingDelete?.pageCount} extracted page(s) and any Q&amp;A history. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-delete" disabled={deleteDocument.isPending}>Keep it</AlertDialogCancel>
            <AlertDialogAction
              data-testid="button-confirm-delete"
              disabled={deleteDocument.isPending}
              onClick={(e) => { e.preventDefault(); confirmDelete(); }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteDocument.isPending ? "Deleting…" : "Delete permanently"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
