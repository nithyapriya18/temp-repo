# Architecture
Browser -> Cloudflare Pages (static Next.js export, security headers) -> Supabase (Auth, Postgres with RLS, Edge Functions)
Payments: Razorpay hosted checkout -> webhook -> Supabase Edge Function (signature check) -> orders table.
Environments: local (supabase start) -> staging (dev branch, shared Free project) -> production (main branch, prod project).
CI: GitHub Actions (policy, quality, security, db, e2e, migrate, backup, push-guard, release-please).
