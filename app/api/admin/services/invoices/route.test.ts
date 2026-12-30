import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_USER, CUSTOMER_USER, chain } from "@/app/api/admin/retail/__fixtures__/route-mocks";
import { serviceBuyerJson } from "@/lib/service-invoices/rules";

const h = vi.hoisted(() => ({ user: null as unknown, from: vi.fn(), rpc: vi.fn() }));

vi.mock("@/lib/supabase-server", () => ({
  createServerSupabaseClient: vi.fn(async () => ({ auth: { getUser: async () => ({ data: { user: h.user }, error: null }) } })),
  createAdminSupabaseClient: vi.fn(() => ({ from: h.from, rpc: h.rpc })),
}));

import { NextRequest } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase-server";
import { GET, POST } from "./route";

const row = (n: number, month: string, date: string, status = "issued", kind = "tax") => ({
  id: `00000000-0000-4000-8000-00000000000${n}`,
  kind,
  invoice_number: `CBS/26-27/${String(n - 13).padStart(4, "0")}`,
  replaces_number: null,
  replaces_date: null,
  service_invoice_items: [],
  service_month: month,
  invoice_date: date,
  period_from: `${month}-01`,
  period_to: date,
  title: "T",
  detail: "D",
  sac: "998314",
  rate_percent: 18,
  taxable_paise: 15000000,
  cgst_paise: 1350000,
  sgst_paise: 1350000,
  igst_paise: 0,
  total_paise: 17700000,
  buyer_legal_name: "C",
  buyer_gstin: "29AAAAA0000A1Z5",
  buyer_address: ["a"],
  buyer_state_code: "29",
  buyer_state_name: "Karnataka",
  buyer_attention: [],
  status,
  cancelled_at: null,
  cancel_reason: null,
  created_at: "2026-11-30T10:00:00Z",
});
const ROWS = [row(16, "2026-11", "2026-11-30"), row(15, "2026-10", "2026-10-31"), row(14, "2026-09", "2026-09-30")];
const REIMB = [
  { ...row(26, "2026-11", "2026-11-30", "issued", "reimbursement"), invoice_number: "CBE/26-27/0003" },
  { ...row(25, "2026-10", "2026-10-31", "issued", "reimbursement"), invoice_number: "CBE/26-27/0002" },
  { ...row(24, "2026-09", "2026-09-30", "issued", "reimbursement"), invoice_number: "CBE/26-27/0001" },
];

const BODY = { month: "2026-12", taxablePaise: 15000000, title: "Professional services", detail: "For December 2026" };
const post = (body: unknown) =>
  POST(new NextRequest("http://localhost/api/admin/services/invoices", { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-02T06:00:00Z"));
  h.user = ADMIN_USER;
  h.from.mockReset();
  h.rpc.mockReset();
  vi.mocked(createAdminSupabaseClient).mockClear();
});
afterEach(() => vi.useRealTimers());

describe("GET /api/admin/services/invoices", () => {
  it("401s a guest and 403s a customer before any service-role client", async () => {
    h.user = null;
    expect((await GET()).status).toBe(401);
    h.user = CUSTOMER_USER;
    expect((await GET()).status).toBe(403);
    expect(createAdminSupabaseClient).not.toHaveBeenCalled();
  });

  it("lists invoices with canCancel and the next month", async () => {
    h.from.mockReturnValue(chain({ data: ROWS, error: null }));
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await res.json();
    expect(body.items).toHaveLength(3);
    // Today is 2 Dec: November's invoice (30 Nov) is still open, October's (31 Oct) is closed.
    expect(body.items.map((i: { canCancel: boolean }) => i.canCancel)).toEqual([true, false, false]);
    expect(body.next.tax.month).toBe("2026-12");
  });

  it("returns the next tax and reimbursement invoice of both kinds", async () => {
    h.from.mockReturnValue(chain({ data: [...ROWS, ...REIMB], error: null }));
    const body = await (await GET()).json();
    expect(body.items).toHaveLength(6);
    expect(body.next.tax.invoiceNumber).toBe("CBS/26-27/0004");
    expect(body.next.reimbursement.month).toBe("2026-12");
    expect(body.next.reimbursement.invoiceNumber).toBe("CBE/26-27/0004");
  });

  it("never lets a cancelled invoice be cancelled again", async () => {
    h.from.mockReturnValue(chain({ data: [row(16, "2026-11", "2026-11-30", "cancelled"), ...ROWS.slice(1)], error: null }));
    const body = await (await GET()).json();
    expect(body.items[0].canCancel).toBe(false);
  });
});

describe("POST /api/admin/services/invoices", () => {
  it("issues through the RPC as the admin", async () => {
    h.rpc.mockResolvedValue({ data: ROWS[0], error: null });
    const res = await post(BODY);
    expect(res.status).toBe(201);
    expect(h.rpc).toHaveBeenCalledWith("service_invoice_issue", {
      p_month: "2026-12",
      p_taxable_paise: 15000000,
      p_title: BODY.title,
      p_detail: BODY.detail,
      p_buyer: serviceBuyerJson(),
      p_actor: "admin-1",
    });
    expect((await res.json()).invoice.invoiceNumber).toBe("CBS/26-27/0003");
  });

  it("401s a guest and 403s a customer", async () => {
    h.user = null;
    expect((await post(BODY)).status).toBe(401);
    h.user = CUSTOMER_USER;
    expect((await post(BODY)).status).toBe(403);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["fractional paise", { taxablePaise: 150000.5 }],
    ["zero amount", { taxablePaise: 0 }],
    ["bad month", { month: "2026-13" }],
    ["empty title", { title: "" }],
    ["long title", { title: "x".repeat(201) }],
    ["empty detail", { detail: "  " }],
    ["long detail", { detail: "x".repeat(301) }],
  ])("400s %s without calling the RPC", async (_n, patch) => {
    const res = await post({ ...BODY, ...patch });
    expect(res.status).toBe(400);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("400s a body that is not JSON", async () => {
    const res = await POST(new NextRequest("http://localhost/x", { method: "POST", body: "nope" }));
    expect(res.status).toBe(400);
  });

  it.each([
    ["ALREADY_INVOICED", 409, "That month is already invoiced"],
    ["NOT_YET", 409, "That month can't be invoiced until its last 7 days"],
    ["CLOSED_MONTH", 400, "That month is closed for GST (GSTR-1 is due on the 11th). Ask your CA."],
    ["TOO_LATE", 409, "That month is closed for GST (GSTR-1 is due on the 11th). A credit note is needed: ask your CA."],
    ["WHATEVER", 500, "Couldn't save"],
  ])("maps RPC error %s", async (code, status, error) => {
    h.rpc.mockResolvedValue({ data: null, error: { message: code } });
    const res = await post(BODY);
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ error });
  });
});
