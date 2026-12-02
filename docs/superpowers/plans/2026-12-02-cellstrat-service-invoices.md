# Cellstrat Service Invoices Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Issue the monthly Cellstrat GST tax invoice from `/admin/services` (PDF identical in content to invoices 14–16) and include every Cellstrat invoice from September 2026 in the monthly sales register.

**Architecture:** A new admin/internal-tier table `service_invoices`, written only through two `SECURITY DEFINER` functions, seeded with invoices 14–16. A pure, client-safe rules module (`lib/service-invoices/rules.ts`) prices and dates invoices for both the page preview and the server. Admin API routes (`requireAdmin()` → service-role client) list, issue, cancel and render the PDF (`@react-pdf/renderer`, embedded Noto Sans for ₹). The sales register reads the month's service invoices and treats them as B2B rows with their own summary block and document series.

**Tech Stack:** Next.js 15 App Router, Supabase Postgres (psql SQL tests), `@react-pdf/renderer` 4, `qrcode`, TanStack Query, vitest, `write-excel-file`.

**Spec:** `docs/superpowers/specs/2026-12-02-cellstrat-service-invoices-design.md` (approved 2026-12-02). Read it with this plan.

## Global Constraints

- Work in a git worktree outside the repo: `../vercel-frontend-worktrees/cellstrat-service-invoices`, branch `feature/cellstrat-service-invoices` from `develop`. Never nest a worktree inside the repo (vitest `dot:true` picks it up).
- `develop` has unrelated uncommitted pickup changes: do not touch, stash or commit them. Copy the spec and this plan into the worktree and commit them in Task 1.
- Do not apply the migration to the live database. The owner applies it. SQL tests run against a **local throwaway Postgres** (see Task 1), never the production URL from `.env.local`.
- Access: every route and the page use `requireAdmin()` (`lib/services/admin-gate.ts`). Responses `Cache-Control: private, no-store`; PDF also `X-Robots-Tag: noindex`.
- Table tier admin/internal: RLS enabled + forced, no policies, no grants to `anon`/`authenticated`. Functions: `SECURITY DEFINER`, `SET search_path = ''`, fully qualified names, `REVOKE ALL … FROM public, anon, authenticated`, `GRANT EXECUTE … TO service_role`.
- Fixed copy (verbatim): title `Reflexity AI – Architecture and Development` (en dash); detail `Technical services (IT design and development) for <Month YYYY>`; SAC `998314`; SAC description `Technical services (IT design and development)`; heading `TAX INVOICE`, sub-heading `Original for Recipient`; declaration `We declare that this invoice shows the actual price of the services described and that all particulars are true and correct.`; QR caption `Scan to pay with any UPI app`.
- Money is integer paise everywhere. CGST = SGST = `round(taxable × 9 / 100)` (half away from zero, same in TS and SQL). IGST always 0; a buyer state other than `29` is refused.
- First invoiceable month `2026-09`. Next number = `max(invoice_number) + 1`; seeded 14, 15, 16.
- Dates: invoice date = last day of the service month; printed `DD.MM.YYYY`. A month is open from its last day (IST) until 00:00 IST on the 11th of the next month (`firstOpenDay()` in `lib/retail/dates.ts`). Cancel follows the same cut-off.
- UPI QR payload, exactly (decoded from the template's QR image; do not build a new UPI URL):
  `upi://pay?ver=01&mode=01&orgid=180071&pa=cozyberries@idfcbank&pn=COZYBERRIES&mc=5641&mid=MID10307037564&mtid=TID10307037564A&qrMedium=04`
- Commit after each task on the feature branch only. Do not merge or push; the owner says when to ship.
- Every bug found gets an automated test.

## Review Focus

1. **Issuing the same month twice** (double click, two admins at once) → exactly one invoice; the second call gets 409 "already invoiced". Pinned in Task 1 (unique index + advisory lock test) and Task 3 (route maps `ALREADY_INVOICED` → 409).
2. **Opening the page on the 11th or later with last month not invoiced** → the card must not offer the closed month; it offers the next one with its opening date. Pinned in Task 2 (`nextInvoiceable` cases).
3. **An edited taxable amount with paise or a non-integer from the form** (e.g. "150000.5") → server refuses non-integer paise with 400; preview and server agree to the paisa. Pinned in Task 2 (`serviceTax` odd-paise case equal to SQL) and Task 3 (validation).
4. **A register month with no service invoices, or with a cancelled one** → sheets and totals unchanged / cancelled row listed with zero contribution; `combinedNet` excludes it. Pinned in Task 6.
5. **PDF on Vercel missing its font files** → route 500s for every invoice. Pinned in Task 4 (`outputFileTracingIncludes` entry + a test that reads `next.config.mjs` and asserts it).

---

### Task 1: Migration, seed and SQL tests

**Files:**
- Create: `supabase/migrations/20261202120000_service_invoices.sql`
- Create: `scripts/sql/test-service-invoices.sql`
- Create: `scripts/db-test-service-invoices.mjs`
- Modify: `package.json` (script `db:test-service-invoices`)
- Add: `docs/superpowers/specs/2026-12-02-cellstrat-service-invoices-design.md`, `docs/superpowers/plans/2026-12-02-cellstrat-service-invoices.md` (copied from the main checkout)

**Interfaces:**
- Produces table `public.service_invoices` with columns exactly as the spec's table, named: `id, invoice_number, service_month, invoice_date, period_from, period_to, title, detail, sac, rate_percent, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise, buyer_legal_name, buyer_gstin, buyer_address (text[]), buyer_state_code, buyer_state_name, buyer_attention (text[]), status, cancelled_at, cancel_reason, created_at, created_by (uuid, nullable)`.
- Produces `public.service_invoice_issue(p_month text, p_taxable_paise bigint, p_title text, p_detail text, p_buyer jsonb, p_actor uuid, p_today date default null) returns public.service_invoices`. `p_buyer` keys: `legal_name, gstin, address (array), state_code, state_name, attention (array)`. `p_today` defaults to the IST date (tests pass it).
- Produces `public.service_invoice_cancel(p_id uuid, p_reason text, p_actor uuid, p_today date default null) returns public.service_invoices`.
- Error messages (`raise exception '<CODE>' using errcode = 'P0001'`): `BAD_MONTH`, `BAD_INPUT`, `BAD_BUYER_STATE`, `NOT_YET`, `CLOSED_MONTH`, `ALREADY_INVOICED`, `NOT_FOUND`, `ALREADY_CANCELLED`, `TOO_LATE`.

- [ ] **Step 1: Set up the worktree and a local Postgres**

```bash
git -C /Users/abdul.azeez/Personal/cozyberries/vercel-frontend worktree add ../vercel-frontend-worktrees/cellstrat-service-invoices -b feature/cellstrat-service-invoices develop
cd ../vercel-frontend-worktrees/cellstrat-service-invoices && npm ci
cp ../../vercel-frontend/docs/superpowers/specs/2026-12-02-cellstrat-service-invoices-design.md docs/superpowers/specs/
cp ../../vercel-frontend/docs/superpowers/plans/2026-12-02-cellstrat-service-invoices.md docs/superpowers/plans/
PGDIR=<scratchpad>/pg && initdb -D $PGDIR -U postgres -A trust >/dev/null && pg_ctl -D $PGDIR -o "-p 5433" -l $PGDIR/log start
```
Use `POSTGRES_URL_NON_POOLING=postgresql://postgres@localhost:5433/postgres` for every `db:test-service-invoices` run.

- [ ] **Step 2: Write `scripts/sql/test-service-invoices.sql`** in the style of `scripts/sql/test-retail.sql` (`begin;` … `PASS/FAIL` rows … `rollback;`). Before `\ir` the migration, create roles `anon`, `authenticated`, `service_role` if missing (DO block on `pg_roles`) so it runs on bare Postgres as well as Supabase. Assertions (all with `p_today` given):
  - seed: 3 rows; numbers 14/15/16; `service_month` 2026-09/10/11; `invoice_date` 2026-09-30/2026-10-31/2026-11-30; each taxable 15000000, cgst 1350000, sgst 1350000, igst 0, total 17700000; detail of 15 = `Technical services (IT design and development) for October 2026`; buyer gstin `29AALCC1242J1ZK`, attention `{Vishal Singhal,Vivek Singhal}`.
  - migration loaded twice is idempotent (still 3 rows).
  - issue `2026-12` with `p_today = 2026-12-31` → number 17, invoice_date 2026-12-31, period 2026-12-01..2026-12-31, cgst = sgst = 1350000.
  - odd amount: taxable 15000050 → cgst = sgst = 1350005 (round 1350004.5 up), total = 15000050 + 2700010.
  - `NOT_YET`: `2026-12` with `p_today = 2026-12-30`.
  - `CLOSED_MONTH`: `2026-12` with `p_today = 2027-01-11`; accepted with `p_today = 2027-01-10`.
  - `ALREADY_INVOICED`: `2026-11` with `p_today = 2026-11-30`.
  - `BAD_MONTH`: `2026-08`, `2026-13`. `BAD_INPUT`: taxable 0, empty title. `BAD_BUYER_STATE`: state_code `27`.
  - cancel 17 with `p_today = 2027-01-10` → status cancelled, reason stored; re-issue `2026-12` same day → number 18. Cancel again → `ALREADY_CANCELLED`. Cancel 16 with `p_today = 2026-12-11` → `TOO_LATE`. Unknown id → `NOT_FOUND`.
  - privileges: `has_table_privilege('anon'|'authenticated', 'public.service_invoices', 'select')` false; `has_function_privilege('anon'|'authenticated', 'public.service_invoice_issue(text,bigint,text,text,jsonb,uuid,date)', 'execute')` false, same for cancel; `service_role` execute true; `relforcerowsecurity` true.
  Each case runs between `savepoint c;` and `rollback to savepoint c;` so cases are independent of each other (the cancel → re-issue → cancel-again sequence is one case). Expected count: one `PASS` per assertion; put the total in `scripts/db-test-service-invoices.mjs` (`runPsqlAssertions({ file, expected: N })`).

- [ ] **Step 3: Run it — expect failure** (`POSTGRES_URL_NON_POOLING=… npm run db:test-service-invoices` → psql error: migration file missing).

- [ ] **Step 4: Write the migration.** Idempotent (`create table if not exists`, `create or replace function`, seed `on conflict (invoice_number) do nothing`). Checks: `service_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' and service_month >= '2026-09'`; `total_paise = taxable_paise + cgst_paise + sgst_paise + igst_paise`; amounts ≥ 0, taxable > 0; `status in ('issued','cancelled')`; `(status = 'cancelled') = (cancelled_at is not null)`; `buyer_gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'`. Unique index `service_invoices_one_issued_month on (service_month) where status = 'issued'`. Issue function: `pg_advisory_xact_lock(hashtext('service_invoices'))`, then checks in this order: `BAD_MONTH`, `BAD_INPUT`, `BAD_BUYER_STATE`, `NOT_YET`, `CLOSED_MONTH`, `ALREADY_INVOICED`. Validate (title 1–200 chars, detail 1–300, taxable 1..10000000000), first open day computed inline from `p_today` exactly like `public.consignment_first_open_day()` (day ≤ 10 → first of previous month, else first of this month), `NOT_YET` when `p_today < last day`, `CLOSED_MONTH` when `last day < first open day`. Header comment names the spec and the tier, as the retail migration does.

- [ ] **Step 5: Run it — expect all PASS.** Then `npm run db:lint` is not run here (needs the live DB); note it for the owner in Task 7.

- [ ] **Step 6: Commit** — `feat(services): service_invoices table, issue/cancel functions, seed invoices 14-16`.

---

### Task 2: Config and pure rules

**Files:**
- Modify: `lib/config/business.ts`
- Create: `lib/service-invoices/types.ts`, `lib/service-invoices/rules.ts`, `lib/service-invoices/rules.test.ts`

**Interfaces:**
- Produces in `lib/config/business.ts`:
  `SERVICE_SAC = "998314"`, `SERVICE_SAC_DESCRIPTION = "Technical services (IT design and development)"`, `SERVICE_GST_RATE_PERCENT = 18`, `SERVICE_INVOICES_FROM = "2026-09"`, `SERVICE_TITLE = "Reflexity AI – Architecture and Development"`, `SERVICE_TAXABLE_PAISE = 150_000_00`,
  `SERVICE_SUPPLIER = { legalName: "Cozyberries", addressLines: ["15, CN Enclave, Sultanpalya Main Rd,", "next to BDA Park, Bengaluru 560032", "Karnataka, India"], stateName: "Karnataka", stateCode: "29", contact: "+91 7411431101" }`,
  `SERVICE_CLIENT = { legalName: "CELLSTRAT INFORMATION SYSTEMS PVT LTD", gstin: "29AALCC1242J1ZK", addressLines: ["WeWork Vaishnavi Signature, Outer Ring Road,", "Bellandur, Bangalore 560103", "Karnataka, India"], stateCode: "29", stateName: "Karnataka", attention: ["Vishal Singhal", "Vivek Singhal"] }`,
  `PAYMENT_ACCOUNT = { name: "Cozyberries", number: "10307037564", bankBranch: "IDFC FIRST Bank, Indiranagar, Bengaluru", ifsc: "IDFB0080155", upiId: "cozyberries@idfcbank", qrPayload: <the Global Constraints payload> }`.
- Produces `lib/service-invoices/types.ts`:
  `ServiceBuyer { legalName; gstin; addressLines: string[]; stateCode; stateName; attention: string[] }`;
  `ServiceInvoice { id; invoiceNumber: number; serviceMonth; invoiceDate; periodFrom; periodTo; title; detail; sac; ratePercent: number; taxablePaise; cgstPaise; sgstPaise; igstPaise; totalPaise; buyer: ServiceBuyer; status: "issued" | "cancelled"; cancelledAt: string | null; cancelReason: string | null; createdAt: string }`;
  `NextInvoiceable { month; invoiceNumber: number; invoiceDate; periodFrom; periodTo; opensOn: string; open: boolean; title: string; detail: string; taxablePaise: number }`;
  `ServiceInvoiceListResponse { items: (ServiceInvoice & { canCancel: boolean })[]; next: NextInvoiceable | null }`.
- Produces `lib/service-invoices/rules.ts` (no server imports):
  `serviceTax(taxablePaise: number): { taxablePaise; cgstPaise; sgstPaise; igstPaise: 0; totalPaise }`
  `serviceMonthDates(month: string): { invoiceDate: string; periodFrom: string; periodTo: string }`
  `serviceDetail(month: string): string`
  `nextInvoiceable(today: string, issued: { serviceMonth: string; invoiceNumber: number; status: string }[]): NextInvoiceable | null`
  `canCancel(invoiceDate: string, today: string): boolean`
  `formatDotDate(isoDate: string): string`
  `serviceInvoiceFilename(month: string): string`
  `serviceBuyerJson(client = SERVICE_CLIENT): Record<string, unknown>` (the `p_buyer` shape from Task 1).

- [ ] **Step 1: Write the failing tests** (`rules.test.ts`):

```ts
expect(serviceTax(150_000_00)).toEqual({ taxablePaise: 15000000, cgstPaise: 1350000, sgstPaise: 1350000, igstPaise: 0, totalPaise: 17700000 });
expect(serviceTax(15000050)).toMatchObject({ cgstPaise: 1350005, sgstPaise: 1350005, totalPaise: 17700060 }); // same as SQL test
expect(serviceMonthDates("2026-11")).toEqual({ invoiceDate: "2026-11-30", periodFrom: "2026-11-01", periodTo: "2026-11-30" });
expect(serviceMonthDates("2027-02").invoiceDate).toBe("2027-02-28");
expect(serviceDetail("2026-11")).toBe("Technical services (IT design and development) for November 2026");
const seeded = [["2026-09",14],["2026-10",15],["2026-11",16]].map(([m,n]) => ({ serviceMonth: m as string, invoiceNumber: n as number, status: "issued" }));
expect(nextInvoiceable("2026-12-02", seeded)).toMatchObject({ month: "2026-12", invoiceNumber: 17, invoiceDate: "2026-12-31", opensOn: "2026-12-31", open: false, taxablePaise: 15000000, title: "Reflexity AI – Architecture and Development" });
expect(nextInvoiceable("2026-12-31", seeded)).toMatchObject({ month: "2026-12", open: true });
expect(nextInvoiceable("2027-01-10", seeded)).toMatchObject({ month: "2026-12", open: true });   // Dec still open
expect(nextInvoiceable("2027-01-11", seeded)).toMatchObject({ month: "2027-01", open: false, opensOn: "2027-01-31" }); // Dec closed, skipped
expect(nextInvoiceable("2026-11-30", seeded.slice(0, 2))).toMatchObject({ month: "2026-11", invoiceNumber: 16, open: true });
// a cancelled month can be invoiced again and the number still moves on
expect(nextInvoiceable("2026-12-31", [...seeded, { serviceMonth: "2026-12", invoiceNumber: 17, status: "cancelled" }])).toMatchObject({ month: "2026-12", invoiceNumber: 18 });
expect(canCancel("2026-11-30", "2026-12-10")).toBe(true);
expect(canCancel("2026-11-30", "2026-12-11")).toBe(false);
expect(formatDotDate("2026-11-30")).toBe("30.11.2026");
expect(serviceInvoiceFilename("2026-11")).toBe("November 2026 Invoice-Cellstrat.pdf");
```

- [ ] **Step 2: Run** `npx vitest run lib/service-invoices/rules.test.ts` → FAIL (module missing).
- [ ] **Step 3: Implement** config and rules. `nextInvoiceable` = the earliest month from `SERVICE_INVOICES_FROM` up to the current IST month with no `issued` invoice whose invoice date ≥ `firstOpenDay(today)`; `open = today >= invoiceDate`; `invoiceNumber = max(all numbers incl. cancelled) + 1`; `null` only if every such month is invoiced (cannot happen while the current month is uninvoiced). Month names via `monthLabel` in `lib/gst/register-month.ts` if it yields "November 2026", else `toLocaleString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" })`.
- [ ] **Step 4: Run** → PASS. Also `npx tsc --noEmit -p .` clean for touched files.
- [ ] **Step 5: Commit** — `feat(services): Cellstrat config and pure invoice rules`.

---

### Task 3: Queries, error mapping and API routes (list, issue, cancel)

**Files:**
- Create: `lib/service-invoices/queries.ts`, `lib/service-invoices/rpc-errors.ts` (+ `.test.ts` each)
- Create: `app/api/admin/services/invoices/route.ts` (+ `route.test.ts`)
- Create: `app/api/admin/services/invoices/[id]/cancel/route.ts` (+ `route.test.ts`)

**Interfaces:**
- Consumes: Task 1 functions and columns; Task 2 types and rules.
- Produces:
  `SERVICE_INVOICE_COLUMNS: string`; `toServiceInvoice(row: Record<string, unknown>): ServiceInvoice` (numeric→`Number`, arrays kept);
  `fetchServiceInvoices(admin: SupabaseClient): Promise<ServiceInvoice[]>` (newest number first);
  `fetchServiceInvoice(admin, id: string): Promise<ServiceInvoice | null>`;
  `fetchMonthServiceInvoices(admin, month: string): Promise<ServiceInvoice[]>` (`invoice_date` in `[month-01, next month-01)`, both statuses, number ascending);
  `serviceRpcError(message: string): { status: number; error: string }`.
  `GET /api/admin/services/invoices` → `ServiceInvoiceListResponse` (canCancel via `canCancel(invoiceDate, istToday(now))`, only for issued).
  `POST /api/admin/services/invoices` body `{ month: string; taxablePaise: number; title: string; detail: string }` → 201 `{ invoice: ServiceInvoice }`.
  `POST /api/admin/services/invoices/[id]/cancel` body `{ reason: string }` → 200 `{ invoice: ServiceInvoice }`.

- [ ] **Step 1: Write failing tests.** Use `app/api/admin/retail/__fixtures__/route-mocks.ts` (`ADMIN_USER`, `CUSTOMER_USER`, `chain`) and mock `@/lib/services/admin-gate` / `@/lib/supabase-server` as the retail route tests do. Cases:
  - GET: signed out → 401; customer → 403; admin → 200 with 3 items and `next.month === "2026-12"` (fake timers at `2026-12-02T06:00:00Z`); `Cache-Control: private, no-store`.
  - POST: admin, valid body → `rpc` called with `("service_invoice_issue", { p_month: "2026-12", p_taxable_paise: 15000000, p_title, p_detail, p_buyer: serviceBuyerJson(), p_actor: "admin-1" })` → 201. Body `taxablePaise: 150000.5` → 400, rpc not called; `month: "2026-13"` → 400; title "" or > 200 chars → 400; detail > 300 → 400.
  - rpc error `ALREADY_INVOICED` → 409 "That month is already invoiced"; `NOT_YET` → 409; `CLOSED_MONTH` → 400; `TOO_LATE` → 409 (retail's message); unknown → 500 "Couldn't save".
  - cancel: non-uuid id → 404; empty reason or > 500 chars → 400; ok → `rpc("service_invoice_cancel", { p_id, p_reason, p_actor })`; `ALREADY_CANCELLED` → 409.
  - `serviceRpcError` table test for every code in Task 1.
- [ ] **Step 2: Run** `npx vitest run lib/service-invoices app/api/admin/services` → FAIL.
- [ ] **Step 3: Implement.** Gate first (`requireAdmin()`), then `createAdminSupabaseClient()`. Reuse `isPeriod` and `isUuid` (`lib/retail/dates.ts`, `lib/retail/requests.ts`). Messages: `NOT_YET` → "That month can be invoiced from its last day", `CLOSED_MONTH` → "That month is closed for GST (GSTR-1 is due on the 11th). Ask your CA.", `BAD_BUYER_STATE` → 500 "Cellstrat's state has changed: the invoice needs IGST. Ask before issuing.", `BAD_MONTH`/`BAD_INPUT` → 400.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `feat(services): admin API to list, issue and cancel Cellstrat invoices`.

---

### Task 4: PDF and PDF route

**Files:**
- Add: `lib/service-invoices/fonts/NotoSans-Regular.ttf`, `lib/service-invoices/fonts/NotoSans-Bold.ttf`, `lib/service-invoices/fonts/OFL.txt` (from github.com/notofonts/latin-greek-cyrillic releases or Google Fonts; OFL licence; confirm the ₹ glyph U+20B9 exists, e.g. `fc-query` or `fontTools`)
- Create: `lib/service-invoices/view.ts` (+ `view.test.ts`), `lib/service-invoices/pdf.tsx` (+ `pdf.test.ts`)
- Create: `app/api/admin/services/invoices/[id]/pdf/route.ts` (+ `route.test.ts`)
- Modify: `next.config.mjs` (`outputFileTracingIncludes`), add a test `lib/service-invoices/trace-config.test.ts`

**Interfaces:**
- Consumes: Task 2 config/rules, Task 3 `fetchServiceInvoice`, `getBusinessGstin()` (`lib/config/gstin`), `amountInWords(paise)` (`lib/invoice/amount-in-words.ts`).
- Produces:
  `buildServiceInvoiceView(inv: ServiceInvoice, gstin: string): ServiceInvoiceView` — every printed string;
  `renderServiceInvoicePdf(view: ServiceInvoiceView): Promise<Buffer>`;
  `GET /api/admin/services/invoices/[id]/pdf` → `application/pdf`, `Content-Disposition: inline; filename="<serviceInvoiceFilename(month)>"`.

- [ ] **Step 1: Write failing tests.** `view.test.ts` with the seeded invoice 16 and GSTIN `29EPDPR9174E1ZB`:

```ts
expect(v.invoiceNo).toBe("16");
expect(v.invoiceDate).toBe("30.11.2026");
expect(v.servicePeriod).toBe("01.11.2026 to 30.11.2026");
expect(v.placeOfSupply).toBe("Karnataka (Code 29)");
expect(v.supplier.lines).toEqual(["15, CN Enclave, Sultanpalya Main Rd,", "next to BDA Park, Bengaluru 560032", "Karnataka, India"]);
expect(v.supplier.gstin).toBe("29EPDPR9174E1ZB");
expect(v.supplier.contact).toBe("+91 7411431101");
expect(v.buyer.attention).toEqual(["Vishal Singhal", "Vivek Singhal"]);
expect(v.line).toEqual({ title: "Reflexity AI – Architecture and Development", detail: "Technical services (IT design and development) for November 2026", sac: "998314", taxable: "1,50,000.00" });
expect(v.rows).toEqual([["Taxable Value", "1,50,000.00"], ["CGST @ 9%", "13,500.00"], ["SGST @ 9%", "13,500.00"]]);
expect(v.total).toBe("₹1,77,000.00");
expect(v.amountInWords).toBe(amountInWords(17700000)); // shared helper's wording, my call: no hyphen
expect(v.cancelled).toBe(false);
```
  `pdf.test.ts`: renders → buffer starts `%PDF-`; cancelled invoice also renders. `trace-config.test.ts`: `next.config.mjs` text contains `'/api/admin/services/**'` mapping to `./lib/service-invoices/fonts/**`. Route test: 401/403/404 (bad uuid, missing row), 200 headers (`private, no-store`, `noindex`, filename `November 2026 Invoice-Cellstrat.pdf`).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** Amount formatting via `toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })`. `Font.register({ family: "NotoSans", fonts: [regular, bold(fontWeight 700)] })` with `path.join(process.cwd(), "lib/service-invoices/fonts/…")`. QR: `QRCode.toDataURL(PAYMENT_ACCOUNT.qrPayload, { margin: 0, width: 400 })` → `<Image>`. Layout follows the November PDF (A4; boxed supplier | invoice details row, bill-to | kind attention row; table #, Description of Service, SAC, Taxable Value (₹); total row shaded; amount-in-words row; "PAYMENT DETAILS" box with QR right; "Declaration"). Cancelled → red "CANCELLED" banner above the heading. Add to `next.config.mjs`: `'/api/admin/services/**': ['./lib/service-invoices/fonts/**', './node_modules/pdfkit/js/standard-fonts/**']`.
- [ ] **Step 4: Run** → PASS. Render invoice 16 to `<scratchpad>/inv16.pdf` with a one-off `npx tsx` script, convert with `sips -s format png`, look at it next to `~/Personal/Cellstrat/Payslips/November 2026 Invoice-Cellstrat.pdf`; fix layout differences.
- [ ] **Step 5: Commit** — `feat(services): Cellstrat tax invoice PDF with ₹ font and UPI QR`.

---

### Task 5: Admin page and nav tab

**Files:**
- Create: `app/admin/services/page.tsx`, `app/admin/services/services-client.tsx` (+ `services-client.test.tsx`)
- Modify: `components/admin/nav.ts` (+ `nav.test.ts`)

**Interfaces:**
- Consumes: Task 3 endpoints and `ServiceInvoiceListResponse`; Task 2 `serviceTax`, `formatDotDate`; `retailFetch`/`sendJson` (`lib/retail/client.ts`); kit components (`PageHeader`, `ListCard`, `ErrorBanner`, `EmptyState`, `LoadingList`, `StatusPill`, `ActionSheet`); `formatPaise` (`lib/gst/register-format.ts`).
- Produces: tab `{ href: "/admin/services", label: "Services" }` placed after "Retail" (not bottom, not superAdminOnly); query key `["admin", "services"]`.

- [ ] **Step 1: Write failing tests** (`services-client.test.tsx`, jsdom, fetch mocked):
  - With `next.open = false` (Dec, opens 31.12.2026): heading "Services", subtitle "Cellstrat Information Systems"; card "Create invoice for December 2026", text "No. 17 · dated 31.12.2026"; Issue button disabled with "Can be invoiced from 31.12.2026".
  - With `next.open = true`: changing the taxable field to `150000.50` shows CGST "₹13,500.05" … (from `serviceTax`); clicking Issue → confirmation → POST body `{ month: "2026-12", taxablePaise: 15000050, title, detail }`; on success the list refetches.
  - Server 409 message is shown in an error banner.
  - List rows: "16 · November 2026 · 30.11.2026 · ₹1,77,000.00 · Issued" with a PDF link `/api/admin/services/invoices/<id>/pdf`; Cancel only where `canCancel`; cancel requires a reason (button disabled while empty) and POSTs `{ reason }`.
  - `nav.test.ts`: label list gains "Services" after "Retail"; visible to `admin` role.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** (page copies `app/admin/retail/page.tsx`: `force-dynamic`, `robots: noindex`, title "Services — Admin"). Taxable input in rupees with up to 2 decimals → paise via `Math.round(x * 100)`; refuse non-numbers client-side.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `feat(services): /admin/services page to issue and cancel Cellstrat invoices`.

---

### Task 6: Sales register integration

**Files:**
- Modify: `lib/gst/register-types.ts`, `lib/gst/register-summaries.ts`, `lib/gst/sales-register.ts`, `lib/gst/retail-register.ts`, `lib/gst/register-orders.ts`, `lib/gst/register-xlsx.ts`, `app/admin/sales-register/sales-register-client.tsx`
- Create: `lib/gst/service-register.ts` (+ `.test.ts`)
- Test: existing `register-summaries.test.ts`, `sales-register.test.ts`, `register-xlsx.test.ts`, `retail-register.test.ts`, `register-orders.test.ts`, `sales-register-client.test.tsx`

**Interfaces:**
- Consumes: Task 2 `ServiceInvoice`, config; Task 3 `fetchMonthServiceInvoices`.
- Produces:
  `B2bInvoice` fields `retailerName`/`retailerGstin` renamed `buyerName`/`buyerGstin`, plus `source: "shop" | "service"`;
  `RegisterTotals` gains `services: TaxAmounts; servicesIssued: number; servicesCancelled: number`; `combinedNet = net + b2b + services`;
  `toServiceB2bInvoice(inv: ServiceInvoice): B2bInvoice` (`docId = inv.id`, `invoiceNumber = String(n)`, `placeOfSupply = { code: buyer.stateCode, name: buyer.stateName }`, `mode: "intra"`, `ratePercent: 18`, status `issued→valid`, one line `{ hsn: "998314", quantity: 0, …amounts }`);
  `buildSalesRegister` input gains `services?: ServiceInvoice[]`; `SalesRegister.b2b` = shop rows then service rows; `hsnB2b` over both; `documents` = store runs + shop runs + service runs.

- [ ] **Step 1: Write failing tests.**
  - `register-summaries.test.ts`: `parseInvoiceNumber("16")` → `{ prefix: "", seq: 16 }`; `compareInvoiceNumbers("9","10") < 0`; `documentRuns` of 14,15,16 (16 cancelled) → `[{ from: "14", to: "16", total: 3, cancelled: 1 }]`; 14 and 16 → two runs; `CB/26-27/0001` runs unchanged; `hsnRows` for a line with hsn `998314` → description "Technical services (IT design and development)", uqc "NA"; 6111 unchanged.
  - `service-register.test.ts`: invoice 16 → `{ source: "service", buyerName: "CELLSTRAT INFORMATION SYSTEMS PVT LTD", buyerGstin: "29AALCC1242J1ZK", invoiceNumber: "16", invoiceDate: "2026-11-30", ratePercent: 18, amounts: { taxablePaise: 15000000, cgstPaise: 1350000, sgstPaise: 1350000, igstPaise: 0, valuePaise: 17700000 } }`.
  - `sales-register.test.ts`: November with one shop invoice and service 16 → `b2b` has both, shop first; `totals.services.valuePaise === 17700000`, `servicesIssued 1`, shop totals unchanged, `combinedNet` = net + shop + 17700000; `documents` includes `{ from: "16", to: "16", total: 1, cancelled: 0 }`; `hsnB2b` has a 998314 row at 18%. Cancelled service invoice → listed, `servicesCancelled 1`, contributes 0. No services → identical output to before (existing snapshot/fixtures still pass).
  - `register-xlsx.test.ts`: Summary has "Service invoices (B2B)", "Service invoices issued" = 1; B2B sheet row for 16 with GSTIN 29AALCC1242J1ZK, rate 18; HSN B2B row `998314 … NA`.
  - `register-orders.test.ts`: `loadSalesRegister` calls `fetchMonthServiceInvoices` and passes `services`.
  - `sales-register-client.test.tsx`: B2B table title "B2B (shops and services)", column "Buyer GSTIN", shows "16"; "Net invoices" tile counts services.
- [ ] **Step 2: Run** `npx vitest run lib/gst app/admin/sales-register` → FAIL.
- [ ] **Step 3: Implement.** `INVOICE_NUMBER = /^(?:(.*\/))?(\d+)$/` with prefix `match[1] ?? ""`. `hsnRows` description/uqc via a lookup `{ [HSN_BABY_GARMENTS]: { HSN_DESCRIPTION, UQC_PIECES }, [SERVICE_SAC]: { SERVICE_SAC_DESCRIPTION, "NA" } }`, default `{ "", UQC_PIECES }`. Summary sheet: new block after the shop block: head "Service invoices (B2B)", rows "Service invoices issued", "Service invoices cancelled", `amountRows(t.services)`. Client "Net invoices" tile and hint add `servicesIssued`/`servicesCancelled`.
- [ ] **Step 4: Run** the full unit suite `npm run test:unit` → all PASS; `npm run lint` clean; `npm run build` succeeds.
- [ ] **Step 5: Commit** — `feat(gst): sales register includes Cellstrat service invoices as B2B`.

---

### Task 7: Docs, skill and hand-over

**Files:**
- Modify: `CLAUDE.md`; `~/.claude/skills/cellstrat-invoice/SKILL.md` (outside the repo, not committed)

- [ ] **Step 1: `CLAUDE.md`:** add "Service invoices (`/admin/services`)" section (table tier, functions, dating/cancel rule, PDF font + trace include, QR payload is the static template code, `npm run db:test-service-invoices`); route-structure lines for `/admin/services` and `/api/admin/services/*`; add `/api/admin/services/*` to the admin-gated service-role list; add the `db:test-service-invoices` command; in the GST sales register section replace "Store sales only: the monthly Cellstrat consulting invoice is billed outside the app and goes to the CA separately." with a line saying Cellstrat service invoices are B2B rows with their own summary block and series.
- [ ] **Step 2: Skill:** the tax-invoice section says to issue it at `https://cozyberries.in/admin/services` and download the PDF to the Payslips folder under the same name; the reimbursement section is unchanged.
- [ ] **Step 3: Verify** `npm run test:unit`, `npm run lint`, `npm run build` all pass; `db:test-service-invoices` passes on the local Postgres. Stop the local Postgres.
- [ ] **Step 4: Commit** `docs(services): CLAUDE.md for Cellstrat service invoices`.
- [ ] **Step 5: Hand-over to the owner** (do not run these): apply the migration (`psql "$POSTGRES_URL_NON_POOLING" -f supabase/migrations/20261202120000_service_invoices.sql` or the Supabase SQL editor), then `npm run db:test-service-invoices`, `npm run db:lint`, `npm run db:probe`; deploy; open `/admin/services`, download No. 16 and compare with the November PDF; open `/admin/sales-register?month=2026-11` and check the B2B row; tell the CA.
