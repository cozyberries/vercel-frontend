import { PAYMENT_ACCOUNT, SERVICE_SUPPLIER } from "@/lib/config/business";
import { amountInWords } from "@/lib/invoice/amount-in-words";
import { formatDotDate, formatReplaces } from "./rules";
import type { ServiceInvoice } from "./types";

interface PaymentView {
  name: string;
  number: string;
  bankBranch: string;
  ifsc: string;
  upiId: string;
  qrPayload: string;
}

/** Every string the Cellstrat tax invoice PDF prints. Buyer comes from the invoice's own snapshot. */
export interface TaxInvoiceView {
  kind: "tax";
  draft: boolean;
  replaces: string | null;
  cancelled: boolean;
  invoiceNo: string;
  invoiceDate: string;
  servicePeriod: string;
  placeOfSupply: string;
  supplier: { name: string; lines: string[]; state: string; gstin: string; contact: string };
  buyer: { legalName: string; lines: string[]; gstin: string; state: string; attention: string[] };
  line: { title: string; detail: string; sac: string; taxable: string };
  rows: [string, string][];
  total: string;
  amountInWords: string;
  payment: PaymentView;
}

/** Every string the reimbursement invoice PDF prints: no GST, items numbered across sections. */
export interface ReimbursementInvoiceView {
  kind: "reimbursement";
  draft: boolean;
  replaces: string | null;
  cancelled: boolean;
  invoiceNo: string;
  invoiceDate: string;
  period: string;
  from: { name: string; lines: string[]; gstin: string; contact: string };
  to: { legalName: string; lines: string[]; gstin: string; attention: string[] };
  sections: { heading: string; items: { no: number; description: string; amount: string }[] }[];
  total: string;
  amountInWords: string;
  payment: PaymentView;
}

export type ServiceInvoiceView = TaxInvoiceView | ReimbursementInvoiceView;

const amount = (paise: number) =>
  (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const paymentView = (): PaymentView => ({
  name: PAYMENT_ACCOUNT.name,
  number: PAYMENT_ACCOUNT.number,
  bankBranch: PAYMENT_ACCOUNT.bankBranch,
  ifsc: PAYMENT_ACCOUNT.ifsc,
  upiId: PAYMENT_ACCOUNT.upiId,
  qrPayload: PAYMENT_ACCOUNT.qrPayload,
});

function reimbursementView(inv: ServiceInvoice, gstin: string, draft: boolean): ReimbursementInvoiceView {
  const sections: ReimbursementInvoiceView["sections"] = [];
  [...inv.items]
    .sort((a, b) => a.position - b.position)
    .forEach((it, i) => {
      let sec = sections[sections.length - 1];
      if (!sec || sec.heading !== it.section) {
        sec = { heading: it.section, items: [] };
        sections.push(sec);
      }
      sec.items.push({ no: i + 1, description: it.description, amount: amount(it.amountPaise) });
    });
  return {
    kind: "reimbursement",
    draft,
    replaces: inv.replaces ? formatReplaces(inv.replaces) : null,
    cancelled: inv.status === "cancelled",
    invoiceNo: inv.invoiceNumber,
    invoiceDate: formatDotDate(inv.invoiceDate),
    period: `${formatDotDate(inv.periodFrom)} to ${formatDotDate(inv.periodTo)}`,
    from: { name: SERVICE_SUPPLIER.legalName, lines: [...SERVICE_SUPPLIER.addressLines], gstin, contact: SERVICE_SUPPLIER.contact },
    to: { legalName: inv.buyer.legalName, lines: [...inv.buyer.addressLines], gstin: inv.buyer.gstin, attention: [...inv.buyer.attention] },
    sections,
    total: `₹${amount(inv.totalPaise)}`,
    amountInWords: amountInWords(inv.totalPaise),
    payment: paymentView(),
  };
}

export function buildServiceInvoiceView(inv: ServiceInvoice, gstin: string, opts: { draft?: boolean } = {}): ServiceInvoiceView {
  const draft = opts.draft === true;
  if (inv.kind === "reimbursement") return reimbursementView(inv, gstin, draft);
  const half = inv.ratePercent / 2;
  const rows: [string, string][] = [["Taxable Value", amount(inv.taxablePaise)]];
  if (inv.cgstPaise) rows.push([`CGST @ ${half}%`, amount(inv.cgstPaise)]);
  if (inv.sgstPaise) rows.push([`SGST @ ${half}%`, amount(inv.sgstPaise)]);
  if (inv.igstPaise) rows.push([`IGST @ ${inv.ratePercent}%`, amount(inv.igstPaise)]);

  const buyerState = `${inv.buyer.stateName} (Code ${inv.buyer.stateCode})`;
  return {
    kind: "tax",
    draft,
    replaces: inv.replaces ? formatReplaces(inv.replaces) : null,
    cancelled: inv.status === "cancelled",
    invoiceNo: String(inv.invoiceNumber),
    invoiceDate: formatDotDate(inv.invoiceDate),
    servicePeriod: `${formatDotDate(inv.periodFrom)} to ${formatDotDate(inv.periodTo)}`,
    placeOfSupply: buyerState,
    supplier: {
      name: SERVICE_SUPPLIER.legalName,
      lines: [...SERVICE_SUPPLIER.addressLines],
      state: `${SERVICE_SUPPLIER.stateName} (Code ${SERVICE_SUPPLIER.stateCode})`,
      gstin,
      contact: SERVICE_SUPPLIER.contact,
    },
    buyer: { legalName: inv.buyer.legalName, lines: [...inv.buyer.addressLines], gstin: inv.buyer.gstin, state: buyerState, attention: [...inv.buyer.attention] },
    line: { title: inv.title, detail: inv.detail, sac: inv.sac ?? "", taxable: amount(inv.taxablePaise) },
    rows,
    total: `₹${amount(inv.totalPaise)}`,
    amountInWords: amountInWords(inv.totalPaise),
    payment: paymentView(),
  };
}
