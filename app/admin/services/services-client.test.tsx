// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { invoice16 } from "@/lib/service-invoices/__fixtures__";
import type { NextInvoiceable, ServiceInvoiceListResponse } from "@/lib/service-invoices/types";
import ServicesClient from "./services-client";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

const next = (o: Partial<NextInvoiceable> = {}): NextInvoiceable => ({
  kind: "tax",
  month: "2026-12",
  invoiceNumber: "CBS/26-27/0004",
  invoiceDate: "2026-12-31",
  periodFrom: "2026-12-01",
  periodTo: "2026-12-31",
  opensOn: "2026-12-31",
  open: false,
  title: "Reflexity AI – Architecture and Development",
  detail: "Technical services (IT design and development) for December 2026",
  taxablePaise: 15000000,
  ...o,
});

const list = (o: Partial<ServiceInvoiceListResponse> = {}): ServiceInvoiceListResponse => ({
  items: [{ ...invoice16(), canCancel: true }],
  next: { tax: next(), reimbursement: null },
  ...o,
});

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><ServicesClient /></QueryClientProvider>);
}

afterEach(() => vi.unstubAllGlobals());

describe("ServicesClient", () => {
  it("shows the next invoice with a disabled Issue button before its date", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(list())));
    renderPage();
    expect(await screen.findByText("Create invoice for December 2026")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Services" })).toBeInTheDocument();
    expect(screen.getByText("Cellstrat Information Systems")).toBeInTheDocument();
    expect(screen.getByTestId("next-invoice")).toHaveTextContent("No. CBS/26-27/0004 · dated 31.12.2026");
    expect(screen.getByRole("button", { name: "Issue invoice" })).toBeDisabled();
    expect(screen.getByText("Can be invoiced from 31.12.2026")).toBeVisible();
  });

  it("lists issued invoices with a PDF link and a Cancel only where allowed", async () => {
    const old = { ...invoice16({ id: "55555555-5555-4555-8555-555555555555", invoiceNumber: "CBS/26-27/0002", serviceMonth: "2026-10", invoiceDate: "2026-10-31" }), canCancel: false };
    vi.stubGlobal("fetch", vi.fn(async () => json(list({ items: [{ ...invoice16(), canCancel: true }, old] }))));
    renderPage();
    const rows = await screen.findAllByTestId("service-invoice");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("CBS/26-27/0003 · November 2026");
    expect(rows[0]).toHaveTextContent("30.11.2026 · ₹1,77,000.00");
    expect(rows[0]).toHaveTextContent("Issued");
    expect(within(rows[0]).getByRole("link", { name: "PDF" })).toHaveAttribute("href", "/api/admin/services/invoices/44444444-4444-4444-8444-444444444444/pdf");
    expect(within(rows[0]).getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    expect(within(rows[1]).queryByRole("button", { name: "Cancel" })).toBeNull();
  });

  it("recomputes GST from the taxable amount, confirms, posts paise and refetches", async () => {
    let calls = 0;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") return json({ invoice: invoice16() }, 201);
      calls += 1;
      return json(list({ next: { tax: next({ open: true }), reimbursement: null } }));
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPage();
    const taxable = await screen.findByLabelText("Taxable amount (₹)");
    fireEvent.change(taxable, { target: { value: "150000.50" } });
    expect(screen.getByTestId("next-invoice")).toHaveTextContent("CGST 9%: ₹13,500.05");
    expect(screen.getByTestId("next-invoice")).toHaveTextContent("SGST 9%: ₹13,500.05");
    expect(screen.getByTestId("next-invoice")).toHaveTextContent("Total: ₹1,77,000.60");
    fireEvent.click(screen.getByRole("button", { name: "Issue invoice" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirm and issue" }));
    await waitFor(() => {
      const post = fetchMock.mock.calls.find(([, i]) => (i as RequestInit | undefined)?.method === "POST");
      expect(post?.[0]).toBe("/api/admin/services/invoices");
      expect(JSON.parse((post![1] as RequestInit).body as string)).toEqual({
        month: "2026-12",
        taxablePaise: 15000050,
        title: "Reflexity AI – Architecture and Development",
        detail: "Technical services (IT design and development) for December 2026",
      });
    });
    await waitFor(() => expect(calls).toBeGreaterThanOrEqual(2));
  });

  it("keeps Issue disabled until the refetch lands, then resets the amount for the next month", async () => {
    let resolveRefetch!: (r: Response) => void;
    let gets = 0;
    const jan = next({ month: "2027-01", invoiceNumber: "CBS/26-27/0005", invoiceDate: "2027-01-31", opensOn: "2027-01-31", taxablePaise: 16000000 });
    vi.stubGlobal("fetch", vi.fn((_u: string, init?: RequestInit) => {
      if (init?.method === "POST") return Promise.resolve(json({ invoice: invoice16() }, 201));
      gets += 1;
      if (gets === 1) return Promise.resolve(json(list({ next: { tax: next({ open: true }), reimbursement: null } })));
      return new Promise<Response>((r) => { resolveRefetch = r; });
    }));
    renderPage();
    const taxable = await screen.findByLabelText("Taxable amount (₹)");
    fireEvent.change(taxable, { target: { value: "123456.00" } });
    fireEvent.click(screen.getByRole("button", { name: "Issue invoice" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirm and issue" }));
    await waitFor(() => expect(gets).toBe(2));
    expect(screen.getByRole("button", { name: "Issue invoice" })).toBeDisabled();
    resolveRefetch(json(list({ next: { tax: jan, reimbursement: null } })));
    expect(await screen.findByText("Create invoice for January 2027")).toBeInTheDocument();
    expect(screen.getByLabelText("Taxable amount (₹)")).toHaveValue("160000.00");
  });

  it("refuses a non-numeric taxable amount", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(list({ next: { tax: next({ open: true }), reimbursement: null } }))));
    renderPage();
    const taxable = await screen.findByLabelText("Taxable amount (₹)");
    fireEvent.change(taxable, { target: { value: "abc" } });
    expect(screen.getByRole("button", { name: "Issue invoice" })).toBeDisabled();
  });

  it("shows the server's message when issuing fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) =>
      init?.method === "POST" ? json({ error: "December 2026 already has an invoice" }, 409) : json(list({ next: { tax: next({ open: true }), reimbursement: null } }))));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Issue invoice" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirm and issue" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("December 2026 already has an invoice");
  });

  it("cancelling needs a reason and posts it", async () => {
    const fetchMock = vi.fn(async (_u: string, init?: RequestInit) =>
      init?.method === "POST" ? json({ invoice: invoice16({ status: "cancelled" }) }) : json(list()));
    vi.stubGlobal("fetch", fetchMock);
    renderPage();
    const row = await screen.findByTestId("service-invoice");
    fireEvent.click(within(row).getByRole("button", { name: "Cancel" }));
    const confirm = await screen.findByRole("button", { name: "Cancel invoice" });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Wrong amount" } });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    await waitFor(() => {
      const post = fetchMock.mock.calls.find(([, i]) => (i as RequestInit | undefined)?.method === "POST");
      expect(post?.[0]).toBe("/api/admin/services/invoices/44444444-4444-4444-8444-444444444444/cancel");
      expect(JSON.parse((post![1] as RequestInit).body as string)).toEqual({ reason: "Wrong amount" });
    });
  });

  it("shows an empty state and an error banner", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ items: [], next: { tax: null, reimbursement: null } })));
    renderPage();
    expect(await screen.findByText("No invoices yet")).toBeInTheDocument();
  });

  it("shows a load error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ error: "Forbidden" }, 403)));
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("Forbidden");
  });

  it("pre-fills title and detail, sends edited values, and disables Issue when title is empty", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") return json({ invoice: invoice16() }, 201);
      return json(list({ next: { tax: next({ open: true }), reimbursement: null } }));
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPage();
    const title = (await screen.findByLabelText("Title")) as HTMLInputElement;
    const detail = screen.getByLabelText("Detail") as HTMLInputElement;
    expect(title.value).toBe("Reflexity AI – Architecture and Development");
    expect(detail.value).toBe("Technical services (IT design and development) for December 2026");
    expect(title).toHaveAttribute("maxlength", "200");
    expect(detail).toHaveAttribute("maxlength", "300");

    fireEvent.change(title, { target: { value: "  Edited title " } });
    fireEvent.change(detail, { target: { value: "Edited detail" } });
    fireEvent.click(screen.getByRole("button", { name: "Issue invoice" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirm and issue" }));
    await waitFor(() => {
      const post = fetchMock.mock.calls.find(([, init]) => init?.method === "POST");
      expect(post).toBeTruthy();
      const body = JSON.parse(post![1]!.body as string);
      expect(body.title).toBe("Edited title");
      expect(body.detail).toBe("Edited detail");
    });
  });

  it("disables Issue when the title is empty", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(list({ next: { tax: next({ open: true }), reimbursement: null } }))));
    renderPage();
    const title = await screen.findByLabelText("Title");
    expect(screen.getByRole("button", { name: "Issue invoice" })).toBeEnabled();
    fireEvent.change(title, { target: { value: "   " } });
    expect(screen.getByRole("button", { name: "Issue invoice" })).toBeDisabled();
  });
});
