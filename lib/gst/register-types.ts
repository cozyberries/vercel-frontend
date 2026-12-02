import type { TaxMode } from "@/lib/invoice/gst";

export type Channel = "stall" | "online";

/** Integer paise. valuePaise is the invoice value: taxable + tax. */
export interface TaxAmounts {
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  valuePaise: number;
}

export interface RegisterLine extends TaxAmounts {
  hsn: string;
  /** Pieces; 0 for the shipping line. */
  quantity: number;
}

export interface RegisterInvoice {
  orderId: string;
  invoiceNumber: string;
  /** ISO instant. */
  invoiceDate: string;
  orderNumber: string;
  channel: Channel;
  customerName: string;
  placeOfSupply: { code: string | null; name: string };
  mode: TaxMode;
  ratePercent: number;
  /** As at the end of the register's month. */
  status: "valid" | "cancelled";
  /** ISO instant of the cancellation; null when valid, or when the date was never recorded. */
  cancelledAt: string | null;
  /** The invoice's own amounts, never zeroed; use effectiveAmounts() for what a row contributes. */
  amounts: TaxAmounts;
  discountPaise: number;
  shippingPaise: number;
  paymentMethod: string | null;
  lines: RegisterLine[];
}

/** A B2B invoice (shop or service): GSTR-1 table 4A. Cancellation is as at now (allowed only before GSTR-1 is due). */
export interface B2bInvoice {
  docId: string;
  invoiceNumber: string;
  /** YYYY-MM-DD, an IST calendar day. */
  invoiceDate: string;
  buyerName: string;
  buyerGstin: string;
  /** A consignment shop invoice or a Cellstrat service invoice. */
  source: "shop" | "service";
  placeOfSupply: { code: string; name: string };
  mode: TaxMode;
  ratePercent: number;
  status: "valid" | "cancelled";
  /** The invoice's own amounts, never zeroed. */
  amounts: TaxAmounts;
  lines: RegisterLine[];
  /** The old number this invoice replaces (service rows only); null for shops and new invoices. */
  replaces: string | null;
}

/** A Cellstrat reimbursement invoice (CBE): a pure cost recovery, kept out of every GST figure. */
export interface ReimbursementRow {
  docId: string;
  invoiceNumber: string;
  /** YYYY-MM-DD, an IST calendar day. */
  invoiceDate: string;
  buyerName: string;
  buyerGstin: string;
  totalPaise: number;
  status: "valid" | "cancelled";
  replaces: string | null;
}

/** GSTR-1 table 7. placeOfSupply is the "29-Karnataka" label. */
export interface B2csRow {
  placeOfSupply: string;
  ratePercent: number;
  monthTaxablePaise: number;
  lessCancelledTaxablePaise: number;
  net: TaxAmounts;
}

/** GSTR-1 table 12 (B2C). */
export interface HsnRow {
  hsn: string;
  description: string;
  uqc: string;
  ratePercent: number;
  quantity: number;
  net: TaxAmounts;
}

/** GSTR-1 table 13: one run of consecutive invoice numbers. */
export interface DocumentRun {
  from: string;
  to: string;
  total: number;
  cancelled: number;
}

export interface ChannelTotal {
  count: number;
  valuePaise: number;
}

export interface RegisterTotals {
  issued: number;
  cancelled: number;
  /** Valid invoices dated in the month. */
  month: TaxAmounts;
  /** Earlier months' invoices cancelled in this month (positive amounts). */
  cancelledEarlier: TaxAmounts;
  /** month − cancelledEarlier, store (B2C) sales only. */
  net: TaxAmounts;
  /** Valid shop invoices dated in the month. */
  b2b: TaxAmounts;
  b2bIssued: number;
  b2bCancelled: number;
  /** Valid Cellstrat service invoices dated in the month. */
  services: TaxAmounts;
  servicesIssued: number;
  servicesCancelled: number;
  reimbursementsIssued: number;
  reimbursementsCancelled: number;
  /** Valid reimbursements only; never part of combinedNet. */
  reimbursementsPaise: number;
  /** net + b2b + services: the GSTR-3B 3.1(a) figures. */
  combinedNet: TaxAmounts;
  byChannel: Record<Channel, ChannelTotal>;
}

/** One month's sales register. Plain JSON: the API sends it as-is. */
export interface SalesRegister {
  month: string;
  /** dd-mm-yyyy. */
  period: { from: string; to: string; unfinished: boolean };
  generatedAt: string;
  seller: { legalName: string; gstin: string; stateCode: string; stateName: string };
  invoices: RegisterInvoice[];
  cancelledEarlier: RegisterInvoice[];
  b2cs: B2csRow[];
  b2cl: RegisterInvoice[];
  hsn: HsnRow[];
  b2b: B2bInvoice[];
  /** GSTR-1 table 12 (B2B), shops and services. */
  hsnB2b: HsnRow[];
  /** Reimbursement invoices (no GST); not in B2B, HSN, documents or totals. */
  reimbursements: ReimbursementRow[];
  /** GSTR-1 table 13: delivery challan runs. */
  challans: DocumentRun[];
  documents: DocumentRun[];
  totals: RegisterTotals;
  warnings: string[];
}
