-- Behavioural tests for the service invoices migration. Loads it inside one
-- transaction, runs every assertion, then rolls back, so it mutates nothing.
-- Prints 'PASS <name>' or 'FAIL <name>: <reason>' per assertion.
-- Each case runs in a plpgsql sub-block that is rolled back by a sentinel
-- exception, so cases are independent of each other.
\set ON_ERROR_STOP on

-- Both migrations are one-shot: 20261202120000 seeds invoice number '14' (text
-- numbers rejected after the second), and 20261202140000 would duplicate its
-- renumbered rows. When the second is already applied (invoice_number is text),
-- load neither; the assertions then run against what is there.
select exists (
  select 1 from information_schema.columns
   where table_schema = 'public' and table_name = 'service_invoices'
     and column_name = 'invoice_number' and data_type = 'text'
) as already_migrated \gset

begin;

do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if not exists (select 1 from pg_roles where rolname = r) then
      execute format('create role %I nologin', r);
    end if;
  end loop;
end $$;

-- Bare Postgres has no public.gst_financial_year (Supabase does, from the
-- stall-pickup migration); define it only when missing, same body.
do $$
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.proname = 'gst_financial_year') then
    create function public.gst_financial_year(p_at timestamptz)
    returns text language sql stable set search_path = ''
    as $f$
      select lpad((s.y % 100)::text, 2, '0') || '-' || lpad(((s.y + 1) % 100)::text, 2, '0')
        from (select extract(year from ((p_at at time zone 'Asia/Kolkata') - interval '3 months'))::int as y) s
    $f$;
  end if;
end $$;

-- Production order: the first migration, then the series one.
\if :already_migrated
  \echo 'service invoices already migrated: skipping both migration files'
\else
  \ir ../../supabase/migrations/20261202120000_service_invoices.sql
  \ir ../../supabase/migrations/20261202140000_service_invoice_series.sql
\endif

create temporary table t_result(name text, ok boolean, reason text) on commit drop;

-- Runs p_sql in a subtransaction; returns the error text, or null on success.
create function pg_temp.err(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlerrm;
end $$;

create function pg_temp.buyer(p_state text default '29') returns jsonb language sql as $$
  select jsonb_build_object(
    'legal_name', 'CELLSTRAT INFORMATION SYSTEMS PVT LTD',
    'gstin', '29AALCC1242J1ZK',
    'address', jsonb_build_array('WeWork Vaishnavi Signature, Outer Ring Road,', 'Bellandur, Bangalore 560103', 'Karnataka, India'),
    'state_code', p_state,
    'state_name', 'Karnataka',
    'attention', jsonb_build_array('Vishal Singhal', 'Vivek Singhal'))
$$;

-- Calls service_invoice_issue; returns the error text or null.
create function pg_temp.issue_err(p_month text, p_taxable bigint, p_today date,
                                  p_title text default 'Reflexity AI', p_state text default '29')
returns text language sql as $$
  select pg_temp.err(format(
    'select public.service_invoice_issue(%L, %s, %L, %L, %L::jsonb, gen_random_uuid(), %L)',
    p_month, p_taxable, p_title, 'Technical services', pg_temp.buyer(p_state)::text, p_today))
$$;

-- Collects one result so a rolled-back case can carry it out (a temp table
-- insert would be rolled back with the case).
create function pg_temp.r(p_name text, p_ok boolean, p_reason text) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('name', p_name, 'ok', p_ok, 'reason', p_reason))
$$;

