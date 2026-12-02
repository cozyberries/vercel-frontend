-- Behavioural tests for the service invoices migration. Loads it inside one
-- transaction, runs every assertion, then rolls back, so it mutates nothing.
-- Prints 'PASS <name>' or 'FAIL <name>: <reason>' per assertion.
-- Each case runs in a plpgsql sub-block that is rolled back by a sentinel
-- exception, so cases are independent of each other.
\set ON_ERROR_STOP on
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

\ir ../../supabase/migrations/20261202120000_service_invoices.sql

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

-- Seed ---------------------------------------------------------------------
do $$
declare v_n int; v_nums text; v_months text; v_dates text; v_amts text; v_detail text; v_buyer text;
begin
  select count(*) into v_n from public.service_invoices;
  insert into t_result values ('seed_three_rows', v_n = 3, 'count=' || v_n);

  select string_agg(invoice_number::text, ',' order by invoice_number),
         string_agg(service_month, ',' order by invoice_number),
         string_agg(invoice_date::text, ',' order by invoice_number)
    into v_nums, v_months, v_dates from public.service_invoices;
  insert into t_result values ('seed_numbers_14_15_16', v_nums = '14,15,16', 'numbers=' || v_nums);
  insert into t_result values ('seed_service_months', v_months = '2026-09,2026-10,2026-11', 'months=' || v_months);
  insert into t_result values ('seed_invoice_dates', v_dates = '2026-09-30,2026-10-31,2026-11-30', 'dates=' || v_dates);

  select string_agg(distinct format('%s/%s/%s/%s/%s', taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise), ';')
    into v_amts from public.service_invoices;
  insert into t_result values ('seed_amounts', v_amts = '15000000/1350000/1350000/0/17700000', 'amounts=' || v_amts);

  select detail into v_detail from public.service_invoices where invoice_number = 15;
  insert into t_result values ('seed_detail_october',
    v_detail = 'Technical services (IT design and development) for October 2026', 'detail=' || coalesce(v_detail, 'null'));

  select string_agg(distinct buyer_gstin || '|' || buyer_attention::text, ';') into v_buyer from public.service_invoices;
  insert into t_result values ('seed_buyer', v_buyer = '29AALCC1242J1ZK|{"Vishal Singhal","Vivek Singhal"}', 'buyer=' || coalesce(v_buyer, 'null'));
end $$;

-- Loading the migration a second time changes nothing.
\ir ../../supabase/migrations/20261202120000_service_invoices.sql
insert into t_result
select 'migration_idempotent', count(*) = 3, 'count=' || count(*) from public.service_invoices;

-- Issue ----------------------------------------------------------------------
do $$
declare v jsonb := '[]'; r public.service_invoices;
begin
  begin
    r := public.service_invoice_issue('2026-12', 15000000, 'Reflexity AI', 'Technical services', pg_temp.buyer(), gen_random_uuid(), '2026-12-31');
    v := v || pg_temp.r('issue_number_17', r.invoice_number = 17, 'number=' || r.invoice_number);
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
  e := pg_temp.issue_err('2026-12', 15000000, '2026-12-30');
  v := v || pg_temp.r('not_yet_before_last_day', e = 'NOT_YET', coalesce(e, 'accepted'));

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
    v := v || pg_temp.r('reissue_after_cancel_takes_next_number', r.invoice_number = 18, 'number=' || r.invoice_number);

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
  select id into v_id from public.service_invoices where invoice_number = 16;
  e := pg_temp.err(format('select public.service_invoice_cancel(%L, ''x'', gen_random_uuid(), ''2026-12-11'')', v_id));
  insert into t_result values ('cancel_too_late_on_the_11th', e = 'TOO_LATE', coalesce(e, 'accepted'));

  e := pg_temp.err('select public.service_invoice_cancel(gen_random_uuid(), ''x'', gen_random_uuid(), ''2026-12-11'')');
  insert into t_result values ('cancel_unknown_id', e = 'NOT_FOUND', coalesce(e, 'accepted'));
end $$;

-- Privileges -------------------------------------------------------------------
do $$
declare
  i text := 'public.service_invoice_issue(text,bigint,text,text,jsonb,uuid,date)';
  c text := 'public.service_invoice_cancel(uuid,text,uuid,date)';
begin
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
