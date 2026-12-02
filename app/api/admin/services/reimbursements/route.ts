import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/services/admin-gate";
import { createAdminSupabaseClient } from "@/lib/supabase-server";
import { isPeriod } from "@/lib/retail/dates";
import { toServiceInvoice } from "@/lib/service-invoices/queries";
import { serviceRpcError } from "@/lib/service-invoices/rpc-errors";
import { parseItems, serviceBuyerJson } from "@/lib/service-invoices/rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "private, no-store" };

/** Issues the month's reimbursement invoice. The total is worked out in the database from the items. */
export async function POST(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!isPeriod(body?.month)) return NextResponse.json({ error: "Pick a valid month" }, { status: 400, headers: NO_STORE });
  const parsed = parseItems(body?.items);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: NO_STORE });

  const { data, error } = await createAdminSupabaseClient().rpc("service_reimbursement_issue", {
    p_month: body!.month,
    p_items: parsed.items.map((i) => ({ section: i.section, description: i.description, amount_paise: i.amountPaise })),
    p_buyer: serviceBuyerJson(),
    p_actor: gate.user.id,
  });
  if (error) {
    const mapped = serviceRpcError(error.message);
    if (mapped.status === 500) console.error("[service-invoices] reimbursement issue failed:", error);
    return NextResponse.json({ error: mapped.error }, { status: mapped.status, headers: NO_STORE });
  }
  return NextResponse.json({ invoice: toServiceInvoice(data as Record<string, unknown>) }, { status: 201, headers: NO_STORE });
}
