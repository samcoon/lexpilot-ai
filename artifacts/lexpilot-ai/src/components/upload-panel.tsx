import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getListDocumentsQueryKey } from "@workspace/api-client-react";
import type { DocumentSummary, ErrorResponse } from "@workspace/api-client-react";
import { FileUp, FileText, X, AlertTriangle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { formatBytes } from "@/lib/format";
import { cn } from "@/lib/utils";

const MAX_BYTES = 10 * 1024 * 1024;

interface UploadContractDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUploaded: (doc: DocumentSummary) => void;
}

export function UploadContractDialog({
  open,
  onOpenChange,
  onUploaded,
}: UploadContractDialogProps) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function resetForm() {
    setFile(null);
    setTitle("");
    setError(null);
    setDrag(false);
    if (inputRef.current) inputRef.current.value = "";
  }

  function handleOpenChange(nextOpen: boolean) {
    if (busy) return;
    if (!nextOpen) resetForm();
    onOpenChange(nextOpen);
  }

  function pick(f: File | undefined | null) {
    setError(null);
    if (!f) return;
    if (f.type && f.type !== "application/pdf" && !f.name.toLowerCase().endsWith(".pdf")) {
      setError("Only PDF files are accepted. Please choose a text-based .pdf contract.");
      return;
    }
    if (f.size > MAX_BYTES) {
      setError(`This file is ${formatBytes(f.size)}. The limit is 10 MB.`);
      return;
    }
    setFile(f);
  }

  async function submit() {
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (title.trim()) fd.append("title", title.trim());
      const res = await fetch("/api/documents/upload", {
        method: "POST",
        body: fd,
        credentials: "include",
      });
      if (!res.ok) {
        let msg = `Upload failed (HTTP ${res.status}).`;
        try {
          const body = (await res.json()) as ErrorResponse;
          if (body?.error) msg = body.error;
        } catch {
          /* non-JSON */
        }
        setError(msg);
        return;
      }
      const doc = (await res.json()) as DocumentSummary;
      await qc.invalidateQueries({ queryKey: getListDocumentsQueryKey() });
      toast({
        title: "Contract ingested",
        description: `"${doc.title}" — ${doc.pageCount} page${doc.pageCount === 1 ? "" : "s"} extracted.`,
      });
      resetForm();
      onOpenChange(false);
      onUploaded(doc);
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md font-sans">
        <DialogHeader>
          <div className="flex items-center justify-between pr-6">
            <DialogTitle className="font-sans text-lg font-semibold tracking-tight">
              Upload Contract
            </DialogTitle>
            <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
              PDF · 10 MB · 50 pp
            </span>
          </div>
          <DialogDescription className="text-xs leading-relaxed">
            Upload a text-based fictional PDF contract. Pages are extracted and stored for reading and grounded Q&amp;A.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 pt-1">
          <div
            data-testid="dropzone-upload"
            role="button"
            tabIndex={0}
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              pick(e.dataTransfer.files?.[0]);
            }}
            className={cn(
              "group relative cursor-pointer overflow-hidden rounded-md border border-dashed px-4 py-6 text-center transition-all duration-200",
              drag
                ? "border-primary bg-primary/5 scale-[1.01]"
                : "border-border bg-background/60 hover:border-primary/60 hover:bg-background",
            )}
          >
            <input
              ref={inputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              data-testid="input-file"
              onChange={(e) => pick(e.target.files?.[0])}
            />
            {file ? (
              <div className="flex items-center gap-3 text-left">
                <FileText className="h-8 w-8 shrink-0 text-primary" />
                <div className="min-w-0 flex-1">
                  <p
                    className="truncate text-sm font-medium text-foreground"
                    data-testid="text-selected-file"
                  >
                    {file.name}
                  </p>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    {formatBytes(file.size)}
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="button-clear-file"
                  onClick={(e) => {
                    e.stopPropagation();
                    setFile(null);
                    if (inputRef.current) inputRef.current.value = "";
                  }}
                  className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
                  aria-label="Remove file"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <>
                <FileUp
                  className={cn(
                    "mx-auto h-6 w-6 text-primary transition-transform duration-300",
                    drag ? "-translate-y-1" : "group-hover:-translate-y-0.5",
                  )}
                />
                <p className="mt-2 text-sm font-medium text-foreground">
                  {drag ? "Release to select PDF" : "Drop a PDF here, or click to browse"}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Text-based PDFs only. Scanned, corrupted, or encrypted files are rejected.
                </p>
              </>
            )}
            {busy && (
              <div className="absolute inset-x-0 bottom-0 h-0.5 overflow-hidden">
                <div className="sweep h-full w-1/3 bg-primary" />
              </div>
            )}
          </div>

          <Input
            data-testid="input-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Custom title (optional)"
            disabled={busy}
            className="h-9 bg-background text-sm"
          />

          {error && (
            <div
              data-testid="status-upload-error"
              className="rise flex gap-2 rounded-sm border border-destructive/40 bg-destructive/5 p-2.5 text-xs text-destructive"
            >
              <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => handleOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              data-testid="button-upload"
              disabled={!file || busy}
              onClick={submit}
              className="bg-sidebar-primary text-sidebar-primary-foreground hover:bg-sidebar-primary/90"
            >
              {busy ? "Extracting pages…" : "Ingest Contract"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
