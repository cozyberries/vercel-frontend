# Service Invoice Series, Reimbursements and PDF Preview Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Number Cellstrat invoices `CBS/<fy>/NNNN` (tax) and `CBE/<fy>/NNNN` (reimbursement), re-issue the six invoices sent since GST registration under those numbers with a "Replaces …" line, add reimbursement invoices to `/admin/services` and the sales register, and preview every PDF in the page before and after issuing.

**Architecture:** One migration extends `service_invoices` with `kind`, text numbers and `replaces_*`, adds `service_invoice_items`, a reimbursement issue function and a shared number function, and rewrites the six production rows. TS types/rules/queries grow a `kind`; the PDF module gains a reimbursement layout, a "Replaces" line and a draft banner; the API gains a reimbursement issue route, a draft-preview route and `?download=1`; the page gains a reimbursement card and a pdf.js viewer; the register lists tax invoices as before (new numbers) and reimbursements on a new non-GST sheet.

**Tech Stack:** Next.js 15, Supabase Postgres (psql SQL tests), `@react-pdf/renderer` 4, `pdfjs-dist` 4.10.38 (new, admin page only), TanStack Query, vitest, `write-excel-file`.

**Spec:** `docs/superpowers/specs/2026-12-02-service-invoice-series-and-reimbursements-design.md` (approved 2026-12-02). Builds on `docs/superpowers/specs/2026-12-02-cellstrat-service-invoices-design.md` (shipped 644459d). Read both.

## Global Constraints

- Worktree `../vercel-frontend-worktrees/service-series` (outside the repo), branch `feature/service-invoice-series` from `develop` (644459d). Do not touch the main checkout; `develop` there has unrelated uncommitted pickup files.
- Never connect to the live database. SQL tests run on a local throwaway Postgres: `POSTGRES_URL_NON_POOLING=postgresql://postgres@localhost:5433/postgres`. The controller applies the migration to production at release.
- Series: tax `CBS`, reimbursement `CBE`. Number = `<series>/<fy>/<seq>`, seq zero-padded to at least 4 (`lpad(seq, greatest(4, length(seq)), '0')`, same as `CB/`), `fy` = `public.gst_financial_year()` of the **invoice date** (IST). Seq = 1 + highest seq used for that series and fy, cancelled included. Never reuse a number.
- Re-issued rows (exact): 14→`CBS/26-27/0001` (2026-09-30), 15→`CBS/26-27/0002` (2026-10-31), 16→`CBS/26-27/0003` (2026-11-30), each ₹1,77,000.00; R9→`CBE/26-27/0001` (2026-09-30, ₹2,163.00), R10→`CBE/26-27/0002` (2026-10-31, ₹5,245.00), R11→`CBE/26-27/0003` (2026-11-30, ₹2,201.00). `replaces_number` = `14`/`15`/`16`/`R9`/`R10`/`R11`, `replaces_date` = the same invoice date.
- Reimbursement items (section | description | paise), in order: R9: `Reflexity AI – In-person Meetup (23.09.2026)` | `Fuel + Parking charges` | 100000; same | `Snacks & Refreshments (₹770 + ₹393)` | 116300. R10: `Reflexity AI – In-person Meetup (26.10.2026)` | `Fuel + Parking charges` | 100000; `VTPL Client Visit (28.10.2026)` | `Lunch` | 199500; same | `Fuel + Toll (₹2,000 + ₹250)` | 225000. R11: `Reflexity AI – In-person Meetup (18.11.2026)` | `Chai + Snacks` | 120100; same | `Fuel + Parking charges` | 100000. (En dash `–` in "Reflexity AI – …".)
- Reimbursement row values: `title` `Reimbursement of expenses`, `detail` `Expenses at actual cost for <Month YYYY>`, `sac` null, `rate_percent` 0, cgst = sgst = igst = 0, `taxable_paise = total_paise = Σ items`.
- Replaces line copy: `Replaces invoice No. <old> dated <DD.MM.YYYY>`. Draft banner copy: `DRAFT – not issued`.
- Reimbursement PDF copy (verbatim): heading `REIMBURSEMENT INVOICE`; sub-heading `Reimbursement of expenses at actuals · No GST charged`; boxes `FROM`, `INVOICE DETAILS`, `TO`, `KIND ATTENTION`; details `Invoice No.:`, `Invoice Date:`, `Period:`; table `#`, `Description`, `Amount (₹)`; `Total Amount`; `Amount in words:`; `PAYMENT DETAILS`; `Declaration` text `The amounts above are reimbursements of expenses incurred on behalf of the recipient, claimed at actual cost.` FROM/TO show GSTIN but no State line. Items numbered across sections.
- Filenames: tax `<Month YYYY> Invoice-Cellstrat.pdf`, reimbursement `<Month YYYY> Reimbursement Invoice-Cellstrat.pdf`.
- Reimbursements never add to any GST figure (B2B, HSN, `combinedNet`, Documents issued).
- One issued invoice per `(kind, service_month)`; both kinds dated the last day of the service month; same open window (last day … 00:00 IST on the 11th of next month) and cancel cut-off.
- All routes `requireAdmin()` first; `Cache-Control: private, no-store`; PDFs `X-Robots-Tag: noindex`.
- `pdfjs-dist@4.10.38`, imported only from `/admin/services` client code (dynamic import); worker bundled via `new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url)`, no CDN.
- Commit per task on the branch; no push or merge (controller does release).

