import { describe, expect, it } from "vitest";
import { amountInWords } from "@/lib/invoice/amount-in-words";
import { invoice16, reimbursementFixture } from "./__fixtures__";
import { buildServiceInvoiceView, type ReimbursementInvoiceView, type TaxInvoiceView } from "./view";

describe("buildServiceInvoiceView", () => {
  const GSTIN = "29EPDPR9174E1ZB";
  const tax = (over = {}) => buildServiceInvoiceView(invoice16(over), GSTIN) as TaxInvoiceView;
  const v = tax();

  it("prints the invoice details", () => {
    expect(v.invoiceNo).toBe("CBS/26-27/0003");
    expect(v.invoiceDate).toBe("30.11.2026");
    expect(v.servicePeriod).toBe("01.11.2026 to 30.11.2026");
    expect(v.placeOfSupply).toBe("Karnataka (Code 29)");
  });

  it("prints the supplier and the stored buyer snapshot", () => {
    expect(v.supplier.lines).toEqual(["15, CN Enclave, Sultanpalya Main Rd,", "next to BDA Park, Bengaluru 560032", "Karnataka, India"]);
    expect(v.supplier.gstin).toBe("29EPDPR9174E1ZB");
    expect(v.supplier.contact).toBe("+91 7411431101");
    expect(v.buyer.attention).toEqual(["Vishal Singhal", "Vivek Singhal"]);
  });

  it("prints a changed buyer from the invoice, not from config", () => {
    const x = tax({ buyer: { ...invoice16().buyer, legalName: "OLD NAME LTD" } });
    expect(x.buyer.legalName).toBe("OLD NAME LTD");
  });

  it("prints the line, tax rows and total", () => {
    expect(v.line).toEqual({ title: "Reflexity AI – Architecture and Development", detail: "Technical services (IT design and development) for November 2026", sac: "998314", taxable: "1,50,000.00" });
    expect(v.rows).toEqual([["Taxable Value", "1,50,000.00"], ["CGST @ 9%", "13,500.00"], ["SGST @ 9%", "13,500.00"]]);
    expect(v.total).toBe("₹1,77,000.00");
    expect(v.amountInWords).toBe(amountInWords(17700000));
    expect(v.cancelled).toBe(false);
  });

  it("uses an IGST row when the tax is interstate", () => {
    const x = tax({ cgstPaise: 0, sgstPaise: 0, igstPaise: 2700000 });
    expect(x.rows).toEqual([["Taxable Value", "1,50,000.00"], ["IGST @ 18%", "27,000.00"]]);
  });

  it("flags a cancelled invoice", () => {
    expect(buildServiceInvoiceView(invoice16({ status: "cancelled" }), "29EPDPR9174E1ZB").cancelled).toBe(true);
  });

  it("prints the replaces line and no draft flag", () => {
    expect(v.kind).toBe("tax");
    expect(v.replaces).toBe("Replaces invoice No. 16 dated 30.11.2026");
    expect(v.draft).toBe(false);
    expect(tax({ replaces: null }).replaces).toBeNull();
  });

  it("flags a draft", () => {
    expect((buildServiceInvoiceView(invoice16(), GSTIN, { draft: true }) as TaxInvoiceView).draft).toBe(true);
  });

  describe("reimbursement", () => {
    const r = buildServiceInvoiceView(reimbursementFixture(), GSTIN) as ReimbursementInvoiceView;

    it("prints the details", () => {
      expect(r.kind).toBe("reimbursement");
      expect(r.invoiceNo).toBe("CBE/26-27/0002");
      expect(r.invoiceDate).toBe("31.10.2026");
      expect(r.period).toBe("01.10.2026 to 31.10.2026");
      expect(r.replaces).toBe("Replaces invoice No. R10 dated 31.10.2026");
      expect(r.from.gstin).toBe(GSTIN);
      expect(r.from.contact).toBe("+91 7411431101");
      expect(r.to.attention).toEqual(["Vishal Singhal", "Vivek Singhal"]);
      expect(r.draft).toBe(false);
    });

    it("groups items into sections numbered across them", () => {
      expect(r.sections).toEqual([
        { heading: "Reflexity AI – In-person Meetup (26.10.2026)", items: [{ no: 1, description: "Fuel + Parking charges", amount: "1,000.00" }] },
        {
          heading: "VTPL Client Visit (28.10.2026)",
          items: [
            { no: 2, description: "Lunch", amount: "1,995.00" },
            { no: 3, description: "Fuel + Toll (₹2,000 + ₹250)", amount: "2,250.00" },
          ],
        },
      ]);
    });

    it("keeps a reappearing section as its own heading, numbering items in order", () => {
      const item = (position: number, section: string) => ({ position, section, description: `Item ${position}`, amountPaise: 100 });
      const x = buildServiceInvoiceView(reimbursementFixture({ items: [item(1, "A"), item(2, "B"), item(3, "A")] }), GSTIN) as ReimbursementInvoiceView;
      expect(x.sections.map((s) => s.heading)).toEqual(["A", "B", "A"]);
      expect(x.sections.flatMap((s) => s.items.map((i) => i.no))).toEqual([1, 2, 3]);
    });

    it("prints the total and amount in words", () => {
      expect(r.total).toBe("₹5,245.00");
      expect(r.amountInWords).toBe(amountInWords(524500));
    });

    it("flags a draft", () => {
      expect((buildServiceInvoiceView(reimbursementFixture(), GSTIN, { draft: true }) as ReimbursementInvoiceView).draft).toBe(true);
    });
  });
});
