# Parcel Proof: PRD stress test (npv-prd-stress-test)

Run 1 Dec 2026 by solution-planner, on `PRD.md` and `TRD.md`. Sources: `../analysis.md` (URLs opened 2026-12-01 by analyst-validator; I re-opened no URLs tonight) and `../idea.json`.

## Verdict: REVISE
- The pain is supported by facts, so it is not KILL. Scope fits in 10 days.
- But the **riskiest assumption (sellers will pay to recover a meaningful amount) is untested**. Analysis §14 itself says "TEST FIRST".
- **What may proceed:** Days 1-2 of `BUILD-PLAN.md`. They are the cheapest test (a browser-only audit tool), not the MVP.
- **What waits:** Days 3-10 need the test gate below, or her written override. Her GO (go-courier-claims-df89b7) answered idea.json's "approve the 14-day test". I read that as the test, not the full build: she should confirm.

## 1. The job
A Bengaluru D2C owner sees the courier deduct more from the wallet than the parcel weighed. They have about a week to prove it and no photo to prove it with. "Done" means each month they know, in rupees, what they got back and what they lost, and no window closed unnoticed.

## 2. Claims table
| Claim in PRD/TRD | Type | Source |
|---|---|---|
| Couriers bill heavier weights and deduct them from seller wallets (Shiprocket, Delhivery, Xpressbees, 2022-2026) | FACT | apps.shopify.com/reviews/2030945, /2058368, /1944443; consumercomplaints.in c3338807; techenclave page 78 (analysis §2) |
| Disputes can auto-accept without notice | FACT (one seller) | techenclave page 78, 2024-06-14 |
| The dispute window is about 7 days | ASSUMPTION | Signal rows 5-6; Shiprocket snippet not opened |
| Delhivery accepts photos plus weight and size; it states no window | FACT | help.delhivery.com/docs/weight-dispute |
| Other couriers accept seller photos as proof | ASSUMPTION | none |
| The volumetric divisor is 5000; slab 500 g | ASSUMPTION (UNVERIFIED) | none opened |
| Target sellers ship 1,000+ parcels a month on 2+ couriers | ASSUMPTION | one seller (row 10); sizes mostly unknown (analysis §2) |
| A seller loses about Rs 2,500-10,000 a month | ASSUMPTION | analysis §11 calculation |
| Sellers will pay a setup fee plus Care | ASSUMPTION | "No business is visibly paying a third party" (analysis §2) |
| A packer can capture proof in about 10 seconds per parcel | ASSUMPTION | none |
| Couriers give a downloadable weight-report CSV with AWB, weights and a raised date | ASSUMPTION | no sample seen |
| Shipway launched a Zero Weight Plan on 19 Nov 2026 | FACT | mediainfoline.com (analysis §3) |
| Free-tier limits (Supabase, Resend, Cloudflare, GitHub) | FACT as of snapshot | costs-and-limits.md, 17/29 Nov 2026; not re-opened tonight |
| Storage about 100 MB per seller a month | ASSUMPTION | analysis §7 (50 KB per photo guess) |
| 1,500-2,500 UI words per language | ASSUMPTION | idea.json |
| Removing the label in the photo plus a CSV allowlist keeps buyer data out | OPINION (design) | Threat model §1; needs a check on real labels |

## 3. Fake certainty flagged
- **"10-second capture"**: no measurement. Test it with one real packer on Day 4.
- **"One-click proof pack"**: it is really "print to PDF, then upload by hand in each courier panel". That's honest in the PRD now.
- **"Email reminders"**: these hide a verified sending domain, which needs a DNS change by her. Supabase's built-in auth email also needs custom SMTP.
- **"Recovered" in the monthly report**: couriers don't tell us outcomes, so the owner must mark won or lost and type the amount. This is hidden manual work. If owners don't do it, the report is wrong.
- **"Every courier"** (idea.json one-liner): Starter is one courier, and each courier's CSV format is unknown until a sample arrives.
- **"Four languages from day one"**: these are drafts. Kannada and Hindi have no named native checker.
- **Offer pricing:**
  - analysis §11 uses **30/40/30 and a 30% deposit (Rs 6,900)**, but her standard is **25/50/25** (CLAUDE.md, studio-today.md);
  - it uses the Rs 2,500/hr tier (client 5+), but she has 3 active clients today (clients-today.md).
  - Both go to the pricing-agent to confirm against the workbook. Neither is in this spec.

## 4. Fundamentals
| Must be true | Status |
|---|---|
| Buyer has budget and will pay | **Weakest.** Untested. A free in-platform rival exists (Shipway). |
| Pain is weekly | Likely for high-volume sellers (repeat complaints); frequency per seller unknown |
| We can reach them | Untested; public store contacts only (analysis §9) |
| Buildable in 10 days or less on free tiers | Yes for the pilot. A **paying** seller needs OPTIONAL Supabase Pro (about $25 a month, UNVERIFIED) for backups and no pausing |
| No regulated advice | Yes |
| Data we may legally process | Yes if buyer data never leaves the device (threat model). Courier export-sharing terms UNVERIFIED |

## 5. Riskiest assumption and cheapest test
**Riskiest assumption:** a Bengaluru seller on 1,000+ parcels a month loses enough (Rs 2,000+ a month, the kill line in analysis §14) to pay for setup and Care.

**Cheapest test, costing Rs 0 and about 1 build run:**
- Day 1's browser-only audit. It runs on the seller's own laptop, and their data never leaves it, which is itself the privacy pitch.
- "Copy summary" shares totals only.
- Add the 30 outreach drafts already planned (she sends them).

**Gate:** within 14 days of her sending, either of these:
- 5 sellers share an audit summary, with at least 3 over Rs 2,000 a month;
- 3 deposits.

Kill per analysis §14. A second test, a concierge one, is optional: one seller photographs 50 parcels with Day 2's local capture for a week, to time the packer step.

## 6. Cut list (already cut, see PARKING_LOT.md)
These are all cut and the outcome still holds:
- staff logins;
- more than one courier;
- returns video and lost-parcel claims;
- WhatsApp;
- barcode and CSV libraries;
- server PDF and ZIP;
- automatic label detection;
- operator admin;
- zone rate cards.

**Next cut if the days run short:** the email digest. The in-app countdown still meets feature 3, and the digest can be added once the domain is ready.

## 7. Outcome and caps
- **Outcome:** "Weight-dispute proof live for one courier ... monthly recovered-vs-lost report" (PRD §6).
- **Acceptance:** the PRD §2 tests plus the BUILD-PLAN "done when" checks.
- **Caps:**
  - AI: **0 model requests**, none in scope;
  - email: 1 digest per seller a day, within Resend free's about 100 a day;
  - CSV: 5 MB / 20,000 rows;
  - photos: about 100 KB after compression, kept 45 days.
- **Who pays:** Studio NPV pays hosting under Care.

## 8. Compliance pre-check
- Personal data:
  - owner email: yes;
  - buyer data: designed out (cover on the device, CSV allowlist);
  - AWB: treated as pseudonymous personal data.
- **Children's data: none. Health data: none.** So there is no automatic REVISE on these grounds.
- Needed before launch:
  - DPDP notice and consent (4 languages, DRAFT);
  - the ROPA rows (threat model §3);
  - 45-day photo retention;
  - a DPA per seller;
  - the CERT-In 180-day log gap answered by her lawyer or CA;
  - the restore check, which needs Pro.
