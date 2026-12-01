---
name: npv-compliance
description: Studio NPV compliance operating procedure - India DPDP Act 2023 + DPDP Rules 2025, CERT-In directions, IT Act s.43A, GST invoices, GDPR/UK GDPR, CCPA basics, WCAG 2.2, PCI scope, and SOC 2 / SOC 1 readiness evidence. Use for launch checklists, privacy notices, rights requests, incidents, vendor changes and the monthly/quarterly control checks.
---
# Compliance procedure (not legal or audit advice; confirm with a lawyer/CA)

Per project, before launch (compliance/project-checklist.md is the record; it feeds the benchmark sheet columns)
1. Data map: compliance/ropa.md rows (data, purpose, basis/consent, retention, location, processor).
2. Privacy notice (src/app/privacy) filled: itemised data + purposes, how to withdraw consent, rights, grievance contact,
   how to complain to the Data Protection Board. Consent checkbox records the notice version.
3. Children: if users may be under 18, design verifiable parental consent before launch (DPDP s.9).
4. Region: Supabase ap-south-1 (Mumbai) for Indian users; EU users -> eu-central-1 and the Supabase DPA + SCCs.
5. Sub-processors listed (compliance/subprocessors.md); DPA signed with the client (compliance/templates/dpa.md).
6. Security gate PASS report in compliance/evidence/.
7. Payments via Razorpay hosted checkout; GST invoice settings confirmed with her CA.

Clocks
- CERT-In: report specified cyber incidents within 6 hours of noticing; keep ICT logs 180 days (in India).
- DPDP breach: tell affected Data Principals and the Board without delay; detailed Board report within 72 hours.
- GDPR breach: supervisory authority within 72 hours where required.
- Rights requests: acknowledge fast; answer within the published deadline (default 30 days; DPDP grievance max 90 days).

Evidence collection (agents write here; never edit old evidence)
compliance/evidence/<YYYY-QN>/ :
- release-<v>-security-gate.md (each release)      - control-check-<date>.md (monthly/quarterly)
- access-review-<date>.md (quarterly)             - restore-test links (backup.yml runs, weekly)
- incident-<date>.md (if any)                     - policy-review-<date>.md (yearly)
SOC 1 (ICFR): only when a product feeds a client's financial reporting (invoicing, payments, payroll, ledgers).
Then compliance/soc2/soc1-itgc.md: IT general controls (access, program change, operations/backup) + application
controls (completeness and accuracy of calculations, reconciliations) + complementary user entity controls listed
for the client. Otherwise record "SOC 1 not applicable" with the reason in the project checklist.
Studio itself: hq/compliance/studio-ropa.md lists what HQ processes (her Studio NPV inboxes, leads, clients,
invoices); review it in every quarterly check.
PR history, CI logs, Dependabot history and release tags are evidence in GitHub itself; link to them.
