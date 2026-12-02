-- Offer Decoder: initial schema (spec 11.1) and access rules (spec 11.2).
--
-- Security model in one paragraph:
--   * Recruiters are Supabase Auth users who appear in recruiter_allowlist.
--     RLS lets them see only their own cases and things hanging off them.
--   * candidate_state and offer_versions have RLS enabled and NO policies, and
--     table privileges are revoked from anon/authenticated. Only the service
--     role (used inside edge functions after validating a candidate token) can
--     touch them. This is what makes candidate data private from recruiters.
--   * Candidates and company contacts never get database credentials.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Recruiters

create table public.recruiter_allowlist (
  email text primary key check (email = lower(email)),
  is_admin boolean not null default false,
  added_at timestamptz not null default now()
);

create table public.recruiters (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  photo_url text,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

-- Only allowlisted emails can create an account. Raising here makes Supabase
-- Auth refuse the sign-up, so non-allowlisted people never get a session.
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  allow public.recruiter_allowlist%rowtype;
begin
  select * into allow from public.recruiter_allowlist where email = lower(new.email);
  if not found then
    raise exception 'Email % is not on the recruiter allowlist', new.email using errcode = '42501';
  end if;
  insert into public.recruiters (id, name, is_admin)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)), allow.is_admin)
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

create or replace function public.is_recruiter()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.recruiters where id = auth.uid());
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.recruiters where id = auth.uid()), false);
$$;

-- ---------------------------------------------------------------------------
-- Cases

