"use client";

import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ActionSheet, ErrorBanner } from "@/components/admin/kit";
import { formatPaise } from "@/lib/gst/register-format";
import { sendJson } from "@/lib/retail/client";
import { fetchPreviewBlob, rupeesToPaise } from "@/lib/service-invoices/client";
import { formatDotDate, longMonth, serviceTax } from "@/lib/service-invoices/rules";
import type { NextInvoiceable } from "@/lib/service-invoices/types";
import PdfPreview from "./PdfPreview";

const API = "/api/admin/services/invoices";

export default function TaxInvoiceCard({ next, onIssued }: { next: NextInvoiceable; onIssued: () => Promise<unknown> | void }) {
  const [rupees, setRupees] = useState((next.taxablePaise / 100).toFixed(2));
  const [title, setTitle] = useState(next.title);
  const [detail, setDetail] = useState(next.detail);
  const [confirming, setConfirming] = useState(false);
  const [preview, setPreview] = useState<Blob | null>(null);
  const version = useRef(0);
  const paise = rupeesToPaise(rupees);
  const textOk = title.trim() !== "" && detail.trim() !== "";
  const tax = paise === null ? null : serviceTax(paise);
  const body = { month: next.month, taxablePaise: paise, title: title.trim(), detail: detail.trim() };

  const issue = useMutation({
    mutationFn: () => sendJson(API, body),
    // Returning the refetch keeps the mutation pending (Issue disabled) until the list shows the new invoice.
    onSuccess: () => {
      setConfirming(false);
      return onIssued();
    },
    onError: () => setConfirming(false),
  });
  const previewMut = useMutation({
    mutationFn: async () => {
      const v = version.current;
      return { v, blob: await fetchPreviewBlob({ kind: "tax", ...body }) };
    },
    // An edit made while the request was in flight bumps the version, so the stale PDF is dropped.
    onSuccess: ({ v, blob }) => {
      if (v === version.current) setPreview(blob);
    },
  });
  const edited = (set: (v: string) => void) => (e: { target: { value: string } }) => {
    set(e.target.value);
    version.current += 1;
    issue.reset();
    previewMut.reset();
    setPreview(null);
  };

  return (
    <section data-testid="next-invoice" className="rounded-2xl border border-cb-border bg-cb-white p-4">
      <h2 className="font-semibold text-cb-fg">Create invoice for {longMonth(next.month)}</h2>
      <p className="mt-0.5 text-sm text-cb-muted-fg">
        No. {next.invoiceNumber} · dated {formatDotDate(next.invoiceDate)}
      </p>
      <label htmlFor="service-title" className="mt-3 block text-sm font-medium text-cb-fg">
        Title
      </label>
      <input
        id="service-title"
        value={title}
        maxLength={200}
        required
        onChange={edited(setTitle)}
        className="mt-1 w-full rounded-xl border border-cb-border bg-cb-white px-3 py-2 text-base"
      />
      <label htmlFor="service-detail" className="mt-3 block text-sm font-medium text-cb-fg">
        Detail
      </label>
      <input
        id="service-detail"
        value={detail}
        maxLength={300}
        required
        onChange={edited(setDetail)}
        className="mt-1 w-full rounded-xl border border-cb-border bg-cb-white px-3 py-2 text-base"
      />
      {issue.isError && <div className="mt-3"><ErrorBanner message={(issue.error as Error).message} /></div>}
      <label htmlFor="service-taxable" className="mt-3 block text-sm font-medium text-cb-fg">
        Taxable amount (₹)
      </label>
      <input
        id="service-taxable"
        inputMode="decimal"
        value={rupees}
        onChange={edited(setRupees)}
        className="mt-1 w-full rounded-xl border border-cb-border bg-cb-white px-3 py-2 text-base"
      />
      {tax ? (
        <div className="mt-3 space-y-1 text-sm text-cb-fg">
          <p>CGST 9%: {formatPaise(tax.cgstPaise)}</p>
          <p>SGST 9%: {formatPaise(tax.sgstPaise)}</p>
          <p className="font-semibold">Total: {formatPaise(tax.totalPaise)}</p>
        </div>
      ) : (
        <p className="mt-2 text-sm text-red-700">Enter an amount in rupees, up to 2 decimals.</p>
      )}
      {previewMut.isError && <div className="mt-3"><ErrorBanner message={(previewMut.error as Error).message} /></div>}
      <div className="mt-4 flex gap-2">
        <Button
          variant="outline"
          className="flex-1 rounded-full"
          disabled={paise === null || !textOk || previewMut.isPending}
          onClick={() => previewMut.mutate()}
        >
          Preview
        </Button>
        <Button
          className="flex-1 rounded-full"
          disabled={!next.open || paise === null || !textOk || issue.isPending}
          onClick={() => setConfirming(true)}
        >
          Issue invoice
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
          {longMonth(next.month)}, dated {formatDotDate(next.invoiceDate)}, total {tax ? formatPaise(tax.totalPaise) : ""}.
          The number is used up once issued.
        </p>
        <Button className="mt-4 w-full rounded-full" disabled={issue.isPending} onClick={() => issue.mutate()}>
          Confirm and issue
        </Button>
      </ActionSheet>
    </section>
  );
}
