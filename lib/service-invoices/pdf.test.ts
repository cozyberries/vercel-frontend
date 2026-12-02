import { describe, expect, it } from "vitest";
import { invoice16, reimbursementFixture } from "./__fixtures__";
import { renderServiceInvoicePdf } from "./pdf";
import { buildServiceInvoiceView } from "./view";

const GSTIN = "29EPDPR9174E1ZB";
const isPdf = (b: Buffer) => b.subarray(0, 5).toString() === "%PDF-";

describe("renderServiceInvoicePdf", () => {
  it.each([
    ["a tax invoice", () => buildServiceInvoiceView(invoice16(), GSTIN)],
    ["a cancelled tax invoice", () => buildServiceInvoiceView(invoice16({ status: "cancelled" }), GSTIN)],
    ["a draft tax invoice", () => buildServiceInvoiceView(invoice16(), GSTIN, { draft: true })],
    ["a reimbursement invoice", () => buildServiceInvoiceView(reimbursementFixture(), GSTIN)],
    ["a cancelled reimbursement invoice", () => buildServiceInvoiceView(reimbursementFixture({ status: "cancelled" }), GSTIN)],
    ["a draft reimbursement invoice", () => buildServiceInvoiceView(reimbursementFixture({ replaces: null }), GSTIN, { draft: true })],
  ])("renders %s", async (_n, make) => {
    expect(isPdf(await renderServiceInvoicePdf(make()))).toBe(true);
  }, 20_000);
});
