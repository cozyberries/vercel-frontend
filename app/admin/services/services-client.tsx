"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ActionSheet, EmptyState, ErrorBanner, ListCard, LoadingList, PageHeader } from "@/components/admin/kit";
import PdfPreview, { type PdfSource } from "@/components/admin/services/PdfPreview";
import ReimbursementCard from "@/components/admin/services/ReimbursementCard";
import TaxInvoiceCard from "@/components/admin/services/TaxInvoiceCard";
import { formatPaise } from "@/lib/gst/register-format";
import { retailFetch, sendJson } from "@/lib/retail/client";
import { formatDotDate, longMonth } from "@/lib/service-invoices/rules";
import type { ServiceInvoice, ServiceInvoiceListResponse } from "@/lib/service-invoices/types";

export const SERVICES_KEY = ["admin", "services"] as const;
const API = "/api/admin/services/invoices";

export default function ServicesClient() {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: SERVICES_KEY,
    queryFn: () => retailFetch<ServiceInvoiceListResponse>(API),
    staleTime: 30_000,
  });
  const [cancelling, setCancelling] = useState<ServiceInvoice | null>(null);
  const [viewing, setViewing] = useState<{ source: PdfSource; downloadHref: string } | null>(null);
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
          {data.next.tax && <TaxInvoiceCard key={data.next.tax.month} next={data.next.tax} onIssued={refresh} />}
          {data.next.reimbursement && (
            <ReimbursementCard key={data.next.reimbursement.month} next={data.next.reimbursement} onIssued={refresh} />
          )}
          {data.items.length === 0 ? (
            <EmptyState title="No invoices yet" />
          ) : (
            <ul className="space-y-3">
              {data.items.map((inv) => (
                <ListCard
                  key={inv.id}
                  testId="service-invoice"
                  title={`${inv.invoiceNumber} · ${longMonth(inv.serviceMonth)} · ${inv.kind === "tax" ? "Tax" : "Reimbursement"}`}
                  meta={`${formatDotDate(inv.invoiceDate)} · ${formatPaise(inv.totalPaise)}`}
                  status={inv.status}
                  dimmed={inv.status === "cancelled"}
                  actions={
                    <>
                      <Button
                        variant="outline"
                        className="rounded-full"
                        onClick={() =>
                          setViewing({ source: { url: `${API}/${inv.id}/pdf` }, downloadHref: `${API}/${inv.id}/pdf?download=1` })
                        }
                      >
                        PDF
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
      <ActionSheet
        open={viewing !== null}
        onOpenChange={(o) => !o && setViewing(null)}
        title="Invoice PDF"
        wide
      >
        {viewing && (
          <>
            <PdfPreview source={viewing.source} onClose={() => setViewing(null)} />
            <Button asChild variant="outline" className="mt-3 w-full rounded-full">
              <a href={viewing.downloadHref}>Download</a>
            </Button>
          </>
        )}
      </ActionSheet>
      <CancelSheet invoice={cancelling} onClose={() => setCancelling(null)} onDone={refresh} />
    </div>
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
