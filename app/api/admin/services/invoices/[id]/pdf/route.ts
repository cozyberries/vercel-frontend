import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/services/admin-gate";
import { createAdminSupabaseClient } from "@/lib/supabase-server";
import { getBusinessGstin } from "@/lib/config/gstin";
import { isUuid } from "@/lib/retail/requests";
import { fetchServiceInvoice } from "@/lib/service-invoices/queries";
import { serviceInvoiceFilename } from "@/lib/service-invoices/rules";
import { buildServiceInvoiceView } from "@/lib/service-invoices/view";
import { renderServiceInvoicePdf } from "@/lib/service-invoices/pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 });

/** The Cellstrat tax invoice as a PDF, built fresh per request. Never cached. */
export async function GET(request: NextRequest, { params }: Ctx) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const { id } = await params;
  if (!isUuid(id)) return notFound();

  let gstin: string;
  try {
    gstin = getBusinessGstin();
  } catch (e) {
    console.error("[services] BUSINESS_GSTIN misconfigured:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "The GSTIN is not configured" }, { status: 500 });
  }

  try {
    const inv = await fetchServiceInvoice(createAdminSupabaseClient(), id);
    if (!inv) return notFound();
    const pdf = await renderServiceInvoicePdf(buildServiceInvoiceView(inv, gstin));
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${request.nextUrl.searchParams.get("download") === "1" ? "attachment" : "inline"}; filename="${serviceInvoiceFilename(inv.kind, inv.serviceMonth)}"`,
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex",
      },
    });
  } catch (e) {
    console.error("[services] pdf failed:", e);
    return NextResponse.json({ error: "Couldn't make the PDF" }, { status: 500 });
  }
}