-- Re-issued rows ----------------------------------------------------------------
do $$
declare v_n int; v_rows text; v_amts text; v_buyer text; v_nonrepl int; r record;
begin
  select count(*) into v_n from public.service_invoices;
  insert into t_result values ('seed_six_rows', v_n = 6, 'count=' || v_n);

  select string_agg(format('%s|%s|%s|%s|%s|%s|%s', invoice_number, kind, service_month, invoice_date,
                           total_paise, replaces_number, replaces_date), ';' order by invoice_number)
    into v_rows from public.service_invoices;
  insert into t_result values ('seed_numbers_kinds_dates_totals_replaces',
    v_rows = 'CBE/26-27/0001|reimbursement|2026-09|2026-09-30|216300|R9|2026-09-30;'
          || 'CBE/26-27/0002|reimbursement|2026-10|2026-10-31|524500|R10|2026-10-31;'
          || 'CBE/26-27/0003|reimbursement|2026-11|2026-11-30|220100|R11|2026-11-30;'
          || 'CBS/26-27/0001|tax|2026-09|2026-09-30|17700000|14|2026-09-30;'
          || 'CBS/26-27/0002|tax|2026-10|2026-10-31|17700000|15|2026-10-31;'
          || 'CBS/26-27/0003|tax|2026-11|2026-11-30|17700000|16|2026-11-30',
    'rows=' || coalesce(v_rows, 'null'));

  select string_agg(distinct format('%s/%s/%s/%s', taxable_paise, cgst_paise, sgst_paise, igst_paise), ';')
    into v_amts from public.service_invoices where kind = 'tax';
  insert into t_result values ('seed_tax_amounts', v_amts = '15000000/1350000/1350000/0', 'amounts=' || v_amts);

  select string_agg(distinct format('%s|%s|%s|%s|%s', title, sac is null, rate_percent, cgst_paise + sgst_paise + igst_paise,
                                    taxable_paise = total_paise), ';')
    into v_amts from public.service_invoices where kind = 'reimbursement';
  insert into t_result values ('seed_reimbursement_values',
    v_amts = 'Reimbursement of expenses|t|0|0|t', 'values=' || v_amts);

  select string_agg(detail, ';' order by invoice_number) into v_amts from public.service_invoices;
  insert into t_result values ('seed_details',
    v_amts = 'Expenses at actual cost for September 2026;Expenses at actual cost for October 2026;'
          || 'Expenses at actual cost for November 2026;'
          || 'Technical services (IT design and development) for September 2026;'
          || 'Technical services (IT design and development) for October 2026;'
          || 'Technical services (IT design and development) for November 2026',
    'details=' || coalesce(v_amts, 'null'));

  select string_agg(distinct buyer_gstin || '|' || buyer_attention::text, ';') into v_buyer from public.service_invoices;
  insert into t_result values ('seed_buyer', v_buyer = '29AALCC1242J1ZK|{"Vishal Singhal","Vivek Singhal"}', 'buyer=' || coalesce(v_buyer, 'null'));

  select count(*) into v_nonrepl from public.service_invoices
   where period_from <> date_trunc('month', invoice_date)::date or period_to <> invoice_date;
  insert into t_result values ('seed_period_whole_month', v_nonrepl = 0, 'bad=' || v_nonrepl);
end $$;

-- Items ------------------------------------------------------------------------
do $$
declare v_items text; v_bad int; v_n int;
begin
  select string_agg(format('%s|%s|%s', position, section, description || '|' || amount_paise), ';' order by position)
    into v_items from public.service_invoice_items i
    join public.service_invoices s on s.id = i.invoice_id where s.invoice_number = 'CBE/26-27/0002';
  insert into t_result values ('items_r10_in_order',
    v_items = '1|Reflexity AI – In-person Meetup (26.10.2026)|Fuel + Parking charges|100000;'
           || '2|VTPL Client Visit (28.10.2026)|Lunch|199500;'
           || '3|VTPL Client Visit (28.10.2026)|Fuel + Toll (₹2,000 + ₹250)|225000',
    'items=' || coalesce(v_items, 'null'));

  select count(*) into v_bad from public.service_invoices s
   where s.kind = 'reimbursement'
     and s.total_paise <> (select coalesce(sum(amount_paise), 0) from public.service_invoice_items where invoice_id = s.id);
  insert into t_result values ('items_sum_equals_total', v_bad = 0, 'bad=' || v_bad);

  select count(*) into v_n from public.service_invoice_items;
  insert into t_result values ('items_seven_rows', v_n = 7, 'count=' || v_n);
end $$;

-- Loading the series migration a second time changes nothing.
\ir ../../supabase/migrations/20261202140000_service_invoice_series.sql
insert into t_result
select 'migration_idempotent',
       (select count(*) from public.service_invoices) = 6 and (select count(*) from public.service_invoice_items) = 7,
       format('invoices=%s items=%s', (select count(*) from public.service_invoices), (select count(*) from public.service_invoice_items));

-- Then the last-week migration, as in production. It only replaces the two issue
-- functions, and it has to come after every load of the series migration, which
-- would put the last-day-only rule back.
\ir ../../supabase/migrations/20261230120000_service_invoice_last_week.sql

