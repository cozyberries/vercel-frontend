import { describe, expect, it } from "vitest";
import { invoice16 } from "@/lib/service-invoices/__fixtures__";
import { toServiceB2bInvoice } from "./service-register";

describe("toServiceB2bInvoice", () => {
  it("maps an issued invoice to a valid B2B row", () => {
    const row = toServiceB2bInvoice(invoice16());
    expect(row).toMatchObject({
      source: "service",
      docId: "44444444-4444-4444-8444-444444444444",
      buyerName: "CELLSTRAT INFORMATION SYSTEMS PVT LTD",
      buyerGstin: "29AALCC1242J1ZK",
      invoiceNumber: "CBS/26-27/0003",
      invoiceDate: "2026-11-30",
      placeOfSupply: { code: "29", name: "Karnataka" },
      mode: "intra",
      ratePercent: 18,
      status: "valid",
      amounts: { taxablePaise: 15000000, cgstPaise: 1350000, sgstPaise: 1350000, igstPaise: 0, valuePaise: 17700000 },
    });
    expect(row.lines).toEqual([{ hsn: "998314", quantity: 0, taxablePaise: 15000000, cgstPaise: 1350000, sgstPaise: 1350000, igstPaise: 0, valuePaise: 17700000 }]);
  });

  it("maps a cancelled invoice to a cancelled row", () => {
    expect(toServiceB2bInvoice(invoice16({ status: "cancelled" })).status).toBe("cancelled");
  });
});
