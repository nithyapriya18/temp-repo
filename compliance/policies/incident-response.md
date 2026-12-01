# Incident response policy
Maps to: SOC 2 CC7.3-CC7.5 | ISO A.5.24-A.5.28 | DPDP s.8(6) + Rules (breach intimation) | CERT-In Directions 2022 | GDPR Art.33-34

- Anyone (client, user, researcher via /.well-known/security.txt, alert) can raise an incident; founder is incident lead.
- Severity: SEV1 personal data exposed or prod down for paying client; SEV2 vulnerability exploitable, no evidence of
  access; SEV3 minor.
- Clocks: CERT-In within 6 hours of noticing a reportable incident (incident@cert-in.org.in, format on cert-in.org.in);
  DPDP: inform affected Data Principals and the Data Protection Board without delay, detailed report to the Board
  within 72 hours; GDPR: supervisory authority within 72 hours where required; client contracts may be shorter.
- Process: docs/runbooks/incident-response.md. Templates: compliance/templates/breach-*.md, cert-in-incident-report.md.
- Logs: keep ICT logs 180 days within India (CERT-In); audit_log 1 year.
- Post-incident review within 7 days; actions tracked in risk-register.md.