-- Issue ----------------------------------------------------------------------
do $$
declare v jsonb := '[]'; r public.service_invoices;
begin
  begin
    r := public.service_invoice_issue('2026-12', 15000000, 'Reflexity AI', 'Technical services', pg_temp.buyer(), gen_random_uuid(), '2026-12-31');
    v := v || pg_temp.r('issue_number_cbs_0004', r.invoice_number = 'CBS/26-27/0004' and r.kind = 'tax', 'number=' || r.invoice_number);
    v := v || pg_temp.r('issue_dated_last_day', r.invoice_date = '2026-12-31', 'date=' || r.invoice_date);
    v := v || pg_temp.r('issue_period', r.period_from = '2026-12-01' and r.period_to = '2026-12-31',
      format('%s..%s', r.period_from, r.period_to));
    v := v || pg_temp.r('issue_tax_9_percent_each', r.cgst_paise = 1350000 and r.sgst_paise = 1350000 and r.igst_paise = 0,
      format('%s/%s/%s', r.cgst_paise, r.sgst_paise, r.igst_paise));
    raise exception 'case_rollback';
  exception when others then
    if sqlerrm <> 'case_rollback' then v := v || pg_temp.r('issue_december', false, sqlerrm); end if;
  end;
  insert into t_result select x ->> 'name', (x ->> 'ok')::boolean, x ->> 'reason' from jsonb_array_elements(v) x;
end $$;

do $$
declare v jsonb := '[]'; r public.service_invoices;
begin
  begin
    r := public.service_invoice_issue('2026-12', 15000050, 'Reflexity AI', 'Technical services', pg_temp.buyer(), gen_random_uuid(), '2026-12-31');
    v := v || pg_temp.r('odd_amount_rounds_half_up', r.cgst_paise = 1350005 and r.sgst_paise = 1350005,
      format('%s/%s', r.cgst_paise, r.sgst_paise));
    v := v || pg_temp.r('odd_amount_total', r.total_paise = 15000050 + 2700010, 'total=' || r.total_paise);
    raise exception 'case_rollback';
  exception when others then
    if sqlerrm <> 'case_rollback' then v := v || pg_temp.r('odd_amount', false, sqlerrm); end if;
  end;
  insert into t_result select x ->> 'name', (x ->> 'ok')::boolean, x ->> 'reason' from jsonb_array_elements(v) x;
end $$;

-- Refusals ---------------------------------------------------------------------
do $$
declare v jsonb := '[]'; e text;
begin
  e := pg_temp.issue_err('2026-12', 15000000, '2026-12-24');
  v := v || pg_temp.r('not_yet_before_last_7_days', e = 'NOT_YET', coalesce(e, 'accepted'));
  e := pg_temp.issue_err('2027-02', 15000000, '2027-02-21');
  v := v || pg_temp.r('not_yet_before_last_7_days_february', e = 'NOT_YET', coalesce(e, 'accepted'));

  e := pg_temp.issue_err('2026-12', 15000000, '2027-01-11');
  v := v || pg_temp.r('closed_month_from_the_11th', e = 'CLOSED_MONTH', coalesce(e, 'accepted'));

  e := pg_temp.issue_err('2026-12', 15000000, '2027-01-10');
  v := v || pg_temp.r('open_until_the_10th', e is null, coalesce(e, 'ok'));
  raise exception 'case_rollback';
exception when others then
  if sqlerrm <> 'case_rollback' then v := v || pg_temp.r('refusals_a', false, sqlerrm); end if;
  insert into t_result select x ->> 'name', (x ->> 'ok')::boolean, x ->> 'reason' from jsonb_array_elements(v) x;
end $$;

