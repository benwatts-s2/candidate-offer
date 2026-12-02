-- RLS and privilege tests (spec 11.2, M2, M3, M8).
-- Proves: recruiters only see their own cases; recruiters can never read
-- candidate_state or offer_versions; company contacts can only write company
-- fields; delete-my-data really deletes.
\set ON_ERROR_STOP on
set client_min_messages = notice;

create or replace function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(cond, false) then raise exception 'FAILED: %', msg; end if;
  raise notice 'ok - %', msg;
end $$;

create or replace function pg_temp.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
end $$;

-- Fixtures (as superuser) -----------------------------------------------------
insert into public.recruiter_allowlist (email, is_admin) values ('a@storm2.test', false), ('b@storm2.test', false), ('admin@storm2.test', true);
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@storm2.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@storm2.test'),
  ('00000000-0000-0000-0000-0000000000ad', 'admin@storm2.test');

insert into public.cases (id, recruiter_id, role_title, company, token_hash, token_expires_at)
values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Eng A', '{"company_name":"A Co","notes":"secret"}', repeat('a', 64), now() + interval '60 days'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Eng B', '{"company_name":"B Co"}', repeat('b', 64), now() + interval '60 days');
insert into public.candidate_state (case_id, assumptions) values
  ('10000000-0000-0000-0000-00000000000a', '{"discountRate":0.1}'),
  ('10000000-0000-0000-0000-00000000000b', '{}');
insert into public.offer_versions (case_id, version, label, offer) values
  ('10000000-0000-0000-0000-00000000000a', 1, 'Original', '{"base_salary_usd":200000}'),
  ('10000000-0000-0000-0000-00000000000b', 1, 'Original', '{"base_salary_usd":250000}');
insert into public.shared_snapshots (case_id, payload, payload_hash) values
  ('10000000-0000-0000-0000-00000000000a', '{"x":1}', repeat('0', 64)),
  ('10000000-0000-0000-0000-00000000000b', '{"x":2}', repeat('0', 64));
insert into public.usage (case_id, extractions) values ('10000000-0000-0000-0000-00000000000a', 1);

-- Sign-up allowlist -----------------------------------------------------------
do $$ begin
  begin
    insert into auth.users (email) values ('intruder@example.com');
    perform pg_temp.ok(false, 'non-allowlisted sign-up is refused');
  exception when insufficient_privilege then
    perform pg_temp.ok(true, 'non-allowlisted sign-up is refused');
  end;
  perform pg_temp.ok((select is_admin from public.recruiters where id = '00000000-0000-0000-0000-0000000000ad'), 'admin flag copied from allowlist');
end $$;

-- Recruiter isolation (M2) ------------------------------------------------------
begin;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok((select count(*) from public.cases) = 1, 'recruiter A sees exactly one case');
select pg_temp.ok((select count(*) from public.cases where recruiter_id = '00000000-0000-0000-0000-00000000000b') = 0, 'recruiter A cannot read recruiter B''s case');
with u as (update public.cases set role_title = 'hacked' where id = '10000000-0000-0000-0000-00000000000b' returning 1)
select pg_temp.ok((select count(*) from u) = 0, 'recruiter A cannot update recruiter B''s case');
with d as (delete from public.cases where id = '10000000-0000-0000-0000-00000000000b' returning 1)
select pg_temp.ok((select count(*) from d) = 0, 'recruiter A cannot delete recruiter B''s case');
select pg_temp.ok((select count(*) from public.shared_snapshots) = 1, 'recruiter A sees only own shared snapshot');
select pg_temp.ok((select count(*) from public.company_info_requests) = 0, 'no foreign company requests visible');
rollback;

begin;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin
  begin
    insert into public.cases (recruiter_id, role_title) values ('00000000-0000-0000-0000-00000000000b', 'spoof');
    perform pg_temp.ok(false, 'cannot create a case for another recruiter');
  exception when insufficient_privilege then
    perform pg_temp.ok(true, 'cannot create a case for another recruiter');
  end;
end $$;
rollback;

-- Candidate-private tables (M3) -------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['candidate_state', 'offer_versions', 'usage'] loop
    perform pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
    begin
      execute format('select count(*) from public.%I', t);
      perform pg_temp.ok(false, format('recruiter cannot read %s, even for own case', t));
    exception when insufficient_privilege then
      perform pg_temp.ok(true, format('recruiter cannot read %s, even for own case', t));
    end;
    begin
      execute format('delete from public.%I', t);
      perform pg_temp.ok(false, format('recruiter cannot write %s', t));
    exception when insufficient_privilege then
      perform pg_temp.ok(true, format('recruiter cannot write %s', t));
    end;
    perform set_config('role', 'anon', true);
    begin
      execute format('select count(*) from public.%I', t);
      perform pg_temp.ok(false, format('anon cannot read %s', t));
    exception when insufficient_privilege then
      perform pg_temp.ok(true, format('anon cannot read %s', t));
    end;
    reset role;
  end loop;
