# Parcel Proof: build plan (10 days, sized by agent runs)

Draft, 1 Dec 2026, solution-planner.

**How work is sized:**
- Each "Day" is **one Sonnet build run** at medium effort, guarded by `scripts/usage_guard.sh`.
- Day 9 adds one security-compliance run.
- Usage cost per run is not measured yet (UNVERIFIED): read it off the guard after Day 1 and re-plan if a day takes more than one run.
- No person-hours.

**Gates:**
- Days 1-2 are the **test instrument**, with no backend, so they can run before the repo exists.
- **Days 3-10 need a PASS stress test or her written override.** The current verdict is REVISE (see `prd-stress-test.md`).
- Nothing is deployed to a production domain, sent or bought.

## Day 1: free weight-report audit, fully in the browser (tonight's slice)
**Where:** `pipeline/pitches/courier-claims/prototype/` (moves into the repo on Day 3).
**Rule:** no backend, no network, no packages, no CDN fonts. Data stays in the browser (IndexedDB/localStorage).

Files:
- `lib/csv.mjs`: an RFC 4180 parser (quotes, commas inside quotes, CRLF, BOM), capped at 5 MB and 20,000 rows.
- `lib/columns.mjs`: allowlist mapping. Columns not mapped are dropped right after parsing.
- `lib/weights.mjs`: `volumetricG(lMm, bMm, hMm, divisor)`, `chargeableG(deadG, volG, slabG)`, `slabs()`.
- `lib/money.mjs`:
  - `overchargePaise(billedG, proofG, rule)`;
  - `formatINR(paise, locale)` using `Intl.NumberFormat('en-IN')` for lakh grouping.
- `lib/deadline.mjs`: `deadlineAt(raisedAt, windowDays)`, `timeLeft(now, deadline)`, shown in Asia/Kolkata.
- `lib/i18n.mjs` and `i18n/{en,ta,kn,hi}.mjs`. Every non-English file has `meta: { draft: true, checkedBy: null }`. The UI shows a small "Draft translation" tag when the language isn't English. No translation at run time.
- `store/local.mjs`: the `Store` interface on IndexedDB (TRD §6).
- `app.mjs` plus `index.html`, the only DOM layer. Text is set with `textContent` only.
- `sample/weight-report-example.csv`: **synthetic** data, AWBs `TEST000001...`, fake columns including a dummy `Customer Name` column to prove it gets dropped.
- `test/*.test.mjs`, run with `node --test`.
- `tools/inline.py` (stdlib only): builds `dist/parcel-proof-local.html`, a single file that opens by double-click. ES modules don't load over `file://`.

Screens:
1. Language switcher (EN, தமிழ், ಕನ್ನಡ, हिन्दी), remembered on the device.
2. Courier rule form, every field labelled "confirm from your rate card":
   - divisor (default 5000, UNVERIFIED);
   - slab in grams (default 500, UNVERIFIED);
   - first-slab and extra-slab price in Rs (**no default**: the user must enter it);
   - window in days (default 7, UNVERIFIED).
3. CSV upload, then the column map (plus date format and weight unit, with no guessing).
4. Results table: tracking, declared/proof weight, billed weight, volumetric, chargeable, over-charge in Rs, countdown.
5. Totals bar: total over-charged, rows closing within 48 hours, and **"Copy summary"**, which copies totals only, never AWBs, so a seller can share the audit result in a DM.
6. "Download results CSV", with formula-safe cells.

Proof weight on Day 1: the user can type proof weight and size per row, or paste them from a column. Day 2 adds capture.

**Done when:**
- (a) `node --test` passes, including the PRD example: 30x20x10 cm, divisor 5000 → 1,200 g; dead 800 g → chargeable 1,500 g at 500 g slabs; billed 2,000 g at Rs 30 per extra slab → Rs 30.
- (b) A CSV with Name, Address and Phone columns leaves none of them in memory after mapping (test).
- (c) The DevTools Network tab shows 0 requests after the page loads.
- (d) All 4 languages switch every label, with no missing keys (a test compares the key sets).
- (e) A row raised 5 days before "now" shows 2 days left, and red under 48 hours.
- (f) `dist/parcel-proof-local.html` opens from Finder and works offline.
- (g) Light, Dark and Match device themes.