do $$
declare e text;
begin
  e := pg_temp.issue_err('2026-11', 15000000, '2026-11-30');
  insert into t_result values ('already_invoiced', e = 'ALREADY_INVOICED', coalesce(e, 'accepted'));

  e := pg_temp.issue_err('2026-08', 15000000, '2026-12-31');
  insert into t_result values ('bad_month_before_2026_09', e = 'BAD_MONTH', coalesce(e, 'accepted'));
  e := pg_temp.issue_err('2026-13', 15000000, '2026-12-31');
  insert into t_result values ('bad_month_13', e = 'BAD_MONTH', coalesce(e, 'accepted'));

  e := pg_temp.issue_err('2026-12', 0, '2026-12-31');
  insert into t_result values ('bad_input_zero_amount', e = 'BAD_INPUT', coalesce(e, 'accepted'));
  e := pg_temp.issue_err('2026-12', 15000000, '2026-12-31', '');
  insert into t_result values ('bad_input_empty_title', e = 'BAD_INPUT', coalesce(e, 'accepted'));

  e := pg_temp.issue_err('2026-12', 15000000, '2026-12-31', 'Reflexity AI', '27');
  insert into t_result values ('bad_buyer_state', e = 'BAD_BUYER_STATE', coalesce(e, 'accepted'));
end $$;

-- Cancel -----------------------------------------------------------------------
do $$
declare v jsonb := '[]'; r public.service_invoices; c public.service_invoices; e text;
begin
  begin
    r := public.service_invoice_issue('2026-12', 15000000, 'Reflexity AI', 'Technical services', pg_temp.buyer(), gen_random_uuid(), '2026-12-31');
    c := public.service_invoice_cancel(r.id, 'Wrong amount', gen_random_uuid(), '2027-01-10');
    v := v || pg_temp.r('cancel_marks_cancelled',
      c.status = 'cancelled' and c.cancelled_at is not null and c.cancel_reason = 'Wrong amount',
      format('%s/%s', c.status, c.cancel_reason));

    r := public.service_invoice_issue('2026-12', 15000000, 'Reflexity AI', 'Technical services', pg_temp.buyer(), gen_random_uuid(), '2027-01-10');
    v := v || pg_temp.r('reissue_after_cancel_takes_next_number', r.invoice_number = 'CBS/26-27/0005', 'number=' || r.invoice_number);

    e := pg_temp.err(format('select public.service_invoice_cancel(%L, ''x'', gen_random_uuid(), ''2027-01-10'')', c.id));
    v := v || pg_temp.r('cancel_twice_refused', e = 'ALREADY_CANCELLED', coalesce(e, 'accepted'));
    raise exception 'case_rollback';
  exception when others then
    if sqlerrm <> 'case_rollback' then v := v || pg_temp.r('cancel_sequence', false, sqlerrm); end if;
  end;
  insert into t_result select x ->> 'name', (x ->> 'ok')::boolean, x ->> 'reason' from jsonb_array_elements(v) x;
end $$;

do $$
declare e text; v_id uuid;
begin
  select id into v_id from public.service_invoices where invoice_number = 'CBS/26-27/0003';
  e := pg_temp.err(format('select public.service_invoice_cancel(%L, ''x'', gen_random_uuid(), ''2026-12-11'')', v_id));
  insert into t_result values ('cancel_too_late_on_the_11th', e = 'TOO_LATE', coalesce(e, 'accepted'));

  e := pg_temp.err('select public.service_invoice_cancel(gen_random_uuid(), ''x'', gen_random_uuid(), ''2026-12-11'')');
  insert into t_result values ('cancel_unknown_id', e = 'NOT_FOUND', coalesce(e, 'accepted'));
end $$;

-- Reimbursement issue ------------------------------------------------------------
create function pg_temp.items(p_amount bigint default 100000) returns jsonb language sql as $$
  select jsonb_build_array(
    jsonb_build_object('section', 'Meetup', 'description', 'Fuel', 'amount_paise', p_amount),
    jsonb_build_object('section', 'Meetup', 'description', 'Snacks', 'amount_paise', 50000))
$$;

create function pg_temp.reimb_err(p_month text, p_items jsonb, p_today date, p_state text default '29')
returns text language sql as $$
  select pg_temp.err(format(
    'select public.service_reimbursement_issue(%L, %L::jsonb, %L::jsonb, gen_random_uuid(), %L)',
    p_month, p_items::text, pg_temp.buyer(p_state)::text, p_today))
$$;

