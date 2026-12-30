import {
  SERVICE_CLIENT,
  REIMBURSEMENT_TITLE,
  SERVICE_GST_RATE_PERCENT,
  SERVICE_INVOICES_FROM,
  SERVICE_SAC_DESCRIPTION,
  SERVICE_TAXABLE_PAISE,
  SERVICE_TITLE,
} from "@/lib/config/business";
import { firstOpenDay } from "@/lib/retail/dates";
import type { NextInvoiceable, ServiceInvoiceItem, ServiceInvoiceKind } from "./types";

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

/** A month can be invoiced in its last 7 days (the last day included); the invoice is still dated the last day. */
export const SERVICE_ISSUE_WINDOW_DAYS = 7;

/** First day a service month can be invoiced: 6 days before its last day (SQL: `v_last - 6`). */
export function serviceOpensOn(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 1 - SERVICE_ISSUE_WINDOW_DAYS)).toISOString().slice(0, 10);
}

export function serviceDetail(month: string): string {
  return `${SERVICE_SAC_DESCRIPTION} for ${longMonth(month)}`;
}

export function reimbursementDetail(month: string): string {
  return `Expenses at actual cost for ${longMonth(month)}`;
}

/** Financial year (April to March) of an ISO date, e.g. "2027-03-31" -> "26-27". */
export function financialYear(isoDate: string): string {
  const [y, m] = isoDate.split("-").map(Number);
  const start = m >= 4 ? y : y - 1;
  return `${String(start % 100).padStart(2, "0")}-${String((start + 1) % 100).padStart(2, "0")}`;
}

/** Same as public.service_next_number: 1 + the highest seq for this series and year, cancelled included. */
export function nextNumber(series: "CBS" | "CBE", invoiceDate: string, existing: string[]): string {
  const prefix = `${series}/${financialYear(invoiceDate)}/`;
  const max = existing.reduce((acc, n) => {
    if (!n.startsWith(prefix)) return acc;
    const seq = Number(n.slice(prefix.length));
    return Number.isInteger(seq) ? Math.max(acc, seq) : acc;
  }, 0);
  return prefix + String(max + 1).padStart(4, "0");
}

/**
 * The earliest month, from SERVICE_INVOICES_FROM to the current IST month, with
 * no issued invoice of this kind and an invoice date that is not in a closed (filed) month.
 * `today` is the IST date, YYYY-MM-DD.
 */
export function nextInvoiceable(
  kind: ServiceInvoiceKind,
  today: string,
  issued: { kind: ServiceInvoiceKind; serviceMonth: string; invoiceNumber: string; status: string }[],
): NextInvoiceable | null {
  const invoiced = new Set(issued.filter((i) => i.kind === kind && i.status === "issued").map((i) => i.serviceMonth));
  const floor = firstOpenDay(today);
  const current = today.slice(0, 7);
  const numbers = issued.map((i) => i.invoiceNumber);
  const series = kind === "tax" ? "CBS" : "CBE";

  let [y, m] = SERVICE_INVOICES_FROM.split("-").map(Number);
  for (;;) {
    const month = `${y}-${String(m).padStart(2, "0")}`;
    if (month > current) return null;
    const dates = serviceMonthDates(month);
    if (!invoiced.has(month) && dates.invoiceDate >= floor) {
      const opensOn = serviceOpensOn(month);
      return {
        kind,
        month,
        invoiceNumber: nextNumber(series, dates.invoiceDate, numbers),
        ...dates,
        opensOn,
        open: today >= opensOn,
        title: kind === "tax" ? SERVICE_TITLE : REIMBURSEMENT_TITLE,
        detail: kind === "tax" ? serviceDetail(month) : reimbursementDetail(month),
        taxablePaise: kind === "tax" ? SERVICE_TAXABLE_PAISE : 0,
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

/** "Replaces invoice No. 14 dated 30.09.2026". */
export function formatReplaces(r: { number: string; date: string }): string {
  return `Replaces invoice No. ${r.number} dated ${formatDotDate(r.date)}`;
}

export function serviceInvoiceFilename(kind: ServiceInvoiceKind, month: string): string {
  return kind === "tax"
    ? `${longMonth(month)} Invoice-Cellstrat.pdf`
    : `${longMonth(month)} Reimbursement Invoice-Cellstrat.pdf`;
}

export function itemsTotal(items: Pick<ServiceInvoiceItem, "amountPaise">[]): number {
  return items.reduce((sum, i) => sum + i.amountPaise, 0);
}

/** Same ceilings as the SQL: one item is at most 11 digits of paise, a taxable value or reimbursement total at most 1e10 paise. */
export const MAX_ITEM_PAISE = 99_999_999_999;
export const MAX_TOTAL_PAISE = 10_000_000_000;

type ParsedItems =
  | { ok: true; items: { section: string; description: string; amountPaise: number }[] }
  | { ok: false; error: string };

/** Validates reimbursement items from a request body: 1-50, trimmed text up to 200, whole paise above zero. */
export function parseItems(raw: unknown): ParsedItems {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 50) {
    return { ok: false, error: "Add between 1 and 50 items" };
  }
  const items: { section: string; description: string; amountPaise: number }[] = [];
  for (const r of raw) {
    const o = (r ?? {}) as Record<string, unknown>;
    const section = typeof o.section === "string" ? o.section.trim() : "";
    const description = typeof o.description === "string" ? o.description.trim() : "";
    if (!section || section.length > 200) return { ok: false, error: "Each item needs a section of up to 200 characters" };
    if (!description || description.length > 200) return { ok: false, error: "Each item needs a description of up to 200 characters" };
    if (typeof o.amountPaise !== "number" || !Number.isSafeInteger(o.amountPaise) || o.amountPaise <= 0) {
      return { ok: false, error: "Each amount must be a positive whole number of paise" };
    }
    if (o.amountPaise > MAX_ITEM_PAISE) return { ok: false, error: "An amount is too large" };
    items.push({ section, description, amountPaise: o.amountPaise });
  }
  if (itemsTotal(items) > MAX_TOTAL_PAISE) return { ok: false, error: "The total is too large" };
  return { ok: true, items };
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
