# Vintage HQ (hq.vintageadvertising.online)

Staff site for Vintage Advertising. Plain HTML, CSS and JavaScript: no build step, no packages, no keys.
It talks only to the Vintage API (`vintage-backend`) and signs in with the `va_hq` cookie.

## What is in this first version
- Team sign-in (with the two-factor code step when the account has two-factor on)
- Overview (numbers the person's role is allowed to see)
- AI workforce: AI workers (six starter workers, added switched off), providers (add, key, test, switch on with the monthly cap confirmed, default, kill switch), approvals, usage
- Integrations: add, edit, save keys (sealed), test, switch on with the monthly cost confirmed; features (what a department can do with a tool)
- Client Acquisition: prospects (add, CSV import, score, research brief with sources), drafts you approve, test-copy sending, reply logging, do-not-contact list, sending settings, report
- Workflows: plain-words steps, dry run / test / live, run history, pause all
- AI team (owner only): the nine coded employees (create, set up, test, switch on, run, pause), emergency stop, reports and drafts to approve (records the decision only, nothing is sent), tasks and delegation, private memory and shared knowledge, run history. Needs the backend branches `ai-workforce-w1` to `ai-workforce-w3` merged and deployed first.
- Audit log
- Owner tasks: payment proofs (open proof, verify only after bank confirmation, reject), custom orders (quote, start, deliver, cancel, messages), projects (create, status, milestones, revisions, updates, messages), client onboarding forms (read, approve, ask for changes, countersign, notes), handovers (create, checklist, next step, feedback)

## Not built yet
Recruitment, reports. Not in HQ yet: preparing per-client agreement details, adding handover deliverables, per-client service editing, invoices and books.

## Rules this site follows
- No API keys, secrets or provider addresses in this repo. Keys are typed into the console and stored sealed by the API.
- Nothing is switched on without the exact monthly cost being confirmed in a pop-up first.
- AI workers only write drafts. Sending always needs a person to approve.

## Settings
`config.js` holds one setting, `apiBase`. The sign-in cookie only works when the API is on the same domain
(`api.vintageadvertising.online`). Until that address and `HQ_ORIGIN` are set up on the API, sign-in from a
real browser will not work.

## Before this goes live (nothing is done yet)
1. Backend branches merged and deployed (see `Docs/OPERATIONS-AND-MERGE-PLAN.md` in `vintage-backend`).
2. Railway: custom domain `api.vintageadvertising.online`, and `HQ_ORIGIN=https://hq.vintageadvertising.online`.
3. This repo: add a `CNAME` file containing `hq.vintageadvertising.online`, turn on GitHub Pages, add the DNS record at Namecheap.