do $$
declare v jsonb := '[]'; r public.service_invoices; e text; v_items text; c public.service_invoices;
begin
  begin
    r := public.service_reimbursement_issue('2026-12', pg_temp.items(), pg_temp.buyer(), gen_random_uuid(), '2026-12-31');
    v := v || pg_temp.r('reimb_next_number_cbe_0004', r.invoice_number = 'CBE/26-27/0004' and r.kind = 'reimbursement',
      'number=' || r.invoice_number);
    v := v || pg_temp.r('reimb_values', r.total_paise = 150000 and r.taxable_paise = 150000 and r.cgst_paise = 0
      and r.sgst_paise = 0 and r.igst_paise = 0 and r.sac is null and r.rate_percent = 0
      and r.title = 'Reimbursement of expenses' and r.detail = 'Expenses at actual cost for December 2026',
      format('%s/%s/%s', r.total_paise, r.title, r.detail));
    v := v || pg_temp.r('reimb_dated_last_day_whole_period', r.invoice_date = '2026-12-31'
      and r.period_from = '2026-12-01' and r.period_to = '2026-12-31', format('%s %s..%s', r.invoice_date, r.period_from, r.period_to));
    v := v || pg_temp.r('reimb_no_replaces', r.replaces_number is null and r.replaces_date is null, '');
    select string_agg(position || ':' || description || ':' || amount_paise, ',' order by position) into v_items
      from public.service_invoice_items where invoice_id = r.id;
    v := v || pg_temp.r('reimb_items_positions', v_items = '1:Fuel:100000,2:Snacks:50000', 'items=' || coalesce(v_items, 'null'));

    e := pg_temp.reimb_err('2026-12', pg_temp.items(), '2026-12-31');
    v := v || pg_temp.r('reimb_already_invoiced', e = 'ALREADY_INVOICED', coalesce(e, 'accepted'));

    -- a tax invoice for the same month is independent of it
    v := v || pg_temp.r('reimb_and_tax_same_month_allowed', pg_temp.issue_err('2026-12', 15000000, '2026-12-31') is null, '');

    c := public.service_invoice_cancel(r.id, 'Wrong amount', gen_random_uuid(), '2027-01-10');
    v := v || pg_temp.r('reimb_cancel_works', c.status = 'cancelled', c.status);
    r := public.service_reimbursement_issue('2026-12', pg_temp.items(), pg_temp.buyer(), gen_random_uuid(), '2027-01-10');
    v := v || pg_temp.r('reimb_reissue_after_cancel_cbe_0005', r.invoice_number = 'CBE/26-27/0005', 'number=' || r.invoice_number);
    raise exception 'case_rollback';
  exception when others then
    if sqlerrm <> 'case_rollback' then v := v || pg_temp.r('reimb_sequence', false, sqlerrm); end if;
  end;
  insert into t_result select x ->> 'name', (x ->> 'ok')::boolean, x ->> 'reason' from jsonb_array_elements(v) x;
end $$;

do $$
declare e text;
begin
  e := pg_temp.reimb_err('2026-12', '[]'::jsonb, '2026-12-31');
  insert into t_result values ('reimb_bad_input_empty_items', e = 'BAD_INPUT', coalesce(e, 'accepted'));
  e := pg_temp.reimb_err('2026-12', pg_temp.items(0), '2026-12-31');
  insert into t_result values ('reimb_bad_input_zero_amount', e = 'BAD_INPUT', coalesce(e, 'accepted'));
  e := pg_temp.reimb_err('2026-12', pg_temp.items(), '2026-12-31', '27');
  insert into t_result values ('reimb_bad_buyer_state', e = 'BAD_BUYER_STATE', coalesce(e, 'accepted'));
  e := pg_temp.reimb_err('2026-13', pg_temp.items(), '2026-12-31');
  insert into t_result values ('reimb_bad_month', e = 'BAD_MONTH', coalesce(e, 'accepted'));
  e := pg_temp.reimb_err('2026-12', pg_temp.items(), '2026-12-24');
  insert into t_result values ('reimb_not_yet', e = 'NOT_YET', coalesce(e, 'accepted'));
  e := pg_temp.reimb_err('2026-12', pg_temp.items(), '2027-01-11');
  insert into t_result values ('reimb_closed_month_from_the_11th', e = 'CLOSED_MONTH', coalesce(e, 'accepted'));
  e := pg_temp.reimb_err('2026-11', pg_temp.items(), '2026-11-30');
  insert into t_result values ('reimb_already_invoiced_november', e = 'ALREADY_INVOICED', coalesce(e, 'accepted'));
end $$;

