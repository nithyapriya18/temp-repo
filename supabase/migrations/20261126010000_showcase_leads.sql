-- Showcase products: email capture with DPDP-compliant consent (purpose-specific, recorded, withdrawable).
-- Two separate consents: (1) send the result/report the visitor asked for (required to submit);
-- (2) occasional Studio NPV updates (optional, unticked by default). No purchased lists, no pre-ticked boxes.
create table public.leads (
  id uuid primary key default gen_random_uuid(),
  email text not null check (char_length(email) <= 254 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  source_tool text not null check (source_tool ~ '^[a-z0-9][a-z0-9-]{1,40}$'),
  marketing_consent boolean not null default false,
  consent_notice_version text not null check (consent_notice_version ~ '^\d{4}-\d{2}-\d{2}$'),
  unsubscribe_token uuid not null default gen_random_uuid() unique,
  consented_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter table public.leads enable row level security;
alter table public.leads force row level security;
grant insert (email, source_tool, marketing_consent, consent_notice_version) on public.leads to anon, authenticated;
grant select, delete on public.leads to authenticated;
create policy "leads: anyone can submit with consent" on public.leads for insert to anon, authenticated
  with check (consent_notice_version is not null);
create policy "leads: admins read" on public.leads for select to authenticated using ((select public.is_admin()));
create policy "leads: admins delete (erasure)" on public.leads for delete to authenticated using ((select public.is_admin()));
create trigger audit_leads after insert or delete on public.leads for each row execute function public.audit_trigger();

-- One-click withdrawal from the link in every email: deletes the row (erasure = withdrawal for this purpose).
create or replace function public.unsubscribe_lead(token uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  delete from public.leads where unsubscribe_token = token;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function public.unsubscribe_lead(uuid) from public;
grant execute on function public.unsubscribe_lead(uuid) to anon, authenticated;

-- Retention: leads without marketing consent are deleted after 90 days (purpose fulfilled).
create or replace function public.purge_stale_leads() returns int
language sql security definer set search_path = '' as $$
  with d as (delete from public.leads where not marketing_consent and created_at < now() - interval '90 days' returning 1)
  select count(*)::int from d;
$$;
revoke all on function public.purge_stale_leads() from public, anon, authenticated;
