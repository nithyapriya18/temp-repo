---
description: Start the incident runbook (security incident, data breach, outage)
argument-hint: "<what happened>"
disable-model-invocation: true
---
Open docs/runbooks/incident-response.md in the affected project and walk me through it step by step for: $ARGUMENTS
Start the clocks now and show them: CERT-In 6 hours from noticing a reportable incident; DPDP: tell affected people
and the Data Protection Board without delay, detailed Board report within 72 hours; GDPR: authority within 72 hours.
Draft (do not send) the notices from compliance/templates/. Log every step with IST timestamps in
compliance/evidence/<YYYY-QN>/incident-<date>.md. Send me an urgent alert via jarvis/notify.sh if a paying client is affected.