end $$;

-- Column privileges -----------------------------------------------------------
do $$ begin
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
  begin
    update public.cases set status = 'shared' where id = '10000000-0000-0000-0000-00000000000a';
    perform pg_temp.ok(false, 'recruiter cannot set status');
  exception when insufficient_privilege then
    perform pg_temp.ok(true, 'recruiter cannot set status');
  end;
  begin
    update public.cases set candidate_deleted_at = null where id = '10000000-0000-0000-0000-00000000000a';
    perform pg_temp.ok(false, 'recruiter cannot clear candidate_deleted_at');
  exception when insufficient_privilege then
    perform pg_temp.ok(true, 'recruiter cannot clear candidate_deleted_at');
  end;
  update public.cases set outcome = 'accepted', outcome_at = current_date, offer_received_at = current_date - 4
   where id = '10000000-0000-0000-0000-00000000000a';
  perform pg_temp.ok(true, 'recruiter can record offer outcome');
  reset role;
end $$;

do $$ begin
  perform set_config('role', 'anon', true);
  begin
    perform count(*) from public.cases;
    perform pg_temp.ok(false, 'anon cannot read cases');
  exception when insufficient_privilege then
    perform pg_temp.ok(true, 'anon cannot read cases');
  end;
  reset role;
end $$;

-- Company info requests (M8) -----------------------------------------------------
do $$
declare rid uuid;
begin
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
  begin
    insert into public.company_info_requests (case_id, token_hash, payload)
    values ('10000000-0000-0000-0000-00000000000a', repeat('c', 64), '{"fully_diluted_shares": 1}');
    perform pg_temp.ok(false, 'recruiter cannot pre-fill a company submission');
  exception when insufficient_privilege then
    perform pg_temp.ok(true, 'recruiter cannot pre-fill a company submission');
  end;
  begin
    insert into public.company_info_requests (case_id, token_hash)
    values ('10000000-0000-0000-0000-00000000000b', repeat('d', 64));
    perform pg_temp.ok(false, 'recruiter cannot create a company request on another recruiter''s case');
  exception when insufficient_privilege then
    perform pg_temp.ok(true, 'recruiter cannot create a company request on another recruiter''s case');
  end;
  insert into public.company_info_requests (case_id, token_hash)
  values ('10000000-0000-0000-0000-00000000000a', repeat('e', 64)) returning id into rid;
  begin
    update public.company_info_requests set payload = '{"x":1}' where id = rid;
    perform pg_temp.ok(false, 'recruiter cannot edit the company payload');
  exception when insufficient_privilege then
    perform pg_temp.ok(true, 'recruiter cannot edit the company payload');
  end;
  reset role;

  -- service role (edge function) saves and submits on behalf of the company
  perform set_config('role', 'service_role', true);
  update public.company_info_requests
     set payload = '{"fully_diluted_shares": 21000000, "latest_409a_per_share": 2.5, "notes": "hello", "evil": 1}'
   where id = rid;
  perform public.merge_company_submission(rid);
  perform pg_temp.ok((select company ->> 'fully_diluted_shares' from public.cases where id = '10000000-0000-0000-0000-00000000000a') = '21000000', 'company submission merged');
  perform pg_temp.ok((select company_sources ->> 'latest_409a_per_share' from public.cases where id = '10000000-0000-0000-0000-00000000000a') = 'company', 'merged field has source company');
  perform pg_temp.ok((select company ? 'evil' from public.cases where id = '10000000-0000-0000-0000-00000000000a') = false, 'unknown fields are not merged');
  perform pg_temp.ok((select company ->> 'notes' from public.cases where id = '10000000-0000-0000-0000-00000000000a') = 'secret', 'company cannot overwrite recruiter notes');
  begin
    perform public.merge_company_submission(rid);
    perform pg_temp.ok(false, 'company link is single-use');
  exception when others then
    perform pg_temp.ok(true, 'company link is single-use');
  end;
  reset role;
end $$;

-- Status only moves forward -------------------------------------------------------
do $$ begin
  perform set_config('role', 'service_role', true);
  perform public.advance_case_status('10000000-0000-0000-0000-00000000000a', 'scenarios_viewed');
  perform public.advance_case_status('10000000-0000-0000-0000-00000000000a', 'opened');
  perform pg_temp.ok((select status from public.cases where id = '10000000-0000-0000-0000-00000000000a') = 'scenarios_viewed', 'status never moves backwards');
  reset role;
end $$;

