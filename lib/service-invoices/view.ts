import { PAYMENT_ACCOUNT, SERVICE_SUPPLIER } from "@/lib/config/business";
import { amountInWords } from "@/lib/invoice/amount-in-words";
import { formatDotDate } from "./rules";
import type { ServiceInvoice } from "./types";

/** Every string the Cellstrat tax invoice PDF prints. Buyer comes from the invoice's own snapshot. */
export interface ServiceInvoiceView {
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
  payment: { name: string; number: string; bankBranch: string; ifsc: string; upiId: string; qrPayload: string };
}

const amount = (paise: number) =>
  (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function buildServiceInvoiceView(inv: ServiceInvoice, gstin: string): ServiceInvoiceView {
  const half = inv.ratePercent / 2;
  const rows: [string, string][] = [["Taxable Value", amount(inv.taxablePaise)]];
  if (inv.cgstPaise) rows.push([`CGST @ ${half}%`, amount(inv.cgstPaise)]);
  if (inv.sgstPaise) rows.push([`SGST @ ${half}%`, amount(inv.sgstPaise)]);
  if (inv.igstPaise) rows.push([`IGST @ ${inv.ratePercent}%`, amount(inv.igstPaise)]);

  const buyerState = `${inv.buyer.stateName} (Code ${inv.buyer.stateCode})`;
  return {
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
    payment: {
      name: PAYMENT_ACCOUNT.name,
      number: PAYMENT_ACCOUNT.number,
      bankBranch: PAYMENT_ACCOUNT.bankBranch,
      ifsc: PAYMENT_ACCOUNT.ifsc,
      upiId: PAYMENT_ACCOUNT.upiId,
      qrPayload: PAYMENT_ACCOUNT.qrPayload,
    },
  };
}
