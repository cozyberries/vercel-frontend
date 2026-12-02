"use client";

import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ActionSheet, ErrorBanner } from "@/components/admin/kit";
import { formatPaise } from "@/lib/gst/register-format";
import { sendJson } from "@/lib/retail/client";
import { fetchPreviewBlob, rupeesToPaise } from "@/lib/service-invoices/client";
import { formatDotDate, itemsTotal, longMonth, parseItems } from "@/lib/service-invoices/rules";
import type { NextInvoiceable } from "@/lib/service-invoices/types";
import PdfPreview from "./PdfPreview";

interface Row { id: number; description: string; rupees: string }
interface Section { id: number; name: string; rows: Row[] }

const input = "mt-1 w-full rounded-xl border border-cb-border bg-cb-white px-3 py-2 text-base";

export default function ReimbursementCard({ next, onIssued }: { next: NextInvoiceable; onIssued: () => Promise<unknown> | void }) {
  const ids = useRef(2);
  const newId = () => ++ids.current;
  const [sections, setSections] = useState<Section[]>([{ id: 1, name: "", rows: [{ id: 2, description: "", rupees: "" }] }]);
  const [confirming, setConfirming] = useState(false);
  const [preview, setPreview] = useState<Blob | null>(null);
  const version = useRef(0);

  const allRows = sections.flatMap((s) => s.rows);
  const badAmount = allRows.some((r) => r.rupees.trim() !== "" && rupeesToPaise(r.rupees) === null);
  // Unparseable text stays NaN so parseItems rejects it instead of it passing as 0.
  const flat = sections.flatMap((s) =>
    s.rows.map((r) => ({ section: s.name, description: r.description, amountPaise: rupeesToPaise(r.rupees) ?? NaN })),
  );
  const parsed = parseItems(flat);
  const total = itemsTotal(flat.filter((i) => Number.isFinite(i.amountPaise)));

  const issue = useMutation({
    mutationFn: () => sendJson("/api/admin/services/reimbursements", { month: next.month, items: parsed.ok ? parsed.items : [] }),
    onSuccess: () => {
      setConfirming(false);
      return onIssued();
    },
    onError: () => setConfirming(false),
  });
  const previewMut = useMutation({
    mutationFn: async () => {
      const v = version.current;
      return { v, blob: await fetchPreviewBlob({ kind: "reimbursement", month: next.month, items: parsed.ok ? parsed.items : [] }) };
    },
    // An edit made while the request was in flight bumps the version, so the stale PDF is dropped.
    onSuccess: ({ v, blob }) => {
      if (v === version.current) setPreview(blob);
    },
  });
  const change = (fn: (s: Section[]) => Section[]) => {
    setSections(fn);
    version.current += 1;
    issue.reset();
    previewMut.reset();
    setPreview(null);
  };
  const setRow = (sid: number, rid: number, patch: Partial<Row>) =>
    change((all) => all.map((s) => (s.id !== sid ? s : { ...s, rows: s.rows.map((r) => (r.id === rid ? { ...r, ...patch } : r)) })));
  const blankSection = (): Section => ({ id: newId(), name: "", rows: [{ id: newId(), description: "", rupees: "" }] });
  // The card never becomes empty: dropping the last item leaves one blank event with one blank item.
  const withFallback = (all: Section[]) => (all.length ? all : [blankSection()]);
  const removeRow = (sid: number, rid: number) =>
    change((all) =>
      withFallback(all.map((s) => (s.id === sid ? { ...s, rows: s.rows.filter((r) => r.id !== rid) } : s)).filter((s) => s.rows.length > 0)),
    );
  const removeSection = (sid: number) => change((all) => withFallback(all.filter((s) => s.id !== sid)));

  return (
    <section data-testid="next-reimbursement" className="rounded-2xl border border-cb-border bg-cb-white p-4">
      <h2 className="font-semibold text-cb-fg">Reimbursement invoice for {longMonth(next.month)}</h2>
      <p className="mt-0.5 text-sm text-cb-muted-fg">
        No. {next.invoiceNumber} · dated {formatDotDate(next.invoiceDate)}
      </p>
      <p className="mt-0.5 text-sm text-cb-muted-fg">{next.detail}</p>
      {sections.map((s, si) => (
        <fieldset key={s.id} className="mt-4 rounded-xl border border-cb-border p-3">
          <div className="flex items-center justify-between">
            <label htmlFor={`reimb-event-${s.id}`} className="block text-sm font-medium text-cb-fg">Event {si + 1}</label>
            <Button variant="outline" className="rounded-full" onClick={() => removeSection(s.id)}>
              Remove event {si + 1}
            </Button>
          </div>
          <input
            id={`reimb-event-${s.id}`}
            value={s.name}
            maxLength={200}
            onChange={(e) => change((all) => all.map((x) => (x.id === s.id ? { ...x, name: e.target.value } : x)))}
            className={input}
          />
          {s.rows.map((r, ri) => (
            <div key={r.id} className="mt-3 flex gap-2">
              <input
                aria-label={`Item ${si + 1}.${ri + 1} description`}
                placeholder="Description"
                value={r.description}
                maxLength={200}
                onChange={(e) => setRow(s.id, r.id, { description: e.target.value })}
                className="min-w-0 flex-1 rounded-xl border border-cb-border bg-cb-white px-3 py-2 text-base"
              />
              <input
                aria-label={`Item ${si + 1}.${ri + 1} amount (₹)`}
                placeholder="₹"
                inputMode="decimal"
                value={r.rupees}
                onChange={(e) => setRow(s.id, r.id, { rupees: e.target.value })}
                className="w-24 rounded-xl border border-cb-border bg-cb-white px-3 py-2 text-base"
              />
              <Button variant="outline" className="rounded-full px-3" aria-label={`Remove item ${si + 1}.${ri + 1}`} onClick={() => removeRow(s.id, r.id)}>
                ×
              </Button>
            </div>
          ))}
          <Button
            variant="outline"
            className="mt-3 rounded-full"
            onClick={() =>
              change((all) => all.map((x) => (x.id === s.id ? { ...x, rows: [...x.rows, { id: newId(), description: "", rupees: "" }] } : x)))
            }
          >
            Add item
          </Button>
        </fieldset>
      ))}
      <Button variant="outline" className="mt-3 rounded-full" onClick={() => change((all) => [...all, blankSection()])}>
        Add event
      </Button>
      <p className="mt-3 text-sm font-semibold text-cb-fg">Total: {formatPaise(total)}</p>
      {badAmount ? (
        <p className="mt-1 text-sm text-red-700">Enter amounts in rupees, e.g. 1163 or 1163.50</p>
      ) : (
        !parsed.ok && <p className="mt-1 text-sm text-cb-muted-fg">{parsed.error}</p>
      )}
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
