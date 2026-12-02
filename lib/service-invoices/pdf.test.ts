import { describe, expect, it } from "vitest";
import { invoice16, reimbursementFixture } from "./__fixtures__";
import React from "react";
import { renderServiceInvoicePdf, serviceInvoiceElement } from "./pdf";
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

/** Walks the element tree (calling function components, which use no hooks) and joins every string child. */
function textOf(node: unknown): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("\n");
  const el = node as React.ReactElement<{ children?: unknown }>;
  if (typeof el.type === "function") return textOf((el.type as (p: unknown) => unknown)(el.props));
  return textOf(el.props?.children);
}
const copy = (view: ReturnType<typeof buildServiceInvoiceView>) => textOf(serviceInvoiceElement(view, "data:image/png;base64,AA"));

describe("invoice PDF copy", () => {
  it("tax invoice prints its heading, replaces line and draft banner", () => {
    const text = copy(buildServiceInvoiceView(invoice16(), GSTIN, { draft: true }));
    for (const s of ["TAX INVOICE", "DRAFT – not issued", "Replaces invoice No. 16 dated 30.11.2026", "CBS/26-27/0003", "PAYMENT DETAILS", "Declaration"]) expect(text).toContain(s);
    expect(text).not.toContain("CANCELLED");
  });

  it("tax invoice without draft or replaces prints neither", () => {
    const text = copy(buildServiceInvoiceView(invoice16({ replaces: null, status: "cancelled" }), GSTIN));
    expect(text).not.toContain("DRAFT");
    expect(text).not.toContain("Replaces invoice");
    expect(text).toContain("CANCELLED");
  });

  it("reimbursement invoice prints the binding copy", () => {
    const text = copy(buildServiceInvoiceView(reimbursementFixture(), GSTIN, { draft: true }));
    for (const s of [
      "REIMBURSEMENT INVOICE",
      "Reimbursement of expenses at actuals · No GST charged",
      "DRAFT – not issued",
      "Replaces invoice No. R10 dated 31.10.2026",
      "FROM", "INVOICE DETAILS", "TO", "KIND ATTENTION", "Invoice No.:", "Invoice Date:", "Period:",
      "Amount (₹)", "Total Amount", "Amount in words:", "PAYMENT DETAILS",
      "Declaration",
      "The amounts above are reimbursements of expenses incurred on behalf of the recipient, claimed at actual cost.",
      "Contact: ", "CBE/26-27/0002",
    ]) expect(text).toContain(s);
    expect(text).not.toContain("State: ");
  });
});