-- Early issue: any of the month's last 7 days, still dated the last day ---------
do $$
declare v jsonb := '[]'; r public.service_invoices;
begin
  r := public.service_invoice_issue('2026-12', 15000000, 'Reflexity AI', 'Technical services', pg_temp.buyer(), gen_random_uuid(), '2026-12-25');
  v := v || pg_temp.r('early_issue_dated_last_day',
    r.invoice_date = date '2026-12-31' and r.period_from = date '2026-12-01' and r.period_to = date '2026-12-31',
    format('%s %s..%s', r.invoice_date, r.period_from, r.period_to));
  v := v || pg_temp.r('early_issue_number', r.invoice_number = 'CBS/26-27/0004', r.invoice_number);
  r := public.service_reimbursement_issue('2026-12', pg_temp.items(), pg_temp.buyer(), gen_random_uuid(), '2026-12-25');
  v := v || pg_temp.r('reimb_early_issue_dated_last_day',
    r.invoice_date = date '2026-12-31' and r.invoice_number = 'CBE/26-27/0004',
    format('%s %s', r.invoice_date, r.invoice_number));
  raise exception 'case_rollback';
exception when others then
  if sqlerrm <> 'case_rollback' then v := v || pg_temp.r('early_issue', false, sqlerrm); end if;
  insert into t_result select x ->> 'name', (x ->> 'ok')::boolean, x ->> 'reason' from jsonb_array_elements(v) x;
end $$;

do $$
declare v jsonb := '[]'; e text;
begin
  e := pg_temp.reimb_err('2026-12', pg_temp.items(), '2027-01-10');
  v := v || pg_temp.r('reimb_open_until_the_10th', e is null, coalesce(e, 'ok'));
  raise exception 'case_rollback';
exception when others then
  if sqlerrm <> 'case_rollback' then v := v || pg_temp.r('reimb_open_window', false, sqlerrm); end if;
  insert into t_result select x ->> 'name', (x ->> 'ok')::boolean, x ->> 'reason' from jsonb_array_elements(v) x;
end $$;

-- Next numbers and financial years ---------------------------------------------------
do $$
declare v jsonb := '[]'; r public.service_invoices;
begin
  begin
    v := v || pg_temp.r('next_number_tax_december', public.service_next_number('CBS', '2026-12-31') = 'CBS/26-27/0004',
      public.service_next_number('CBS', '2026-12-31'));
    v := v || pg_temp.r('next_number_reimb_december', public.service_next_number('CBE', '2026-12-31') = 'CBE/26-27/0004',
      public.service_next_number('CBE', '2026-12-31'));
    v := v || pg_temp.r('next_number_new_fy_starts_at_1', public.service_next_number('CBS', '2027-04-30') = 'CBS/27-28/0001',
      public.service_next_number('CBS', '2027-04-30'));
    v := v || pg_temp.r('next_number_bad_series', pg_temp.err('select public.service_next_number(''CB'', ''2026-12-31'')') = 'BAD_INPUT', '');
    -- 31 March is still FY 26-27; 1 April starts 27-28
    r := public.service_invoice_issue('2027-03', 15000000, 'Reflexity AI', 'Technical services', pg_temp.buyer(), gen_random_uuid(), '2027-03-31');
    v := v || pg_temp.r('fy_march_stays_26_27', r.invoice_number = 'CBS/26-27/0004', 'number=' || r.invoice_number);
    r := public.service_invoice_issue('2027-04', 15000000, 'Reflexity AI', 'Technical services', pg_temp.buyer(), gen_random_uuid(), '2027-04-30');
    v := v || pg_temp.r('fy_april_restarts_27_28', r.invoice_number = 'CBS/27-28/0001', 'number=' || r.invoice_number);
    raise exception 'case_rollback';
  exception when others then
    if sqlerrm <> 'case_rollback' then v := v || pg_temp.r('fy_cases', false, sqlerrm); end if;
  end;
  insert into t_result select x ->> 'name', (x ->> 'ok')::boolean, x ->> 'reason' from jsonb_array_elements(v) x;
end $$;

