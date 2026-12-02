"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ActionSheet, ErrorBanner } from "@/components/admin/kit";
import { formatPaise } from "@/lib/gst/register-format";
import { sendJson } from "@/lib/retail/client";
import { fetchPreviewBlob, rupeesToPaise } from "@/lib/service-invoices/client";
import { formatDotDate, itemsTotal, longMonth, parseItems } from "@/lib/service-invoices/rules";
import type { NextInvoiceable } from "@/lib/service-invoices/types";
import PdfPreview from "./PdfPreview";

interface Row { description: string; rupees: string }
interface Section { name: string; rows: Row[] }

const blankRow = (): Row => ({ description: "", rupees: "" });
const input = "mt-1 w-full rounded-xl border border-cb-border bg-cb-white px-3 py-2 text-base";

export default function ReimbursementCard({ next, onIssued }: { next: NextInvoiceable; onIssued: () => Promise<unknown> | void }) {
  const [sections, setSections] = useState<Section[]>([{ name: "", rows: [blankRow()] }]);
  const [confirming, setConfirming] = useState(false);
  const [preview, setPreview] = useState<Blob | null>(null);

  const flat = sections.flatMap((s) =>
    s.rows.map((r) => ({ section: s.name, description: r.description, amountPaise: rupeesToPaise(r.rupees) ?? 0 })),
  );
  const parsed = parseItems(flat);
  const total = itemsTotal(flat);

  const issue = useMutation({
    mutationFn: () => sendJson("/api/admin/services/reimbursements", { month: next.month, items: parsed.ok ? parsed.items : [] }),
    onSuccess: () => {
      setConfirming(false);
      return onIssued();
    },
    onError: () => setConfirming(false),
  });
  const previewMut = useMutation({
    mutationFn: () => fetchPreviewBlob({ kind: "reimbursement", month: next.month, items: parsed.ok ? parsed.items : [] }),
    onSuccess: setPreview,
  });
  const change = (fn: (s: Section[]) => Section[]) => {
    setSections(fn);
    issue.reset();
    previewMut.reset();
    setPreview(null);
  };
  const setRow = (si: number, ri: number, patch: Partial<Row>) =>
    change((all) => all.map((s, i) => (i !== si ? s : { ...s, rows: s.rows.map((r, j) => (j === ri ? { ...r, ...patch } : r)) })));

  return (
    <section data-testid="next-reimbursement" className="rounded-2xl border border-cb-border bg-cb-white p-4">
      <h2 className="font-semibold text-cb-fg">Reimbursement invoice for {longMonth(next.month)}</h2>
      <p className="mt-0.5 text-sm text-cb-muted-fg">
        No. {next.invoiceNumber} · dated {formatDotDate(next.invoiceDate)}
      </p>
      <p className="mt-0.5 text-sm text-cb-muted-fg">{next.detail}</p>
      {sections.map((s, si) => (
        <fieldset key={si} className="mt-4 rounded-xl border border-cb-border p-3">
          <label htmlFor={`reimb-event-${si}`} className="block text-sm font-medium text-cb-fg">Event</label>
          <input
            id={`reimb-event-${si}`}
            aria-label={`Event ${si + 1}`}
            value={s.name}
            maxLength={200}
            onChange={(e) => change((all) => all.map((x, i) => (i === si ? { ...x, name: e.target.value } : x)))}
            className={input}
          />
          {s.rows.map((r, ri) => (
            <div key={ri} className="mt-3 flex gap-2">
              <input
                aria-label={`Item ${si + 1}.${ri + 1} description`}
                placeholder="Description"
                value={r.description}
                maxLength={200}
                onChange={(e) => setRow(si, ri, { description: e.target.value })}
                className="min-w-0 flex-1 rounded-xl border border-cb-border bg-cb-white px-3 py-2 text-base"
              />
              <input
                aria-label={`Item ${si + 1}.${ri + 1} amount (₹)`}
                placeholder="₹"
                inputMode="decimal"
                value={r.rupees}
                onChange={(e) => setRow(si, ri, { rupees: e.target.value })}
                className="w-28 rounded-xl border border-cb-border bg-cb-white px-3 py-2 text-base"
              />
            </div>
          ))}
          <Button
            variant="outline"
            className="mt-3 rounded-full"
            onClick={() => change((all) => all.map((x, i) => (i === si ? { ...x, rows: [...x.rows, blankRow()] } : x)))}
          >
            Add item
          </Button>
        </fieldset>
      ))}
      <Button variant="outline" className="mt-3 rounded-full" onClick={() => change((all) => [...all, { name: "", rows: [blankRow()] }])}>
        Add event
      </Button>
      <p className="mt-3 text-sm font-semibold text-cb-fg">Total: {formatPaise(total)}</p>
      {!parsed.ok && <p className="mt-1 text-sm text-cb-muted-fg">{parsed.error}</p>}
      {issue.isError && <div className="mt-3"><ErrorBanner message={(issue.error as Error).message} /></div>}
      {previewMut.isError && <div className="mt-3"><ErrorBanner message={(previewMut.error as Error).message} /></div>}
      <div className="mt-4 flex gap-2">
        <Button
          variant="outline"
          className="flex-1 rounded-full"
          disabled={!parsed.ok || previewMut.isPending}
          onClick={() => previewMut.mutate()}
        >
          Preview
        </Button>
        <Button
          className="flex-1 rounded-full"
          disabled={!next.open || !parsed.ok || issue.isPending}
          onClick={() => setConfirming(true)}
        >
          Issue reimbursement
        </Button>
      </div>
      {!next.open && (
        <p className="mt-2 text-center text-sm text-cb-muted-fg">Can be invoiced from {formatDotDate(next.opensOn)}</p>
      )}
      {preview && (
        <div className="mt-4">
          <PdfPreview source={{ blob: preview }} onClose={() => setPreview(null)} />
        </div>
      )}
      <ActionSheet open={confirming} onOpenChange={setConfirming} title={`Issue invoice ${next.invoiceNumber}?`}>
        <p className="text-sm text-cb-fg">
          {longMonth(next.month)}, dated {formatDotDate(next.invoiceDate)}, total {formatPaise(total)}. The number is used up once issued.
        </p>
        <Button className="mt-4 w-full rounded-full" disabled={issue.isPending} onClick={() => issue.mutate()}>
          Confirm and issue
        </Button>
      </ActionSheet>
    </section>
  );
}
