-- Service invoices: CBS/CBE number series, reimbursement invoices, PDF items.
-- Specs: docs/superpowers/specs/2026-12-02-cellstrat-service-invoices-design.md and
-- docs/superpowers/specs/2026-12-02-service-invoice-series-and-reimbursements-design.md.
-- Tier: admin/internal (no grants to anon/authenticated, RLS forced, no policies);
-- service_invoice_items follows the same rule. Written only through
-- service_invoice_issue / service_reimbursement_issue / service_invoice_cancel
-- (service role), which /api/admin/services/* calls after getUser() + isAdmin().
-- Run AFTER 20261202120000_service_invoices.sql, which must not be re-run on
-- production once this one has been applied (it would not undo this).
-- Idempotent: a second load changes nothing.

-- 1. Number becomes text "<series>/<fy>/<seq>"; the old integers 14-16 are
--    re-issued as CBS/26-27/0001-0003 and keep their old number in replaces_*.
alter table public.service_invoices drop constraint if exists service_invoices_invoice_number_check;
do $$
begin
  if (select data_type from information_schema.columns
       where table_schema = 'public' and table_name = 'service_invoices'
         and column_name = 'invoice_number') = 'integer' then
    alter table public.service_invoices alter column invoice_number type text using invoice_number::text;
  end if;
end $$;

alter table public.service_invoices
  add column if not exists kind text not null default 'tax',
  add column if not exists replaces_number text,
  add column if not exists replaces_date date;
alter table public.service_invoices alter column sac drop not null;

update public.service_invoices
   set replaces_number = invoice_number,
       replaces_date = invoice_date,
       invoice_number = case invoice_number
         when '14' then 'CBS/26-27/0001'
         when '15' then 'CBS/26-27/0002'
         when '16' then 'CBS/26-27/0003' end
 where invoice_number in ('14', '15', '16');

alter table public.service_invoices drop constraint if exists service_invoices_kind_check;
alter table public.service_invoices add constraint service_invoices_kind_check
  check (kind in ('tax', 'reimbursement'));
alter table public.service_invoices drop constraint if exists service_invoices_number_format;
alter table public.service_invoices add constraint service_invoices_number_format
  check (invoice_number ~ '^(CBS|CBE)/[0-9]{2}-[0-9]{2}/[0-9]{4,}$'
         and (kind = 'tax') = (invoice_number like 'CBS/%'));
alter table public.service_invoices drop constraint if exists service_invoices_replaces_both;
alter table public.service_invoices add constraint service_invoices_replaces_both
  check ((replaces_number is null) = (replaces_date is null));
alter table public.service_invoices drop constraint if exists service_invoices_kind_values;
alter table public.service_invoices add constraint service_invoices_kind_values
  check (case kind
           when 'tax' then sac is not null
           else sac is null and rate_percent = 0
                and cgst_paise = 0 and sgst_paise = 0 and igst_paise = 0
                and taxable_paise = total_paise
         end);

drop index if exists public.service_invoices_one_issued_month;
create unique index if not exists service_invoices_one_issued_kind_month
  on public.service_invoices (kind, service_month) where status = 'issued';

-- 2. Lines of a reimbursement invoice, printed as sections on the PDF.
create table if not exists public.service_invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.service_invoices(id) on delete restrict,
  position int not null check (position >= 1),
  section text not null check (length(section) between 1 and 200),
  description text not null check (length(description) between 1 and 200),
  amount_paise bigint not null check (amount_paise > 0),
  unique (invoice_id, position)
);
alter table public.service_invoice_items enable row level security;
alter table public.service_invoice_items force row level security;
revoke all on table public.service_invoice_items from public, anon, authenticated;
grant select, insert, update on table public.service_invoice_items to service_role;

-- 3. Re-issued reimbursement invoices R9-R11 (closed months: inserted directly,
--    buyer snapshot copied from the tax invoice of the same month).
insert into public.service_invoices (
  invoice_number, kind, service_month, invoice_date, period_from, period_to, title, detail,
  sac, rate_percent, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise,
  buyer_legal_name, buyer_gstin, buyer_address, buyer_state_code, buyer_state_name, buyer_attention,
  replaces_number, replaces_date
)
select v.num, 'reimbursement', t.service_month, t.invoice_date, t.period_from, t.period_to,
       'Reimbursement of expenses',
       'Expenses at actual cost for ' || v.label,
       null, 0, v.total, 0, 0, 0, v.total,
       t.buyer_legal_name, t.buyer_gstin, t.buyer_address, t.buyer_state_code, t.buyer_state_name, t.buyer_attention,
       v.old, t.invoice_date
  from (values ('CBS/26-27/0001', 'CBE/26-27/0001', 'R9',  'September 2026', 216300::bigint),
               ('CBS/26-27/0002', 'CBE/26-27/0002', 'R10', 'October 2026',   524500::bigint),
               ('CBS/26-27/0003', 'CBE/26-27/0003', 'R11', 'November 2026',  220100::bigint))
       as v(tax, num, old, label, total)
  join public.service_invoices t on t.invoice_number = v.tax
on conflict (invoice_number) do nothing;

insert into public.service_invoice_items (invoice_id, position, section, description, amount_paise)
select i.id, v.pos, v.section, v.descr, v.amt
  from (values
    ('CBE/26-27/0001', 1, 'Reflexity AI – In-person Meetup (23.09.2026)', 'Fuel + Parking charges', 100000::bigint),
    ('CBE/26-27/0001', 2, 'Reflexity AI – In-person Meetup (23.09.2026)', 'Snacks & Refreshments (₹770 + ₹393)', 116300::bigint),
    ('CBE/26-27/0002', 1, 'Reflexity AI – In-person Meetup (26.10.2026)', 'Fuel + Parking charges', 100000::bigint),
    ('CBE/26-27/0002', 2, 'VTPL Client Visit (28.10.2026)', 'Lunch', 199500::bigint),
    ('CBE/26-27/0002', 3, 'VTPL Client Visit (28.10.2026)', 'Fuel + Toll (₹2,000 + ₹250)', 225000::bigint),
    ('CBE/26-27/0003', 1, 'Reflexity AI – In-person Meetup (18.11.2026)', 'Chai + Snacks', 120100::bigint),
    ('CBE/26-27/0003', 2, 'Reflexity AI – In-person Meetup (18.11.2026)', 'Fuel + Parking charges', 100000::bigint))
       as v(num, pos, section, descr, amt)
  join public.service_invoices i on i.invoice_number = v.num
on conflict (invoice_id, position) do nothing;

-- 4. Next number in a series: 1 + the highest used for that series and financial
--    year (cancelled included), so a number is never reused.
create or replace function public.service_next_number(p_series text, p_invoice_date date)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fy text;
  v_seq bigint;
begin
  perform pg_advisory_xact_lock(hashtext('service_invoices'));
  if p_series is null or p_series not in ('CBS', 'CBE') or p_invoice_date is null then
    raise exception 'BAD_INPUT' using errcode = 'P0001';
  end if;
  v_fy := public.gst_financial_year(p_invoice_date::timestamp at time zone 'Asia/Kolkata');
  select coalesce(max(substring(invoice_number from '/([0-9]+)$')::bigint), 0) + 1
    into v_seq
    from public.service_invoices
   where invoice_number like p_series || '/' || v_fy || '/%';
  return p_series || '/' || v_fy || '/' || lpad(v_seq::text, greatest(4, length(v_seq::text)), '0');
end $$;

-- 5. Tax invoice: same rules as before, now numbered CBS/<fy>/<seq>.
create or replace function public.service_invoice_issue(
  p_month text,
  p_taxable_paise bigint,
  p_title text,
  p_detail text,
  p_buyer jsonb,
  p_actor uuid,
  p_today date default null
)
returns public.service_invoices
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := coalesce(p_today, (now() at time zone 'Asia/Kolkata')::date);
  v_first date;
  v_last date;
  v_first_open date;
  v_cgst bigint;
  v_row public.service_invoices;
begin
  perform pg_advisory_xact_lock(hashtext('service_invoices'));

  if p_month is null or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' or p_month < '2026-09' then
    raise exception 'BAD_MONTH' using errcode = 'P0001';
  end if;
  if p_taxable_paise is null or p_taxable_paise < 1 or p_taxable_paise > 10000000000
     or p_title is null or length(trim(p_title)) not between 1 and 200
     or p_detail is null or length(trim(p_detail)) not between 1 and 300
     or p_buyer is null or jsonb_typeof(p_buyer) <> 'object' then
    raise exception 'BAD_INPUT' using errcode = 'P0001';
  end if;
  if p_buyer ->> 'state_code' is distinct from '29' then
    raise exception 'BAD_BUYER_STATE' using errcode = 'P0001';
  end if;

  v_first := (p_month || '-01')::date;
  v_last := (v_first + interval '1 month' - interval '1 day')::date;
  if v_today < v_last then
    raise exception 'NOT_YET' using errcode = 'P0001';
  end if;
  -- Same rule as public.consignment_first_open_day(), from v_today.
  v_first_open := case when extract(day from v_today) <= 10
                       then (date_trunc('month', v_today::timestamp) - interval '1 month')::date
                       else date_trunc('month', v_today::timestamp)::date end;
  if v_last < v_first_open then
    raise exception 'CLOSED_MONTH' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.service_invoices
              where kind = 'tax' and service_month = p_month and status = 'issued') then
    raise exception 'ALREADY_INVOICED' using errcode = 'P0001';
  end if;

  -- 9% each, rounded half up to the paisa.
  v_cgst := round(p_taxable_paise * 9 / 100.0)::bigint;

  insert into public.service_invoices (
    invoice_number, kind, service_month, invoice_date, period_from, period_to, title, detail,
    taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise,
    buyer_legal_name, buyer_gstin, buyer_address, buyer_state_code, buyer_state_name, buyer_attention,
    created_by
  )
  values (
    public.service_next_number('CBS', v_last), 'tax',
    p_month, v_last, v_first, v_last, trim(p_title), trim(p_detail),
    p_taxable_paise, v_cgst, v_cgst, 0, p_taxable_paise + 2 * v_cgst,
    p_buyer ->> 'legal_name', p_buyer ->> 'gstin',
    array(select jsonb_array_elements_text(coalesce(p_buyer -> 'address', '[]'::jsonb))),
    p_buyer ->> 'state_code', p_buyer ->> 'state_name',
    array(select jsonb_array_elements_text(coalesce(p_buyer -> 'attention', '[]'::jsonb))),
    p_actor
  )
  returning * into v_row;
  return v_row;
end $$;

-- 6. Reimbursement invoice: expenses at actual cost, no GST, itemised.
create or replace function public.service_reimbursement_issue(
  p_month text,
  p_items jsonb,
  p_buyer jsonb,
  p_actor uuid,
  p_today date default null
)
returns public.service_invoices
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := coalesce(p_today, (now() at time zone 'Asia/Kolkata')::date);
  v_first date;
  v_last date;
  v_first_open date;
  v_total bigint := 0;
  v_item jsonb;
  v_pos int := 0;
  v_row public.service_invoices;
begin
  perform pg_advisory_xact_lock(hashtext('service_invoices'));

  if p_month is null or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' or p_month < '2026-09' then
    raise exception 'BAD_MONTH' using errcode = 'P0001';
  end if;
  if p_buyer is null or jsonb_typeof(p_buyer) <> 'object'
     or p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) not between 1 and 50 then
    raise exception 'BAD_INPUT' using errcode = 'P0001';
  end if;
  for v_item in select * from jsonb_array_elements(p_items) loop
    if jsonb_typeof(v_item) <> 'object'
       or jsonb_typeof(v_item -> 'section') is distinct from 'string'
       or jsonb_typeof(v_item -> 'description') is distinct from 'string'
       or length(trim(v_item ->> 'section')) not between 1 and 200
       or length(trim(v_item ->> 'description')) not between 1 and 200
       or jsonb_typeof(v_item -> 'amount_paise') is distinct from 'number'
       or (v_item ->> 'amount_paise') !~ '^[0-9]{1,11}$'
       or (v_item ->> 'amount_paise')::bigint < 1 then
      raise exception 'BAD_INPUT' using errcode = 'P0001';
    end if;
    v_total := v_total + (v_item ->> 'amount_paise')::bigint;
  end loop;
  if p_buyer ->> 'state_code' is distinct from '29' then
    raise exception 'BAD_BUYER_STATE' using errcode = 'P0001';
  end if;

  v_first := (p_month || '-01')::date;
  v_last := (v_first + interval '1 month' - interval '1 day')::date;
  if v_today < v_last then
    raise exception 'NOT_YET' using errcode = 'P0001';
  end if;
  v_first_open := case when extract(day from v_today) <= 10
                       then (date_trunc('month', v_today::timestamp) - interval '1 month')::date
                       else date_trunc('month', v_today::timestamp)::date end;
  if v_last < v_first_open then
    raise exception 'CLOSED_MONTH' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.service_invoices
              where kind = 'reimbursement' and service_month = p_month and status = 'issued') then
    raise exception 'ALREADY_INVOICED' using errcode = 'P0001';
  end if;

  insert into public.service_invoices (
    invoice_number, kind, service_month, invoice_date, period_from, period_to, title, detail,
    sac, rate_percent, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise,
    buyer_legal_name, buyer_gstin, buyer_address, buyer_state_code, buyer_state_name, buyer_attention,
    created_by
  )
  values (
    public.service_next_number('CBE', v_last), 'reimbursement',
    p_month, v_last, v_first, v_last, 'Reimbursement of expenses',
    'Expenses at actual cost for ' || to_char(v_first, 'FMMonth YYYY'),
    null, 0, v_total, 0, 0, 0, v_total,
    p_buyer ->> 'legal_name', p_buyer ->> 'gstin',
    array(select jsonb_array_elements_text(coalesce(p_buyer -> 'address', '[]'::jsonb))),
    p_buyer ->> 'state_code', p_buyer ->> 'state_name',
    array(select jsonb_array_elements_text(coalesce(p_buyer -> 'attention', '[]'::jsonb))),
    p_actor
  )
  returning * into v_row;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_pos := v_pos + 1;
    insert into public.service_invoice_items (invoice_id, position, section, description, amount_paise)
    values (v_row.id, v_pos, trim(v_item ->> 'section'), trim(v_item ->> 'description'),
            (v_item ->> 'amount_paise')::bigint);
  end loop;
  return v_row;
end $$;

revoke all on function public.service_next_number(text, date) from public, anon, authenticated;
revoke all on function public.service_invoice_issue(text, bigint, text, text, jsonb, uuid, date)
  from public, anon, authenticated;
revoke all on function public.service_reimbursement_issue(text, jsonb, jsonb, uuid, date)
  from public, anon, authenticated;
grant execute on function public.service_next_number(text, date) to service_role;
grant execute on function public.service_invoice_issue(text, bigint, text, text, jsonb, uuid, date) to service_role;
grant execute on function public.service_reimbursement_issue(text, jsonb, jsonb, uuid, date) to service_role;
