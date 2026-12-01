# Parcel Proof: PRD, Phase 1 "Proof Starter"

Draft for review, 1 Dec 2026. Written by solution-planner (Sonnet, night run). GO: go-courier-claims-df89b7 (`node dashboard/cli.mjs approved go courier-claims` printed APPROVED on 1 Dec 2026).
Sources: `../analysis.md` (pages opened by analyst-validator on 2026-12-01), `../idea.json` and `../mock.html` (4 screens). Anything without a source is marked ASSUMPTION or UNVERIFIED.
**Stress test verdict: REVISE.** The test build (Days 1-2) can go ahead, but Days 3-10 wait for the test gate. See `prd-stress-test.md`.

## 1. Wedge
- **One user:** the owner of a Bengaluru D2C, Instagram or Shopify brand who ships from their own courier or aggregator wallet. Target: about 1,000+ parcels a month (analysis §6 and §9; the size is an ASSUMPTION, since most sources don't show seller size).
- **One job:** catch every wrong weight charge and dispute it before the window closes.
- **One outcome:** each month, one figure for "Rs recovered vs Rs lost", backed by proof taken at the packing table.
- **Wedge line:** *"Every parcel photographed on the scale, every courier over-charge shown in rupees, and no dispute window missed."*

Why: sellers report wrong weights deducted from their wallets on Shiprocket, Delhivery and Xpressbees between 2022 and 2026, including auto-accepted disputes (analysis §2, 9 quotes with URLs). Delhivery accepts photos plus weight and size as dispute proof ([help.delhivery.com](https://help.delhivery.com/docs/weight-dispute), opened 2026-12-01 by the analyst).

## 2. Launch scope (5 core features, one courier per seller)
| # | Feature | Acceptance test (plain words) |
|---|---|---|
| 1 | **Packing proof.** Scan the tracking barcode (or type it), take a photo on the scale and a photo beside a tape, and enter the weight and L x B x H. The packer covers the label on the phone before saving, so only the tracking number is kept. | On a phone, a packer saves a parcel in one screen. The saved photo shows no name, address or phone, and has no location data. If the network drops, the parcel is kept on the phone and syncs later. |
| 2 | **Courier bill check.** Upload the courier's weight report (CSV). Map its columns once per courier; columns that aren't mapped are dropped on the device. For each parcel, show billed vs proof weight, volumetric weight and the over-charge in Rs. | Example inputs (made up, not real courier rates): box 30x20x10 cm, divisor 5000, dead weight 0.8 kg, billed 2.0 kg, 500 g slabs, Rs 30 per extra slab. The row shows volumetric 1.2 kg, proof chargeable 1.5 kg and **over-charge Rs 30**. A parcel with no proof is marked "No proof" and is never counted as an over-charge. |
| 3 | **Deadline clock.** Every over-charged row gets a countdown to its dispute deadline. The window comes from the courier rule (default 7 days, UNVERIFIED). One daily email digest is sent per seller. | A row raised 5 days ago with a 7-day window shows "2 days left" (IST) and turns red under 48 hours. After the deadline it shows "Window closed". The owner gets one email a day listing the rows that close within 48 hours. |
| 4 | **Proof pack.** For each disputed parcel, a print-ready page with both photos, entered weight, size, the volumetric sum, capture time and the photo fingerprint. The seller uploads it in the courier's own panel. | From a red row, one tap opens the pack. "Save as PDF" in the browser gives one page per parcel. Photos come from short-lived links. Studio NPV never logs into a courier panel. |
| 5 | **Monthly report.** The owner marks each dispute won, lost or not filed and enters the amount credited back. The screen shows recovered vs lost per month, with a CSV for the CA. | For November, recovered + lost + still open = total over-charged. The CSV opens in Excel with the totals in Rs (lakh grouping in the app). |

Across all screens:
- English, Tamil, Kannada and Hindi. Each person picks their language on their own device.
- All translations are **DRAFTS that need a native check** (Nithya checks Tamil; Kannada and Hindi checkers are an open question). There is no machine translation at run time.
- Light, Dark and Match device themes.
- Owner login by email link.
- The "Parcel Proof by Studio NPV" footer.
- No AI features: the cap is 0 model calls (see §6).

## 3. Admin screens (day to day)
- **Settings > Courier rule:** courier name, volumetric divisor, slab size, first-slab and extra-slab price (Rs), dispute window in days, and a source note for each value ("from courier invoice dated ..." or UNVERIFIED).
- **Settings > Report columns:** the saved CSV column map and date format.
- **Uploads:** history of courier reports, with "remove this upload".
- **Data and privacy:** download all my data, delete my account, and my consent record.
- **Studio NPV operator (Nithya):** no custom admin in Phase 1. She uses the Supabase dashboard read-only for seller count and storage used. There is no "log in as user".

## 4. What waits (see `PARKING_LOT.md`)
- Staff logins for packers and ops.
- More than one courier per seller.
- Returns/RTO open-box video, lost-parcel claims and two warehouses.
- WhatsApp reminders (OPTIONAL, paid).
- Courier APIs or logins, and reading courier emails.
- Automatic label detection, OCR and a barcode library for iPhone.
- ZIP downloads and server-made PDFs.
- Telugu, Malayalam and Marathi.
- In-app payments.

## 5. Screens
1. Landing page with the free audit (the Day 1 tool).
2. Sign in.
3. Consent (first run).
4. Packing table.
5. Courier bill check (upload, column map, results).
6. Deadlines.
7. Proof pack.
8. This month (report).
9. Settings (courier rule, columns, language, theme).
10. Data and privacy.

Screens 4, 5, 6 and 7-8 match `mock.html` screens 1 to 4. The data model is in `TRD.md` §4.

## 6. Offer and caps (fixed scope, outcome-based)
- **Outcome sold (Proof Starter):** *"Weight-dispute proof live for one courier: every parcel photographed at packing, your courier report checked in rupees, deadlines emailed daily, and a monthly recovered-vs-lost report."*
- Setup and Care prices are in analysis §11 and are **unconfirmed**: they need the workbook and the pricing-agent. Two conflicts are flagged in the stress test:
  - payment split 30/40/30 vs her standard 25/50/25;
  - rate tier used.
- **Caps:**
  - 0 AI or model requests.
  - 1 digest email per seller a day (Resend free tier is about 100 a day, see TRD).
  - Photos up to about 100 KB each after on-device compression (ASSUMPTION), kept 45 days.
  - CSV up to 5 MB or 20,000 rows per upload.
  - Studio NPV pays hosting under Care. Nothing is uncapped.

## 7. Compliance (details in `THREAT-MODEL.md`)
- **Roles:** the seller is the Data Fiduciary for buyer data and Studio NPV is the processor, under a written DPA. For owner account data, Studio NPV is the fiduciary.
- **Buyer data is never stored:** no buyer name, address or phone from labels or CSVs. Labels are covered on the device, and CSV columns not on the allowlist are dropped on the device.
- **Before launch:** a privacy notice in 4 languages (drafts), a consent record with the notice version, and the retention table.
- **CERT-In:** the 180-day log gap is flagged.
- No children's or health data.

## 8. Handover
For Studio NPV's own product, "handover" means the seller's onboarding, not a code transfer:
- a 20-minute admin walkthrough (courier rule, columns, packing screen);
- a one-page packer card in their language (draft);
- a docs/runbook.md.

Code stays in the Studio NPV repo. Each seller can export all their data at any time.

## 9. Open questions (for Nithya; none block Days 1-2)
1. Who checks the Kannada and Hindi drafts? Do you want paid translation? It is OPTIONAL and needs 2 quotes; price UNVERIFIED.
2. Which product domain, and which address sends the emails? Resend and Supabase auth email need a verified sending domain. Is a subdomain of studionpv.com OK?
3. Supabase Free allows about 2 active projects per account, and Montessori Management already uses one. How many slots are free? The answer is UNVERIFIED: check the dashboard.
4. Before the first paying seller goes live: OPTIONAL Supabase Pro at about $25 a month per organisation (snapshot 17 Nov 2026, UNVERIFIED tonight). The free tier pauses and has no reliable backups.
5. Which courier first? We need one real (anonymised) weight-report CSV header row to fix the column map. No sample has been seen.
6. The courier rules (divisor, slab, window) for that courier, ideally from the seller's own rate card or invoice.
7. Deposit split and rate tier for the offer (see stress test §3).
