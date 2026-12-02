-- Service invoices: the monthly Cellstrat GST tax invoice. Spec:
-- docs/superpowers/specs/2026-12-02-cellstrat-service-invoices-design.md.
-- Admin/internal tier (CLAUDE.md, Database Security Conventions): no grants to
-- anon/authenticated, RLS forced, no policies. Written only through
-- service_invoice_issue / service_invoice_cancel (service role), which
-- /api/admin/services/* calls after getUser() + isAdmin().
-- Idempotent, so scripts/sql/test-service-invoices.sql can load it again.

create table if not exists public.service_invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_number integer not null unique check (invoice_number >= 14),
  service_month text not null
    check (service_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' and service_month >= '2026-09'),
  invoice_date date not null,
  period_from date,
  period_to date not null,
  title text not null check (length(trim(title)) between 1 and 200),
  detail text not null check (length(trim(detail)) between 1 and 300),
  sac text not null default '998314',
  rate_percent numeric not null default 18,
  taxable_paise bigint not null check (taxable_paise > 0),
  cgst_paise bigint not null check (cgst_paise >= 0),
  sgst_paise bigint not null check (sgst_paise >= 0),
  igst_paise bigint not null check (igst_paise >= 0),
  total_paise bigint not null check (total_paise >= 0),
  buyer_legal_name text not null,
  buyer_gstin text not null check (buyer_gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  buyer_address text[] not null,
  buyer_state_code text not null,
  buyer_state_name text not null,
  buyer_attention text[] not null default '{}',
  status text not null default 'issued' check (status in ('issued', 'cancelled')),
  cancelled_at timestamptz,
  cancel_reason text,
  created_at timestamptz not null default now(),
  created_by uuid,
  constraint service_invoices_total_is_sum
    check (total_paise = taxable_paise + cgst_paise + sgst_paise + igst_paise),
  constraint service_invoices_cancel_consistent
    check ((status = 'cancelled') = (cancelled_at is not null))
);

create unique index if not exists service_invoices_one_issued_month
  on public.service_invoices (service_month) where status = 'issued';

alter table public.service_invoices enable row level security;
alter table public.service_invoices force row level security;
revoke all on table public.service_invoices from public, anon, authenticated;
grant select, insert, update on table public.service_invoices to service_role;

-- Seed: invoices already sent to Cellstrat (Sep-Nov 2026). Inserted directly:
-- the issue function's date rules would refuse these closed months.
insert into public.service_invoices (
  invoice_number, service_month, invoice_date, period_from, period_to, title, detail,
  taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise,
  buyer_legal_name, buyer_gstin, buyer_address, buyer_state_code, buyer_state_name, buyer_attention
)
select v.n, v.m, v.d, date_trunc('month', v.d)::date, v.d,
       'Reflexity AI – Architecture and Development',
       'Technical services (IT design and development) for ' || v.label,
       15000000, 1350000, 1350000, 0, 17700000,
       'CELLSTRAT INFORMATION SYSTEMS PVT LTD', '29AALCC1242J1ZK',
       array['WeWork Vaishnavi Signature, Outer Ring Road,', 'Bellandur, Bangalore 560103', 'Karnataka, India'],
       '29', 'Karnataka', array['Vishal Singhal', 'Vivek Singhal']
  from (values (14, '2026-09', date '2026-09-30', 'September 2026'),
               (15, '2026-10', date '2026-10-31', 'October 2026'),
               (16, '2026-11', date '2026-11-30', 'November 2026')) as v(n, m, d, label)
on conflict (invoice_number) do nothing;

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
  if exists (select 1 from public.service_invoices where service_month = p_month and status = 'issued') then
    raise exception 'ALREADY_INVOICED' using errcode = 'P0001';
  end if;

  -- 9% each, rounded half up to the paisa.
  v_cgst := round(p_taxable_paise * 9 / 100.0)::bigint;

  insert into public.service_invoices (
    invoice_number, service_month, invoice_date, period_from, period_to, title, detail,
    taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise,
    buyer_legal_name, buyer_gstin, buyer_address, buyer_state_code, buyer_state_name, buyer_attention,
    created_by
  )
  values (
    (select coalesce(max(invoice_number), 13) + 1 from public.service_invoices),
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

create or replace function public.service_invoice_cancel(
  p_id uuid,
  p_reason text,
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
  v_row public.service_invoices;
begin
  perform pg_advisory_xact_lock(hashtext('service_invoices'));

  select * into v_row from public.service_invoices where id = p_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_row.status = 'cancelled' then
    raise exception 'ALREADY_CANCELLED' using errcode = 'P0001';
  end if;
  -- Before 00:00 IST on the 11th of the month after the invoice date.
  if v_today >= (date_trunc('month', v_row.invoice_date::timestamp) + interval '1 month' + interval '10 days')::date then
    raise exception 'TOO_LATE' using errcode = 'P0001';
  end if;

  update public.service_invoices
     set status = 'cancelled', cancelled_at = now(), cancel_reason = nullif(trim(p_reason), '')
   where id = p_id
  returning * into v_row;
  return v_row;
end $$;

revoke all on function public.service_invoice_issue(text, bigint, text, text, jsonb, uuid, date)
  from public, anon, authenticated;
revoke all on function public.service_invoice_cancel(uuid, text, uuid, date)
  from public, anon, authenticated;
grant execute on function public.service_invoice_issue(text, bigint, text, text, jsonb, uuid, date) to service_role;
grant execute on function public.service_invoice_cancel(uuid, text, uuid, date) to service_role;