## Review Focus

1. **Reimbursement with items that don't add up** (client sends a total, or rounding of "1,163.50") → the server computes the total from items; there is no client total. Pinned in Task 1 (SQL sums items) and Task 4 (route ignores any `total` field).
2. **Preview then edit then Issue** → the issued invoice must reflect the edited fields; the shown preview is cleared on edit. Pinned in Task 5.
3. **Next number across a financial year** (March 2027 → `…/26-27/…`, April 2027 → `…/27-28/0001`) in both SQL and the preview/next computation. Pinned in Task 1 and Task 2.
4. **Sep/Oct register after renumbering** → amounts identical to before, number changes only, "Replaces" column shows 14/15. Pinned in Task 6.
5. **Android download** → `?download=1` returns `attachment`; without it `inline`. Pinned in Task 4.

---

### Task 1: Migration, data rewrite and SQL tests

**Files:**
- Create: `supabase/migrations/20261202140000_service_invoice_series.sql`
- Modify: `scripts/sql/test-service-invoices.sql`, `scripts/db-test-service-invoices.mjs` (expected count)
- Add (force): spec + this plan under `docs/superpowers/`

**Interfaces:**
- Produces table changes: `service_invoices.kind text` (`tax`|`reimbursement`, default `tax`), `invoice_number text` (check `^(CBS|CBE)/[0-9]{2}-[0-9]{2}/[0-9]{4,}$`; `CBS/` iff `tax`), `replaces_number text`, `replaces_date date` (both or neither), per-kind value checks (see Global Constraints), unique issued index on `(kind, service_month)`.
- Produces `public.service_invoice_items(id uuid pk, invoice_id uuid not null references service_invoices(id) on delete restrict, position int not null check (position >= 1), section text not null 1–200, description text not null 1–200, amount_paise bigint not null check (amount_paise > 0), unique (invoice_id, position))` — admin tier (RLS forced, no grants, no policies).
- Produces `public.service_next_number(p_series text, p_invoice_date date) returns text` (SECURITY DEFINER, `search_path = ''`, service_role only).
- `public.service_invoice_issue(...)` same signature, now `kind='tax'` and `service_next_number('CBS', invoice_date)`.
- Produces `public.service_reimbursement_issue(p_month text, p_items jsonb, p_buyer jsonb, p_actor uuid, p_today date default null) returns public.service_invoices`; `p_items` = array of `{section, description, amount_paise}` (1–50), inserted with positions 1..n. Errors: `BAD_MONTH`, `BAD_INPUT` (items empty/too many/bad field), `BAD_BUYER_STATE`, `NOT_YET`, `CLOSED_MONTH`, `ALREADY_INVOICED` — same order and window as the tax function.
- `service_invoice_cancel` unchanged (both kinds).

