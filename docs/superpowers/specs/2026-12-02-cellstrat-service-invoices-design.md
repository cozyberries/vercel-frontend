# Cellstrat service invoices in the admin portal

Date: 2026-12-02. Status: approved by the owner 2026-12-02.

## Why

Cozyberries has two lines of business under one GSTIN (29EPDPR9174E1ZB): the muslin clothing store
and software services, billed monthly to one client, Cellstrat Information Systems Pvt Ltd. The CA
files GSTR-1 and GSTR-3B for the whole GSTIN and asked for everything in one place. Today the
monthly sales register (`/admin/sales-register` + .xlsx) holds store sales and retail shop invoices
only; the Cellstrat tax invoices are Word templates exported to PDF by a local script (the
`cellstrat-invoice` skill) and sent to the CA separately.

The owner chose to **make the Cellstrat GST tax invoices in the admin portal** (not just record
them), so the invoice PDF and the register read the same record and always agree.

## Goals

- Issue the monthly Cellstrat tax invoice from the admin portal, with a PDF that matches the invoices
  already sent (Nos. 14, 15, 16).
- Every Cellstrat tax invoice from GST registration (September 2026) appears in the monthly sales
  register, page and .xlsx, as a B2B supply, in the SAC summary, in "Documents issued", and in the
  GSTR-3B total.
- Invoices 14, 15 and 16 are loaded with exactly the figures on the PDFs already sent.

## Non-goals

- **Reimbursement invoices** (R9, R10, …; no GST, amounts change each month) stay with the local
  script and stay out of the register.
- Other clients. Cellstrat is the only service client; there is no client list or client editor.
- Payments received, TDS tracking, emailing the invoice. The owner downloads the PDF and sends it as
  today.
- Invoices before September 2026 (pre-GST, Nos. 1–13).
- Credit notes. A wrong invoice after its GSTR-1 is filed is handled by the CA, as for shop invoices.

## Anti-goals

- A filed month's figures must never change: editing the client details, the default amount or the
  code must not rewrite an issued invoice or a past register.
- No customer-facing or storefront code may read the new table.
- Do not change how store or shop invoices are numbered, dated or reported.

## Facts fixed by the owner (from the existing invoices and earlier sessions)

- One tax invoice per calendar month of service, numbered in a **plain series continuing from 14**
  (Sep 2026 = 14, Oct = 15, Nov = 16, Dec = 17, …). No prefix.
- Invoice date = last day of the service month. Service period = 1st to last day of that month.
- Amount does not change month to month: taxable ₹1,50,000.00, CGST 9% ₹13,500.00, SGST 9%
  ₹13,500.00, total ₹1,77,000.00 (intra-state, Karnataka 29 → CGST+SGST).
- Line: title "Reflexity AI – Architecture and Development", detail "Technical services (IT design
  and development) for <Month YYYY>", SAC **998314**. Never "professional services" (Cellstrat
  deducts 2% TDS as technical services).
- Supplier block: Cozyberries, 15, CN Enclave, Sultanpalya Main Rd, next to BDA Park, Bengaluru
  560032, Karnataka, India; GSTIN; State: Karnataka (Code 29); Contact: +91 7411431101.
- Bill to: CELLSTRAT INFORMATION SYSTEMS PVT LTD, WeWork Vaishnavi Signature, Outer Ring Road,
  Bellandur, Bangalore 560103, Karnataka, India; GSTIN 29AALCC1242J1ZK; State: Karnataka (Code 29).
  Kind attention: Vishal Singhal, Vivek Singhal.
- Place of supply: Karnataka (Code 29). Tax payable on reverse charge: No.
- Payment details: Account Name Cozyberries, Account Number 10307037564, IDFC FIRST Bank,
  Indiranagar, Bengaluru, IFSC IDFB0080155, UPI ID cozyberries@idfcbank, plus a "Scan to pay with
  any UPI app" QR.
- Declaration: "We declare that this invoice shows the actual price of the services described and
  that all particulars are true and correct." No signature block.
