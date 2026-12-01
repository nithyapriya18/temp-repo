# Parcel Proof: TRD (technical design, Phase 1)

Draft, 1 Dec 2026, solution-planner. This file goes with `PRD.md`. Checked with the npv-architect skill, using `references/costs-and-limits.md` (snapshot dated 17 Nov 2026, some rows re-checked 29 Nov 2026) and `references/india.md`. **No vendor page was re-opened tonight**, so every price below is from that snapshot and is UNVERIFIED as of today.

## 1. Tier
- **Tier: T2-lite.** Many seller companies share one system, and sellers pay. Both are T2 triggers.
- How we handle that on the T1 stack:
  - forced RLS keyed on `seller_id`;
  - pgTAP tests across tenants;
  - a private storage bucket with seller-prefixed paths.
- **Moves up** when any of these happen:
  - the first paying seller goes live (needs Supabase Pro or equivalent backups);
  - video for returns (needs R2 or a paid tier);
  - more than about 30 sellers (a storage and email re-cost).

## 2. Architecture
```
Phone / laptop browser
  Next.js static export (Cloudflare Pages, from Git; dev = preview, main = prod, she merges)
  |- src/lib/parcel/*   pure logic (CSV, weights, money, deadlines, column allowlist), unit-tested
  |- src/lib/redact     canvas: cover label, downscale, re-encode JPEG (strips EXIF), SHA-256
  |- outbox (IndexedDB) parcels wait here when offline
  |  HTTPS, publishable key + user JWT only
  v
Supabase (ap-south-1 Mumbai): Auth (email link) | Postgres (RLS forced) | Storage bucket `proof` (private)
GitHub Actions (scheduled, daily 06:00 IST): digest emails via Resend + retention deletes
  (service-role and Resend keys live ONLY in GitHub Actions secrets)
```
- There is no server of our own, and the browser never holds a secret.
- All calculations run on the device and are re-checked by database constraints. Weights must be greater than 0, and money is stored as integer paise.

## 3. Stack and costs (who pays: Studio NPV, recovered through Care)
| Tool | Why | Monthly cost now | Free-tier limit relied on | At the limit | At 10x (about 30 sellers) |
|---|---|---|---|---|---|
| Cloudflare Pages Free | Kit default host; commercial use allowed | Rs 0 | Unlimited static requests, about 500 builds a month | Builds queue or stop | Rs 0 |
| Supabase Free, **pilot only** | Database, auth and storage in one, Mumbai region | Rs 0 | About 2 active free projects per account (Montessori already uses one), about 500 MB database, small storage (1 GB is UNVERIFIED) | Project **pauses after about 7 days of low activity**; limits block writes; no reliable backups | Over storage: about 150 MB per seller with 45-day retention (ASSUMPTION, analysis §7) |
| **OPTIONAL** Supabase Pro | Needed before the first paying seller goes live (backups, no pausing) | About $25 a month per organisation, including about $10 compute (snapshot, UNVERIFIED) | Spend cap on by default | Service is limited, not billed | Same plan; storage overage depends on usage |
| Resend Free | Daily digest, and the sign-in email through custom SMTP | Rs 0 | About 100 emails a day, about 3,000 a month; needs a verified sending domain | Sending pauses | 30 digests a day plus sign-ins fit |
| GitHub Free | Repo, CI, migrations, scheduled jobs | Rs 0 | About 2,000 Actions minutes a month for private repos | Actions stop | About 1-2 minutes a day for the scheduled job (estimate) |
| Sentry Developer (add on Day 9) | Error alerts | Rs 0 | 1 user, about 5,000 errors a month | Events dropped | Fine |
| **OPTIONAL** domain | Product name and sending domain | About Rs 800-1,500 a year for .com or .in (costs-and-limits §3) | n/a | n/a | n/a |
| **OPTIONAL** translation | Native-quality Kannada and Hindi | UNVERIFIED (2 quotes needed) | n/a | n/a | n/a |

- **Total now: Rs 0 a month** (pilot).
- **First paying seller:** about $25 a month for the OPTIONAL Supabase Pro. In rupees that is the day's rate plus a 2-3.5% forex markup plus 18% GST (costs-and-limits §3), not quoted here.
- **Spend caps:** Supabase spend cap ON. Cloudflare and Resend have no card on file. Alerts go to hello@studionpv.com.
- **Payments:** not in the product. Setup deposits are invoiced from studionpv.com/admin (already exists). A gateway is OPTIONAL later: Razorpay hosted link, about 2% per sale. Stripe is invite-only for Indian businesses (india.md §5).

## 4. Data model (Postgres; every table: RLS enabled and forced, explicit grants, a pgTAP test)
Units: grams and mm as integers, money as paise integers, times as timestamptz in UTC (shown in Asia/Kolkata).

