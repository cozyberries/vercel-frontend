# Cellstrat invoices: CBS/CBE number series and reimbursement invoices

Date: 2026-12-02. Status: approved by the owner 2026-12-02.
Builds on `2026-12-02-cellstrat-service-invoices-design.md` (shipped the same day, 644459d), which
put the Cellstrat GST tax invoices in `/admin/services` and the sales register.

## Why

The CA wants everything Cozyberries bills in one place. Two gaps remain after the first release:

1. The Cellstrat tax invoices use a plain series (14, 15, 16) unlike every other Cozyberries
   document (`CB/26-27/0001` store, `CBR/` shop sales, `CBC/` challans, `RET/` returns).
2. The monthly reimbursement invoices to Cellstrat (expenses at actual cost, no GST: R9, R10, R11
   since GST registration) are still Word documents outside the app and outside the register.

## Goals

- Tax invoices use `CBS/<fy>/NNNN`, reimbursements `CBE/<fy>/NNNN`, numbered per financial year
  from 0001 like the other series.
- The six invoices already sent since GST registration are **re-issued** under the new series
  (owner's decision), with their original dates and amounts:

  | Old | New | Date | Amount |
  |---|---|---|---|
  | 14 | CBS/26-27/0001 | 30.09.2026 | ₹1,77,000.00 |
  | 15 | CBS/26-27/0002 | 31.10.2026 | ₹1,77,000.00 |
  | 16 | CBS/26-27/0003 | 30.11.2026 | ₹1,77,000.00 |
  | R9 | CBE/26-27/0001 | 30.09.2026 | ₹2,163.00 |
  | R10 | CBE/26-27/0002 | 31.10.2026 | ₹5,245.00 |
  | R11 | CBE/26-27/0003 | 30.11.2026 | ₹2,201.00 |

- Every re-issued PDF prints **"Replaces invoice No. 14 dated 30.09.2026"** (with its own old
  number and date) under the invoice details (owner's decision), so Cellstrat can match it to the
  invoice they already booked and deducted TDS on.
- Reimbursement invoices are issued in `/admin/services`, with a PDF matching the ones already sent,
  and listed in the sales register on their own sheet, outside the GST totals.
- Every invoice can be previewed as a PDF on the page: before issuing (a draft) and after (with a
  Download button).

## Non-goals

- No change to store (`CB/`), shop (`CBR/`, `CBC/`, `RET/`) numbering or reporting.
- No other clients; no payments/TDS tracking; no emailing.
- The app does not file anything: the CA amends GSTR-1 for September and October (filed with
  Nos. 14 and 15) and files November (due 11.12.2026) with `CBS/26-27/0003`.

## Anti-goals

- Amounts and dates of the six re-issued invoices must not change; only numbers do.
- Reimbursements must never add to any GST figure (B2B, HSN, GSTR-3B `combinedNet`).
- A number, once issued, is never reused, including after cancellation.

## Facts from the invoices already sent (reimbursements)

Layout (same frame as the tax invoice): heading `REIMBURSEMENT INVOICE`, sub-heading
`Reimbursement of expenses at actuals · No GST charged`. Boxes: `FROM` (Cozyberries, address,
GSTIN, Contact; no State line), `INVOICE DETAILS` (`Invoice No.:`, `Invoice Date:`, `Period:
01.MM.YYYY to <last>`), `TO` (Cellstrat name, address, GSTIN; no State line), `KIND ATTENTION`.
Table `#`, `Description`, `Amount (₹)`; a bold full-width row per event heading, then numbered
items (numbering runs across events); `Total Amount`; `Amount in words:`; `PAYMENT DETAILS` with
the same bank details and QR; `Declaration` — `The amounts above are reimbursements of expenses
incurred on behalf of the recipient, claimed at actual cost.`

Items to load:

- R9 (Sep): **Reflexity AI – In-person Meetup (23.09.2026)**: 1 `Fuel + Parking charges` 1,000.00;
  2 `Snacks & Refreshments (₹770 + ₹393)` 1,163.00. Total 2,163.00.
- R10 (Oct): **Reflexity AI – In-person Meetup (26.10.2026)**: 1 `Fuel + Parking charges` 1,000.00.
  **VTPL Client Visit (28.10.2026)**: 2 `Lunch` 1,995.00; 3 `Fuel + Toll (₹2,000 + ₹250)` 2,250.00.
  Total 5,245.00.
- R11 (Nov): **Reflexity AI – In-person Meetup (18.11.2026)**: 1 `Chai + Snacks` 1,201.00;
  2 `Fuel + Parking charges` 1,000.00. Total 2,201.00.

## Approaches considered

1. **One table with a `kind` column (chosen).** `service_invoices` gains `kind` (`tax` |
   `reimbursement`), a text invoice number, `replaces_number` / `replaces_date`, and a child table
   `service_invoice_items` for reimbursement lines. Issue/cancel/dating/PDF route/page stay shared.
2. Separate reimbursement table and routes. Dropped: duplicates issue, cancel, PDF, list, dating and
   page logic.
3. One table, reimbursement items as JSON on the row. Dropped: the database could no longer check
   that items add up to the total, and the register would unpack JSON.

## Design

### Data (one new migration, admin/internal tier)

`public.service_invoices`:
- `kind text not null default 'tax' check (kind in ('tax','reimbursement'))`.
- `invoice_number` becomes `text not null unique`, format `^(CBS|CBE)/[0-9]{2}-[0-9]{2}/[0-9]{4,}$`;
  `CBS/` only on `tax`, `CBE/` only on `reimbursement` (check).
- `replaces_number text null`, `replaces_date date null` (both or neither).
- Tax-only columns (`sac`, `rate_percent`, `cgst/sgst/igst`) stay; a reimbursement row has
  `cgst = sgst = igst = 0`, `taxable_paise = total_paise`, `sac` null, `rate_percent = 0`,
  `title` = `Reimbursement of expenses`, `detail` = `Expenses at actual cost for <Month YYYY>`.
  Checks enforce this per kind.
- The one-issued-invoice-per-month unique index becomes per `(kind, service_month)`.

`public.service_invoice_items` (same tier): `id`, `invoice_id` → `service_invoices(id)` on delete
restrict, `position int` (1-based, unique per invoice), `section text` (event heading, 1–200),
`description text` (1–200), `amount_paise bigint > 0`. A reimbursement's `total_paise` must equal
the sum of its items (enforced in the issue function; a test proves it).

Numbering: `<series>/<fy>/<seq 4+ digits>`, where `fy` = `public.gst_financial_year()` of the
**invoice date** (April–March, e.g. `26-27`), and `seq` = 1 + the highest seq already used for
that series and year, cancelled ones included. Issued under the existing advisory lock.
*Builder's call:* reuse `consignment_counters` (widen its series check) or compute max under the
lock; either must be gap-free and never reuse a number.

Functions (`SECURITY DEFINER`, `search_path = ''`, service_role only):
- `service_invoice_issue(...)` keeps its signature and now writes `kind='tax'` and a `CBS/` number.
- New `service_reimbursement_issue(p_month text, p_items jsonb, p_buyer jsonb, p_actor uuid,
  p_today date default null)`; `p_items` = `[{section, description, amount_paise}]` in print order,
  1–50 items. Same date rules as the tax invoice (open from the month's last day until 00:00 IST on
  the 11th of next month; `NOT_YET`, `CLOSED_MONTH`, `ALREADY_INVOICED` per kind/month, `BAD_INPUT`).
- `service_invoice_cancel` unchanged (works for both kinds).

Data change in the same migration (runs once on production):
- Renumber 14/15/16 → `CBS/26-27/0001..0003`, setting `replaces_number` `14`/`15`/`16` and
  `replaces_date` = their invoice dates.
- Insert the three reimbursements and their items with the numbers, dates, items and `replaces_*`
  (`R9`/`R10`/`R11`) above; buyer snapshot = Cellstrat as on the tax invoices.
- The first migration (20261202120000) is already applied and must not be re-run on production;
  SQL tests load both in order on a fresh database.

SQL tests (extend `npm run db:test-service-invoices`): renumbered rows; reimbursements and items
match the table above; next tax number `CBS/26-27/0004`, next reimbursement `CBE/26-27/0004`;
FY rollover (a March 2027 invoice is `…/26-27/…`, April 2027 starts `…/27-28/0001`); cancelled
numbers not reused; items total check; kind/prefix checks; grants unchanged.

### Rules and config (TS)

- `ServiceInvoice` gains `kind`, `invoiceNumber: string`, `replaces: { number, date } | null`,
  `items: ServiceInvoiceItem[]` (empty for tax).
- `nextInvoiceable` works per kind and returns the next number as a string (`CBS/26-27/0004`),
  computed from the same rule as SQL (FY of the invoice date).
- Reimbursement filename `<Month YYYY> Reimbursement Invoice-Cellstrat.pdf`; tax unchanged.

### API

- `GET /api/admin/services/invoices` returns both kinds and `next: { tax, reimbursement }`.
- `POST /api/admin/services/invoices` unchanged for tax; new `POST
  /api/admin/services/reimbursements` body `{ month, items: [{ section, description, amountPaise }] }`.
- Cancel and PDF routes serve both kinds. All `requireAdmin()`, `private, no-store`.

### PDFs

- Tax PDF: `Invoice No.:` shows `CBS/26-27/0001`; when `replaces` is set, a line
  `Replaces invoice No. 14 dated 30.09.2026` under the invoice details (same size as the other lines).
- Reimbursement PDF: the layout in "Facts" above, same fonts, QR and bank box; `Replaces invoice
  No. R9 dated 30.09.2026` when set. Amount in words from the shared helper.

### Admin page `/admin/services`

- Two create cards: the tax card (as today) and a "Reimbursement for <Month YYYY>" card with an
  items editor: add an event heading, add items under it (description, amount in rupees), remove,
  live total; Issue with confirmation. Shown with the same open-window rules.
- One list of both kinds, newest first, each row showing kind, number, month, date, total, status,
  PDF, Cancel when allowed.

### PDF preview (owner's decision: before issuing and after)

- **Before issuing:** each create card (tax and reimbursement) has a **Preview** button. It shows
  the PDF exactly as it would be issued (the next number, invoice date, period, title/detail or
  items, totals, amount in words, bank box and QR) with a clear **"DRAFT – not issued"** banner, so
  mistakes are caught before a number is used up. Nothing is saved and no number is taken.
  New route `POST /api/admin/services/preview` (`requireAdmin()`, `private, no-store`, `noindex`)
  takes the same body as the matching issue route plus `kind`, validates it the same way, computes
  the next number and dates server-side from the stored invoices, and returns the PDF. The PDF code
  path is the one used for issued invoices, with a draft flag; a draft is never written anywhere.
- **After issuing:** tapping **PDF** on a listed invoice opens the same in-page preview (a sheet
  or dialog) with a **Download** button under it. Download fetches the PDF route with
  `?download=1`, which answers `Content-Disposition: attachment; filename="…"`; without it the route
  stays `inline` as today.
- **Viewer:** the PDF is rendered on the page with pdf.js (`pdfjs-dist`), loaded only on
  `/admin/services` (dynamic import), so it works on Android phones, where Chrome downloads PDFs
  instead of showing them. Fit to the page width; all pages shown (invoices are one page). The
  storefront bundle must not grow. The pdf.js worker is served from the app (not a CDN).
- The draft preview reflects the card's current fields; editing a field after previewing requires
  previewing again (the shown preview is cleared on edit).

### Sales register

- Tax invoices: unchanged logic; numbers now `CBS/…`, so "Documents issued" shows a `CBS/26-27`
  run. Months already exported (Sep, Oct) change number only — the CA amends GSTR-1.
- Reimbursements: new sheet **"Reimbursements (no GST)"** (number, date, recipient GSTIN, name,
  total, status, replaces) and a Summary block "Reimbursements (no GST — not in GST totals)" with
  count and amount. They add nothing to B2B, HSN, `combinedNet`, or Documents issued.
  *My call:* kept out of Documents issued (GSTR-1 table 13) because they are not tax invoices; the CA
  can ask to add them.
- The page preview shows a Reimbursements table under B2B.

### Housekeeping

- CLAUDE.md: service invoices section updated (series, kinds, reimbursements, replaces).
- `cellstrat-invoice` skill: both kinds are issued at `/admin/services`; the local script is kept
  only for documents before the app.
- Owner after deploy: download the six re-issued PDFs, send them to Cellstrat with a note that they
  replace 14–16 and R9–R11; tell the CA to amend Sep/Oct GSTR-1 invoice numbers.

## Release order

Migration first (it renumbers production rows), then `db:test-service-invoices`, `db:lint`,
`db:probe`, then the code, straight after (see "Decisions settled" below).

## Decisions settled after the builder check

- **Renumber in place, no cancelled copies.** The six rows keep their ids, dates and amounts; only
  `invoice_number` changes and the old number moves to `replaces_number`. The register lists only
  the new numbers (no "cancelled" or "Cancelled earlier" lines for 14/15/16 or R9–R11), which
  matches the CA amending the invoice number in GSTR-1 rather than cancelling. *My call.* To make
  the amendment easy, the register's B2B sheet and the Reimbursements sheet get a **Replaces**
  column (blank for new invoices). The "never reuse a number" rule is kept: the old plain numbers
  are never issued again, and the new series never reuses its own numbers.
- **Period** of R9–R11 is the whole month (`period_from` = 1st, `period_to` = invoice date), as
  printed on the PDFs. Kind attention: Vishal Singhal, Vivek Singhal (same as the tax invoices).
- **Dates and the financial year:** both kinds are always dated the last day of the service month,
  even when issued on the 1st–10th of the next month, so a March invoice issued on 5 April is dated
  31 March and numbered in `26-27`.
- **One reimbursement invoice per month**, holding any number of events (as R10 did). After a
  cancel, the month can be issued again with the next number, as for tax invoices. *My call.*
- **Amounts** are entered in rupees with up to 2 decimals, stored as paise, same as the tax card.
  *My call.*
- **`replaces_*` is set only by this migration's data change**; the page and API never set it.
  *My call.*
- **Release:** apply the migration, then push the code straight after. `/admin/services` and the
  sales register may error for the few minutes in between (admin pages only); no dual-format code.
  *My call.*

## Left to the builder

Counter mechanism (see above), component structure of the items editor, error copy, exact column
widths in the new sheet.
