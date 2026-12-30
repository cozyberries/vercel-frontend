-- Service invoices: a month can be issued on any of its last 7 days.
--
-- Until now public.service_invoice_issue and public.service_reimbursement_issue
-- refused a month before its last day (NOT_YET). The owner needs the invoice in
-- the last week of the month, so both now open 6 days before the last day
-- (25 Dec for December, 22 Feb for a 28-day February). Nothing else changes:
-- the invoice is still dated the last day of the service month, the period still
-- runs from the 1st to that day, the number comes from that date's financial
-- year, and the month still closes at 00:00 IST on the 11th of the next month.
--
-- Only the NOT_YET line differs from 20261202140000_service_invoice_series.sql.
-- `create or replace` keeps the existing grants (service_role only); the
-- revoke/grant lines at the end restate them. Safe to run more than once.
-- Mirror: serviceOpensOn() in lib/service-invoices/rules.ts.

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
  -- Open from 6 days before the last day (the month's last 7 days).
  if v_today < v_last - 6 then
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

-- Reimbursement invoice: same window.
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
  -- Open from 6 days before the last day (the month's last 7 days).
  if v_today < v_last - 6 then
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

revoke all on function public.service_invoice_issue(text, bigint, text, text, jsonb, uuid, date)
  from public, anon, authenticated;
revoke all on function public.service_reimbursement_issue(text, jsonb, jsonb, uuid, date)
  from public, anon, authenticated;
grant execute on function public.service_invoice_issue(text, bigint, text, text, jsonb, uuid, date) to service_role;
grant execute on function public.service_reimbursement_issue(text, jsonb, jsonb, uuid, date) to service_role;
