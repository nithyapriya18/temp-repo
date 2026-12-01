# Compliance pack (Studio NPV)

Not legal or audit advice. Templates to adapt; confirm with a lawyer/CA before relying on them.
A SOC 2 or SOC 1 report can only be issued by an independent licensed CPA firm after an audit.

| Folder / file | What it is | Who updates | Cadence |
|---|---|---|---|
| policies/ | 10 short policies (SOC 2 CC1-CC9, ISO 27001 Annex A, DPDP s.8) | Nithyapriya approves, agent drafts | yearly review + on change |
| soc2/control-matrix.md | Every TSC criterion -> control -> evidence -> location | security-compliance agent | quarterly |
| soc2/readiness.md | Type I vs II, scope, audit costs, timeline | Nithyapriya | yearly |
| soc2/soc1-itgc.md | SOC 1 applicability + IT general controls | Nithyapriya | yearly |
| framework-mapping.md | SOC 2 <-> ISO 27001:2022 <-> DPDP <-> GDPR | agent | yearly |
| ropa.md | Record of processing (data map) | builder on every data change | per PR |
| subprocessors.md | Vendors that touch personal data | builder on every new vendor | per PR |
| threat-model.md | STRIDE-lite per entry point | builder + security agent | per feature |
| project-checklist.md | Launch checklist; scores feed the benchmark sheet | security agent | per launch |
| access-inventory.md | Who/what has access to which account | Nithyapriya | quarterly review |
| templates/ | Privacy, DPA, cookies, breach notices, CERT-In, contract clauses, NDA, handover, questionnaire, trust page | per client | per client |
| evidence/YYYY-QN/ | Append-only evidence files | agents + CI | continuous |

Evidence rule: files in evidence/ are never edited or deleted after commit (agents are denied write access to old
files; CI history and PR history are the tamper-evident trail).
