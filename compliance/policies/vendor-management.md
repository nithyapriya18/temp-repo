# Vendor (third-party / sub-processor) management policy
Maps to: SOC 2 CC9.2, CC3.4 | ISO A.5.19-A.5.23 | DPDP s.8(2) processor contracts | GDPR Art.28

- Before use: check security page / SOC 2 or ISO report availability, data location, DPA, free-tier terms allow commercial use.
- Record in subprocessors.md (purpose, data, region, DPA link, assurance report, review date).
- Claude Code plugins/MCP servers/skills are vendors too: only from anthropics/*, official vendor repos, or code read
  line-by-line; pin to a commit; record in access-inventory.md.
- Review yearly and when a vendor changes terms or has an incident.
