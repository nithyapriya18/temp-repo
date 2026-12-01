# One-time setup per project (after /studionpv:new-project <slug>)
1. GitHub secrets (script prompts you): SUPABASE_ACCESS_TOKEN, STAGING_PROJECT_REF, STAGING_DB_URL, PROD_PROJECT_REF,
   PROD_DB_URL, BACKUP_AGE_RECIPIENT, NTFY_TOPIC. Variables: STAGING_/PROD_SUPABASE_URL, STAGING_/PROD_SUPABASE_PUBLISHABLE_KEY.
2. Cloudflare Pages: Create > Pages > Connect to Git > repo. Build: npm run build, output: out. Production branch main.
   Branch control: previews for dev, feat/*, fix/*, sec/*; exclude dependabot/*. Env vars per environment
   (NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: staging values for Preview, prod values for Production).
3. Supabase Auth URLs: Site URL + redirect URLs for https://<slug>.pages.dev and https://dev.<slug>.pages.dev.
4. Cloudflare Web Analytics on; UptimeRobot monitor for prod URL (free); Sentry project (free Developer plan) if needed.
5. Edit public/.well-known/security.txt contact + expiry; fill privacy/terms [brackets]; compliance/project-checklist.md.
6. Run /studionpv:security-gate on the first release before sharing the link with a client.