- [ ] **Step 1: Local Postgres** — the controller provides it at `localhost:5433` (TCP only).
- [ ] **Step 2: Extend `scripts/sql/test-service-invoices.sql`**: `\ir` both migrations in order (first loaded once, then the new one twice to prove idempotency). New assertions (each case in its own rolled-back sub-block, as the existing file does):
  - six rows: numbers, kinds, dates, totals and `replaces_*` exactly as Global Constraints; tax rows keep cgst = sgst = 1350000.
  - items: R10 (`CBE/26-27/0002`) has 3 items in order with the sections/descriptions/amounts above; each reimbursement's `total_paise` = Σ items.
  - next numbers: tax 2026-12 with `p_today` 2026-12-31 → `CBS/26-27/0004`; reimbursement 2026-12 → `CBE/26-27/0004`.
  - FY: tax for 2027-03 with `p_today` 2027-03-31 → `CBS/26-27/0004` (when Dec not issued in that case); 2027-04 with `p_today` 2027-04-30 → `CBS/27-28/0001`.
  - cancel `CBE/…/0004` then re-issue the same month → `CBE/26-27/0005`.
  - reimbursement errors: empty items → `BAD_INPUT`; amount 0 → `BAD_INPUT`; second issue same month → `ALREADY_INVOICED`; `NOT_YET` / `CLOSED_MONTH` boundaries as for tax.
  - checks: inserting a `tax` row with a `CBE/` number fails; a reimbursement with cgst > 0 fails.
  - privileges: `service_invoice_items` not selectable by anon/authenticated; `service_reimbursement_issue(text,jsonb,jsonb,uuid,date)` and `service_next_number(text,date)` not executable by anon/authenticated, executable by service_role.
  Update the expected count in `scripts/db-test-service-invoices.mjs`.
- [ ] **Step 3: Run** `POSTGRES_URL_NON_POOLING=… npm run db:test-service-invoices` → FAIL (migration missing).
- [ ] **Step 4: Write the migration.** Idempotent: guard the type change and data rewrite so a second load is a no-op (e.g. `alter column … type text using invoice_number::text` only when the column is integer; renumber `where invoice_number in ('14','15','16')`; insert reimbursements `on conflict (invoice_number) do nothing`, items `on conflict (invoice_id, position) do nothing`). Drop/replace the old `invoice_number >= 14` check and the old one-issued-month index. Header comment names both specs, the tier, and that 20261202120000 must not be re-run on production after this one.
- [ ] **Step 5: Run** → all PASS.
- [ ] **Step 6: Commit** `feat(services): CBS/CBE number series, reimbursement invoices table, re-issue 14-16 and R9-R11`.

---

### Task 2: Types, rules and queries

**Files:**
- Modify: `lib/service-invoices/types.ts`, `rules.ts`, `queries.ts`, `rpc-errors.ts`, `__fixtures__.ts` (+ their tests)

