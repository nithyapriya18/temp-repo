# Parcel Proof: threat model and DPDP data map (Phase 1)

Draft, 1 Dec 2026, solution-planner. This is not legal advice: a lawyer or CA must confirm the DPDP roles and the processor agreement before the first paying seller goes live.
Compliance clocks:
- DPDP Rules 2025 are in force, and fiduciary duties start 13 May 2027 (CLAUDE.md).
- CERT-In: report incidents within 6 hours and keep logs 180 days in India.

## 1. The rule that shapes everything: buyer data never leaves the device
Shipping labels and courier reports may carry the **buyer's name, address and phone**. Analysis §13 says labels do. Whether the CSVs do is UNVERIFIED, because no sample has been seen.
Parcel Proof **stores only the tracking number (AWB)**, which is treated as pseudonymous personal data (ASSUMPTION, the conservative choice).

| Where buyer data could enter | Control (built in, not optional) | Test that proves it |
|---|---|---|
| Packing photo shows the label | 1. The capture screen tells the packer to place the parcel label-side down or away from the camera. 2. A **cover step** before saving: the packer drags one or more boxes over any label, and the boxes are drawn as **solid fill** (not blur, which can be partly reversed). 3. The image is downscaled (longest side 1280 px) and re-encoded to JPEG on a canvas, which **strips EXIF data including GPS**. 4. "Save" stays disabled until the packer ticks "No name, address or phone visible" (stored as `label_covered`). | Unit test: the re-encoded file has no EXIF block. E2E test: Save is disabled until the tick. Manual check on 10 real-style test labels (fake names) on Day 9. |
| Barcode scan | `BarcodeDetector` reads only the barcode value. If it is not a tracking-number pattern (letters and digits, 8-20 chars, ASSUMPTION), it is rejected. Text is never read from the label (no OCR). | Unit test on the pattern. |
| Courier CSV columns | Columns are mapped **on the device** to an allowlist: awb, billed weight, billed L/B/H, charged amount, raised date. **Every other column is dropped before any network call.** The raw file is never uploaded or stored. `report_uploads.kept_columns` records what was kept. | Unit test: a CSV with Name, Address, Phone and Pincode columns produces upload rows with none of them. Network test: the request body contains only allowlisted keys. |
| Free audit tool (Day 1) | Runs fully in the browser with no network calls. The page has a CSP of `connect-src 'none'` while hosted. | Day 1 acceptance test: DevTools Network tab shows 0 requests after load. |
| Packer types a name into a free-text field | There are no free-text fields on the parcel record. | Schema review. |

The residual risk: a packer skips covering a label. Mitigations:
- the tick box above;
- photos are kept only 45 days;
- the owner can delete any photo;
- the DPA puts training of packers on the seller.

