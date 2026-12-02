import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/services/admin-gate";
import { createAdminSupabaseClient } from "@/lib/supabase-server";
import { isUuid } from "@/lib/retail/requests";
import { toServiceInvoice } from "@/lib/service-invoices/queries";
import { serviceRpcError } from "@/lib/service-invoices/rpc-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = (await request.json().catch(() => null)) as { reason?: unknown } | null;
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  if (reason.length < 1 || reason.length > 500) {
    return NextResponse.json({ error: "Give a reason of 1 to 500 characters" }, { status: 400 });
  }

  const { data, error } = await createAdminSupabaseClient().rpc("service_invoice_cancel", { p_id: id, p_reason: reason, p_actor: gate.user.id });
  if (error) {
    const mapped = serviceRpcError(error.message);
    if (mapped.status === 500) console.error("[service-invoices] cancel failed:", error);
    return NextResponse.json({ error: mapped.error }, { status: mapped.status });
  }
  return NextResponse.json({ invoice: toServiceInvoice(data as Record<string, unknown>) });
}
