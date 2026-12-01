---
description: Create a safe, RLS-protected Supabase migration with tests
argument-hint: "<what changes>"
---
On a feature branch only. For: $ARGUMENTS
1. npx supabase migration new <snake_case_name>
2. Write additive SQL (expand/contract; no drops or type changes). Each new table: enable + force RLS, explicit GRANTs
   (columns where possible), policies using (select auth.uid()), CHECK constraints matching the zod schema.
3. Add pgTAP tests in supabase/tests/ for allowed AND denied access (anon, member, admin).
4. npx supabase db reset && npx supabase test db && npm run db:types
5. Update compliance/ropa.md if personal data is added. Then /ship.
