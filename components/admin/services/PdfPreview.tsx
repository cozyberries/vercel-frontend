"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

export type PdfSource = { url: string } | { blob: Blob };

/** Zoom steps, as CSS pixels per PDF point (1 = 100%, an A4 page 595 px wide). */
export const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3] as const;
/** Below this the invoice text is too small to read, so "auto" never goes lower. */
export const MIN_AUTO_ZOOM = 1;
/** iOS Safari refuses canvases above ~16.7M pixels; stay under it. */
export const MAX_CANVAS_PIXELS = 16_000_000;

type PdfDoc = {
  numPages: number;
  getPage: (n: number) => Promise<{
    getViewport: (o: { scale: number }) => { width: number; height: number };
    render: (o: { canvasContext: CanvasRenderingContext2D; viewport: unknown }) => { promise: Promise<unknown>; cancel?: () => void };
  }>;
};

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

/** Zoom that makes a page `pageWidth` points wide fill `boxWidth` CSS pixels. */
export function fitZoom(boxWidth: number, pageWidth: number): number {
  if (!(boxWidth > 0) || !(pageWidth > 0)) return MIN_AUTO_ZOOM;
  return boxWidth / pageWidth;
}

/** Device pixel ratio to draw at, lowered when the bitmap would exceed MAX_CANVAS_PIXELS. */
export function drawRatio(cssWidth: number, cssHeight: number, deviceRatio: number): number {
  const area = cssWidth * cssHeight;
  if (!(area > 0)) return deviceRatio;
  return Math.min(deviceRatio, Math.sqrt(MAX_CANVAS_PIXELS / area));
}

export function nextZoom(current: number, direction: 1 | -1): number {
  if (direction > 0) return ZOOM_STEPS.find((z) => z > current + 1e-6) ?? ZOOM_STEPS[ZOOM_STEPS.length - 1];
  return [...ZOOM_STEPS].reverse().find((z) => z < current - 1e-6) ?? ZOOM_STEPS[0];
}

/**
 * Renders every page of a PDF to canvases. Opens at "fit width, but never below 100%",
 * so a phone scrolls sideways instead of shrinking the text; −/+/Fit change the zoom.
 */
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
  const [doc, setDoc] = useState<PdfDoc | null>(null);
  const [zoom, setZoom] = useState<number | null>(null); // null = auto
  const [shownZoom, setShownZoom] = useState<number | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [message, setMessage] = useState("");

  const blob = "blob" in source ? source.blob : undefined;
  const url = "url" in source ? source.url : undefined;

  // Load the document once per source.
  useEffect(() => {
    let cancelled = false;
    const abort = new AbortController();
    let task: { destroy: () => unknown } | null = null;
    setState("loading");
    pagesRef.current?.replaceChildren();
    setDoc(null);
    setZoom(null);
    (async () => {
      try {
        const [pdfjs, data] = await Promise.all([loadPdfjs(), loadBytes(blob, url, abort.signal)]);
        if (cancelled) return;
        const loading = pdfjs.getDocument({ data: new Uint8Array(data) });
        task = loading;
        const loaded = (await loading.promise) as unknown as PdfDoc;
        if (!cancelled) setDoc(loaded);
      } catch (e) {
        if (cancelled) return;
        setMessage(e instanceof Error && e.message ? e.message : "Could not show the PDF");
        setState("error");
      }
    })();
    return () => {
      cancelled = true;
      abort.abort();
      try { void task?.destroy(); } catch { /* already destroyed */ }
    };
  }, [blob, url]);

  // Draw the pages whenever the document or the zoom changes.
  useEffect(() => {
    if (!doc) return;
    let cancelled = false;
    let renderTask: { cancel?: () => void } | null = null;
    (async () => {
      try {
        const host = pagesRef.current;
        if (!host) return;
        const canvases: HTMLCanvasElement[] = [];
        let used = zoom;
        for (let n = 1; n <= doc.numPages; n++) {
          const page = await doc.getPage(n);
          if (cancelled) return;
          const base = page.getViewport({ scale: 1 });
          if (used === null) used = Math.max(MIN_AUTO_ZOOM, fitZoom(host.clientWidth, base.width));
          const viewport = page.getViewport({ scale: used });
          const device = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
          const ratio = drawRatio(viewport.width, viewport.height, device);
          const canvas = document.createElement("canvas");
          canvas.width = Math.floor(viewport.width * ratio);
          canvas.height = Math.floor(viewport.height * ratio);
          canvas.style.width = `${Math.floor(viewport.width)}px`;
          canvas.style.height = `${Math.floor(viewport.height)}px`;
          canvas.style.maxWidth = "none";
          canvas.className = "mb-3 block rounded border border-cb-border bg-white";
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("Could not draw the PDF in this browser");
          const rendering = page.render({ canvasContext: ctx, viewport: page.getViewport({ scale: used * ratio }) });
          renderTask = rendering;
          await rendering.promise;
          if (cancelled) return;
          canvases.push(canvas);
        }
        host.replaceChildren(...canvases);
        setShownZoom(used);
        setState("ready");
      } catch (e) {
        if (cancelled) return;
        setMessage(e instanceof Error && e.message ? e.message : "Could not show the PDF");
        setState("error");
      }
    })();
    return () => {
      cancelled = true;
      try { renderTask?.cancel?.(); } catch { /* already finished */ }
    };
  }, [doc, zoom]);

  const current = zoom ?? shownZoom ?? MIN_AUTO_ZOOM;
  const fit = async () => {
    const host = pagesRef.current;
    if (!doc || !host) return;
    const page = await doc.getPage(1);
    // Leave room for a vertical scrollbar so "Fit" does not add a sideways one.
    setZoom(fitZoom(host.clientWidth - 16, page.getViewport({ scale: 1 }).width));
  };

  return (
    <div data-testid="pdf-preview" className="rounded-2xl border border-cb-border bg-cb-white p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1" role="group" aria-label="Zoom">
          <Button
            variant="outline"
            size="sm"
            className="h-9 w-9 rounded-full p-0"
            aria-label="Zoom out"
            disabled={state !== "ready" || current <= ZOOM_STEPS[0] + 1e-6}
            onClick={() => setZoom(nextZoom(current, -1))}
          >
            −
          </Button>
          <span className="min-w-[3.5rem] text-center text-sm tabular-nums text-cb-fg" aria-live="polite">
            {Math.round(current * 100)}%
          </span>
          <Button
            variant="outline"
            size="sm"
            className="h-9 w-9 rounded-full p-0"
            aria-label="Zoom in"
            disabled={state !== "ready" || current >= ZOOM_STEPS[ZOOM_STEPS.length - 1] - 1e-6}
            onClick={() => setZoom(nextZoom(current, 1))}
          >
            +
          </Button>
          <Button variant="outline" size="sm" className="h-9 rounded-full" disabled={state !== "ready"} onClick={fit}>
            Fit
          </Button>
        </div>
        <div className="flex items-center gap-2">
          {downloadHref && (
            <Button asChild variant="outline" className="rounded-full">
              <a href={downloadHref}>Download</a>
            </Button>
          )}
          <Button variant="outline" className="rounded-full" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
      {state === "loading" && <p className="py-6 text-center text-sm text-cb-muted-fg">Loading preview…</p>}
      {state === "error" && (
        <p role="alert" className="py-6 text-center text-sm text-red-700">
          {message}
        </p>
      )}
      <div ref={pagesRef} data-testid="pdf-pages" className="max-h-[75vh] overflow-auto overscroll-contain" />
    </div>
  );
}
