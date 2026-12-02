import { beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_USER, CUSTOMER_USER } from "@/app/api/admin/retail/__fixtures__/route-mocks";

const h = vi.hoisted(() => ({ user: null as unknown, rpc: vi.fn() }));

vi.mock("@/lib/supabase-server", () => ({
  createServerSupabaseClient: vi.fn(async () => ({ auth: { getUser: async () => ({ data: { user: h.user }, error: null }) } })),
  createAdminSupabaseClient: vi.fn(() => ({ rpc: h.rpc })),
}));

import { NextRequest } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase-server";
import { POST } from "./route";

const ID = "11111111-1111-4111-8111-111111111111";
const ROW = {
  id: ID, invoice_number: 16, service_month: "2026-11", invoice_date: "2026-11-30", period_from: "2026-11-01", period_to: "2026-11-30",
  title: "T", detail: "D", sac: "998314", rate_percent: 18, taxable_paise: 1, cgst_paise: 0, sgst_paise: 0, igst_paise: 0, total_paise: 1,
  buyer_legal_name: "C", buyer_gstin: "G", buyer_address: [], buyer_state_code: "29", buyer_state_name: "K", buyer_attention: [],
  status: "cancelled", cancelled_at: "2026-12-02T00:00:00Z", cancel_reason: "dup", created_at: "2026-11-30T00:00:00Z",
};
const call = (id: string, body: unknown) =>
  POST(new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }), {
    params: Promise.resolve({ id }),
  });

beforeEach(() => {
  h.user = ADMIN_USER;
  h.rpc.mockReset();
  vi.mocked(createAdminSupabaseClient).mockClear();
});

describe("POST /api/admin/services/invoices/[id]/cancel", () => {
  it("401s a guest and 403s a customer", async () => {
    h.user = null;
    expect((await call(ID, { reason: "x" })).status).toBe(401);
    h.user = CUSTOMER_USER;
    expect((await call(ID, { reason: "x" })).status).toBe(403);
    expect(createAdminSupabaseClient).not.toHaveBeenCalled();
  });

  it("404s a non-uuid id", async () => {
    expect((await call("nope", { reason: "x" })).status).toBe(404);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it.each([["empty", ""], ["blank", "   "], ["too long", "x".repeat(501)], ["missing", undefined]])("400s a %s reason", async (_n, reason) => {
    expect((await call(ID, { reason })).status).toBe(400);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("cancels through the RPC as the admin", async () => {
    h.rpc.mockResolvedValue({ data: ROW, error: null });
    const res = await call(ID, { reason: " dup " });
    expect(res.status).toBe(200);
    expect(h.rpc).toHaveBeenCalledWith("service_invoice_cancel", { p_id: ID, p_reason: "dup", p_actor: "admin-1" });
    expect((await res.json()).invoice.status).toBe("cancelled");
  });

  it.each([
    ["ALREADY_CANCELLED", 409],
    ["NOT_FOUND", 404],
    ["TOO_LATE", 409],
    ["BOOM", 500],
  ])("maps RPC error %s", async (code, status) => {
    h.rpc.mockResolvedValue({ data: null, error: { message: code } });
    expect((await call(ID, { reason: "x" })).status).toBe(status);
  });
});
