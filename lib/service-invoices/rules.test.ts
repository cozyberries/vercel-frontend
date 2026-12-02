import { describe, expect, it } from "vitest";
import {
  canCancel,
  formatDotDate,
  nextInvoiceable,
  serviceBuyerJson,
  serviceDetail,
  serviceInvoiceFilename,
  serviceMonthDates,
  serviceTax,
} from "./rules";

const seeded = (
  [
    ["2026-09", 14],
    ["2026-10", 15],
    ["2026-11", 16],
  ] as const
).map(([m, n]) => ({ serviceMonth: m as string, invoiceNumber: n as number, status: "issued" }));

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
    expect(serviceInvoiceFilename("2026-11")).toBe("November 2026 Invoice-Cellstrat.pdf");
  });
});

describe("nextInvoiceable", () => {
  it("is not open before month end", () => {
    expect(nextInvoiceable("2026-12-02", seeded)).toMatchObject({
      month: "2026-12", invoiceNumber: 17, invoiceDate: "2026-12-31", opensOn: "2026-12-31", open: false,
      taxablePaise: 15000000, title: "Reflexity AI – Architecture and Development",
    });
  });
  it("opens on the invoice date", () => {
    expect(nextInvoiceable("2026-12-31", seeded)).toMatchObject({ month: "2026-12", open: true });
  });
  it("keeps the previous month open until the 11th", () => {
    expect(nextInvoiceable("2027-01-10", seeded)).toMatchObject({ month: "2026-12", open: true });
    expect(nextInvoiceable("2027-01-11", seeded)).toMatchObject({ month: "2027-01", open: false, opensOn: "2027-01-31" });
  });
  it("picks the earliest uninvoiced open month", () => {
    expect(nextInvoiceable("2026-11-30", seeded.slice(0, 2))).toMatchObject({ month: "2026-11", invoiceNumber: 16, open: true });
  });
  it("re-invoices a cancelled month with the next number", () => {
    expect(
      nextInvoiceable("2026-12-31", [...seeded, { serviceMonth: "2026-12", invoiceNumber: 17, status: "cancelled" }]),
    ).toMatchObject({ month: "2026-12", invoiceNumber: 18 });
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
