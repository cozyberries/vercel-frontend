export interface ServiceBuyer {
  legalName: string;
  gstin: string;
  addressLines: string[];
  stateCode: string;
  stateName: string;
  attention: string[];
}

export interface ServiceInvoice {
  id: string;
  invoiceNumber: number;
  serviceMonth: string;
  invoiceDate: string;
  periodFrom: string;
  periodTo: string;
  title: string;
  detail: string;
  sac: string;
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
  month: string;
  invoiceNumber: number;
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
  next: NextInvoiceable | null;
}
