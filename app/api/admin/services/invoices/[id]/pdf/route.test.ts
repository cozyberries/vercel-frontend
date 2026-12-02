import { beforeEach, describe, expect, it, vi } from "vitest";
import { invoice16, reimbursementFixture } from "@/lib/service-invoices/__fixtures__";
import { ADMIN_USER, CUSTOMER_USER } from "@/app/api/admin/retail/__fixtures__/route-mocks";

const h = vi.hoisted(() => ({ user: null as unknown, fetchServiceInvoice: vi.fn() }));
vi.mock("@/lib/supabase-server", () => ({
  createServerSupabaseClient: vi.fn(async () => ({ auth: { getUser: async () => ({ data: { user: h.user }, error: null }) } })),
  createAdminSupabaseClient: vi.fn(() => ({})),
}));
vi.mock("@/lib/service-invoices/queries", async (orig) => ({ ...(await orig<object>()), fetchServiceInvoice: h.fetchServiceInvoice }));
vi.mock("@/lib/service-invoices/pdf", () => ({ renderServiceInvoicePdf: vi.fn(async () => Buffer.from("%PDF-service")) }));

import { NextRequest } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase-server";
import { GET } from "./route";

const ID = "44444444-4444-4444-8444-444444444444";
const get = (id = ID, q = "") => GET(new NextRequest(`http://localhost/api/admin/services/invoices/${id}/pdf${q}`), { params: Promise.resolve({ id }) });

beforeEach(() => {
  h.user = ADMIN_USER;
  process.env.BUSINESS_GSTIN = "29EPDPR9174E1ZB";
  h.fetchServiceInvoice.mockReset();
  vi.mocked(createAdminSupabaseClient).mockClear();
});

describe("GET /api/admin/services/invoices/[id]/pdf", () => {
  it("401s without a session", async () => {
    h.user = null;
    expect((await get()).status).toBe(401);
    expect(createAdminSupabaseClient).not.toHaveBeenCalled();
  });

  it("403s a customer before any service-role client", async () => {
    h.user = CUSTOMER_USER;
    expect((await get()).status).toBe(403);
    expect(createAdminSupabaseClient).not.toHaveBeenCalled();
  });

  it("404s a bad id and a missing row", async () => {
    expect((await get("nope")).status).toBe(404);
    h.fetchServiceInvoice.mockResolvedValue(null);
    expect((await get()).status).toBe(404);
  });

  it("500s when the GSTIN is not configured", async () => {
    delete process.env.BUSINESS_GSTIN;
    expect((await get()).status).toBe(500);
  });

  it("serves the PDF privately with the month's filename", async () => {
    h.fetchServiceInvoice.mockResolvedValue(invoice16({ id: ID }));
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex");
    expect(res.headers.get("Content-Disposition")).toBe('inline; filename="November 2026 Invoice-Cellstrat.pdf"');
  });

  it("downloads as an attachment with ?download=1", async () => {
    h.fetchServiceInvoice.mockResolvedValue(invoice16({ id: ID }));
    const res = await get(ID, "?download=1");
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment;/);
  });

  it("names a reimbursement invoice by its kind", async () => {
    h.fetchServiceInvoice.mockResolvedValue(reimbursementFixture({ id: ID }));
    const res = await get();
    expect(res.headers.get("Content-Disposition")).toBe('inline; filename="October 2026 Reimbursement Invoice-Cellstrat.pdf"');
  });
});
