# SOC 1 (SSAE 18, ICFR) - applicability and IT general controls

SOC 1 reports on controls relevant to a client's financial reporting (ICFR). It applies only if your product
processes transactions that flow into clients' financial statements (billing, payroll, invoicing, payments
reconciliation). Typical Studio NPV SMB websites/booking tools: SOC 1 not needed; SOC 2 (or readiness) is what buyers ask.
AICPA: https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-1

If a product does qualify (e.g. GST invoicing SaaS), the same evidence covers the IT general controls:
| ITGC area | Control here | Evidence |
|---|---|---|
| Access to programs and data | MFA, least privilege, RLS, quarterly access review | access-review files, pgTAP |
| Program change | PR flow, CI gates, founder-only release merge | PRs, CI, gate reports |
| Program development | Spec -> threat model -> tests -> review | docs, PRs |
| Computer operations | Backups, restore tests, monitoring, incident process | backup.yml runs, incidents |
Plus application controls you would add: calculation tests, reconciliation reports, audit trail on financial tables.