-- Table checks ------------------------------------------------------------------------
do $$
declare e text;
begin
  e := pg_temp.err($q$
    insert into public.service_invoices (invoice_number, kind, service_month, invoice_date, period_to, title, detail,
      taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise, buyer_legal_name, buyer_gstin, buyer_address,
      buyer_state_code, buyer_state_name)
    values ('CBE/26-27/0009', 'tax', '2026-12', '2026-12-31', '2026-12-31', 't', 'd', 100, 9, 9, 0, 118,
      'X', '29AALCC1242J1ZK', '{a}', '29', 'Karnataka')$q$);
  insert into t_result values ('check_tax_row_cannot_carry_cbe_number', e like '%service_invoices_number_format%', coalesce(e, 'accepted'));

  e := pg_temp.err($q$
    insert into public.service_invoices (invoice_number, kind, service_month, invoice_date, period_to, title, detail,
      sac, rate_percent, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise, buyer_legal_name, buyer_gstin,
      buyer_address, buyer_state_code, buyer_state_name)
    values ('CBE/26-27/0009', 'reimbursement', '2026-12', '2026-12-31', '2026-12-31', 't', 'd', null, 0, 100, 9, 0, 0, 109,
      'X', '29AALCC1242J1ZK', '{a}', '29', 'Karnataka')$q$);
  insert into t_result values ('check_reimbursement_cannot_have_gst', e like '%service_invoices_kind_values%', coalesce(e, 'accepted'));

  e := pg_temp.err($q$
    update public.service_invoices set replaces_date = null where invoice_number = 'CBS/26-27/0001'$q$);
  insert into t_result values ('check_replaces_both_or_neither', e like '%service_invoices_replaces_both%', coalesce(e, 'accepted'));
end $$;

-- Privileges -------------------------------------------------------------------
do $$
declare
  i text := 'public.service_invoice_issue(text,bigint,text,text,jsonb,uuid,date)';
  c text := 'public.service_invoice_cancel(uuid,text,uuid,date)';
  ri text := 'public.service_reimbursement_issue(text,jsonb,jsonb,uuid,date)';
  nn text := 'public.service_next_number(text,date)';
begin
  insert into t_result values ('items_not_readable_by_anon', not has_table_privilege('anon', 'public.service_invoice_items', 'select'), '');
  insert into t_result values ('items_not_readable_by_authenticated', not has_table_privilege('authenticated', 'public.service_invoice_items', 'select'), '');
  insert into t_result values ('items_rls_forced', (select relforcerowsecurity from pg_class where oid = 'public.service_invoice_items'::regclass), '');
  insert into t_result values ('reimb_not_executable_by_anon', not has_function_privilege('anon', ri, 'execute'), '');
  insert into t_result values ('reimb_not_executable_by_authenticated', not has_function_privilege('authenticated', ri, 'execute'), '');
  insert into t_result values ('reimb_executable_by_service_role', has_function_privilege('service_role', ri, 'execute'), '');
  insert into t_result values ('next_number_not_executable_by_anon', not has_function_privilege('anon', nn, 'execute'), '');
  insert into t_result values ('next_number_not_executable_by_authenticated', not has_function_privilege('authenticated', nn, 'execute'), '');
  insert into t_result values ('next_number_executable_by_service_role', has_function_privilege('service_role', nn, 'execute'), '');
  insert into t_result values ('table_not_readable_by_anon', not has_table_privilege('anon', 'public.service_invoices', 'select'), '');
  insert into t_result values ('table_not_readable_by_authenticated', not has_table_privilege('authenticated', 'public.service_invoices', 'select'), '');
  insert into t_result values ('issue_not_executable_by_anon', not has_function_privilege('anon', i, 'execute'), '');
  insert into t_result values ('issue_not_executable_by_authenticated', not has_function_privilege('authenticated', i, 'execute'), '');
  insert into t_result values ('cancel_not_executable_by_anon', not has_function_privilege('anon', c, 'execute'), '');
  insert into t_result values ('cancel_not_executable_by_authenticated', not has_function_privilege('authenticated', c, 'execute'), '');
  insert into t_result values ('issue_executable_by_service_role', has_function_privilege('service_role', i, 'execute'), '');
  insert into t_result values ('cancel_executable_by_service_role', has_function_privilege('service_role', c, 'execute'), '');
  insert into t_result values ('rls_forced', (select relforcerowsecurity from pg_class where oid = 'public.service_invoices'::regclass), '');
end $$;

select case when ok then 'PASS ' else 'FAIL ' end || name
       || case when ok then '' else ': ' || coalesce(reason, '') end
  from t_result order by name;

rollback;
