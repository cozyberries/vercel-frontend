import { describe, expect, it } from "vitest";
import { amountInWords } from "@/lib/invoice/amount-in-words";
import { invoice16 } from "./__fixtures__";
import { buildServiceInvoiceView } from "./view";

describe("buildServiceInvoiceView", () => {
  const v = buildServiceInvoiceView(invoice16(), "29EPDPR9174E1ZB");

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
    const x = buildServiceInvoiceView(invoice16({ buyer: { ...invoice16().buyer, legalName: "OLD NAME LTD" } }), "29EPDPR9174E1ZB");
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
    const x = buildServiceInvoiceView(invoice16({ cgstPaise: 0, sgstPaise: 0, igstPaise: 2700000 }), "29EPDPR9174E1ZB");
    expect(x.rows).toEqual([["Taxable Value", "1,50,000.00"], ["IGST @ 18%", "27,000.00"]]);
  });

  it("flags a cancelled invoice", () => {
    expect(buildServiceInvoiceView(invoice16({ status: "cancelled" }), "29EPDPR9174E1ZB").cancelled).toBe(true);
  });
});
