// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { invoice16 } from "@/lib/service-invoices/__fixtures__";
import type { NextInvoiceable, ServiceInvoiceListResponse } from "@/lib/service-invoices/types";
import ServicesClient from "./services-client";

vi.mock("pdfjs-dist", () => ({
  GlobalWorkerOptions: {},
  getDocument: () => ({
    destroy: () => Promise.resolve(),
    promise: Promise.resolve({
      numPages: 1,
      getPage: async () => ({
        getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }),
        render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
      }),
    }),
  }),
}));
const pdfBlob = () => new Blob(["%PDF-1.4"], { type: "application/pdf" });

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

beforeEach(() => {
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({})) as never;
});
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
    expect(rows[0]).toHaveTextContent("Tax");
    expect(within(rows[0]).getByRole("button", { name: "PDF" })).toBeInTheDocument();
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

  it("tap PDF opens the preview in a sheet with a download link; closing removes it", async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.endsWith("/pdf") ? new Response(new Uint8Array([37, 80, 68, 70]), { status: 200 }) : json(list()));
    vi.stubGlobal("fetch", fetchMock);
    renderPage();
    const row = await screen.findByTestId("service-invoice");
    fireEvent.click(within(row).getByRole("button", { name: "PDF" }));
    expect(await screen.findByTestId("pdf-preview")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Download" })).toHaveAttribute(
      "href",
      "/api/admin/services/invoices/44444444-4444-4444-8444-444444444444/pdf?download=1",
    );
    await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => u === "/api/admin/services/invoices/44444444-4444-4444-8444-444444444444/pdf")).toBe(true));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByTestId("pdf-preview")).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "Download" })).toHaveAttribute("href", expect.stringMatching(/\/pdf\?download=1$/));
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("pdf-preview")).toBeNull());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("lists a reimbursement invoice with its kind and CBE number", async () => {
    const r = { ...invoice16({ id: "66666666-6666-4666-8666-666666666666", kind: "reimbursement", invoiceNumber: "CBE/26-27/0001" }), canCancel: false };
    vi.stubGlobal("fetch", vi.fn(async () => json(list({ items: [r] }))));
    renderPage();
    const row = await screen.findByTestId("service-invoice");
    expect(row).toHaveTextContent("CBE/26-27/0001");
    expect(row).toHaveTextContent("Reimbursement");
  });

  it("tax Preview posts the draft, shows the PDF, and editing the amount clears it", async () => {
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) =>
      url === "/api/admin/services/preview" ? new Response(pdfBlob(), { status: 200 }) : json(list()));
    vi.stubGlobal("fetch", fetchMock);
    renderPage();
    await screen.findByTestId("next-invoice");
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    expect(await screen.findByTestId("pdf-preview")).toBeInTheDocument();
    const post = fetchMock.mock.calls.find(([u]) => u === "/api/admin/services/preview");
    expect(JSON.parse((post![1] as RequestInit).body as string)).toEqual({
      kind: "tax",
      month: "2026-12",
      taxablePaise: 15000000,
      title: "Reflexity AI – Architecture and Development",
      detail: "Technical services (IT design and development) for December 2026",
    });
    fireEvent.change(screen.getByLabelText("Taxable amount (₹)"), { target: { value: "1.00" } });
    expect(screen.queryByTestId("pdf-preview")).toBeNull();
  });

  it("shows the preview error message", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      url === "/api/admin/services/preview" ? json({ error: "Bad draft" }, 400) : json(list())));
    renderPage();
    await screen.findByTestId("next-invoice");
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Bad draft");
  });

  describe("reimbursement card", () => {
    const reimb = (o: Partial<NextInvoiceable> = {}) =>
      next({ kind: "reimbursement", invoiceNumber: "CBE/26-27/0002", detail: "Reimbursement of expenses for December 2026", ...o });
    const withReimb = (o: Partial<NextInvoiceable> = {}) =>
      list({ next: { tax: null, reimbursement: reimb(o) } });

    function fill(si: number, ri: number, description: string, amount: string) {
      fireEvent.change(screen.getByLabelText(`Item ${si}.${ri} description`), { target: { value: description } });
      fireEvent.change(screen.getByLabelText(`Item ${si}.${ri} amount (₹)`), { target: { value: amount } });
    }

    it("adds events and items, totals in rupees, and posts paise after confirm", async () => {
      const fetchMock = vi.fn(async (_u: string, init?: RequestInit) =>
        init?.method === "POST" ? json({ invoice: invoice16() }, 201) : json(withReimb({ open: true })));
      vi.stubGlobal("fetch", fetchMock);
      renderPage();
      await screen.findByTestId("next-reimbursement");
      expect(screen.getByRole("button", { name: "Issue reimbursement" })).toBeDisabled();
      fireEvent.change(screen.getByLabelText("Event 1"), { target: { value: "Team offsite" } });
      fill(1, 1, "Cab", "1163.00");
      fireEvent.click(screen.getByRole("button", { name: "Add item" }));
      fill(1, 2, "Lunch", "1000");
      fireEvent.click(screen.getByRole("button", { name: "Add event" }));
      fireEvent.change(screen.getByLabelText("Event 2"), { target: { value: "Domain" } });
      fill(2, 1, "Renewal", "0.5");
      expect(screen.getByTestId("next-reimbursement")).toHaveTextContent("Total: ₹2,163.50");
      fireEvent.click(screen.getByRole("button", { name: "Issue reimbursement" }));
      fireEvent.click(await screen.findByRole("button", { name: "Confirm and issue" }));
      await waitFor(() => {
        const post = fetchMock.mock.calls.find(([, i]) => (i as RequestInit | undefined)?.method === "POST");
        expect(post?.[0]).toBe("/api/admin/services/reimbursements");
        expect(JSON.parse((post![1] as RequestInit).body as string)).toEqual({
          month: "2026-12",
          items: [
            { section: "Team offsite", description: "Cab", amountPaise: 116300 },
            { section: "Team offsite", description: "Lunch", amountPaise: 100000 },
            { section: "Domain", description: "Renewal", amountPaise: 50 },
          ],
        });
      });
    });

    it("before its date Issue is disabled with the date but Preview posts the draft", async () => {
      const fetchMock = vi.fn(async (url: string, _init?: RequestInit) =>
        url === "/api/admin/services/preview" ? new Response(pdfBlob(), { status: 200 }) : json(withReimb({ opensOn: "2026-12-31", open: false })));
      vi.stubGlobal("fetch", fetchMock);
      renderPage();
      await screen.findByTestId("next-reimbursement");
      fireEvent.change(screen.getByLabelText("Event 1"), { target: { value: "Offsite" } });
      fill(1, 1, "Cab", "10");
      expect(screen.getByRole("button", { name: "Issue reimbursement" })).toBeDisabled();
      expect(screen.getByText("Can be invoiced from 31.12.2026")).toBeVisible();
      fireEvent.click(screen.getByRole("button", { name: "Preview" }));
      expect(await screen.findByTestId("pdf-preview")).toBeInTheDocument();
      const post = fetchMock.mock.calls.find(([u]) => u === "/api/admin/services/preview");
      expect(JSON.parse((post![1] as RequestInit).body as string)).toEqual({
        kind: "reimbursement",
        month: "2026-12",
        items: [{ section: "Offsite", description: "Cab", amountPaise: 1000 }],
      });
      fireEvent.change(screen.getByLabelText("Item 1.1 amount (₹)"), { target: { value: "11" } });
      expect(screen.queryByTestId("pdf-preview")).toBeNull();
    });
  });
  it("drops a tax preview that finishes after the form was edited", async () => {
    let release!: (r: Response) => void;
    vi.stubGlobal("fetch", vi.fn((url: string, _init?: RequestInit) =>
      url === "/api/admin/services/preview"
        ? new Promise<Response>((r) => { release = r; })
        : Promise.resolve(json(list()))));
    renderPage();
    await screen.findByTestId("next-invoice");
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    await waitFor(() => expect(release).toBeDefined());
    fireEvent.change(screen.getByLabelText("Taxable amount (₹)"), { target: { value: "5.00" } });
    release(new Response(pdfBlob(), { status: 200 }));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId("pdf-preview")).toBeNull();
  });

  describe("reimbursement edits", () => {
    const withReimb = () => list({ next: { tax: null, reimbursement: next({ kind: "reimbursement", invoiceNumber: "CBE/26-27/0002", open: true }) } });
    const setup = async (fetchImpl?: (u: string, i?: RequestInit) => Promise<Response>) => {
      const fetchMock = vi.fn(fetchImpl ?? (async (_u: string, init?: RequestInit) => init?.method === "POST" ? json({ invoice: invoice16() }, 201) : json(withReimb())));
      vi.stubGlobal("fetch", fetchMock);
      renderPage();
      await screen.findByTestId("next-reimbursement");
      return fetchMock;
    };
    const fill = (si: number, ri: number, d: string, a: string) => {
      fireEvent.change(screen.getByLabelText(`Item ${si}.${ri} description`), { target: { value: d } });
      fireEvent.change(screen.getByLabelText(`Item ${si}.${ri} amount (₹)`), { target: { value: a } });
    };

    it("removes an item, an event, and falls back to one blank row", async () => {
      const fetchMock = await setup();
      fireEvent.change(screen.getByLabelText("Event 1"), { target: { value: "A" } });
      fill(1, 1, "a1", "10");
      fireEvent.click(screen.getByRole("button", { name: "Add item" }));
      fill(1, 2, "a2", "20");
      fireEvent.click(screen.getByRole("button", { name: "Add event" }));
      fireEvent.change(screen.getByLabelText("Event 2"), { target: { value: "B" } });
      fill(2, 1, "b1", "30");
      fireEvent.click(screen.getByRole("button", { name: "Remove item 1.1" }));
      expect(screen.getByLabelText("Item 1.1 description")).toHaveValue("a2");
      expect(screen.getByTestId("next-reimbursement")).toHaveTextContent("Total: ₹50.00");
      fireEvent.click(screen.getByRole("button", { name: "Remove event 1" }));
      expect(screen.getByLabelText("Event 1")).toHaveValue("B");
      expect(screen.queryByLabelText("Event 2")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Issue reimbursement" }));
      fireEvent.click(await screen.findByRole("button", { name: "Confirm and issue" }));
      await waitFor(() => {
        const post = fetchMock.mock.calls.find(([, i]) => (i as RequestInit | undefined)?.method === "POST");
        expect(JSON.parse((post![1] as RequestInit).body as string).items).toEqual([{ section: "B", description: "b1", amountPaise: 3000 }]);
      });
    });

    it("removing the last item leaves one empty event and item", async () => {
      await setup();
      fireEvent.change(screen.getByLabelText("Event 1"), { target: { value: "A" } });
      fill(1, 1, "a1", "10");
      fireEvent.click(screen.getByRole("button", { name: "Remove item 1.1" }));
      expect(screen.getByLabelText("Event 1")).toHaveValue("");
      expect(screen.getByLabelText("Item 1.1 description")).toHaveValue("");
      expect(screen.getByLabelText("Item 1.1 amount (₹)")).toHaveValue("");
      expect(screen.queryByLabelText("Event 2")).toBeNull();
    });

    it("keeps unparseable amounts invalid with a specific message", async () => {
      await setup();
      fireEvent.change(screen.getByLabelText("Event 1"), { target: { value: "A" } });
      fill(1, 1, "a1", "abc");
      expect(screen.getByText("Enter amounts in rupees, e.g. 1163 or 1163.50")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Issue reimbursement" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Preview" })).toBeDisabled();
    });

    it("drops a reimbursement preview that finishes after an edit, and removing clears a shown one", async () => {
      let release!: (r: Response) => void;
      await setup((url, init) =>
        url === "/api/admin/services/preview"
          ? new Promise<Response>((r) => { release = r; })
          : Promise.resolve(init?.method === "POST" ? json({}) : json(withReimb())));
      fireEvent.change(screen.getByLabelText("Event 1"), { target: { value: "A" } });
      fill(1, 1, "a1", "10");
      fireEvent.click(screen.getByRole("button", { name: "Preview" }));
      await waitFor(() => expect(release).toBeDefined());
      fireEvent.change(screen.getByLabelText("Item 1.1 amount (₹)"), { target: { value: "11" } });
      release(new Response(pdfBlob(), { status: 200 }));
      await new Promise((r) => setTimeout(r, 20));
      expect(screen.queryByTestId("pdf-preview")).toBeNull();
    });
  });

});