- Heading "TAX INVOICE", sub-heading "Original for Recipient".
- Existing files are named `<Month YYYY> Invoice-Cellstrat.pdf`.

## Approaches considered

1. **A small invoice table of its own (chosen).** Each issued invoice is stored with its number,
   dates, amounts and a snapshot of Cellstrat's details. PDF and register read that row. Cancellable
   only while its GSTR-1 month is open.
2. **Config file only, no table.** Every month since September 2026 counts as invoiced. Dropped:
   changing the amount later would silently rewrite past invoices and filed registers, and nothing
   can be cancelled.
3. **Reuse the retail consignment tables** with Cellstrat as a "shop". Dropped: those tables model
   stock batches, MRP and a 75% share; a service invoice fits none of it.

## Design

### Data (migration, admin/internal tier)

Table `public.service_invoices` — no grants to `anon`/`authenticated`, no policies, RLS enabled and
forced; `service_role` only (holds a GSTIN and contact names, same tier as `consignment_docs`).

| column | notes |
|---|---|
| `id uuid pk default gen_random_uuid()` | |
| `invoice_number integer not null unique` | plain series, ≥ 14 |
| `service_month text not null` | `YYYY-MM`, ≥ `2026-09` (check) |
| `invoice_date date not null` | IST calendar day |
| `period_from date`, `period_to date not null` | 1st and last day of `service_month` |
| `title text not null`, `detail text not null`, `sac text not null default '998314'` | |
| `rate_percent numeric not null default 18` | |
| `taxable_paise bigint`, `cgst_paise`, `sgst_paise`, `igst_paise`, `total_paise` | all `not null`, ≥ 0; check `total = taxable + cgst + sgst + igst` |
| buyer snapshot: `buyer_legal_name`, `buyer_gstin`, `buyer_address text[]`, `buyer_state_code`, `buyer_state_name`, `buyer_attention text[]` | copied at issue, never updated |
| `status text not null default 'issued'` | `issued` \| `cancelled` |
| `cancelled_at timestamptz`, `cancel_reason text` | |
| `created_at timestamptz default now()`, `created_by uuid` | admin user id |

Unique partial index: one `issued` invoice per `service_month`.

Functions (`SECURITY DEFINER`, `SET search_path = ''`, `REVOKE ALL … FROM anon, authenticated`,
executable by `service_role` only):

- `service_invoice_issue(p_month text, p_taxable_paise bigint, p_title text, p_detail text,
  p_buyer jsonb, p_actor uuid)` — takes an advisory lock, refuses a month that already has an issued
  invoice (`ALREADY_INVOICED`), a month before `2026-09` or a month that has not reached its last day
  in IST (`NOT_YET`), and a month whose GSTR-1 is closed (`CLOSED_MONTH`, see dating). Assigns
  `max(invoice_number) + 1`. Computes CGST and SGST as 9% each of taxable, rounded to the paisa (IGST
  is not used: the buyer is in state 29; the function refuses a buyer state other than 29 rather than
  guess). Returns the row.
- `service_invoice_cancel(p_id uuid, p_reason text, p_actor uuid)` — allowed only before 00:00 IST
  on the 11th of the month after the invoice date (`TOO_LATE`), same rule as shop invoices. Sets
  status, `cancelled_at`, reason. A cancelled invoice keeps its number; the month can then be
  invoiced again with the next number.

Seed in the same migration: invoices 14 (Sep 2026, dated 2026-09-30), 15 (Oct, 2026-10-31) and
16 (Nov, 2026-11-30), each ₹1,50,000.00 + ₹13,500.00 + ₹13,500.00 = ₹1,77,000.00, detail "Technical
services (IT design and development) for <Month> 2026", buyer as above. Inserted directly (the
issue function's date rules would refuse closed months).

SQL tests: `npm run db:test-service-invoices` (rolled back), in the style of `db:test-retail`.
`npm run db:lint` and `db:probe` must stay clean.

