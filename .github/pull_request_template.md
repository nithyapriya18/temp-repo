## What and why
<!-- One paragraph. Link the spec day: pipeline/03-specs/<slug>.md -->

## Type
- [ ] feat  - [ ] fix  - [ ] sec  - [ ] chore/docs/ci  - [ ] release (dev -> main)

## Definition of Done (the agent ticks only what is true)
- [ ] Small, single-purpose change; branch is `<type>/<task>` from `dev`
- [ ] Tests added/updated (unit, pgTAP RLS if DB changed, e2e if user flow changed)
- [ ] `npm run verify` passes locally
- [ ] No secrets, no `.env`, no service_role key anywhere in client code
- [ ] Inputs validated (zod) AND enforced in Postgres (CHECK/RLS)
- [ ] New table => RLS enabled + forced + policies + pgTAP test
- [ ] Migration is additive (expand/contract) or labelled `db-destructive-approved` by Nithya
- [ ] Personal data: purpose, retention and RoPA entry updated in `compliance/`
- [ ] Accessibility: labels, focus, contrast; axe passes
- [ ] Docs/runbooks updated if behaviour changed

## Security & compliance notes
<!-- Threat-model delta (STRIDE-lite), new sub-processor?, new personal data?, new permission? -->

## Release PRs only (dev -> main) - Nithya merges with "Create a merge commit"
- [ ] e2e + Lighthouse green  - [ ] security-compliance agent report attached  - [ ] staging checked at dev.<project>.pages.dev

## Review gate
- [ ] /code-review (or code-reviewer agent) run on this branch: no BLOCKERS from REVIEW.md
- [ ] Verified the changed flow in a running app (npv-verify) with evidence in the PR
- [ ] Touches auth / billing / RLS / CI / .claude? -> Nithyapriya reviews before merge
