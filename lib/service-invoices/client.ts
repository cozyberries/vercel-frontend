/** Browser helpers for the services admin page. */

/** Rupees typed as "150000.50" to paise; null when it is not a positive amount with at most 2 decimals. */
export function rupeesToPaise(text: string): number | null {
  if (!/^\d+(\.\d{1,2})?$/.test(text.trim())) return null;
  const paise = Math.round(Number(text) * 100);
  return paise > 0 ? paise : null;
}

/** POSTs a draft to the preview route and returns the PDF; errors carry the API's `{error}` message. */
export async function fetchPreviewBlob(body: unknown): Promise<Blob> {
  const res = await fetch("/api/admin/services/preview", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || "Could not build the preview");
  }
  return res.blob();
}
