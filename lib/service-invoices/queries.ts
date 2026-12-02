import type { SupabaseClient } from "@supabase/supabase-js";
import { addMonths } from "@/lib/retail/dates";
import type { ServiceInvoice } from "./types";

/** Server-only reads with the service-role client. Callers gate on requireAdmin() first. */
export const SERVICE_INVOICE_COLUMNS =
  "id, invoice_number, service_month, invoice_date, period_from, period_to, title, detail, sac, rate_percent, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise, buyer_legal_name, buyer_gstin, buyer_address, buyer_state_code, buyer_state_name, buyer_attention, status, cancelled_at, cancel_reason, created_at";

// numeric and bigint columns can arrive as strings; normalise once here.
export function toServiceInvoice(r: Record<string, unknown>): ServiceInvoice {
  return {
    id: r.id as string,
    invoiceNumber: Number(r.invoice_number),
    serviceMonth: r.service_month as string,
    invoiceDate: r.invoice_date as string,
    periodFrom: r.period_from as string,
    periodTo: r.period_to as string,
    title: r.title as string,
    detail: r.detail as string,
    sac: r.sac as string,
    ratePercent: Number(r.rate_percent),
    taxablePaise: Number(r.taxable_paise),
    cgstPaise: Number(r.cgst_paise),
    sgstPaise: Number(r.sgst_paise),
    igstPaise: Number(r.igst_paise),
    totalPaise: Number(r.total_paise),
    buyer: {
      legalName: r.buyer_legal_name as string,
      gstin: r.buyer_gstin as string,
      addressLines: r.buyer_address as string[],
      stateCode: r.buyer_state_code as string,
      stateName: r.buyer_state_name as string,
      attention: r.buyer_attention as string[],
    },
    status: r.status as ServiceInvoice["status"],
    cancelledAt: (r.cancelled_at as string | null) ?? null,
    cancelReason: (r.cancel_reason as string | null) ?? null,
    createdAt: r.created_at as string,
  };
}

type Result = { data: unknown; error: { message: string } | null };

async function run(query: PromiseLike<Result>): Promise<unknown> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data;
}

/** Every invoice, newest number first. */
export async function fetchServiceInvoices(admin: SupabaseClient): Promise<ServiceInvoice[]> {
  const data = await run(admin.from("service_invoices").select(SERVICE_INVOICE_COLUMNS).order("invoice_number", { ascending: false }));
  return ((data ?? []) as Record<string, unknown>[]).map(toServiceInvoice);
}

export async function fetchServiceInvoice(admin: SupabaseClient, id: string): Promise<ServiceInvoice | null> {
  const data = await run(admin.from("service_invoices").select(SERVICE_INVOICE_COLUMNS).eq("id", id).maybeSingle());
  return data ? toServiceInvoice(data as Record<string, unknown>) : null;
}

/** Invoices dated in `month` (YYYY-MM), both statuses, number ascending. */
export async function fetchMonthServiceInvoices(admin: SupabaseClient, month: string): Promise<ServiceInvoice[]> {
  const from = `${month}-01`;
  const data = await run(
    admin
      .from("service_invoices")
      .select(SERVICE_INVOICE_COLUMNS)
      .gte("invoice_date", from)
      .lt("invoice_date", addMonths(from, 1))
      .order("invoice_number", { ascending: true }),
  );
  return ((data ?? []) as Record<string, unknown>[]).map(toServiceInvoice);
}
