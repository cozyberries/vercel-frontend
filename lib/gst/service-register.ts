import type { ServiceInvoice } from "@/lib/service-invoices/types";
import type { B2bInvoice, ReimbursementRow } from "./register-types";

/** A Cellstrat service invoice as a B2B register row (GSTR-1 table 4A). The seller and buyer are both in Karnataka, so it is CGST+SGST. */
export function toServiceB2bInvoice(inv: ServiceInvoice): B2bInvoice {
  const amounts = {
    taxablePaise: inv.taxablePaise,
    cgstPaise: inv.cgstPaise,
    sgstPaise: inv.sgstPaise,
    igstPaise: inv.igstPaise,
    valuePaise: inv.totalPaise,
  };
  return {
    source: "service",
    docId: inv.id,
    invoiceNumber: inv.invoiceNumber,
    invoiceDate: inv.invoiceDate,
    buyerName: inv.buyer.legalName,
    buyerGstin: inv.buyer.gstin,
    placeOfSupply: { code: inv.buyer.stateCode, name: inv.buyer.stateName },
    mode: "intra",
    ratePercent: inv.ratePercent,
    status: inv.status === "cancelled" ? "cancelled" : "valid",
    amounts,
    lines: [{ hsn: inv.sac ?? "", quantity: 0, ...amounts }],
    replaces: inv.replaces?.number ?? null,
  };
}

/** A reimbursement invoice as its own register row; it never becomes a B2B row. */
export function toReimbursementRow(inv: ServiceInvoice): ReimbursementRow {
  return {
    docId: inv.id,
    invoiceNumber: inv.invoiceNumber,
    invoiceDate: inv.invoiceDate,
    buyerName: inv.buyer.legalName,
    buyerGstin: inv.buyer.gstin,
    totalPaise: inv.totalPaise,
    status: inv.status === "cancelled" ? "cancelled" : "valid",
    replaces: inv.replaces?.number ?? null,
  };
}
