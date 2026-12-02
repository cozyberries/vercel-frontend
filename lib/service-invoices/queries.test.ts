import { describe, expect, it, vi } from "vitest";
import { chain } from "@/app/api/admin/retail/__fixtures__/route-mocks";
import { fetchMonthServiceInvoices, fetchServiceInvoice, fetchServiceInvoices, SERVICE_INVOICE_COLUMNS, toServiceInvoice } from "./queries";

const ROW = {
  id: "11111111-1111-4111-8111-111111111111",
  invoice_number: "CBS/26-27/0003",
  kind: "tax",
  replaces_number: "16",
  replaces_date: "2026-11-30",
  service_invoice_items: [],
  service_month: "2026-11",
  invoice_date: "2026-11-30",
  period_from: "2026-11-01",
  period_to: "2026-11-30",
  title: "Services",
  detail: "Detail",
  sac: "998314",
  rate_percent: "18",
  taxable_paise: "15000000",
  cgst_paise: 1350000,
  sgst_paise: 1350000,
  igst_paise: 0,
  total_paise: 17700000,
  buyer_legal_name: "Cellstrat",
  buyer_gstin: "29AAAAA0000A1Z5",
  buyer_address: ["Line 1", "Line 2"],
  buyer_state_code: "29",
  buyer_state_name: "Karnataka",
  buyer_attention: ["Attn"],
  status: "issued",
  cancelled_at: null,
  cancel_reason: null,
  created_at: "2026-11-30T10:00:00Z",
};

describe("toServiceInvoice", () => {
  it("maps columns, numbers and arrays", () => {
    expect(toServiceInvoice(ROW)).toEqual({
      id: ROW.id,
      kind: "tax",
      invoiceNumber: "CBS/26-27/0003",
      replaces: { number: "16", date: "2026-11-30" },
      items: [],
      serviceMonth: "2026-11",
      invoiceDate: "2026-11-30",
      periodFrom: "2026-11-01",
      periodTo: "2026-11-30",
      title: "Services",
      detail: "Detail",
      sac: "998314",
      ratePercent: 18,
      taxablePaise: 15000000,
      cgstPaise: 1350000,
      sgstPaise: 1350000,
      igstPaise: 0,
      totalPaise: 17700000,
      buyer: { legalName: "Cellstrat", gstin: "29AAAAA0000A1Z5", addressLines: ["Line 1", "Line 2"], stateCode: "29", stateName: "Karnataka", attention: ["Attn"] },
      status: "issued",
      cancelledAt: null,
      cancelReason: null,
      createdAt: "2026-11-30T10:00:00Z",
    });
  });
});

describe("toServiceInvoice reimbursement", () => {
  it("maps items in position order, null sac and no replaces", () => {
    const out = toServiceInvoice({
      ...ROW,
      kind: "reimbursement",
      sac: null,
      replaces_number: null,
      replaces_date: null,
      service_invoice_items: [
        { position: 2, section: "B", description: "two", amount_paise: "200" },
        { position: 1, section: "A", description: "one", amount_paise: 100 },
      ],
    });
    expect(out.kind).toBe("reimbursement");
    expect(out.sac).toBeNull();
    expect(out.replaces).toBeNull();
    expect(out.items).toEqual([
      { position: 1, section: "A", description: "one", amountPaise: 100 },
      { position: 2, section: "B", description: "two", amountPaise: 200 },
    ]);
  });
});

describe("fetchers", () => {
  it("lists newest invoice date first, then number", async () => {
    const q = chain({ data: [ROW], error: null });
    const admin = { from: vi.fn(() => q) };
    const out = await fetchServiceInvoices(admin as never);
    expect(out).toHaveLength(1);
    expect(admin.from).toHaveBeenCalledWith("service_invoices");
    expect(q.ops).toEqual([["select", [SERVICE_INVOICE_COLUMNS]], ["order", ["invoice_date", { ascending: false }]], ["order", ["invoice_number", { ascending: false }]]]);
  });

  it("reads one by id, null when missing", async () => {
    const admin = { from: vi.fn(() => chain({ data: null, error: null })) };
    expect(await fetchServiceInvoice(admin as never, "x")).toBeNull();
    const q = chain({ data: ROW, error: null });
    expect((await fetchServiceInvoice({ from: () => q } as never, "x"))?.invoiceNumber).toBe("CBS/26-27/0003");
    expect(q.ops).toContainEqual(["eq", ["id", "x"]]);
  });

  it("reads a month by invoice date, oldest number first", async () => {
    const q = chain({ data: [ROW], error: null });
    await fetchMonthServiceInvoices({ from: () => q } as never, "2026-12");
    expect(q.ops).toEqual([
      ["select", [SERVICE_INVOICE_COLUMNS]],
      ["gte", ["invoice_date", "2026-12-01"]],
      ["lt", ["invoice_date", "2027-01-01"]],
      ["order", ["invoice_date", { ascending: true }]],
      ["order", ["invoice_number", { ascending: true }]],
    ]);
  });

  it("throws on a database error", async () => {
    const admin = { from: () => chain({ data: null, error: { message: "boom" } }) };
    await expect(fetchServiceInvoices(admin as never)).rejects.toThrow("boom");
  });
});