**Interfaces:**
- Consumes: Task 1 schema.
- Produces:
  - `type ServiceInvoiceKind = "tax" | "reimbursement"`; `interface ServiceInvoiceItem { position: number; section: string; description: string; amountPaise: number }`.
  - `ServiceInvoice` gains `kind: ServiceInvoiceKind`, `invoiceNumber: string` (was number), `replaces: { number: string; date: string } | null`, `items: ServiceInvoiceItem[]` (empty for tax); `sac: string | null`.
  - `NextInvoiceable` gains `kind`; `invoiceNumber: string`; for reimbursement `title/detail/taxablePaise` are the reimbursement defaults (taxable 0).
  - `ServiceInvoiceListResponse = { items: (ServiceInvoice & { canCancel: boolean })[]; next: { tax: NextInvoiceable | null; reimbursement: NextInvoiceable | null } }`.
  - `financialYear(isoDate: string): string` ("2027-03-31" → "26-27", "2027-04-01" → "27-28").
  - `nextNumber(series: "CBS" | "CBE", invoiceDate: string, existing: string[]): string`.
  - `nextInvoiceable(kind, today, issued: { kind; serviceMonth; invoiceNumber: string; status }[])`.
  - `reimbursementDetail(month): string` → `Expenses at actual cost for November 2026`; `REIMBURSEMENT_TITLE = "Reimbursement of expenses"` (in config).
  - `serviceInvoiceFilename(kind, month)`.
  - `parseItems(raw: unknown): { ok: true; items: { section: string; description: string; amountPaise: number }[] } | { ok: false; error: string }` (1–50 items, trimmed non-empty section/description ≤200, integer `amountPaise` > 0).
  - `itemsTotal(items): number`.
  - `formatReplaces(r: { number: string; date: string }): string` → `Replaces invoice No. 14 dated 30.09.2026`.
  - `fetchServiceInvoices`/`fetchServiceInvoice`/`fetchMonthServiceInvoices` return items (embed `service_invoice_items(position, section, description, amount_paise)` ordered by position; sort invoices by `invoice_date` desc then number desc for the list, asc for the month).
  - `serviceRpcError` unchanged codes; add nothing new unless Task 1 adds one.

- [ ] **Step 1: Failing tests** (rules.test.ts / queries.test.ts):
```ts
expect(financialYear("2027-03-31")).toBe("26-27");
expect(financialYear("2027-04-01")).toBe("27-28");
const seeded = ["CBS/26-27/0001","CBS/26-27/0002","CBS/26-27/0003"];
expect(nextNumber("CBS", "2026-12-31", seeded)).toBe("CBS/26-27/0004");
expect(nextNumber("CBS", "2027-04-30", seeded)).toBe("CBS/27-28/0001");
expect(nextNumber("CBE", "2026-12-31", ["CBE/26-27/0003", "CBE/26-27/0004"])).toBe("CBE/26-27/0005"); // cancelled 0004 still counts
expect(nextInvoiceable("tax", "2026-12-02", seededRows)).toMatchObject({ kind: "tax", month: "2026-12", invoiceNumber: "CBS/26-27/0004", open: false, opensOn: "2026-12-31" });
expect(nextInvoiceable("reimbursement", "2026-12-31", seededRows)).toMatchObject({ month: "2026-12", invoiceNumber: "CBE/26-27/0004", open: true, title: "Reimbursement of expenses", detail: "Expenses at actual cost for December 2026" });
expect(serviceInvoiceFilename("reimbursement", "2026-11")).toBe("November 2026 Reimbursement Invoice-Cellstrat.pdf");
expect(formatReplaces({ number: "R9", date: "2026-09-30" })).toBe("Replaces invoice No. R9 dated 30.09.2026");
expect(parseItems([])).toMatchObject({ ok: false });
expect(parseItems([{ section: "A", description: "B", amountPaise: 100.5 }])).toMatchObject({ ok: false });
expect(itemsTotal([{amountPaise:100000},{amountPaise:116300}] as any)).toBe(216300);
// toServiceInvoice maps kind, string number, replaces, items (ordered), sac null
```
  Update `__fixtures__.ts` to the renumbered tax invoice (`CBS/26-27/0003`, replaces 16) and add a reimbursement fixture (R10 as `CBE/26-27/0002` with its 3 items).
