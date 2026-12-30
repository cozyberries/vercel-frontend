import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/services/admin-gate";
import { createAdminSupabaseClient } from "@/lib/supabase-server";
import { getBusinessGstin } from "@/lib/config/gstin";
import { REIMBURSEMENT_TITLE, SERVICE_CLIENT, SERVICE_GST_RATE_PERCENT, SERVICE_INVOICES_FROM, SERVICE_SAC } from "@/lib/config/business";
import { isPeriod } from "@/lib/retail/dates";
import { fetchServiceInvoices } from "@/lib/service-invoices/queries";
import { MAX_TOTAL_PAISE, itemsTotal, nextNumber, parseItems, reimbursementDetail, serviceInvoiceFilename, serviceMonthDates, serviceTax } from "@/lib/service-invoices/rules";
import { buildServiceInvoiceView } from "@/lib/service-invoices/view";
import { renderServiceInvoicePdf } from "@/lib/service-invoices/pdf";
import type { ServiceInvoice } from "@/lib/service-invoices/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "private, no-store" };
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: NO_STORE });

/**
 * A "DRAFT" PDF of what the admin is about to issue. Never writes and never calls an issue
 * function; the month need not be open yet, so the amounts can be checked before its last 7 days.
 */
export async function POST(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const kind = body?.kind;
  if (kind !== "tax" && kind !== "reimbursement") return bad("Pick a kind of invoice");
  const month = body?.month;
  if (!isPeriod(month)) return bad("Pick a valid month");
  if (month < SERVICE_INVOICES_FROM) return bad("Invoices start from September 2026");

  const dates = serviceMonthDates(month);
  let fields: Pick<ServiceInvoice, "title" | "detail" | "sac" | "ratePercent" | "items" | "taxablePaise" | "cgstPaise" | "sgstPaise" | "igstPaise" | "totalPaise">;
  if (kind === "tax") {
    const title = typeof body?.title === "string" ? body.title.trim() : "";
    const detail = typeof body?.detail === "string" ? body.detail.trim() : "";
    const taxablePaise = body?.taxablePaise;
    if (typeof taxablePaise !== "number" || !Number.isSafeInteger(taxablePaise) || taxablePaise <= 0 || taxablePaise > MAX_TOTAL_PAISE) return bad("Enter the amount in whole paise, above zero");
    if (title.length < 1 || title.length > 200) return bad("The title must be 1 to 200 characters");
    if (detail.length < 1 || detail.length > 300) return bad("The description must be 1 to 300 characters");
    fields = { title, detail, sac: SERVICE_SAC, ratePercent: SERVICE_GST_RATE_PERCENT, items: [], ...serviceTax(taxablePaise) };
  } else {
    const parsed = parseItems(body?.items);
    if (!parsed.ok) return bad(parsed.error);
    const total = itemsTotal(parsed.items);
    fields = {
      title: REIMBURSEMENT_TITLE,
      detail: reimbursementDetail(month),
      sac: null,
      ratePercent: 0,
      items: parsed.items.map((i, n) => ({ position: n + 1, ...i })),
      taxablePaise: total,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 0,
      totalPaise: total,
    };
  }

  let gstin: string;
  try {
    gstin = getBusinessGstin();
  } catch (e) {
    console.error("[services] BUSINESS_GSTIN misconfigured:", e instanceof Error ? e.message : e);
    return bad("The GSTIN is not configured", 500);
  }

  try {
    const all = await fetchServiceInvoices(createAdminSupabaseClient());
    if (all.some((i) => i.kind === kind && i.serviceMonth === month && i.status === "issued")) {
      return bad("That month is already invoiced", 409);
    }
    const draft: ServiceInvoice = {
      id: "draft",
      kind,
      invoiceNumber: nextNumber(kind === "tax" ? "CBS" : "CBE", dates.invoiceDate, all.map((i) => i.invoiceNumber)),
      replaces: null,
      serviceMonth: month,
      ...dates,
      ...fields,
      buyer: {
        legalName: SERVICE_CLIENT.legalName,
        gstin: SERVICE_CLIENT.gstin,
        addressLines: [...SERVICE_CLIENT.addressLines],
        stateCode: SERVICE_CLIENT.stateCode,
        stateName: SERVICE_CLIENT.stateName,
        attention: [...SERVICE_CLIENT.attention],
      },
      status: "issued",
      cancelledAt: null,
      cancelReason: null,
      createdAt: new Date().toISOString(),
    };
    const pdf = await renderServiceInvoicePdf(buildServiceInvoiceView(draft, gstin, { draft: true }));
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${serviceInvoiceFilename(kind, month)}"`,
        ...NO_STORE,
        "X-Robots-Tag": "noindex",
      },
    });
  } catch (e) {
    console.error("[services] preview failed:", e);
    return bad("Couldn't make the preview", 500);
  }
}
