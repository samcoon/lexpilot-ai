import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getListDocumentsQueryKey } from "@workspace/api-client-react";
import type { DocumentSummary, ErrorResponse } from "@workspace/api-client-react";
import { FileUp, FileText, X, AlertTriangle, CheckCircle2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { formatBytes } from "@/lib/format";
import { cn } from "@/lib/utils";

const MAX_BYTES = 10 * 1024 * 1024;

export function UploadPanel({ onUploaded }: { onUploaded: (doc: DocumentSummary) => void }) {
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  function pick(f: File | undefined | null) {
    setError(null);
    setSuccess(null);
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
    if (!file) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (title.trim()) fd.append("title", title.trim());
      const res = await fetch("/api/documents/upload", { method: "POST", body: fd, credentials: "include" });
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
      setSuccess(`"${doc.title}" ingested — ${doc.pageCount} page${doc.pageCount === 1 ? "" : "s"} extracted.`);
      setFile(null);
      setTitle("");
      if (inputRef.current) inputRef.current.value = "";
      onUploaded(doc);
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-md border border-sidebar-border bg-sidebar-accent/40 p-4">
      <div className="flex items-baseline justify-between mb-3">
        <h2 className="font-display text-lg text-sidebar-foreground">File a contract</h2>
        <span className="font-mono text-[10px] uppercase tracking-widest text-sidebar-foreground/50">PDF · 10 MB · 50 pp</span>
      </div>

      <div
        data-testid="dropzone-upload"
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") inputRef.current?.click(); }}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files?.[0]); }}
        className={cn(
          "group relative cursor-pointer overflow-hidden rounded-md border border-dashed px-4 py-5 text-center transition-all duration-200",
          drag ? "border-sidebar-primary bg-sidebar-primary/10 scale-[1.01]" : "border-sidebar-foreground/25 hover:border-sidebar-primary/70 hover:bg-sidebar-foreground/5",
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
            <FileText className="h-8 w-8 shrink-0 text-sidebar-primary" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-sidebar-foreground" data-testid="text-selected-file">{file.name}</p>
              <p className="font-mono text-[11px] text-sidebar-foreground/55">{formatBytes(file.size)}</p>
            </div>
            <button
              type="button"
              data-testid="button-clear-file"
              onClick={(e) => { e.stopPropagation(); setFile(null); if (inputRef.current) inputRef.current.value = ""; }}
              className="rounded p-1 text-sidebar-foreground/60 hover:bg-sidebar-foreground/10 hover:text-sidebar-foreground"
              aria-label="Remove file"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <>
            <FileUp className={cn("mx-auto h-6 w-6 text-sidebar-primary transition-transform duration-300", drag ? "-translate-y-1" : "group-hover:-translate-y-0.5")} />
            <p className="mt-2 text-sm text-sidebar-foreground">{drag ? "Release to file" : "Drop a PDF, or browse"}</p>
            <p className="mt-1 text-[11px] text-sidebar-foreground/50">Text-based PDFs only. Scanned or encrypted files are rejected.</p>
          </>
        )}
        {busy && <div className="absolute inset-x-0 bottom-0 h-0.5 overflow-hidden"><div className="sweep h-full w-1/3 bg-sidebar-primary" /></div>}
      </div>

      <Input
        data-testid="input-title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Custom title (optional)"
        className="mt-3 h-9 border-sidebar-border bg-sidebar text-sidebar-foreground placeholder:text-sidebar-foreground/40"
      />
      <Button
        data-testid="button-upload"
        disabled={!file || busy}
        onClick={submit}
        className="mt-3 w-full bg-sidebar-primary text-sidebar-primary-foreground hover:bg-sidebar-primary/90"
      >
        {busy ? "Extracting pages…" : "Ingest contract"}
      </Button>

      {error && (
        <div data-testid="status-upload-error" className="rise mt-3 flex gap-2 rounded border border-[hsl(352_50%_55%/.5)] bg-[hsl(352_50%_40%/.18)] p-2.5 text-xs text-[hsl(352_70%_85%)]">
          <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div data-testid="status-upload-success" className="rise mt-3 flex gap-2 rounded border border-sidebar-primary/40 bg-sidebar-primary/10 p-2.5 text-xs text-sidebar-foreground">
          <CheckCircle2 className="mt-px h-3.5 w-3.5 shrink-0 text-sidebar-primary" />
          <span>{success}</span>
        </div>
      )}
    </section>
  );
}
