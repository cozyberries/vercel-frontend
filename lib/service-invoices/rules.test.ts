import { describe, expect, it } from "vitest";
import {
  canCancel,
  financialYear,
  formatDotDate,
  formatReplaces,
  itemsTotal,
  nextInvoiceable,
  nextNumber,
  parseItems,
  reimbursementDetail,
  serviceBuyerJson,
  serviceDetail,
  serviceInvoiceFilename,
  serviceMonthDates,
  serviceOpensOn,
  serviceTax,
} from "./rules";

const seeded = [
  ...[1, 2, 3].map((n) => ({ kind: "tax" as const, serviceMonth: ["2026-09", "2026-10", "2026-11"][n - 1], invoiceNumber: `CBS/26-27/000${n}`, status: "issued" })),
  ...[1, 2, 3].map((n) => ({ kind: "reimbursement" as const, serviceMonth: ["2026-09", "2026-10", "2026-11"][n - 1], invoiceNumber: `CBE/26-27/000${n}`, status: "issued" })),
];

describe("serviceTax", () => {
  it("splits 18% into CGST + SGST", () => {
    expect(serviceTax(150_000_00)).toEqual({
      taxablePaise: 15000000, cgstPaise: 1350000, sgstPaise: 1350000, igstPaise: 0, totalPaise: 17700000,
    });
  });
  it("rounds half up like the SQL function", () => {
    expect(serviceTax(15000050)).toMatchObject({ cgstPaise: 1350005, sgstPaise: 1350005, totalPaise: 17700060 });
  });
});

describe("month helpers", () => {
  it("dates", () => {
    expect(serviceMonthDates("2026-11")).toEqual({ invoiceDate: "2026-11-30", periodFrom: "2026-11-01", periodTo: "2026-11-30" });
    expect(serviceMonthDates("2027-02").invoiceDate).toBe("2027-02-28");
  });
  it("detail, dot date, filename", () => {
    expect(serviceDetail("2026-11")).toBe("Technical services (IT design and development) for November 2026");
    expect(formatDotDate("2026-11-30")).toBe("30.11.2026");
    expect(serviceInvoiceFilename("tax", "2026-11")).toBe("November 2026 Invoice-Cellstrat.pdf");
    expect(serviceInvoiceFilename("reimbursement", "2026-11")).toBe("November 2026 Reimbursement Invoice-Cellstrat.pdf");
  });
});

describe("nextInvoiceable", () => {
  it("is not open before the month's last 7 days", () => {
    expect(nextInvoiceable("tax", "2026-12-02", seeded)).toMatchObject({
      kind: "tax", month: "2026-12", invoiceNumber: "CBS/26-27/0004", invoiceDate: "2026-12-31", opensOn: "2026-12-25", open: false,
      taxablePaise: 15000000, title: "Reflexity AI – Architecture and Development",
    });
    expect(nextInvoiceable("tax", "2026-12-24", seeded)).toMatchObject({ month: "2026-12", open: false });
  });
  it("opens 6 days before the last day, still dated the last day", () => {
    for (const kind of ["tax", "reimbursement"] as const) {
      expect(nextInvoiceable(kind, "2026-12-25", seeded)).toMatchObject({
        month: "2026-12", open: true, opensOn: "2026-12-25", invoiceDate: "2026-12-31", periodTo: "2026-12-31",
      });
    }
    expect(nextInvoiceable("tax", "2026-12-30", seeded)).toMatchObject({ month: "2026-12", open: true, invoiceDate: "2026-12-31" });
  });
  it("serviceOpensOn follows the month's length", () => {
    expect(serviceOpensOn("2026-12")).toBe("2026-12-25");
    expect(serviceOpensOn("2026-11")).toBe("2026-11-24");
    expect(serviceOpensOn("2027-02")).toBe("2027-02-22");
    expect(serviceOpensOn("2028-02")).toBe("2028-02-23");
  });
  it("reimbursement defaults", () => {
    expect(nextInvoiceable("reimbursement", "2026-12-31", seeded)).toMatchObject({
      kind: "reimbursement", month: "2026-12", invoiceNumber: "CBE/26-27/0004", open: true, taxablePaise: 0,
      title: "Reimbursement of expenses", detail: "Expenses at actual cost for December 2026",
    });
  });
  it("opens on the invoice date", () => {
    expect(nextInvoiceable("tax", "2026-12-31", seeded)).toMatchObject({ month: "2026-12", open: true });
  });
  it("keeps the previous month open until the 11th", () => {
    expect(nextInvoiceable("tax", "2027-01-10", seeded)).toMatchObject({ month: "2026-12", open: true });
    expect(nextInvoiceable("tax", "2027-01-11", seeded)).toMatchObject({ month: "2027-01", open: false, opensOn: "2027-01-25" });
  });
  it("picks the earliest uninvoiced open month per kind", () => {
    const taxOnly = seeded.filter((r) => !(r.kind === "tax" && r.serviceMonth === "2026-11"));
    expect(nextInvoiceable("tax", "2026-11-30", taxOnly)).toMatchObject({ month: "2026-11", invoiceNumber: "CBS/26-27/0003", open: true });
    expect(nextInvoiceable("reimbursement", "2026-11-30", taxOnly)).toBeNull();
  });
  it("re-invoices a cancelled month with the next number", () => {
    expect(
      nextInvoiceable("tax", "2026-12-31", [...seeded, { kind: "tax", serviceMonth: "2026-12", invoiceNumber: "CBS/26-27/0004", status: "cancelled" }]),
    ).toMatchObject({ month: "2026-12", invoiceNumber: "CBS/26-27/0005" });
  });
  it("restarts the sequence in a new financial year", () => {
    const all = [...seeded, ...["2026-12", "2027-01", "2027-02", "2027-03"].map((m, i) => ({ kind: "tax" as const, serviceMonth: m, invoiceNumber: `CBS/26-27/${String(4 + i).padStart(4, "0")}`, status: "issued" }))];
    expect(nextInvoiceable("tax", "2027-04-30", all)).toMatchObject({ month: "2027-04", invoiceNumber: "CBS/27-28/0001" });
  });
});