create table public.cases (
  id uuid primary key default gen_random_uuid(),
  recruiter_id uuid not null references public.recruiters (id) on delete cascade,
  candidate_label text check (char_length(candidate_label) <= 200),
  role_title text check (char_length(role_title) <= 200),
  level text check (char_length(level) <= 100),
  location text check (char_length(location) <= 200),
  company jsonb not null default '{}'::jsonb,          -- 5.1 values (recruiter- or company-supplied); includes recruiter-only notes
  company_sources jsonb not null default '{}'::jsonb,  -- field -> 'recruiter' | 'company'
  status text not null default 'created'
    check (status in ('created', 'opened', 'offer_added', 'scenarios_viewed', 'shared')),
  token_hash text unique check (token_hash ~ '^[0-9a-f]{64}$'),
  token_expires_at timestamptz,
  revoked_at timestamptz,
  candidate_deleted_at timestamptz,
  offer_received_at date,
  outcome text not null default 'pending' check (outcome in ('pending', 'accepted', 'declined', 'withdrawn')),
  outcome_at date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index cases_recruiter_idx on public.cases (recruiter_id, created_at desc);

create table public.company_info_requests (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null default (now() + interval '14 days'),
  revoked_at timestamptz,
  submitted_at timestamptz,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index company_info_requests_case_idx on public.company_info_requests (case_id);

-- ---------------------------------------------------------------------------
-- Candidate-private tables

create table public.candidate_state (
  case_id uuid primary key references public.cases (id) on delete cascade,
  company_overrides jsonb not null default '{}'::jsonb,
  assumptions jsonb not null default '{}'::jsonb,
  comparisons jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create table public.offer_versions (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases (id) on delete cascade,
  version int not null check (version > 0),
  label text not null check (char_length(label) <= 100),
  offer jsonb not null,
  field_confidence jsonb not null default '{}'::jsonb,
  source_snippets jsonb not null default '{}'::jsonb,
  company_facts jsonb not null default '{}'::jsonb,   -- company facts stated in the letter (offer_letter source)
  created_at timestamptz not null default now(),
  unique (case_id, version)
);

create table public.shared_snapshots (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases (id) on delete cascade,
  payload jsonb not null,
  payload_hash text not null,
  shared_at timestamptz not null default now()
);
create index shared_snapshots_case_idx on public.shared_snapshots (case_id, shared_at desc);

-- ---------------------------------------------------------------------------
-- Reference data

create table public.benchmarks (
  id uuid primary key default gen_random_uuid(),
  role_family text not null,
  level text not null,
  location text not null,
  stage text not null default 'unknown',
  base_usd numeric not null check (base_usd > 0 and mod(base_usd, 5000) = 0),
  bonus_usd numeric check (bonus_usd is null or mod(bonus_usd, 5000) = 0),
  equity_pct numeric check (equity_pct is null or (equity_pct >= 0 and equity_pct <= 1)),
  period text not null check (period ~ '^[0-9]{4}-Q[1-4]$'),
  year int not null,
  n int not null default 1 check (n >= 1),
  import_batch uuid,
  created_at timestamptz not null default now()
);
create index benchmarks_cell_idx on public.benchmarks (lower(role_family), lower(level), lower(location));

create table public.bigtech_levels (
  id text primary key,
  company text not null,
  level text not null,
  location text not null,
  base_min numeric not null,
  base_max numeric not null,
  stock_min numeric not null,
  stock_max numeric not null,
  vest_schedule jsonb not null,
  refresher_typical numeric,
  bonus_pct numeric,
  source text not null,
  as_of date not null
);

create table public.baseline_metrics (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  acceptance_rate numeric not null check (acceptance_rate between 0 and 1),
  median_days_to_accept numeric not null check (median_days_to_accept >= 0),
  period text not null,
  entered_by uuid references public.recruiters (id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Telemetry (never holds offer values)

create table public.events (
  id bigint generated always as identity primary key,
  case_id uuid references public.cases (id) on delete cascade,
  type text not null check (type in (
    'link_opened', 'upload_started', 'extraction_succeeded', 'extraction_failed', 'manual_form_used',
    'fields_corrected_count', 'scenarios_viewed', 'assumption_changed', 'leave_cost_viewed', 'compare_viewed',
    'version_added', 'negotiation_viewed', 'share_clicked', 'share_completed', 'data_deleted',
    'company_request_sent', 'company_request_submitted')),
  meta jsonb not null default '{}'::jsonb check (pg_column_size(meta) < 512),
  created_at timestamptz not null default now()
);
create index events_case_idx on public.events (case_id, created_at);

create table public.usage (
  case_id uuid not null references public.cases (id) on delete cascade,
  date date not null default current_date,
  extractions int not null default 0,
  generations int not null default 0,
  tokens bigint not null default 0,
  primary key (case_id, date)
);

-- ---------------------------------------------------------------------------
-- updated_at

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
create trigger cases_touch before update on public.cases for each row execute function public.touch_updated_at();
create trigger candidate_state_touch before update on public.candidate_state for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Privileges. Start from nothing, then grant only what each role needs.

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

alter table public.recruiter_allowlist enable row level security;
alter table public.recruiters enable row level security;
alter table public.cases enable row level security;
alter table public.company_info_requests enable row level security;
alter table public.candidate_state enable row level security;
alter table public.offer_versions enable row level security;
alter table public.shared_snapshots enable row level security;
alter table public.benchmarks enable row level security;
alter table public.bigtech_levels enable row level security;
alter table public.baseline_metrics enable row level security;
alter table public.events enable row level security;
alter table public.usage enable row level security;

-- recruiters: read own profile (and colleagues' names for admin views), update own name/photo
grant select on public.recruiters to authenticated;
grant update (name, photo_url) on public.recruiters to authenticated;
create policy recruiters_select on public.recruiters for select to authenticated
  using (id = auth.uid() or public.is_admin());
create policy recruiters_update on public.recruiters for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- allowlist: admins only
grant select, insert, delete on public.recruiter_allowlist to authenticated;
create policy allowlist_admin on public.recruiter_allowlist for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- cases: own rows only. `status` and `candidate_deleted_at` are not updatable
-- by recruiters (only edge functions move them).
grant select, insert, delete on public.cases to authenticated;
grant update (candidate_label, role_title, level, location, company, company_sources,
              token_hash, token_expires_at, revoked_at, offer_received_at, outcome, outcome_at)
  on public.cases to authenticated;
create policy cases_select on public.cases for select to authenticated using (recruiter_id = auth.uid());
create policy cases_insert on public.cases for insert to authenticated
  with check (recruiter_id = auth.uid() and status = 'created' and candidate_deleted_at is null);
create policy cases_update on public.cases for update to authenticated
  using (recruiter_id = auth.uid()) with check (recruiter_id = auth.uid());
create policy cases_delete on public.cases for delete to authenticated using (recruiter_id = auth.uid());

-- company info requests: for own cases. The recruiter can see what the company submitted.
grant select, insert on public.company_info_requests to authenticated;
grant update (revoked_at) on public.company_info_requests to authenticated;
create policy cir_select on public.company_info_requests for select to authenticated
  using (exists (select 1 from public.cases c where c.id = case_id and c.recruiter_id = auth.uid()));
create policy cir_insert on public.company_info_requests for insert to authenticated
  with check (submitted_at is null and payload = '{}'::jsonb
              and exists (select 1 from public.cases c where c.id = case_id and c.recruiter_id = auth.uid()));
create policy cir_update on public.company_info_requests for update to authenticated
  using (exists (select 1 from public.cases c where c.id = case_id and c.recruiter_id = auth.uid()));

-- candidate_state, offer_versions, usage: NO grants, NO policies. Service role only.

-- shared snapshots: recruiter can read snapshots for own cases (candidate opted in).
grant select on public.shared_snapshots to authenticated;
create policy snapshots_select on public.shared_snapshots for select to authenticated
  using (exists (select 1 from public.cases c where c.id = case_id and c.recruiter_id = auth.uid()));

-- events: recruiter can read the timeline of own cases, and log that they sent a company request.
grant select, insert on public.events to authenticated;
create policy events_select on public.events for select to authenticated
  using (exists (select 1 from public.cases c where c.id = case_id and c.recruiter_id = auth.uid()));
create policy events_insert on public.events for insert to authenticated
  with check (type = 'company_request_sent'
              and exists (select 1 from public.cases c where c.id = case_id and c.recruiter_id = auth.uid()));

-- reference data: recruiters read; admins write.
grant select, insert, delete on public.benchmarks to authenticated;
create policy benchmarks_select on public.benchmarks for select to authenticated using (public.is_recruiter());
create policy benchmarks_admin_insert on public.benchmarks for insert to authenticated with check (public.is_admin());
create policy benchmarks_admin_delete on public.benchmarks for delete to authenticated using (public.is_admin());

grant select, insert, update, delete on public.bigtech_levels to authenticated;
create policy bigtech_select on public.bigtech_levels for select to authenticated using (public.is_recruiter());
create policy bigtech_admin on public.bigtech_levels for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant select, insert on public.baseline_metrics to authenticated;
create policy baseline_select on public.baseline_metrics for select to authenticated using (public.is_recruiter());
create policy baseline_admin on public.baseline_metrics for insert to authenticated
  with check (public.is_admin() and entered_by = auth.uid());

-- ---------------------------------------------------------------------------
-- Functions used by edge functions (service role only)

create or replace function public.advance_case_status(p_case_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare
  ranks constant text[] := array['created', 'opened', 'offer_added', 'scenarios_viewed', 'shared'];
begin
  update public.cases
     set status = p_status
   where id = p_case_id
     and array_position(ranks, p_status) > array_position(ranks, status);
end;
$$;

create or replace function public.delete_candidate_data(p_case_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from public.candidate_state where case_id = p_case_id;
  delete from public.offer_versions where case_id = p_case_id;
  delete from public.shared_snapshots where case_id = p_case_id;
  update public.cases
     set token_hash = null, revoked_at = now(), candidate_deleted_at = now()
   where id = p_case_id;
end;
$$;

create or replace function public.bump_usage(p_case_id uuid, p_extractions int, p_generations int, p_tokens bigint)
returns public.usage language plpgsql security definer set search_path = public as $$
declare
  row public.usage;
begin
  insert into public.usage (case_id, date, extractions, generations, tokens)
  values (p_case_id, current_date, p_extractions, p_generations, p_tokens)
  on conflict (case_id, date) do update
    set extractions = usage.extractions + excluded.extractions,
        generations = usage.generations + excluded.generations,
        tokens = usage.tokens + excluded.tokens
  returning * into row;
  return row;
end;
$$;

-- Merge a company submission into the case's company context with source `company`.
create or replace function public.merge_company_submission(p_request_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  req public.company_info_requests%rowtype;
  k text;
  v jsonb;
  fields constant text[] := array['fully_diluted_shares', 'latest_409a_per_share', 'preferred_price_per_share',
                                  'total_raised_usd', 'investor_ownership_pct', 'post_money_valuation_usd'];
begin
  select * into req from public.company_info_requests where id = p_request_id for update;
  if not found or req.submitted_at is not null then
    raise exception 'request not open';
  end if;
  for k, v in select * from jsonb_each(req.payload) loop
    if k = any(fields) and jsonb_typeof(v) = 'number' then
      update public.cases
         set company = company || jsonb_build_object(k, v),
             company_sources = company_sources || jsonb_build_object(k, 'company')
       where id = req.case_id;
    end if;
  end loop;
  update public.company_info_requests set submitted_at = now() where id = p_request_id;
end;
$$;

-- Desk-wide outcome metrics (spec 9.8). Returns aggregates only, so it can be
-- shown to every recruiter without exposing other recruiters' cases.
create or replace function public.outcome_metrics()
returns table (
  tool_cases bigint,
  decided bigint,
  accepted bigint,
  acceptance_rate numeric,
  median_days_to_accept numeric
) language sql stable security definer set search_path = public as $$
  with tool as (
    select * from public.cases where status <> 'created'
  ), dec as (
    select * from tool where outcome in ('accepted', 'declined', 'withdrawn')
  )
  select
    (select count(*) from tool),
    (select count(*) from dec),
    (select count(*) from dec where outcome = 'accepted'),
    case when (select count(*) from dec) = 0 then null
         else round((select count(*) from dec where outcome = 'accepted')::numeric / (select count(*) from dec), 4) end,
    (select percentile_cont(0.5) within group (order by (outcome_at - offer_received_at))
       from dec where outcome = 'accepted' and outcome_at is not null and offer_received_at is not null)::numeric
  where public.is_recruiter();
$$;

-- ---------------------------------------------------------------------------
-- Storage: private bucket for uploads (deleted straight after extraction).

do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('offer-uploads', 'offer-uploads', false, 10485760,
            array['application/pdf', 'image/png', 'image/jpeg', 'image/heic', 'text/plain'])
    on conflict (id) do update
      set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
  end if;
end;
$$;

-- Function privileges. Postgres grants EXECUTE to PUBLIC on every new function,
-- so this must come after all function definitions.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_recruiter(), public.is_admin(), public.outcome_metrics() to authenticated;

-- Edge functions use the service role. Supabase grants it table access by
-- default; we make it explicit so the intent is visible.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on function public.advance_case_status(uuid, text), public.delete_candidate_data(uuid),
  public.bump_usage(uuid, int, int, bigint), public.merge_company_submission(uuid), public.outcome_metrics()
  to service_role;
