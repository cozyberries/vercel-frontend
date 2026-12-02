"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

export type PdfSource = { url: string } | { blob: Blob };

async function loadBytes(blob: Blob | undefined, url: string | undefined, signal: AbortSignal): Promise<ArrayBuffer> {
  if (blob) return blob.arrayBuffer();
  const res = await fetch(url!, { credentials: "same-origin", cache: "no-store", signal });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || "Could not load the PDF");
  }
  return res.arrayBuffer();
}

/** Loads pdf.js on demand so the storefront bundle never carries it. */
async function loadPdfjs() {
  const pdfjs = await import(/* webpackChunkName: "pdfjs" */ "pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  return pdfjs;
}

/** Renders every page of a PDF to canvases at the container width. */
export default function PdfPreview({
  source,
  onClose,
  downloadHref,
}: {
  source: PdfSource;
  onClose: () => void;
  downloadHref?: string;
}) {
  const pagesRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [message, setMessage] = useState("");

  const blob = "blob" in source ? source.blob : undefined;
  const url = "url" in source ? source.url : undefined;

  useEffect(() => {
    let cancelled = false;
    const abort = new AbortController();
    let task: { destroy: () => unknown } | null = null;
    let renderTask: { cancel: () => void } | null = null;
    setState("loading");
    (async () => {
      try {
        const [pdfjs, data] = await Promise.all([loadPdfjs(), loadBytes(blob, url, abort.signal)]);
        if (cancelled) return;
        const loading = pdfjs.getDocument({ data: new Uint8Array(data) });
        task = loading;
        const doc = await loading.promise;
        const host = pagesRef.current;
        if (cancelled || !host) return;
        host.replaceChildren();
        const width = host.clientWidth || 320;
        for (let n = 1; n <= doc.numPages; n++) {
          const page = await doc.getPage(n);
          if (cancelled) return;
          const base = page.getViewport({ scale: 1 });
          const scale = width / base.width;
          const viewport = page.getViewport({ scale });
          const ratio = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
          const canvas = document.createElement("canvas");
          canvas.width = Math.floor(viewport.width * ratio);
          canvas.height = Math.floor(viewport.height * ratio);
          canvas.style.width = "100%";
          canvas.style.height = "auto";
          canvas.className = "mb-3 block rounded border border-cb-border bg-white";
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("Could not draw the PDF in this browser");
          const rendering = page.render({
            canvasContext: ctx,
            viewport: page.getViewport({ scale: scale * ratio }),
          });
          renderTask = rendering;
          await rendering.promise;
          if (cancelled) return;
          host.appendChild(canvas);
        }
        if (!cancelled) setState("ready");
      } catch (e) {
        if (cancelled) return;
        setMessage(e instanceof Error && e.message ? e.message : "Could not show the PDF");
        setState("error");
      }
    })();
    return () => {
      cancelled = true;
      abort.abort();
      try { renderTask?.cancel(); } catch { /* already finished */ }
      try { void task?.destroy(); } catch { /* already destroyed */ }
    };
  }, [blob, url]);

  return (
    <div data-testid="pdf-preview" className="rounded-2xl border border-cb-border bg-cb-white p-3">
      <div className="mb-2 flex items-center justify-end gap-2">
        {downloadHref && (
          <Button asChild variant="outline" className="rounded-full">
            <a href={downloadHref}>Download</a>
          </Button>
        )}
        <Button variant="outline" className="rounded-full" onClick={onClose}>
          Close
        </Button>
      </div>
      {state === "loading" && <p className="py-6 text-center text-sm text-cb-muted-fg">Loading preview…</p>}
      {state === "error" && (
        <p role="alert" className="py-6 text-center text-sm text-red-700">
          {message}
        </p>
      )}
      <div ref={pagesRef} className="max-h-[70vh] overflow-auto" />
    </div>
  );
}
