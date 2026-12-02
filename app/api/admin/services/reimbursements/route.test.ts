import { beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_USER, CUSTOMER_USER } from "@/app/api/admin/retail/__fixtures__/route-mocks";
import { serviceBuyerJson } from "@/lib/service-invoices/rules";

const h = vi.hoisted(() => ({ user: null as unknown, rpc: vi.fn() }));
vi.mock("@/lib/supabase-server", () => ({
  createServerSupabaseClient: vi.fn(async () => ({ auth: { getUser: async () => ({ data: { user: h.user }, error: null }) } })),
  createAdminSupabaseClient: vi.fn(() => ({ rpc: h.rpc })),
}));

import { NextRequest } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase-server";
import { POST } from "./route";

const ITEMS = [
  { section: "  Client Visit  ", description: "Lunch", amountPaise: 199500 },
  { section: "Client Visit", description: "Fuel", amountPaise: 225000 },
];
const BODY = { month: "2026-10", items: ITEMS };
const post = (body: unknown) =>
  POST(new NextRequest("http://localhost/api/admin/services/reimbursements", { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }));

const ROW = {
  id: "55555555-5555-4555-8555-555555555555", kind: "reimbursement", invoice_number: "CBE/26-27/0002", service_month: "2026-10",
  invoice_date: "2026-10-31", period_from: "2026-10-01", period_to: "2026-10-31", title: "R", detail: "D", sac: null, rate_percent: 0,
  taxable_paise: 424500, cgst_paise: 0, sgst_paise: 0, igst_paise: 0, total_paise: 424500, buyer_legal_name: "C", buyer_gstin: "G",
  buyer_address: ["a"], buyer_state_code: "29", buyer_state_name: "Karnataka", buyer_attention: [], status: "issued", created_at: "2026-10-31T10:00:00Z",
  service_invoice_items: [],
};

beforeEach(() => {
  h.user = ADMIN_USER;
  h.rpc.mockReset();
  vi.mocked(createAdminSupabaseClient).mockClear();
});

describe("POST /api/admin/services/reimbursements", () => {
  it("401s a guest and 403s a customer before any service-role client", async () => {
    h.user = null;
    expect((await post(BODY)).status).toBe(401);
    h.user = CUSTOMER_USER;
    expect((await post(BODY)).status).toBe(403);
    expect(createAdminSupabaseClient).not.toHaveBeenCalled();
  });

  it("maps items to snake_case, ignores any client total and acts as the admin", async () => {
    h.rpc.mockResolvedValue({ data: ROW, error: null });
    const res = await post({ ...BODY, total: 1, totalPaise: 1, p_actor: "evil", buyer: { legalName: "X" } });
    expect(res.status).toBe(201);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(h.rpc).toHaveBeenCalledWith("service_reimbursement_issue", {
      p_month: "2026-10",
      p_items: [
        { section: "Client Visit", description: "Lunch", amount_paise: 199500 },
        { section: "Client Visit", description: "Fuel", amount_paise: 225000 },
      ],
      p_buyer: serviceBuyerJson(),
      p_actor: "admin-1",
    });
    expect((await res.json()).invoice.invoiceNumber).toBe("CBE/26-27/0002");
  });

  it.each([
    ["no items", { items: [] }],
    ["bad amount", { items: [{ section: "a", description: "b", amountPaise: 1.5 }] }],
    ["bad month", { month: "2026-13" }],
  ])("400s %s without calling the RPC", async (_n, patch) => {
    expect((await post({ ...BODY, ...patch })).status).toBe(400);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("returns parseItems' message", async () => {
    const res = await post({ ...BODY, items: [] });
    expect(await res.json()).toEqual({ error: "Add between 1 and 50 items" });
  });

  it("400s a body that is not JSON", async () => {
    expect((await POST(new NextRequest("http://localhost/x", { method: "POST", body: "nope" }))).status).toBe(400);
  });

  it.each([
    ["ALREADY_INVOICED", 409],
    ["NOT_YET", 409],
    ["CLOSED_MONTH", 400],
    ["WHATEVER", 500],
  ])("maps RPC error %s", async (code, status) => {
    h.rpc.mockResolvedValue({ data: null, error: { message: code } });
    expect((await post(BODY)).status).toBe(status);
  });
});