## 2. Threats (STRIDE, mapped to the architect skill's ten recurring classes)
| # | Threat | Class | Control |
|---|---|---|---|
| T1 | Seller A reads Seller B's parcels, lines or photos by changing an ID | Broken tenant scoping (2) | RLS **forced** on every table, keyed on membership. Storage policy on the `{seller_id}/` prefix. pgTAP cross-tenant tests for each table, as both anon and a second seller (must return 0 rows). Signed URLs last 120 seconds. |
| T2 | Calls without a login | Unauthenticated endpoints (1) | No grants to `anon` on any table. pgTAP checks for that. |
| T3 | A user makes themselves owner of another seller | Self-granted privileges (3) | `memberships` insert happens only through a security-definer function at sign-up (creates own seller plus owner role). No direct inserts or updates. All changes go to `audit_log`. |
| T4 | A sign-in link redirects to an attacker's site | Open redirect (4) | Supabase auth redirect allowlist: only the dev and prod origins. `?next=` is checked against an internal path list. |
| T5 | Secrets leak (service-role or Resend key) | Shared or stale keys (8) | These keys live only in GitHub Actions secrets. Separate keys for dev and prod. The browser has only the publishable key. Secret scanning is on. Keys are rotated yearly and whenever there is any doubt. |
| T6 | A malicious CSV: script in cells, huge file, formula injection in our export | Input handling | 5 MB / 20,000-row cap. The parser is our own code, with no eval. Cells are shown with `textContent` only. CSV export prefixes `'` to any cell starting with `= + - @`. |
| T7 | Faked or edited proof photos (by the seller, or a challenge from the courier) | Repudiation | `packed_at` is set by the server. The SHA-256 of the covered image is saved at upload and printed on the proof pack. `audit_log` is append-only. We don't claim more: the seller files the dispute and owns the evidence. |
| T8 | Supabase is unreachable (an ISP block like 24 Feb-3 Mar 2026, per india.md §4) or the packing-room wifi drops | Availability | The IndexedDB outbox saves on the device first and syncs later. Inserts are idempotent through `client_id`. |
| T9 | A shared packing phone stays signed in | Session misuse | Phase 1 is owner-only, so the owner chooses which device to sign in on. Sign-out sits on the packing screen. Sign-out everywhere comes from Supabase auth. |
| T10 | Unpinned or vulnerable dependencies; untrusted PRs reaching secrets | Supply chain, CI (6, 7) | The template's pinned actions, Dependabot to `dev`, and no secrets on PRs from forks. **No barcode or CSV library in Phase 1** (native APIs and our own code). Any library later is vetted per the kit rules. |
| T11 | Dev shortcuts left on in production | Dev-only behaviour (9) | No test-login bypass. Demo data appears only when `NEXT_PUBLIC_ENV=dev`, checked in CI. |
| T12 | The proof-pack page or photo link is shared publicly | Public links (10) | There is no public share link. The pack is printed or saved as PDF by the logged-in owner, and signed URLs expire in 120 seconds. |
| T13 | Logging into courier panels for sellers | Third-party terms | Out of scope by design (analysis §1): we never hold courier credentials. |

## 3. DPDP data map (ROPA rows; goes into compliance/ropa.md in the repo)
| Data | Whose | Purpose | Basis | Retention | Location | Processor |
|---|---|---|---|---|---|---|
| Owner email, language, consent record | Seller owner | Login, reminders | Consent + contract | While the account is open, then deleted within 30 days | Supabase ap-south-1 | Supabase, Resend (email address only) |
| Tracking number (AWB) | Buyer (pseudonymous) | Match proof to the courier bill | Seller's legitimate use; Studio NPV acts as processor | 12 months, then removed (monthly totals kept) | Supabase ap-south-1 | Supabase |
| Covered packing photos | No person, if covered | Dispute evidence | As above | **45 days**, or 30 days after an open dispute closes, at most 120 days | Supabase Storage ap-south-1 | Supabase |
| Weights, sizes, amounts | Seller business data | Over-charge and report | Contract | 12 months | Supabase ap-south-1 | Supabase |
| Audit log | Owner actions | Security, CERT-In | Legal duty | 180 days | Supabase ap-south-1 | Supabase |

How retention is enforced:
- A daily GitHub Actions job deletes expired storage objects first, then their rows.
- Backups: Free has none (UNVERIFIED), and on Pro the backup window must be stated in the privacy notice.
- Account deletion reaches every table and the storage prefix.

Notice and consent:
- The privacy notice (`src/app/privacy`) is in 4 languages, all DRAFT. It covers:
  - the itemised data and purposes;
  - how to withdraw consent;
  - rights, and the grievance contact (hello@studionpv.com);
  - how to complain to the Data Protection Board.
- The first-run consent stores `notice_version`.
- A DPA with each seller uses `compliance/templates/dpa.md` and lists the sub-processors: Supabase, Cloudflare, Resend, GitHub.

## 4. Gaps to flag before the first paying seller
1. **CERT-In 180-day logs.** Supabase Free keeps platform logs only briefly (UNVERIFIED), so our own `audit_log` (180 days, Mumbai) covers app events only. Ask her lawyer or CA whether that is enough. Platform-level logs may need a paid plan or log drain (OPTIONAL, price UNVERIFIED).
2. **Backups.** Free tier: no reliable backups, so a live paid product needs OPTIONAL Supabase Pro. A restore check must pass before launch.
3. **Named point of contact and a 6-hour incident step** in docs/runbook.md, using `/incident`.
4. **Courier export terms:** whether sellers may share their report exports with a third party is UNVERIFIED (analysis §13).
5. Lawyer or CA to confirm the fiduciary/processor split and whether the AWB counts as personal data.