## Day 2: packing-proof capture, still local only
Files:
- `lib/awb.mjs`: tracking-number check (pattern ASSUMPTION, see the threat model).
- `lib/redact.mjs`:
  - loads into a canvas;
  - draws solid cover boxes;
  - downscales so the longest side is at most 1280 px;
  - re-encodes as JPEG at about 0.6 quality;
  - returns `{blob, sha256}` using `crypto.subtle`. Re-encoding drops EXIF.

Screen:
- Tracking field with "Scan". The Scan button uses `BarcodeDetector` when the browser has it (Chrome on Android; iOS Safari support UNVERIFIED) and is hidden otherwise. Typing always works.
- Two photo slots using `<input type="file" accept="image/*" capture="environment">`, which opens the camera on phones without needing `getUserMedia`.
- Weight (g) and L x B x H (cm), with the volumetric weight worked out live.
- The cover-the-label step, then the "No name, address or phone visible" tick.
- Save. Parcels go to IndexedDB, and the Day 1 table fills its "proof" column automatically by AWB.
- Export and import of a local backup JSON, so a test seller doesn't lose data when the browser is cleared.

**Done when:**
- The saved image has no EXIF data (test reads the JPEG markers).
- Save is disabled until the tick.
- A saved parcel's AWB matches its CSV row, and the over-charge updates.
- 20 parcels saved in a row work without a reload.

Phone testing waits for a dev preview on Day 4. Laptop testing works from the single file.

## Days 3-10: inside the template (after PASS or her override, and after she creates the repo)
| Day | Work | Done when |
|---|---|---|
| 3 | Port `lib`, `i18n` and `store` into `src/` (TRD §6). Email-link sign-in. Migration 1: `sellers`, `memberships`, `consents`, `audit_log`, and the sign-up function. RLS forced, grants, pgTAP. | The ported unit tests pass unchanged. pgTAP: a second seller and anon see 0 rows. CI is green and the PR is merged to `dev` through the script. |
| 4 | Migration 2: `courier_rules`, `parcels`, private `proof` bucket and storage policies. Capture screen saves to Supabase through the outbox. Dev preview on Cloudflare Pages (not production). | A parcel taken on a real Android phone appears in the database. Its photo can't be fetched by another seller (test). Offline capture syncs once with no duplicates. |
| 5 | Migration 3: `report_uploads`, `report_lines`. Upload flow with the saved column map; only allowlisted keys are sent. | A test proves only allowlisted keys in the request body. Re-uploading the same file adds no duplicate lines. |
| 6 | Deadlines screen and status changes. Proof-pack print page (signed URLs, 120 seconds). Scheduled GitHub Action: daily digest through Resend (sent **only to a test inbox on dev**). | A digest lists exactly the rows closing within 48 hours. The pack prints one page per parcel with the SHA-256. |
| 7 | Monthly report view and CSV. Settings. Data and privacy (export, delete account). Retention job (photos after 45 days, lines after 12 months). | Recovered + lost + open = over-charged for a seeded month. Deleting an account empties every table and the storage prefix. |
| 8 | Landing page (the Day 1 audit), privacy notice and consent in 4 languages (DRAFT), accessibility pass (keyboard, contrast), the footer. | axe shows no serious issues. The consent row stores the notice version. |
| 9 | E2E tests (sign-in, capture, upload, pack, report). The security-compliance gate on the release PR, and `db:restore-check` if the plan has backups. Sentry free. | Gate report PASS in compliance/evidence/. Zero open Critical or High findings. |
| 10 | Spare day for fixes. docs/runbook.md (deploy, restore, rotate keys, 6-hour CERT-In step). Packer card (draft languages). Release PR dev → main for **her** to merge. | The PR is open with a plain-language summary. Nothing is merged to main by an agent. |

## Waiting on Nithya (none block Days 1-2)
- Create the repo.
- Pick the domain and sending address.
- Decide on Supabase slots, or Pro before the first paying seller.
- Name the Kannada and Hindi checkers.
- Supply one real anonymised courier CSV header row.
