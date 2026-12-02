"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

export type PdfSource = { url: string } | { blob: Blob };

async function loadBytes(source: PdfSource): Promise<ArrayBuffer> {
  if ("blob" in source) return source.blob.arrayBuffer();
  const res = await fetch(source.url, { credentials: "same-origin", cache: "no-store" });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || "Could not load the PDF");
  }
  return res.arrayBuffer();
}

/** Loads pdf.js on demand so the storefront bundle never carries it. */
async function loadPdfjs() {
  const pdfjs = await import("pdfjs-dist");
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

  useEffect(() => {
    let cancelled = false;
    setState("loading");
    (async () => {
      try {
        const [pdfjs, data] = await Promise.all([loadPdfjs(), loadBytes(source)]);
        const doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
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
          if (ctx) {
            await page.render({
              canvasContext: ctx,
              viewport: page.getViewport({ scale: scale * ratio }),
            }).promise;
          }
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
    };
  }, [source]);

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
