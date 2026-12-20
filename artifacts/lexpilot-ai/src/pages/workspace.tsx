import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListDocuments,
  getListDocumentsQueryKey,
  useDeleteDocument,
  getGetDocumentQueryKey,
  getListDocumentMessagesQueryKey,
  getListDocumentReviewsQueryKey,
} from "@workspace/api-client-react";
import type { DocumentSummary } from "@workspace/api-client-react";
import {
  Scale,
  RotateCw,
  BookOpen,
  FileUp,
  PanelLeftClose,
  PanelLeftOpen,
  FileText,
  ArrowRight,
  MessageSquareText,
  ClipboardCheck,
} from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  ResizablePanelGroup,
  ResizablePanel,
  ResizableHandle,
} from "@/components/ui/resizable";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { UploadContractDialog } from "@/components/upload-panel";
import {
  DocumentViewer,
  type CitationJumpTarget,
} from "@/components/document-viewer";
import { QaPanel } from "@/components/qa-panel";
import { ContractReviewPanel } from "@/components/contract-review-panel";
import { formatBytes, formatNum } from "@/lib/format";
import { cn } from "@/lib/utils";

function useIsDesktopSplit() {
  const [matches, setMatches] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1024 : true,
  );
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const onChange = () => setMatches(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return matches;
}

