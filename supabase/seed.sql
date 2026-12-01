-- Local/CI only. Fake, non-personal data. `supabase db push` never runs this file.
insert into auth.users (id, email, aud, role)
values ('00000000-0000-0000-0000-00000000000a', 'admin@example.test', 'authenticated', 'authenticated'),
       ('00000000-0000-0000-0000-00000000000b', 'member@example.test', 'authenticated', 'authenticated')
on conflict do nothing;
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-00000000000a';
insert into public.enquiries (name, email, message, consent_notice_version)
values ('Test Clinic', 'clinic@example.test', 'Need online booking', '2026-11-26');
