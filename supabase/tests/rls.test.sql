-- pgTAP RLS tests. Run with: supabase test db   (CI runs this on every PR touching supabase/)
begin;
select plan(21);

-- Structural guarantees
select is((select count(*)::int from pg_tables where schemaname = 'public' and not rowsecurity), 0,
  'every public table has RLS enabled');
select is((select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r' and not c.relforcerowsecurity), 0,
  'every public table has RLS forced');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prosecdef and not coalesce(array_to_string(p.proconfig, ',') like '%search_path=%', false)), 0,
  'every security definer function pins search_path');

-- Anonymous visitor
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select lives_ok($$insert into public.enquiries (name, email, message, consent_notice_version)
                  values ('Asha', 'asha@example.test', 'Hello', '2026-11-26')$$, 'anon can submit an enquiry with consent');
select throws_ok($$insert into public.enquiries (name, email, message, consent_notice_version)
                   values ('<script>', 'x@example.test', 'Hi', '2026-11-26')$$, '23514', null, 'markup is rejected by the database');
select throws_ok($$select * from public.enquiries$$, '42501', null, 'anon cannot read enquiries');
select throws_ok($$select * from public.profiles$$, '42501', null, 'anon cannot read profiles');
select throws_ok($$select public.purge_expired()$$, '42501', null, 'anon cannot run retention jobs');
select is((select count(*)::int from public.heartbeat), 1, 'anon can read the heartbeat row');
select lives_ok($$insert into public.leads (email, source_tool, consent_notice_version) values ('lead@example.test', 'whatsapp-booking-roi', '2026-11-26')$$, 'anon can leave an email with consent');
select throws_ok($$insert into public.leads (email, source_tool, consent_notice_version) values ('lead2@example.test', 'Bad Tool!', '2026-11-26')$$, '23514', null, 'tool slug is validated by the database');
select throws_ok($$select * from public.leads$$, '42501', null, 'anon cannot read leads');
select throws_ok($$select public.purge_stale_leads()$$, '42501', null, 'anon cannot run lead retention');
select is(public.unsubscribe_lead(gen_random_uuid()), false, 'unsubscribe with an unknown token deletes nothing');
reset role;

-- Ordinary member
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select is_empty($$select * from public.enquiries$$, 'a member cannot see enquiries');
select is((select count(*)::int from public.profiles), 1, 'a member sees only their own profile');
select throws_ok($$update public.profiles set role = 'admin'$$, '42501', null, 'a member cannot make themselves admin');
select throws_ok($$insert into public.audit_log (action, table_name) values ('x', 'y')$$, '42501', null, 'nobody writes the audit log directly');
select lives_ok($$insert into public.rights_requests (kind, details) values ('access', 'Please send my data')$$, 'a member can file a rights request');
select throws_ok($$insert into public.rights_requests (user_id, kind, details)
                   values ('00000000-0000-0000-0000-00000000000a', 'erasure', 'not me')$$, '42501', null, 'a member cannot file for someone else');
reset role;

-- Admin
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
select isnt_empty($$select * from public.enquiries$$, 'an admin can read enquiries');
reset role;

select * from finish();
rollback;
