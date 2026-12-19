# Vintage HQ (hq.vintageadvertising.online)

Staff site for Vintage Advertising. Plain HTML, CSS and JavaScript: no build step, no packages, no keys.
It talks only to the Vintage API (`vintage-backend`) and signs in with the `va_hq` cookie.
Look: Carbon & Copper, dark edition (`assets/brand.css`).

Vintage sells three things: AI Automation, Website Design and Development, and Custom Solutions. HQ runs the business around those.

## Screens
- **Command**: Overview (numbers the person's role may see), Reports (one month at a time: work, money, people), Audit log
- **Clients**: Leads, Projects (create, status, milestones, revisions, updates, messages, file release), Onboarding (read client forms, approve, ask for changes, countersign, notes, per-client services), Custom orders (quote, start, deliver, cancel, messages), Handovers (create, checklist, next step, feedback)
- **Money**: Payments (open proof, verify only after bank confirmation, reject), Billing (summary, invoices, monthly services, care plan prices (owner), clients, sent emails), Refunds, Books (ledger, review of drafts, entries, bank file import, reports and exports, settings)
- **Company**: Company (leadership, departments and positions, employees, recruitment, staff permissions, client organisations), Team access (who can sign in and with what role)
- **System**: Backup (owner only, manual download), Security (two-factor)

Sign-in includes the two-factor code step when the account has two-factor on. An unknown or removed address in the URL falls back to Overview.

## Removed in platform v2
These were taken out because Vintage no longer sells or runs them, and the API removes the matching routes: AI workforce (workers, providers, approvals, usage, kill switch), AI team (the coded employees console), Workflows (the backend engine still exists with email, notify and wait steps, but HQ has no screen for it), Integrations and features (tools and features only served prospecting and AI), Client Acquisition (prospects, outreach drafts, do-not-contact list), SEO register, and the AI sections of Reports. The Audit log moved to its own file (`assets/audit.js`).

## Files
- `index.html`: shell and navigation
- `config.js`: the API address, the only setting
- `assets/app.js`: sign-in, router, Overview, Security
- `assets/ops.js` (projects, onboarding, orders, handovers, payments, refunds), `business.js` (leads, billing, team access), `books.js`, `reports.js`, `audit.js`, `company.js`, `backup.js`: one screen area each, registered on `window.HQ_PAGES`
- `assets/brand.css`, `assets/style.css`: look

## Rules this site follows
- No API keys, secrets or provider addresses in this repo.
- All text from the API is inserted as text, never as HTML.
- Money is never marked paid or sent without a person confirming it, and the API enforces every rule.

## Settings
`config.js` holds one setting, `apiBase`. The sign-in cookie only works when the API is on the same domain
(`api.vintageadvertising.online`), and the API needs `HQ_ORIGIN=https://hq.vintageadvertising.online`.

## Before this goes live
This branch (`dev/platform-v2`) is not merged. Before merging to `main`, check:
1. The backend release that removes the matching routes is deployed (or at least that none of the screens above call a route that is gone).
2. Railway: custom domain `api.vintageadvertising.online` and `HQ_ORIGIN` are set.
3. GitHub Pages is on for this repo with the custom domain from `CNAME`, and the DNS record at Namecheap points to it.