- [ ] **Step 2: Run** `npx vitest run lib/service-invoices` → FAIL.
- [ ] **Step 3: Implement.** `nextNumber` must match `service_next_number` exactly. Keep `rules.ts` client-safe.
- [ ] **Step 4: Run** → PASS; `npx tsc --noEmit -p .` will show errors in consumers (Tasks 3–6) — list them in the report, do not fix other tasks' files beyond the minimum to keep the suite compiling (`String(...)` style adaptations are allowed where a consumer only formats the number).
- [ ] **Step 5: Commit** `feat(services): kind, CBS/CBE numbers, items and replaces in service invoice rules`.

---

### Task 3: PDFs (replaces line, reimbursement layout, draft banner)

**Files:**
- Modify: `lib/service-invoices/view.ts`, `lib/service-invoices/pdf.tsx` (+ tests)
- Create (if `pdf.tsx` would exceed ~250 lines): `lib/service-invoices/pdf-reimbursement.tsx`

**Interfaces:**
- Consumes: Task 2 types, `formatReplaces`.
- Produces: `buildServiceInvoiceView(inv, gstin, opts?: { draft?: boolean })` returning a discriminated view (`kind: "tax" | "reimbursement"`), tax view gains `replaces: string | null` and `draft: boolean`; reimbursement view: `{ kind, draft, cancelled, invoiceNo, invoiceDate, period, replaces, from: { name, lines, gstin, contact }, to: { legalName, lines, gstin, attention }, sections: { heading: string; items: { no: number; description: string; amount: string }[] }[], total, amountInWords, payment }`. `renderServiceInvoicePdf(view)` renders either kind.

- [ ] **Step 1: Failing tests** (view.test.ts): tax `CBS/26-27/0003` fixture → `invoiceNo "CBS/26-27/0003"`, `replaces "Replaces invoice No. 16 dated 30.11.2026"`, `draft false`; R10 fixture → `invoiceNo "CBE/26-27/0002"`, `period "01.10.2026 to 31.10.2026"`, `sections` = two headings with items numbered 1, 2, 3 and amounts `1,000.00`, `1,995.00`, `2,250.00`, `total "₹5,245.00"`, `amountInWords` = `amountInWords(524500)`, `replaces "Replaces invoice No. R10 dated 31.10.2026"`; `opts.draft` → `draft true`. pdf.test.ts: both kinds render `%PDF-`, draft and cancelled variants render.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** Replaces line printed under the invoice details lines, same size. Draft: a banner `DRAFT – not issued` above the heading (styled like the cancelled banner, amber). Reimbursement layout per Global Constraints copy.
- [ ] **Step 4: Run** → PASS. Render the six re-issued invoices plus a draft to `<scratchpad>/series-*.pdf`, convert with `sips -s format png`, compare with `~/Personal/Cellstrat/Payslips/{September,October,November} 2026 {Invoice,Reimbursement Invoice}-Cellstrat.pdf`; note differences.
- [ ] **Step 5: Commit** `feat(services): reimbursement PDF, replaces line and draft banner`.

---

### Task 4: API (list, reimbursement issue, preview, download)

**Files:**
- Modify: `app/api/admin/services/invoices/route.ts`, `app/api/admin/services/invoices/[id]/pdf/route.ts` (+ tests)
- Create: `app/api/admin/services/reimbursements/route.ts`, `app/api/admin/services/preview/route.ts` (+ tests)

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces:
  - `GET /api/admin/services/invoices` → `ServiceInvoiceListResponse` (both kinds, `next.tax`, `next.reimbursement`).
  - `POST /api/admin/services/reimbursements` body `{ month, items: [{ section, description, amountPaise }] }` → `rpc("service_reimbursement_issue", { p_month, p_items: [{ section, description, amount_paise }], p_buyer: serviceBuyerJson(), p_actor })` → 201 `{ invoice }`. Any client `total` is ignored.
  - `POST /api/admin/services/preview` body `{ kind: "tax", month, taxablePaise, title, detail } | { kind: "reimbursement", month, items }` → validates like the issue routes; loads all invoices, builds an unsaved `ServiceInvoice` (id `"draft"`, number from `nextInvoiceable(kind, today, …)` for that month, dates from `serviceMonthDates`, amounts from `serviceTax` / `itemsTotal`, buyer from `SERVICE_CLIENT`, `replaces: null`) and returns `renderServiceInvoicePdf(buildServiceInvoiceView(inv, gstin, { draft: true }))` inline. Refuses (409) a month that already has an issued invoice of that kind; does not require the month to be open (preview allowed before the last day).
  - PDF route: `?download=1` → `Content-Disposition: attachment; filename="…"`, else `inline`; filename by kind.