export default function Workspace() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const isDesktopSplit = useIsDesktopSplit();
  const { data, isLoading, isError, refetch } = useListDocuments();
  const deleteDocument = useDeleteDocument();

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [pendingDelete, setPendingDelete] = useState<DocumentSummary | null>(null);
  const [citationJump, setCitationJump] = useState<CitationJumpTarget | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [workspaceMode, setWorkspaceMode] = useState<"qa" | "review">("qa");
  const [mobileTab, setMobileTab] = useState<"reader" | "qa" | "review">("reader");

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
    setMobileTab("reader");
  }

  function handleSelectCitation(pageNumber: number, quote: string) {
    setCitationJump({ pageNumber, quote, nonce: Date.now() });
    if (!isDesktopSplit) {
      setMobileTab("reader");
    }
  }

  function confirmDelete() {
    if (!pendingDelete) return;
    const target = pendingDelete;
    deleteDocument.mutate(
      { id: target.id },
      {
        onSuccess: () => {
          qc.removeQueries({ queryKey: getGetDocumentQueryKey(target.id) });
          qc.removeQueries({
            queryKey: getListDocumentMessagesQueryKey(target.id),
          });
          qc.removeQueries({
            queryKey: getListDocumentReviewsQueryKey(target.id),
          });
          qc.invalidateQueries({ queryKey: getListDocumentsQueryKey() });
          if (selectedId === target.id) {
            setSelectedId(null);
            setCitationJump(null);
          }
          setPendingDelete(null);
          toast({
            title: "Contract removed",
            description: `"${target.title}" and its pages and Q&A history were deleted.`,
          });
        },
        onError: (err) => {
          const msg =
            (err as { data?: { error?: string } })?.data?.error ??
            "Delete failed. Please try again.";
          toast({
            title: "Could not delete",
            description: msg,
            variant: "destructive",
          });
        },
      },
    );
  }

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden font-sans md:flex-row">
      {/* Collapsible Document Library Sidebar */}
      <aside
        aria-label="Document library"
        className={cn(
          "flex shrink-0 flex-col bg-sidebar text-sidebar-foreground transition-[width] duration-200",
          sidebarCollapsed
            ? "w-full md:w-[60px]"
            : "w-full md:w-[290px]",
        )}
      >
        <div
          className={cn(
            "flex shrink-0 items-center border-b border-sidebar-border py-3.5",
            sidebarCollapsed ? "justify-between px-3 md:flex-col md:gap-3" : "justify-between px-4",
          )}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm bg-sidebar-primary text-sidebar-primary-foreground">
              <Scale className="h-4 w-4" />
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <p className="font-sans text-base font-semibold leading-none tracking-tight">
                  LexPilot AI
                </p>
                <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.2em] text-sidebar-foreground/50">
                  Legal Analysis
                </p>
              </div>
            )}
          </div>

          <button
            type="button"
            data-testid="button-toggle-sidebar"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? "Expand document library" : "Collapse document library"}
            title={sidebarCollapsed ? "Expand library" : "Collapse library"}
            className="rounded p-1.5 text-sidebar-foreground/70 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        {sidebarCollapsed ? (
          <div className="hidden flex-1 flex-col items-center gap-3 py-4 md:flex">
            <button
              type="button"
              data-testid="button-open-upload-collapsed"
              onClick={() => setUploadOpen(true)}
              aria-label="Upload contract"
              title="Upload contract"
              className="flex h-9 w-9 items-center justify-center rounded-sm bg-sidebar-primary text-sidebar-primary-foreground transition-colors hover:bg-sidebar-primary/90"
            >
              <FileUp className="h-4 w-4" />
            </button>
            <div
              className="mt-1 text-center font-mono text-[10px] text-sidebar-foreground/60"
              title={`${docs.length} contracts on file`}
            >
              <p className="text-sm font-semibold text-sidebar-foreground">{docs.length}</p>
              <p className="text-[8px] uppercase tracking-wider">Docs</p>
            </div>
          </div>
        ) : (
          <>
            <div className="shrink-0 px-4 pt-3.5 space-y-2.5">
              <Button
                type="button"
                data-testid="button-open-upload"
                onClick={() => setUploadOpen(true)}
                className="w-full bg-sidebar-primary font-sans text-xs font-semibold text-sidebar-primary-foreground hover:bg-sidebar-primary/90"
              >
                <FileUp className="mr-2 h-3.5 w-3.5" />
                Upload Contract
              </Button>

              <nav
                aria-label="Workspace navigation"
                className="grid grid-cols-2 gap-1 rounded-sm border border-sidebar-border bg-sidebar-accent/40 p-0.5"
              >
                <button
                  type="button"
                  data-testid="nav-workspace-qa"
                  onClick={() => {
                    setWorkspaceMode("qa");
                    if (!isDesktopSplit && selectedId) setMobileTab("qa");
                  }}
                  className={cn(
                    "inline-flex items-center justify-center gap-1.5 rounded-sm px-2 py-1.5 font-sans text-[11px] font-medium transition-colors",
                    workspaceMode === "qa"
                      ? "bg-sidebar-primary text-sidebar-primary-foreground"
                      : "text-sidebar-foreground/75 hover:text-sidebar-foreground",
                  )}
                >
                  <MessageSquareText className="h-3.5 w-3.5" />
                  Q&amp;A
                </button>
                <button
                  type="button"
                  data-testid="nav-workspace-review"
                  onClick={() => {
                    setWorkspaceMode("review");
                    if (!isDesktopSplit && selectedId) setMobileTab("review");
                  }}
                  className={cn(
                    "inline-flex items-center justify-center gap-1.5 rounded-sm px-2 py-1.5 font-sans text-[11px] font-medium transition-colors",
                    workspaceMode === "review"
                      ? "bg-sidebar-primary text-sidebar-primary-foreground"
                      : "text-sidebar-foreground/75 hover:text-sidebar-foreground",
                  )}
                >
                  <ClipboardCheck className="h-3.5 w-3.5" />
                  Contract Review
                </button>
              </nav>
            </div>

            <div className="mt-3.5 grid shrink-0 grid-cols-2 border-y border-sidebar-border">
              <div className="border-r border-sidebar-border px-4 py-2.5">
                <p
                  className="font-sans text-xl font-semibold tabular-nums"
                  data-testid="text-total-documents"
                >
                  {isLoading ? "–" : formatNum(data?.totalDocuments ?? 0)}
                </p>
                <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-sidebar-foreground/50">
                  Contracts
                </p>
              </div>
              <div className="px-4 py-2.5">
                <p
                  className="font-sans text-xl font-semibold tabular-nums"
                  data-testid="text-total-pages"
                >
                  {isLoading ? "–" : formatNum(data?.totalPages ?? 0)}
                </p>
                <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-sidebar-foreground/50">
                  Pages on file
                </p>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2.5 max-h-[34vh] md:max-h-none">
              {isLoading ? (
                <div className="space-y-2 px-2">
                  {[0, 1, 2].map((i) => (
                    <Skeleton key={i} className="h-14 bg-sidebar-accent" />
                  ))}
                </div>
              ) : isError ? (
                <div
                  className="px-3 py-6 text-center text-xs"
                  data-testid="status-list-error"
                >
                  <p className="text-sidebar-foreground/80">
                    The library could not be loaded.
                  </p>
                  <button
                    data-testid="button-retry-list"
                    onClick={() => refetch()}
                    className="mt-2.5 inline-flex items-center gap-1.5 font-medium text-sidebar-primary hover:underline"
                  >
                    <RotateCw className="h-3.5 w-3.5" /> Retry
                  </button>
                </div>
              ) : docs.length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-sidebar-foreground/55">
                  No contracts uploaded yet.
                </p>
              ) : (
                <ul className="space-y-0.5">
                  {docs.map((d, i) => (
                    <li
                      key={d.id}
                      className="rise"
                      style={{ animationDelay: `${i * 35}ms` }}
                    >
                      <button
                        data-testid={`card-document-${d.id}`}
                        onClick={() => selectDocument(d.id)}
                        className={cn(
                          "group relative w-full rounded px-3 py-2 text-left transition-colors",
                          selectedId === d.id
                            ? "bg-sidebar-accent"
                            : "hover:bg-sidebar-accent/55",
                        )}
                      >
                        <span
                          className={cn(
                            "absolute left-0 top-2 bottom-2 w-0.5 rounded bg-sidebar-primary transition-transform origin-center",
                            selectedId === d.id ? "scale-y-100" : "scale-y-0",
                          )}
                        />
                        <div className="flex items-start justify-between gap-2">
                          <p className="line-clamp-2 font-sans text-[13px] font-medium leading-snug text-sidebar-foreground">
                            {d.title}
                          </p>
                          <span
                            className={cn(
                              "mt-0.5 shrink-0 rounded-sm px-1.5 py-px font-mono text-[9px] uppercase tracking-wider",
                              d.status === "ready"
                                ? "bg-sidebar-primary/15 text-sidebar-primary"
                                : "bg-sidebar-foreground/10 text-sidebar-foreground/70",
                            )}
                            data-testid={`status-document-${d.id}`}
                          >
                            {d.status}
                          </span>
                        </div>
                        <p className="mt-1 truncate font-mono text-[10px] text-sidebar-foreground/50">
                          {d.originalFilename}
                        </p>
                        <p className="mt-0.5 font-mono text-[10px] text-sidebar-foreground/50">
                          {d.pageCount} pp · {formatNum(d.totalChars)} ch · {formatBytes(d.fileSizeBytes)}
                        </p>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <p className="shrink-0 border-t border-sidebar-border px-4 py-2.5 text-[10.5px] leading-relaxed text-sidebar-foreground/50">
              Educational prototype for fictional contracts — not legal advice. Citation checks confirm text presence, not legal accuracy.
            </p>
          </>
        )}
      </aside>

      {/* Main Workspace Area */}
      <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {selectedId && selectedDoc ? (
          isDesktopSplit ? (
            <ResizablePanelGroup
              direction="horizontal"
              autoSaveId="lexpilot-workspace-split"
              className="h-full min-h-0 w-full"
            >
              <ResizablePanel defaultSize={58} minSize={35} className="min-h-0">
                <DocumentViewer
                  key={`viewer-${selectedId}`}
                  id={selectedId}
                  citationJump={citationJump}
                  onDelete={() => setPendingDelete(selectedDoc)}
                />
              </ResizablePanel>
              <ResizableHandle
                withHandle
                className="bg-border transition-colors hover:bg-sidebar-primary/60"
              />
              <ResizablePanel defaultSize={42} minSize={28} className="min-h-0">
                {workspaceMode === "review" ? (
                  <ContractReviewPanel
                    key={`review-${selectedId}`}
                    documentId={selectedId}
                    documentTitle={selectedDoc.title}
                    onSelectCitation={handleSelectCitation}
                  />
                ) : (
                  <QaPanel
                    key={`qa-${selectedId}`}
                    documentId={selectedId}
                    documentTitle={selectedDoc.title}
                    onSelectCitation={handleSelectCitation}
                  />
                )}
              </ResizablePanel>
            </ResizablePanelGroup>
          ) : (
            <div className="flex h-full min-h-0 flex-col">
              <div className="flex shrink-0 border-b border-border bg-background px-4 py-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setMobileTab("reader")}
                  className={cn(
                    "inline-flex flex-1 items-center justify-center gap-1.5 rounded-sm py-1.5 text-xs font-medium transition-colors",
                    mobileTab === "reader"
                      ? "bg-primary text-primary-foreground"
                      : "bg-secondary/60 text-foreground",
                  )}
                >
                  <BookOpen className="h-3.5 w-3.5" /> Reader
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWorkspaceMode("qa");
                    setMobileTab("qa");
                  }}
                  className={cn(
                    "inline-flex flex-1 items-center justify-center gap-1.5 rounded-sm py-1.5 text-xs font-medium transition-colors",
                    mobileTab === "qa"
                      ? "bg-primary text-primary-foreground"
                      : "bg-secondary/60 text-foreground",
                  )}
                >
                  <MessageSquareText className="h-3.5 w-3.5" /> Q&amp;A
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWorkspaceMode("review");
                    setMobileTab("review");
                  }}
                  className={cn(
                    "inline-flex flex-1 items-center justify-center gap-1.5 rounded-sm py-1.5 text-xs font-medium transition-colors",
                    mobileTab === "review"
                      ? "bg-primary text-primary-foreground"
                      : "bg-secondary/60 text-foreground",
                  )}
                >
                  <ClipboardCheck className="h-3.5 w-3.5" /> Review
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-hidden">
                {mobileTab === "reader" ? (
                  <DocumentViewer
                    key={`viewer-${selectedId}`}
                    id={selectedId}
                    citationJump={citationJump}
                    onDelete={() => setPendingDelete(selectedDoc)}
                  />
                ) : mobileTab === "review" ? (
                  <ContractReviewPanel
                    key={`review-${selectedId}`}
                    documentId={selectedId}
                    documentTitle={selectedDoc.title}
                    onSelectCitation={handleSelectCitation}
                  />
                ) : (
                  <QaPanel
                    key={`qa-${selectedId}`}
                    documentId={selectedId}
                    documentTitle={selectedDoc.title}
                    onSelectCitation={handleSelectCitation}
                  />
                )}
              </div>
            </div>
          )
        ) : (
          <div className="flex h-full flex-1 items-center justify-center overflow-y-auto p-6 sm:p-10">
            <div className="rise w-full max-w-xl">
              <div className="text-center">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-sm bg-primary/10 text-accent">
                  <BookOpen className="h-5 w-5" strokeWidth={1.75} />
                </div>
                <p className="mt-4 font-mono text-[10px] uppercase tracking-[0.22em] text-accent">
                  LexPilot AI · Reading Desk
                </p>
                <h1 className="mt-1.5 font-sans text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                  {docs.length > 0
                    ? "Open a contract or upload a new PDF"
                    : "Upload your first contract to begin"}
                </h1>
                <p className="mx-auto mt-2.5 max-w-md text-sm leading-relaxed text-muted-foreground">
                  Inspect extracted pages verbatim alongside grounded Q&amp;A backed by clickable, text-verified citations.
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                  <Button
                    type="button"
                    data-testid="button-welcome-upload"
                    onClick={() => setUploadOpen(true)}
                    className="bg-sidebar-primary font-sans text-xs font-semibold text-sidebar-primary-foreground hover:bg-sidebar-primary/90"
                  >
                    <FileUp className="mr-2 h-4 w-4" />
                    Upload Contract
                  </Button>
                  {sidebarCollapsed && docs.length > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setSidebarCollapsed(false)}
                      className="font-sans text-xs"
                    >
                      <PanelLeftOpen className="mr-2 h-4 w-4" />
                      Show Library
                    </Button>
                  )}
                </div>
              </div>

              {docs.length > 0 && (
                <div className="mt-8 border-t border-border pt-6">
                  <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                    Contracts on file ({docs.length})
                  </p>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {docs.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        data-testid={`button-welcome-select-${d.id}`}
                        onClick={() => selectDocument(d.id)}
                        className="group flex items-start justify-between gap-3 rounded-sm border border-card-border bg-card p-3.5 text-left transition-colors hover:border-primary/50 hover:bg-background"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <FileText className="h-4 w-4 shrink-0 text-accent" />
                            <p className="truncate font-sans text-sm font-medium text-foreground">
                              {d.title}
                            </p>
                          </div>
                          <p className="mt-1 font-mono text-[10.5px] text-muted-foreground">
                            {d.pageCount} pp · {formatNum(d.totalChars)} chars · {formatBytes(d.fileSizeBytes)}
                          </p>
                        </div>
                        <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      <UploadContractDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        onUploaded={(doc) => selectDocument(doc.id)}
      />

      <AlertDialog
        open={!!pendingDelete}
        onOpenChange={(o) => {
          if (!o && !deleteDocument.isPending) setPendingDelete(null);
        }}
      >
        <AlertDialogContent className="font-sans">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-sans text-lg font-semibold">
              Delete this contract?
            </AlertDialogTitle>
            <AlertDialogDescription>
              “{pendingDelete?.title}” will be permanently removed, along with its{" "}
              {pendingDelete?.pageCount} extracted page(s) and any Q&amp;A history. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              data-testid="button-cancel-delete"
              disabled={deleteDocument.isPending}
            >
              Keep it
            </AlertDialogCancel>
            <AlertDialogAction
              data-testid="button-confirm-delete"
              disabled={deleteDocument.isPending}
              onClick={(e) => {
                e.preventDefault();
                confirmDelete();
              }}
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
