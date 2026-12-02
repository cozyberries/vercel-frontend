export interface ServiceBuyer {
  legalName: string;
  gstin: string;
  addressLines: string[];
  stateCode: string;
  stateName: string;
  attention: string[];
}

export type ServiceInvoiceKind = "tax" | "reimbursement";

export interface ServiceInvoiceItem {
  position: number;
  section: string;
  description: string;
  amountPaise: number;
}

export interface ServiceInvoice {
  id: string;
  kind: ServiceInvoiceKind;
  invoiceNumber: string;
  /** The earlier invoice this one replaces, if any. */
  replaces: { number: string; date: string } | null;
  /** Reimbursement line items; empty for a tax invoice. */
  items: ServiceInvoiceItem[];
  serviceMonth: string;
  invoiceDate: string;
  periodFrom: string;
  periodTo: string;
  title: string;
  detail: string;
  sac: string | null;
  ratePercent: number;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalPaise: number;
  buyer: ServiceBuyer;
  status: "issued" | "cancelled";
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
}

export interface NextInvoiceable {
  kind: ServiceInvoiceKind;
  month: string;
  invoiceNumber: string;
  invoiceDate: string;
  periodFrom: string;
  periodTo: string;
  /** The day the invoice can be issued (its invoice date). */
  opensOn: string;
  open: boolean;
  title: string;
  detail: string;
  taxablePaise: number;
}

export interface ServiceInvoiceListResponse {
  items: (ServiceInvoice & { canCancel: boolean })[];
  next: { tax: NextInvoiceable | null; reimbursement: NextInvoiceable | null };
}
