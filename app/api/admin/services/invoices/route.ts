import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/services/admin-gate";
import { createAdminSupabaseClient } from "@/lib/supabase-server";
import { istToday, isPeriod } from "@/lib/retail/dates";
import { fetchServiceInvoices, toServiceInvoice } from "@/lib/service-invoices/queries";
import { serviceRpcError } from "@/lib/service-invoices/rpc-errors";
import { canCancel, nextInvoiceable, serviceBuyerJson } from "@/lib/service-invoices/rules";
import type { ServiceInvoiceListResponse } from "@/lib/service-invoices/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "private, no-store" };

/** Every Cellstrat invoice plus the next month that can be invoiced. Live read, no cache. */
export async function GET() {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  try {
    const invoices = await fetchServiceInvoices(createAdminSupabaseClient());
    const today = istToday(new Date());
    const body: ServiceInvoiceListResponse = {
      items: invoices.map((i) => ({ ...i, canCancel: i.status === "issued" && canCancel(i.invoiceDate, today) })),
      next: { tax: nextInvoiceable("tax", today, invoices), reimbursement: nextInvoiceable("reimbursement", today, invoices) },
    };
    return NextResponse.json(body, { headers: NO_STORE });
  } catch (e) {
    console.error("[service-invoices] list failed:", e);
    return NextResponse.json({ error: "Couldn't load the invoices" }, { status: 500, headers: NO_STORE });
  }
}

export async function POST(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  const detail = typeof body?.detail === "string" ? body.detail.trim() : "";
  const taxablePaise = body?.taxablePaise;
  if (!isPeriod(body?.month)) return NextResponse.json({ error: "Pick a valid month" }, { status: 400 });
  if (typeof taxablePaise !== "number" || !Number.isSafeInteger(taxablePaise) || taxablePaise <= 0) {
    return NextResponse.json({ error: "Enter the amount in whole paise, above zero" }, { status: 400 });
  }
  if (title.length < 1 || title.length > 200) return NextResponse.json({ error: "The title must be 1 to 200 characters" }, { status: 400 });
  if (detail.length < 1 || detail.length > 300) return NextResponse.json({ error: "The description must be 1 to 300 characters" }, { status: 400 });

  const { data, error } = await createAdminSupabaseClient().rpc("service_invoice_issue", {
    p_month: body!.month,
    p_taxable_paise: taxablePaise,
    p_title: title,
    p_detail: detail,
    p_buyer: serviceBuyerJson(),
    p_actor: gate.user.id,
  });
  if (error) {
    const mapped = serviceRpcError(error.message);
    if (mapped.status === 500) console.error("[service-invoices] issue failed:", error);
    return NextResponse.json({ error: mapped.error }, { status: mapped.status });
  }
  return NextResponse.json({ invoice: toServiceInvoice(data as Record<string, unknown>) }, { status: 201 });
}
