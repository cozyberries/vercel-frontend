import { describe, expect, it } from "vitest";
import { invoice16 } from "./__fixtures__";
import { renderServiceInvoicePdf } from "./pdf";
import { buildServiceInvoiceView } from "./view";

describe("renderServiceInvoicePdf", () => {
  it("renders a PDF", async () => {
    const pdf = await renderServiceInvoicePdf(buildServiceInvoiceView(invoice16(), "29EPDPR9174E1ZB"));
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  }, 20_000);

  it("renders a cancelled invoice", async () => {
    const pdf = await renderServiceInvoicePdf(buildServiceInvoiceView(invoice16({ status: "cancelled" }), "29EPDPR9174E1ZB"));
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  }, 20_000);
});