- [ ] **Step 1: Failing tests**: list returns both `next` entries (fake time 2026-12-02 → `next.tax.invoiceNumber "CBS/26-27/0004"`, `next.reimbursement.month "2026-12"`); reimbursement POST maps items to snake_case and ignores `total`; bad items → 400 with `parseItems` message; rpc `ALREADY_INVOICED` → 409; preview tax → 200 `application/pdf`, `no-store`, `noindex`, `rpc` never called and nothing inserted; preview for an issued month → 409; preview bad body → 400; signed-out → 401, customer → 403 on every new route; PDF `?download=1` → header starts `attachment;`, default starts `inline;`, reimbursement filename.
- [ ] **Step 2: Run** `npx vitest run app/api/admin/services` → FAIL.
- [ ] **Step 3: Implement** following the existing routes' patterns.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(services): reimbursement issue, draft preview and download routes`.

---

### Task 5: Admin page (reimbursement card, pdf.js preview)

**Files:**
- Modify: `app/admin/services/services-client.tsx` (+ test), `package.json` / lockfile (`pdfjs-dist@4.10.38`)
- Create: `components/admin/services/PdfPreview.tsx` (+ test), `components/admin/services/ReimbursementCard.tsx` (+ test); move the tax card to `components/admin/services/TaxInvoiceCard.tsx` if `services-client.tsx` would pass ~250 lines.

**Interfaces:**
- Consumes: Task 4 endpoints; Task 2 `parseItems`, `itemsTotal`, `formatDotDate`, `longMonth`.
- Produces: `PdfPreview({ source: { url: string } | { blob: Blob }, onClose, downloadHref?: string })` — loads `pdfjs-dist` by dynamic import, renders every page to a canvas at the container width, shows a loading state and an error message on failure; Download link shown when `downloadHref` is set.

- [ ] **Step 1: Failing tests** (jsdom; mock the dynamic `pdfjs-dist` import):
  - Tax card: "Preview" POSTs `/api/admin/services/preview` with `{ kind: "tax", month, taxablePaise, title, detail }` and opens `PdfPreview` with the returned blob; editing the amount afterwards closes/clears the preview; Issue still works as before.
  - Reimbursement card for 2026-12: starts with one empty section and one item; "Add event" and "Add item" add rows; amounts in rupees (`1163.00` → 116300 paise), total shows `₹2,163.00` for R9-like input; Issue disabled until `parseItems` passes; confirm → POST `/api/admin/services/reimbursements` with `{ month, items }`; Preview POSTs `{ kind: "reimbursement", month, items }`; not open → Issue disabled with "Can be invoiced from 31.12.2026", Preview enabled.
  - List shows both kinds with a kind label ("Tax" / "Reimbursement") and the `CBS/…`/`CBE/…` numbers; tapping PDF opens `PdfPreview` with `url` `/api/admin/services/invoices/<id>/pdf` and `downloadHref` `…/pdf?download=1`.
  - `PdfPreview` shows an error text when the loader rejects.
- [ ] **Step 2: Run** `npx vitest run app/admin/services components/admin/services` → FAIL.
- [ ] **Step 3: Install** `npm install pdfjs-dist@4.10.38` (exact), then implement. Worker: `GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString()` inside the dynamic loader.
- [ ] **Step 4: Run** → PASS; full `npm run test:unit`; `npm run lint` (no new errors in touched files).
- [ ] **Step 5: Commit** `feat(services): reimbursement card and in-page PDF preview`.