| Table | Key columns | Who can see it (RLS) |
|---|---|---|
| `sellers` | id, name, plan, created_at | Members of that seller |
| `memberships` | user_id, seller_id, role (`owner` in Phase 1; `packer`/`ops` later), lang | The user's own rows; the owner sees the seller's rows |
| `consents` | user_id, notice_version, lang, accepted_at, withdrawn_at | The user's own rows; insert only |
| `courier_rules` | seller_id, courier_name, volumetric_divisor (default 5000, UNVERIFIED), slab_g, first_slab_paise, extra_slab_paise, window_days (default 7, UNVERIFIED), column_map jsonb, date_format, source_note | Seller members; owner writes |
| `parcels` (packing proof) | seller_id, courier_rule_id, awb, dead_g, l_mm, b_mm, h_mm, packed_at (server default now()), photo_scale_path, photo_tape_path, photo_sha256[], label_covered bool, client_id (stops duplicates from the outbox) | Seller members; insert and select only. Unique (seller_id, awb) |
| `report_uploads` | seller_id, courier_rule_id, uploaded_at, row_count, kept_columns[] | Seller members |
| `report_lines` | seller_id, upload_id, awb, billed_g, billed_l/b/h_mm, charged_paise null, raised_at, deadline_at, overcharge_paise, status (`open`, `disputed`, `won`, `lost`, `not_filed`, `expired`), recovered_paise, status_at | Seller members; owner updates status |
| `audit_log` | seller_id, actor, action, target, at | Insert by trigger only; append-only; owner reads |

- **Monthly report:** a view over `report_lines`, grouped by month of `raised_at`. Recovered = sum of `recovered_paise`. Lost = over-charge on `lost`, `not_filed` and `expired` rows.
- **Storage:** bucket `proof` is private. The path is `{seller_id}/{yyyy-mm}/{parcel_id}-{scale|tape}.jpg`. A storage RLS policy checks that the first path part is one of the user's sellers. Signed URLs last 120 seconds.
- **Not stored, by design:** buyer name, address, phone or pincode, the raw CSV file, CSV columns not on the allowlist, photo EXIF data. No AI calls.

## 5. Calculation rules (`src/lib/parcel/weights`)
- `volumetric_g = ceil(L_cm x B_cm x H_cm / divisor x 1000)`. The divisor is set per courier rule. **5000 is a default that is UNVERIFIED for every courier**: no courier page stating it was opened on 1 Dec 2026, so the seller confirms it from their rate card.
- `chargeable_g = max(dead_g, volumetric_g)`, rounded **up** to `slab_g`. The slab size is also UNVERIFIED per courier.
- `overcharge_paise`:
  - **Rate-card method:** (billed slabs − proof slabs) x `extra_slab_paise`. If the CSV has a charged-amount column the seller mapped, the app shows that amount as "courier figure" next to ours. It never overwrites ours.
  - **No negative over-charges.** If there is no proof for that tracking number, status is "No proof" and the over-charge is null.
- **Deadline:** `deadline_at = raised_at + window_days x 24h`. If the CSV has no "raised on" date, the upload time is used and the row is flagged "date assumed". The courier rule's default is 7 days, UNVERIFIED (rows 5-6 of the retail signals; the Shiprocket snippet was not opened). Delhivery's help page states no window.
- **Date format:** the user picks it in the column map. The app never guesses DD/MM vs MM/DD. Decimal commas are rejected with a message.

## 6. Porting Days 1-2 into the template (how the code is written)
- **Day 1-2 code lives in `pipeline/pitches/courier-claims/prototype/`** until the repo exists.
  - `lib/*.mjs`: pure ES modules. No DOM, no globals, no network. Integers in and out, with JSDoc types.
  - `i18n/{en,ta,kn,hi}.mjs`: flat key → string objects with `meta.draft = true`.
  - `store/local.mjs`: implements a `Store` interface (`saveParcel`, `listParcels`, `saveLines`, `listLines`, `getRule`, `saveRule`) on IndexedDB.
  - `app.mjs`: the only file that touches the DOM.
  - Tests: `test/*.test.mjs` with `node --test` (no packages).
- **Port (Day 3):**
  - `lib/*.mjs` → `src/lib/parcel/*.ts`: rename and turn the JSDoc into types, with no logic changes. The same tests move to the template's test runner.
  - `i18n/*.mjs` → `src/i18n/messages/*.ts`.
  - `store/local.mjs` stays as the offline outbox. A new `store/supabase.ts` implements the same `Store` interface.
  - `app.mjs` is replaced by React pages in `src/app/...` that call the same lib functions.
  - The `src/lib` and `src/i18n` folder names are an ASSUMPTION about the template layout: follow the template if it differs. The compliance skill confirms `src/app/privacy`.

## 7. Delivery
- Repo created by her with `/studionpv:new-project parcel-proof` (or the slug she picks).
- Branches: `feat/<task>` from `dev`. Merges go to `dev` only through `scripts/merge-to-dev.sh`, with all checks green.
- Migrations run only through `migrate.yml`. **Agents never run `supabase db push`, `link` or `--remote`.**
- dev → main is a release PR: the security-compliance gate must PASS, then **she merges**.
- Cloudflare Pages deploys from Git; agents never deploy with wrangler.
- Secrets live in GitHub and Supabase secret stores only. Only the publishable key goes to the browser.
