-- Baseline: secure-by-default schema. Every table: RLS ON + FORCED, explicit grants only,
-- CHECK constraints mirror the zod validation, an audit trail, and retention helpers.

-- 1) Nothing is reachable through the Data API unless granted explicitly.
revoke all on schema public from anon, authenticated;
grant usage on schema public to anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated, public;
alter default privileges in schema public revoke all on sequences from anon, authenticated;

-- 2) Profiles: one row per user, owner-only.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 120),
  role text not null default 'member' check (role in ('member', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
alter table public.profiles force row level security;
grant select, update (display_name) on public.profiles to authenticated;
create policy "profiles: owner can read" on public.profiles for select to authenticated
  using ((select auth.uid()) = id);
create policy "profiles: owner can update own name" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin');
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end $$;
revoke all on function public.handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- 3) Enquiries: anyone may submit WITH recorded consent; only admins can read; nobody updates.
create table public.enquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120 and name !~ '[<>]'),
  email text not null check (char_length(email) <= 254 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone text check (phone is null or phone ~ '^\+?[0-9 ]{7,16}$'),
  message text not null check (char_length(message) between 1 and 2000 and message !~ '[<>]'),
  consent_notice_version text not null check (consent_notice_version ~ '^\d{4}-\d{2}-\d{2}$'),
  consented_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter table public.enquiries enable row level security;
alter table public.enquiries force row level security;
grant insert (name, email, phone, message, consent_notice_version) on public.enquiries to anon, authenticated;
grant select, delete on public.enquiries to authenticated;
create policy "enquiries: anyone can submit with consent" on public.enquiries for insert to anon, authenticated
  with check (consent_notice_version is not null);
create policy "enquiries: admins read" on public.enquiries for select to authenticated
  using ((select public.is_admin()));
create policy "enquiries: admins delete (erasure requests)" on public.enquiries for delete to authenticated
  using ((select public.is_admin()));

-- 4) Data-principal rights requests (DPDP s.11-14 / GDPR Art. 15-21).
create table public.rights_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('access', 'correction', 'erasure', 'grievance', 'withdraw_consent')),
  details text not null check (char_length(details) between 1 and 2000),
  status text not null default 'open' check (status in ('open', 'in_progress', 'done', 'rejected')),
  due_at timestamptz not null default now() + interval '30 days',
  created_at timestamptz not null default now()
);
alter table public.rights_requests enable row level security;
alter table public.rights_requests force row level security;
grant select, insert (kind, details) on public.rights_requests to authenticated;
grant update (status) on public.rights_requests to authenticated;
create policy "rights: owner can file" on public.rights_requests for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "rights: owner or admin can read" on public.rights_requests for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));
create policy "rights: admin updates status" on public.rights_requests for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- 5) Append-only audit log (SOC 2 CC7, DPDP Rule 6 logs, CERT-In 180-day retention).
create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid default auth.uid(),
  action text not null,
  table_name text not null,
  row_id text,
  detail jsonb not null default '{}'::jsonb
);
alter table public.audit_log enable row level security;
alter table public.audit_log force row level security;
grant select on public.audit_log to authenticated;
create policy "audit: admins read" on public.audit_log for select to authenticated
  using ((select public.is_admin()));
-- no insert/update/delete grants: only the trigger below (security definer) writes.

create or replace function public.audit_trigger() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_log (action, table_name, row_id, detail)
  values (tg_op, tg_table_name, to_jsonb(coalesce(new, old)) ->> 'id',
          jsonb_strip_nulls(jsonb_build_object('status', to_jsonb(new) ->> 'status')));
  return coalesce(new, old);
end $$;
revoke all on function public.audit_trigger() from public, anon, authenticated;
create trigger audit_enquiries after insert or delete on public.enquiries for each row execute function public.audit_trigger();
create trigger audit_rights after insert or update or delete on public.rights_requests for each row execute function public.audit_trigger();

-- 6) Heartbeat: a harmless public read that keeps free projects from pausing.
create table public.heartbeat (id int primary key default 1 check (id = 1), at timestamptz not null default now());
alter table public.heartbeat enable row level security;
alter table public.heartbeat force row level security;
grant select on public.heartbeat to anon;
create policy "heartbeat: public read" on public.heartbeat for select to anon using (true);
insert into public.heartbeat (id) values (1);

-- 7) Retention (purpose limitation): enquiries 12 months, audit log 1 year, closed requests 3 years.
create or replace function public.purge_expired() returns void
language sql security definer set search_path = '' as $$
  delete from public.enquiries where created_at < now() - interval '12 months';
  delete from public.audit_log where at < now() - interval '1 year';
  delete from public.rights_requests where status in ('done', 'rejected') and created_at < now() - interval '3 years';
$$;
revoke all on function public.purge_expired() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('purge-expired-daily', '30 20 * * *', 'select public.purge_expired()');
  end if;
end $$;
