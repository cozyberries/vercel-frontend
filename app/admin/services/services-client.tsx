"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ActionSheet, EmptyState, ErrorBanner, ListCard, LoadingList, PageHeader } from "@/components/admin/kit";
import { formatPaise } from "@/lib/gst/register-format";
import { retailFetch, sendJson } from "@/lib/retail/client";
import { formatDotDate, longMonth, serviceTax } from "@/lib/service-invoices/rules";
import type { NextInvoiceable, ServiceInvoice, ServiceInvoiceListResponse } from "@/lib/service-invoices/types";

export const SERVICES_KEY = ["admin", "services"] as const;
const API = "/api/admin/services/invoices";

/** Rupees typed as "150000.50" to paise; null when it is not a positive amount with at most 2 decimals. */
function rupeesToPaise(text: string): number | null {
  if (!/^\d+(\.\d{1,2})?$/.test(text.trim())) return null;
  const paise = Math.round(Number(text) * 100);
  return paise > 0 ? paise : null;
}

export default function ServicesClient() {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: SERVICES_KEY,
    queryFn: () => retailFetch<ServiceInvoiceListResponse>(API),
    staleTime: 30_000,
  });
  const [cancelling, setCancelling] = useState<ServiceInvoice | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: SERVICES_KEY });
  const data = query.data;

  return (
    <div>
      <PageHeader title="Services" subtitle="Cellstrat Information Systems" />
      {query.isError && (
        <ErrorBanner message={(query.error as Error).message} onRetry={() => query.refetch()} retrying={query.isFetching} />
      )}
      {data ? (
        <div className="space-y-4">
          {data.next.tax && <NextInvoiceCard key={data.next.tax.month} next={data.next.tax} onIssued={refresh} />}
          {data.items.length === 0 ? (
            <EmptyState title="No invoices yet" />
          ) : (
            <ul className="space-y-3">
              {data.items.map((inv) => (
                <ListCard
                  key={inv.id}
                  testId="service-invoice"
                  title={`${inv.invoiceNumber} · ${longMonth(inv.serviceMonth)}`}
                  meta={`${formatDotDate(inv.invoiceDate)} · ${formatPaise(inv.totalPaise)}`}
                  status={inv.status}
                  dimmed={inv.status === "cancelled"}
                  actions={
                    <>
                      <Button asChild variant="outline" className="rounded-full">
                        <a href={`${API}/${inv.id}/pdf`} target="_blank" rel="noopener noreferrer">PDF</a>
                      </Button>
                      {inv.canCancel && (
                        <Button variant="outline" className="rounded-full" onClick={() => setCancelling(inv)}>
                          Cancel
                        </Button>
                      )}
                    </>
                  }
                >
                  {inv.status === "cancelled" && inv.cancelReason ? `Cancelled: ${inv.cancelReason}` : null}
                </ListCard>
              ))}
            </ul>
          )}
        </div>
      ) : (
        !query.isError && <LoadingList rows={3} label="Loading invoices" />
      )}
      <CancelSheet invoice={cancelling} onClose={() => setCancelling(null)} onDone={refresh} />
    </div>
  );
}

function NextInvoiceCard({ next, onIssued }: { next: NextInvoiceable; onIssued: () => Promise<unknown> | void }) {
  const [rupees, setRupees] = useState((next.taxablePaise / 100).toFixed(2));
  const [title, setTitle] = useState(next.title);
  const [detail, setDetail] = useState(next.detail);
  const [confirming, setConfirming] = useState(false);
  const paise = rupeesToPaise(rupees);
  const textOk = title.trim() !== "" && detail.trim() !== "";
  const tax = paise === null ? null : serviceTax(paise);

  const issue = useMutation({
    mutationFn: () =>
      sendJson(API, { month: next.month, taxablePaise: paise, title: title.trim(), detail: detail.trim() }),
    // Returning the refetch keeps the mutation pending (Issue disabled) until the list shows the new invoice.
    onSuccess: () => {
      setConfirming(false);
      return onIssued();
    },
    onError: () => setConfirming(false),
  });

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
        onChange={(e) => {
          setTitle(e.target.value);
          issue.reset();
        }}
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
        onChange={(e) => {
          setDetail(e.target.value);
          issue.reset();
        }}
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
        onChange={(e) => {
          setRupees(e.target.value);
          issue.reset();
        }}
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
      <Button
        className="mt-4 w-full rounded-full"
        disabled={!next.open || paise === null || !textOk || issue.isPending}
        onClick={() => setConfirming(true)}
      >
        Issue invoice
      </Button>
      {!next.open && (
        <p className="mt-2 text-center text-sm text-cb-muted-fg">Can be invoiced from {formatDotDate(next.opensOn)}</p>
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

function CancelSheet({
  invoice,
  onClose,
  onDone,
}: {
  invoice: ServiceInvoice | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState("");
  const cancel = useMutation({
    mutationFn: () => sendJson(`${API}/${invoice!.id}/cancel`, { reason: reason.trim() }),
    onSuccess: () => {
      setReason("");
      onClose();
      onDone();
    },
  });
  const close = () => {
    setReason("");
    cancel.reset();
    onClose();
  };
  return (
    <ActionSheet
      open={invoice !== null}
      onOpenChange={(o) => !o && close()}
      title={invoice ? `Cancel invoice ${invoice.invoiceNumber}?` : "Cancel invoice"}
    >
      {cancel.isError && <ErrorBanner message={(cancel.error as Error).message} />}
      <label htmlFor="service-cancel-reason" className="block text-sm font-medium text-cb-fg">Reason</label>
      <textarea
        id="service-cancel-reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        rows={3}
        maxLength={500}
        className="mt-1 w-full rounded-xl border border-cb-border bg-cb-white px-3 py-2 text-base"
      />
      <Button
        variant="destructive"
        className="mt-4 w-full rounded-full"
        disabled={reason.trim() === "" || cancel.isPending}
        onClick={() => cancel.mutate()}
      >
        Cancel invoice
      </Button>
    </ActionSheet>
  );
}
