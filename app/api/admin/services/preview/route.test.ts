import { beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_USER, CUSTOMER_USER } from "@/app/api/admin/retail/__fixtures__/route-mocks";
import { invoice16, reimbursementFixture } from "@/lib/service-invoices/__fixtures__";

const h = vi.hoisted(() => ({ user: null as unknown, fetchAll: vi.fn(), render: vi.fn(), rpc: vi.fn(), from: vi.fn() }));
vi.mock("@/lib/supabase-server", () => ({
  createServerSupabaseClient: vi.fn(async () => ({ auth: { getUser: async () => ({ data: { user: h.user }, error: null }) } })),
  createAdminSupabaseClient: vi.fn(() => ({ rpc: h.rpc, from: h.from })),
}));
vi.mock("@/lib/service-invoices/queries", async (orig) => ({ ...(await orig<object>()), fetchServiceInvoices: h.fetchAll }));
vi.mock("@/lib/service-invoices/pdf", () => ({ renderServiceInvoicePdf: h.render }));

import { NextRequest } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase-server";
import { POST } from "./route";

const TAX = { kind: "tax", month: "2026-12", taxablePaise: 15000000, title: "Professional services", detail: "For December 2026" };
const REIMB = { kind: "reimbursement", month: "2026-12", items: [{ section: "Visit", description: "Lunch", amountPaise: 100000 }, { section: "Visit", description: "Fuel", amountPaise: 50050 }] };
const post = (body: unknown) =>
  POST(new NextRequest("http://localhost/api/admin/services/preview", { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }));
const view = () => h.render.mock.calls[0][0];

beforeEach(() => {
  h.user = ADMIN_USER;
  process.env.BUSINESS_GSTIN = "29EPDPR9174E1ZB";
  h.fetchAll.mockReset().mockResolvedValue([invoice16(), reimbursementFixture()]);
  h.render.mockReset().mockResolvedValue(Buffer.from("%PDF-draft"));
  h.rpc.mockReset();
  h.from.mockReset();
  vi.mocked(createAdminSupabaseClient).mockClear();
});

describe("POST /api/admin/services/preview", () => {
  it("401s a guest and 403s a customer before any service-role client", async () => {
    h.user = null;
    expect((await post(TAX)).status).toBe(401);
    h.user = CUSTOMER_USER;
    expect((await post(TAX)).status).toBe(403);
    expect(createAdminSupabaseClient).not.toHaveBeenCalled();
  });

  it("serves a tax draft PDF privately and writes nothing", async () => {
    const res = await post(TAX);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex");
    expect(res.headers.get("Content-Disposition")).toBe('inline; filename="December 2026 Invoice-Cellstrat.pdf"');
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.render).toHaveBeenCalledTimes(1);
  });

  it("builds the draft: next number for the month, server-computed amounts, no replaces", async () => {
    await post(TAX);
    const v = view();
    expect(v.draft).toBe(true);
    expect(v.invoiceNo).toBe("CBS/26-27/0004");
    expect(v.replaces).toBeNull();
    expect(v.total).toContain("1,77,000.00");
  });

  it("totals reimbursement items itself and numbers from the CBE series", async () => {
    const res = await post({ ...REIMB, total: 1 });
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toBe('inline; filename="December 2026 Reimbursement Invoice-Cellstrat.pdf"');
    const v = view();
    expect(v.invoiceNo).toBe("CBE/26-27/0003");
    expect(v.total).toContain("1,500.50");
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("previews a month that is not open yet", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T06:00:00Z"));
    expect((await post(TAX)).status).toBe(200);
    vi.useRealTimers();
  });

  it("409s a month already issued for that kind", async () => {
    expect((await post({ ...TAX, month: "2026-11" })).status).toBe(409);
    expect((await post({ ...REIMB, month: "2026-10" })).status).toBe(409);
    expect(h.render).not.toHaveBeenCalled();
  });

  it("still previews a month whose invoice was cancelled", async () => {
    h.fetchAll.mockResolvedValue([invoice16({ status: "cancelled" })]);
    expect((await post({ ...TAX, month: "2026-11" })).status).toBe(200);
  });

  it.each([
    ["no kind", { kind: undefined }],
    ["bad month", { month: "2026-13" }],
    ["month before the series", { month: "2026-08" }],
    ["zero amount", { taxablePaise: 0 }],
    ["above the 1e10 paise limit", { taxablePaise: 10_000_000_001 }],
    ["empty title", { title: " " }],
    ["empty detail", { detail: "" }],
  ])("400s a bad tax body: %s", async (_n, patch) => {
    expect((await post({ ...TAX, ...patch })).status).toBe(400);
    expect(h.render).not.toHaveBeenCalled();
  });

  it("400s bad reimbursement items with parseItems' message", async () => {
    const res = await post({ ...REIMB, items: [] });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Add between 1 and 50 items" });
  });

  it("400s a body that is not JSON", async () => {
    expect((await POST(new NextRequest("http://localhost/x", { method: "POST", body: "nope" }))).status).toBe(400);
  });

  it("500s when the GSTIN is not configured", async () => {
    delete process.env.BUSINESS_GSTIN;
    expect((await post(TAX)).status).toBe(500);
  });
});