-- Usage counter ----------------------------------------------------------------------
do $$ declare u public.usage; begin
  perform set_config('role', 'service_role', true);
  u := public.bump_usage('10000000-0000-0000-0000-00000000000a', 1, 0, 100);
  perform pg_temp.ok(u.extractions = 2 and u.tokens = 100, 'usage counter increments');
  reset role;
end $$;

-- Reference data -------------------------------------------------------------------
do $$ begin
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
  begin
    insert into public.benchmarks (role_family, level, location, base_usd, period, year) values ('SWE', 'Senior', 'NYC', 200000, '2026-Q1', 2026);
    perform pg_temp.ok(false, 'non-admin cannot import benchmarks');
  exception when insufficient_privilege then
    perform pg_temp.ok(true, 'non-admin cannot import benchmarks');
  end;
  reset role;
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
  insert into public.benchmarks (role_family, level, location, base_usd, period, year) values ('SWE', 'Senior', 'NYC', 200000, '2026-Q1', 2026);
  perform pg_temp.ok(true, 'admin can import benchmarks');
  begin
    insert into public.benchmarks (role_family, level, location, base_usd, period, year) values ('SWE', 'Senior', 'NYC', 201234, '2026-Q1', 2026);
    perform pg_temp.ok(false, 'unrounded salaries are rejected');
  exception when check_violation then
    perform pg_temp.ok(true, 'unrounded salaries are rejected');
  end;
  reset role;
end $$;

-- Outcome metrics are aggregate-only and work for any recruiter ------------------------
do $$ declare m record; begin
  perform set_config('role', 'service_role', true);
  perform public.advance_case_status('10000000-0000-0000-0000-00000000000b', 'opened');
  update public.cases set outcome = 'declined', outcome_at = current_date where id = '10000000-0000-0000-0000-00000000000b';
  reset role;
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
  select * into m from public.outcome_metrics();
  perform pg_temp.ok(m.tool_cases = 2 and m.decided = 2 and m.accepted = 1 and m.acceptance_rate = 0.5, 'outcome metrics aggregate across the desk');
  perform pg_temp.ok(m.median_days_to_accept = 4, 'median days to accept');
  reset role;
  perform set_config('role', 'anon', true);
  begin
    perform * from public.outcome_metrics();
    perform pg_temp.ok(false, 'anon cannot call outcome metrics');
  exception when insufficient_privilege then
    perform pg_temp.ok(true, 'anon cannot call outcome metrics');
  end;
  reset role;
end $$;

-- Privileged functions are not callable by recruiters or anon ------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'select public.delete_candidate_data(''10000000-0000-0000-0000-00000000000b'')',
    'select public.advance_case_status(''10000000-0000-0000-0000-00000000000b'', ''shared'')',
    'select public.bump_usage(''10000000-0000-0000-0000-00000000000b'', 0, 0, 0)',
    'select public.merge_company_submission(gen_random_uuid())'] loop
    perform pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
    begin
      execute f;
      perform pg_temp.ok(false, 'recruiter cannot call: ' || f);
    exception when insufficient_privilege then
      perform pg_temp.ok(true, 'recruiter cannot call: ' || split_part(f, '(', 1));
    end;
    perform set_config('role', 'anon', true);
    begin
      execute f;
      perform pg_temp.ok(false, 'anon cannot call: ' || f);
    exception when insufficient_privilege then
      perform pg_temp.ok(true, 'anon cannot call: ' || split_part(f, '(', 1));
    end;
    reset role;
  end loop;
end $$;

-- Delete my data (M7) -----------------------------------------------------------------
do $$ begin
  perform set_config('role', 'service_role', true);
  perform public.delete_candidate_data('10000000-0000-0000-0000-00000000000a');
  perform pg_temp.ok((select count(*) from public.candidate_state where case_id = '10000000-0000-0000-0000-00000000000a') = 0, 'candidate_state hard-deleted');
  perform pg_temp.ok((select count(*) from public.offer_versions where case_id = '10000000-0000-0000-0000-00000000000a') = 0, 'offer_versions hard-deleted');
  perform pg_temp.ok((select count(*) from public.shared_snapshots where case_id = '10000000-0000-0000-0000-00000000000a') = 0, 'shared_snapshots hard-deleted');
  perform pg_temp.ok((select token_hash is null and revoked_at is not null and candidate_deleted_at is not null from public.cases where id = '10000000-0000-0000-0000-00000000000a'), 'token revoked on delete');
  perform pg_temp.ok((select count(*) from public.offer_versions where case_id = '10000000-0000-0000-0000-00000000000b') = 1, 'other candidates untouched');
  reset role;
end $$;

select 1; \o
\echo 'ALL RLS TESTS PASSED'