describe("numbers", () => {
  it("financialYear", () => {
    expect(financialYear("2027-03-31")).toBe("26-27");
    expect(financialYear("2027-04-01")).toBe("27-28");
  });
  it("nextNumber", () => {
    const s = ["CBS/26-27/0001", "CBS/26-27/0002", "CBS/26-27/0003"];
    expect(nextNumber("CBS", "2026-12-31", s)).toBe("CBS/26-27/0004");
    expect(nextNumber("CBS", "2027-04-30", s)).toBe("CBS/27-28/0001");
    expect(nextNumber("CBE", "2026-12-31", ["CBE/26-27/0003", "CBE/26-27/0004", ...s])).toBe("CBE/26-27/0005");
    expect(nextNumber("CBS", "2026-12-31", ["CBS/26-27/9999"])).toBe("CBS/26-27/10000");
  });
});

describe("reimbursement helpers", () => {
  it("detail and replaces", () => {
    expect(reimbursementDetail("2026-11")).toBe("Expenses at actual cost for November 2026");
    expect(formatReplaces({ number: "R9", date: "2026-09-30" })).toBe("Replaces invoice No. R9 dated 30.09.2026");
  });
  it("parseItems validates", () => {
    expect(parseItems([])).toMatchObject({ ok: false });
    expect(parseItems("x")).toMatchObject({ ok: false });
    expect(parseItems([{ section: "A", description: "B", amountPaise: 100.5 }])).toMatchObject({ ok: false });
    expect(parseItems([{ section: "A", description: "B", amountPaise: 0 }])).toMatchObject({ ok: false });
    expect(parseItems([{ section: "A", description: "B", amountPaise: 2 ** 53 }])).toMatchObject({ ok: false });
    expect(parseItems([{ section: "A", description: "B", amountPaise: 100_000_000_000 }])).toMatchObject({ ok: false });
    expect(parseItems([{ section: "A", description: "B", amountPaise: 99_999_999_999 }])).toMatchObject({ ok: false, error: "The total is too large" });
    expect(parseItems([{ section: "A", description: "B", amountPaise: 10_000_000_000 }])).toMatchObject({ ok: true });
    expect(parseItems([
      { section: "A", description: "B", amountPaise: 6_000_000_000 },
      { section: "A", description: "C", amountPaise: 4_000_000_001 },
    ])).toMatchObject({ ok: false, error: "The total is too large" });
    expect(parseItems([{ section: " ", description: "B", amountPaise: 5 }])).toMatchObject({ ok: false });
    expect(parseItems([{ section: "A", description: "x".repeat(201), amountPaise: 5 }])).toMatchObject({ ok: false });
    expect(parseItems(Array(51).fill({ section: "A", description: "B", amountPaise: 5 }))).toMatchObject({ ok: false });
    expect(parseItems([{ section: " A ", description: " B ", amountPaise: 5 }])).toEqual({
      ok: true, items: [{ section: "A", description: "B", amountPaise: 5 }],
    });
  });
  it("itemsTotal", () => {
    expect(itemsTotal([{ amountPaise: 100000 }, { amountPaise: 116300 }] as never)).toBe(216300);
  });
});

describe("canCancel", () => {
  it("is allowed until the 10th of the next month", () => {
    expect(canCancel("2026-11-30", "2026-12-10")).toBe(true);
    expect(canCancel("2026-11-30", "2026-12-11")).toBe(false);
  });
});

describe("serviceBuyerJson", () => {
  it("matches the p_buyer shape", () => {
    expect(serviceBuyerJson()).toEqual({
      legal_name: "CELLSTRAT INFORMATION SYSTEMS PVT LTD",
      gstin: "29AALCC1242J1ZK",
      address: ["WeWork Vaishnavi Signature, Outer Ring Road,", "Bellandur, Bangalore 560103", "Karnataka, India"],
      state_code: "29",
      state_name: "Karnataka",
      attention: ["Vishal Singhal", "Vivek Singhal"],
    });
  });
});