### Dating rule

**Changed 2026-12-30 (owner's decision, migration 20261230120000):** a month can be invoiced from 6 days
before its last day (its last 7 days), not only from the last day; the invoice date and the period end
stay the last day. Where this spec says "from its last day" or "has not reached its last day", read
"from 6 days before its last day".

The invoice date is the last day of the service month. A month can be invoiced from its last day
(IST) until 00:00 IST on the 11th of the next month (`firstOpenDay()` in `lib/retail/dates.ts`).
_Builder/owner call (minor):_ after that the month is closed and the issue function refuses it; the
page says to contact the CA. This matches how the owner works today (invoice made on the 1st–2nd).

### Config

`lib/config/business.ts` gains `SERVICE_CLIENT` (Cellstrat name, GSTIN, address lines, state, kind
attention), `SERVICE_INVOICE_DEFAULTS` (taxable ₹1,50,000, title, detail template, SAC 998314,
18%), `SERVICE_SUPPLIER_CONTACT` (+91 7411431101) and `PAYMENT_ACCOUNT` (IDFC details). The client
config is only used to pre-fill a new invoice; issued invoices print their own snapshot.

### Access: every admin (owner's decision, 2026-12-02)

All `admin` and `super_admin` accounts may see, issue, cancel and download Cellstrat invoices (the
owner weighed restricting it to `super_admin` and chose not to). The page, the PDF route and the
issue/cancel routes use `requireAdmin()` (`lib/services/admin-gate.ts`), like the retail pages. The
sales register is unchanged and shows the Cellstrat rows to every admin.

### Admin page `/admin/services` ("Services" in `ADMIN_TABS`, not in the phone bottom bar)

```
Services · Cellstrat Information Systems
┌ Create invoice for December 2026 ──────────────┐
│ No. 17 · dated 31.12.2026 · 01.12 – 31.12      │
│ (button enabled from 31.12.2026)               │
│ Reflexity AI – Architecture and Development    │
│ Taxable ₹1,50,000.00  (editable)               │
│ CGST ₹13,500 · SGST ₹13,500 · Total ₹1,77,000  │
│ [ Issue invoice ]                              │
└────────────────────────────────────────────────┘
No.  Month     Date        Total        Status
16   Nov 2026  30.11.2026  ₹1,77,000    Issued   [PDF] [Cancel]
15   Oct 2026  31.10.2026  ₹1,77,000    Issued   [PDF]
14   Sep 2026  30.09.2026  ₹1,77,000    Issued   [PDF]
```

- The create card shows the newest month that is open and not yet invoiced; when none, it says when
  the next one can be made ("December 2026 can be invoiced from 31.12.2026").
- Title, detail and taxable amount are pre-filled and editable; GST and total recompute live with the
  same pure function the server uses. Issue asks for confirmation.
- Cancel only where allowed, with a required reason.
- Built from `components/admin/kit/*`, like the retail pages.

### API (all `requireAdmin()` first, then the service-role client; `private, no-store`)

- `GET /api/admin/services/invoices` — list + the next invoiceable month.
- `POST /api/admin/services/invoices` — `{ month, taxablePaise, title, detail }` → issue function;
  RPC errors map to 409/400 like `lib/retail/rpc-errors.ts`. Clears nothing (no Redis cache on the
  register).
- `POST /api/admin/services/invoices/[id]/cancel` — `{ reason }`.
- `GET /api/admin/services/invoices/[id]/pdf` — renders the PDF; `Content-Disposition` filename
  `<Month YYYY> Invoice-Cellstrat.pdf`; `noindex`. Network-only in the service worker (already true
  for `/api/admin/*`).

### PDF (`@react-pdf/renderer`, server-only, `lib/services-invoice/pdf.tsx`)

Same content and order as the existing invoices (see facts above): heading, supplier and invoice
details side by side, bill-to and kind attention side by side, one-line service table (#,
Description of Service with grey detail line, SAC, Taxable Value ₹), Taxable Value / CGST @ 9% /
SGST @ 9% / Total Invoice Value rows, amount in words (Indian system: "Rupees One Lakh Seventy-Seven
Thousand Only"), payment details box with the QR at right, declaration. Dates `DD.MM.YYYY`,
amounts Indian grouping with two decimals. A cancelled invoice prints a "CANCELLED" banner.

- **₹ sign:** embed a TTF that has the ₹ glyph (committed to the repo and registered with
  `Font.register`). Store PDFs keep "Rs." — out of scope.
- **QR:** the same static merchant QR printed on today's invoices (no amount). Decode it from the
  image in `~/.claude/skills/cellstrat-invoice/templates/tax.docx`, keep the payload string as a
  constant, and render it with the `qrcode` package. Do not build a new UPI URL shape (CLAUDE.md:
  shape changes need a fresh ₹1 test).

Amount in words: reuse `lib/invoice/amount-in-words.ts`, which writes "Rupees One Lakh Seventy
Seven Thousand Only" (no hyphen, unlike the Word invoices). _My call:_ keep the shared helper so
store and service invoices word amounts the same way.

### Sales register

- `register-orders.ts` also reads `service_invoices` whose `invoice_date` falls in the month (IST
  date, no time zone shift).
- `register-types.ts`: generalise `B2bInvoice` — `retailerName`/`retailerGstin` become
  `buyerName`/`buyerGstin`, add `source: "shop" | "service"`; lines carry the SAC as `hsn`,
  quantity 0.
- **B2B sheet**: Cellstrat invoices are rows next to shop invoices (GSTIN 29AALCC1242J1ZK, POS
  29-Karnataka, reverse charge N, Regular B2B, rate 18).
- **HSN B2B**: one row per SAC: 998314, "Technical services (IT design and development)",
  UQC `NA`, quantity 0, rate 18. _My call; the CA can ask for `OTH-OTHERS` instead._
- **Documents issued**: a separate run for the plain service series (e.g. 16 to 16, total 1,
  cancelled 0) alongside the `CB/` and `CBR/` runs. `documentRuns` and `compareInvoiceNumbers` only
  understand slash-prefixed numbers today; the plain series needs its own handling (numeric sort,
  consecutive integers form a run).
- **Summary**: a separate "Service invoices (B2B)" block (issued, cancelled, amounts) in new
  `totals.services*` fields; the shop fields (`totals.b2b`, `b2bIssued`, `b2bCancelled`) stay
  shop-only. `combinedNet` = net + b2b + services (GSTR-3B 3.1(a)). Store B2C figures and channel
  totals unchanged. _My call._
- Page preview: the B2B table shows the Cellstrat rows; totals follow.
- Cancelled service invoices are listed in their own month as cancelled with zero contribution (the
  cancel window guarantees cancellation happens before that month is filed, so there is no
  "Cancelled earlier" case).
- The sales dashboard (`/admin`) is unchanged: services are not store sales.

### Housekeeping

- `CLAUDE.md`: a "Service invoices (`/admin/services`)" section; remove "the monthly Cellstrat
  consulting invoice is billed outside the app" from the sales register section.
- The `cellstrat-invoice` skill (outside the repo): the tax-invoice path points to `/admin/services`;
  the reimbursement path stays.

### Tests

Vitest for the pure tax/words/dating helpers, the PDF (renders, contains number, dates, totals,
₹), the routes (admin gate: a signed-out user or customer gets 401/403; error mapping), the page, and the register builder/xlsx (B2B, HSN B2B,
documents, combinedNet with services). SQL tests for issue/cancel rules and grants.

## Left to the builder

File and component names, exact kit components, font choice (any ₹-capable open-licence TTF), how
the page refetches, the exact error copy.

## Owner checks before shipping

- Compare the PDF for No. 16 rendered by the app with the November PDF already sent.
- Tell the CA the register now includes the Cellstrat invoices from September 2026.
