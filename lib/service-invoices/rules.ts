import {
  SERVICE_CLIENT,
  SERVICE_GST_RATE_PERCENT,
  SERVICE_INVOICES_FROM,
  SERVICE_SAC_DESCRIPTION,
  SERVICE_TAXABLE_PAISE,
  SERVICE_TITLE,
} from "@/lib/config/business";
import { firstOpenDay } from "@/lib/retail/dates";
import type { NextInvoiceable } from "./types";

// Client-safe: no server imports. Used by the admin page preview and the API routes.

/** "November 2026" (lib/gst monthLabel gives the short "Nov 2026"). */
export function longMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** CGST = SGST = half the rate, each rounded half up (same as public.service_invoice_issue). */
export function serviceTax(taxablePaise: number) {
  const half = SERVICE_GST_RATE_PERCENT / 2;
  const each = Math.floor((taxablePaise * half + 50) / 100);
  return {
    taxablePaise,
    cgstPaise: each,
    sgstPaise: each,
    igstPaise: 0 as const,
    totalPaise: taxablePaise + each * 2,
  };
}

/** Invoice date is the month's last day. */
export function serviceMonthDates(month: string) {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, "0");
  return {
    invoiceDate: `${y}-${mm}-${String(last).padStart(2, "0")}`,
    periodFrom: `${y}-${mm}-01`,
    periodTo: `${y}-${mm}-${String(last).padStart(2, "0")}`,
  };
}

export function serviceDetail(month: string): string {
  return `${SERVICE_SAC_DESCRIPTION} for ${longMonth(month)}`;
}

/**
 * The earliest month, from SERVICE_INVOICES_FROM to the current IST month, with
 * no issued invoice and an invoice date that is not in a closed (filed) month.
 * `today` is the IST date, YYYY-MM-DD.
 */
export function nextInvoiceable(
  today: string,
  issued: { serviceMonth: string; invoiceNumber: number; status: string }[],
): NextInvoiceable | null {
  const invoiced = new Set(issued.filter((i) => i.status === "issued").map((i) => i.serviceMonth));
  const floor = firstOpenDay(today);
  const current = today.slice(0, 7);
  const invoiceNumber = issued.reduce((max, i) => Math.max(max, i.invoiceNumber), 0) + 1;

  let [y, m] = SERVICE_INVOICES_FROM.split("-").map(Number);
  for (;;) {
    const month = `${y}-${String(m).padStart(2, "0")}`;
    if (month > current) return null;
    const dates = serviceMonthDates(month);
    if (!invoiced.has(month) && dates.invoiceDate >= floor) {
      return {
        month,
        invoiceNumber,
        ...dates,
        opensOn: dates.invoiceDate,
        open: today >= dates.invoiceDate,
        title: SERVICE_TITLE,
        detail: serviceDetail(month),
        taxablePaise: SERVICE_TAXABLE_PAISE,
      };
    }
    if (++m > 12) {
      m = 1;
      y += 1;
    }
  }
}

/** Cancellable while the invoice's month is still open for GSTR-1 (until 00:00 IST on the 11th after). */
export function canCancel(invoiceDate: string, today: string): boolean {
  return invoiceDate >= firstOpenDay(today);
}

/** "30.11.2026" for "2026-11-30". */
export function formatDotDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-");
  return `${d}.${m}.${y}`;
}

export function serviceInvoiceFilename(month: string): string {
  return `${longMonth(month)} Invoice-Cellstrat.pdf`;
}

/** The `p_buyer` jsonb for public.service_invoice_issue. */
export function serviceBuyerJson(client: typeof SERVICE_CLIENT = SERVICE_CLIENT): Record<string, unknown> {
  return {
    legal_name: client.legalName,
    gstin: client.gstin,
    address: [...client.addressLines],
    state_code: client.stateCode,
    state_name: client.stateName,
    attention: [...client.attention],
  };
}