---

### Task 6: Sales register

**Files:**
- Modify: `lib/gst/register-types.ts`, `lib/gst/sales-register.ts`, `lib/gst/service-register.ts`, `lib/gst/register-orders.ts`, `lib/gst/register-xlsx.ts`, `app/admin/sales-register/sales-register-client.tsx` (+ tests)

**Interfaces:**
- Consumes: Task 2 `ServiceInvoice` (kind, string number, replaces).
- Produces: `B2bInvoice.replaces: string | null` (old number, service rows only; `null` for shops); `SalesRegister.reimbursements: ReimbursementRow[]` with `ReimbursementRow { docId; invoiceNumber; invoiceDate; buyerName; buyerGstin; totalPaise; status: "valid" | "cancelled"; replaces: string | null }`; `RegisterTotals.reimbursementsIssued`, `reimbursementsCancelled`, `reimbursementsPaise` (valid only). `buildSalesRegister` input `services` now contains both kinds and splits them; reimbursements never touch B2B/HSN/documents/combinedNet. New sheet name `Reimbursements (no GST)` appended to `SHEET_NAMES`.

- [ ] **Step 1: Failing tests:** November with `CBS/26-27/0003` (replaces 16) and `CBE/26-27/0003` (replaces R11, ₹2,201): B2B row number `CBS/26-27/0003` with `replaces "16"`; `documents` has `{ from: "CBS/26-27/0003", to: "CBS/26-27/0003", total: 1, cancelled: 0 }` and no `CBE` run; `totals.services.valuePaise 17700000`, `combinedNet` unchanged by the reimbursement; `reimbursements` has one row `CBE/26-27/0003`, total 220100, replaces `R11`; totals `reimbursementsPaise 220100`. xlsx: B2B sheet gains a `Replaces` column; new sheet `Reimbursements (no GST)` with columns `Invoice no.`, `Invoice date`, `GSTIN of recipient`, `Receiver name`, `Amount`, `Status`, `Replaces`; Summary block `Reimbursements (no GST — not in GST totals)` with count and amount. A month without services is unchanged except for the empty new sheet ("None" row as other empty sheets). Client: a "Reimbursements (no GST)" table under B2B when present.
- [ ] **Step 2: Run** `npx vitest run lib/gst app/admin/sales-register` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS; full `npm run test:unit`.
- [ ] **Step 5: Commit** `feat(gst): CBS numbers with replaces, reimbursements sheet outside GST totals`.

---

### Task 7: Docs and skill

**Files:**
- Modify: `CLAUDE.md`; `~/.claude/skills/cellstrat-invoice/SKILL.md` (outside repo, not committed)

- [ ] **Step 1: CLAUDE.md** Service invoices section: series `CBS/`/`CBE/` per FY, kinds, `service_invoice_items`, `service_reimbursement_issue`, `service_next_number`, re-issue of 14–16/R9–R11 with `replaces_*` (migration 20261202140000; 20261202120000 must not be re-run), preview route and `?download=1`, pdf.js on `/admin/services` only, register Reimbursements sheet outside GST totals; route list adds `/api/admin/services/reimbursements` and `/api/admin/services/preview`.
- [ ] **Step 2: Skill:** both kinds are issued at `/admin/services`; the script only for documents before the app (plain-number and R-series).
- [ ] **Step 3: Verify** `npm run test:unit`, `npm run lint` (touched files), SQL tests on local Postgres.
- [ ] **Step 4: Commit** `docs(services): CBS/CBE series, reimbursements and preview`.

Release (controller, after the final review): rolled-back `db:test-service-invoices` against production → apply `20261202140000` → `db:lint`, `db:probe` → fast-forward `develop` and `main`, push → watch the Vercel deploy → check the six PDFs.
