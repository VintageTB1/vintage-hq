'use strict';
/* Vintage HQ: Books (the company ledger). Overview, review of drafts, entries, adding entries, reports and exports, settings.
   Uses the helpers from app.js, ops.js and business.js (h, get, post, patch, api, run, toast, when, toCents, usd, day, tabBar, small, field, opts, saveFile, todayStr).
   Every figure comes from the API, calculated there. Nothing here adds or estimates a number. Books is manual: you type the details in and the API creates the ledger lines.
   There is no AI in Books. */

(window.HQ_PAGES = window.HQ_PAGES || {}).books = async function books(view) {
  const tab = location.hash.split('/')[2] || 'overview';
  const body = h('div', { class: 'stack' });
  const again = () => books(view);
  view.replaceChildren(h('h1', {}, 'Books'),
    tabBar([['overview', 'Overview'], ['review', 'To review'], ['entries', 'Entries'], ['add', 'Add'], ['reports', 'Reports'], ['settings', 'Settings']], tab, '#/books/'), body);
  await ({ overview: bkOverview, review: bkReview, entries: bkEntries, add: bkAdd, reports: bkReports, settings: bkSettings }[tab] || bkOverview)(body, again);
};

const bk = (cents) => (cents < 0 ? '-' : '') + '$' + (Math.abs(Number(cents || 0)) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sourceNote = (s) => ({ billing: 'from billing', manual: 'typed in', csv: 'bank file', 'ai-chat': 'typed text (old)', receipt: 'receipt (old)' }[s] || s);

async function bkOverview(body) {
  const d = await get('/api/admin/books/dashboard');
  const stat = (n, t) => h('div', { class: 'card stat' }, h('b', {}, n), h('span', {}, t));
  body.append(small('Figures count approved entries only. Drafts do not count until you approve them under To review.'));
  body.append(h('div', { class: 'grid' }, stat(bk(d.cashIn), 'Cash in'), stat(bk(d.cashOut), 'Cash out'), stat(bk(d.profit), 'Profit'), stat(bk(d.cashPosition), 'Cash position'),
    stat(bk(d.unpaidInvoicesCents), 'Invoices not yet paid'), stat(String(d.draftsAwaitingApproval), 'Drafts to review')));
  body.append(h('div', { class: 'card stack' }, h('h3', {}, 'Biggest expenses'), d.topExpenses.length ? h('div', { class: 'tablewrap' }, h('table', {}, h('tbody', {}, d.topExpenses.map((x) => h('tr', {}, h('td', {}, x.name), h('td', {}, bk(x.v))))))) : h('p', { class: 'muted' }, 'No expenses recorded yet.')));
}

function entryCard(e, accounts, again, actions) {
  const sel = h('select', {}, [h('option', { value: '' }, 'Change category...'), ...accounts.filter((a) => ['expense', 'revenue'].includes(a.type)).map((a) => h('option', { value: a.code }, a.code + ' ' + a.name))]);
  sel.addEventListener('change', () => { if (!sel.value) return; run(sel, async () => { await patch('/api/admin/books/entries/' + e.id, { acct: sel.value }); toast('Category changed.'); again(); }); });
  return h('div', { class: 'card stack' },
    h('div', { class: 'row between' }, h('h3', {}, e.memo), h('b', {}, bk(e.amountCents))),
    h('p', { class: 'small-note' }, e.id + ' · ' + e.date + ' · ' + sourceNote(e.source) + ' · ' + e.status + (e.reverses ? ' · reverses ' + e.reverses : '') + (e.invoice ? ' · invoice ' + e.invoice : '')),
    h('div', { class: 'small-note' }, e.lines.map((l) => h('div', {}, (l.dr ? 'Debit ' : 'Credit ') + l.a + ' ' + l.name + ': ' + bk(l.dr || l.cr)))),
    actions ? h('div', { class: 'row' }, actions, e.status === 'suggested' ? sel : null) : null);
}

async function bkReview(body, again) {
  const [{ flags, drafts }, { accounts }] = await Promise.all([get('/api/admin/books/review'), get('/api/admin/books/settings')]);
  body.append(small('Drafts come from billing, from entries you type in and from bank files. Nothing counts in your figures until you approve it. Check each one against a real receipt or the bank.'));
  body.append(h('div', { class: 'row' },
    h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { const r = await post('/api/admin/books/sync'); toast(r.created + ' new draft(s) made from billing.'); again(); }) }, 'Pull in paid invoices from billing'),
    drafts.length ? h('button', { class: 'btn small primary', onclick: (e) => run(e.target, async () => { if (!window.confirm('Approve all ' + drafts.length + ' drafts? Only do this if you have checked them.')) return; const r = await post('/api/admin/books/approve-all'); toast(r.approved + ' approved.'); again(); }) }, 'Approve all (' + drafts.length + ')') : null));
  if (flags.length) body.append(h('div', { class: 'card stack' }, h('h3', {}, 'Things to look at'), flags.map((f) => h('p', { class: 'small-note' }, f.text))));
  if (!drafts.length) body.append(h('p', { class: 'muted' }, 'No drafts waiting.'));
  for (const e of drafts) body.append(entryCard(e, accounts, again, [
    h('button', { class: 'btn small primary', onclick: (ev) => run(ev.target, async () => { await post('/api/admin/books/entries/' + e.id + '/approve'); again(); }) }, 'Approve'),
    h('button', { class: 'btn small danger', onclick: (ev) => run(ev.target, async () => { await post('/api/admin/books/entries/' + e.id + '/reject'); again(); }) }, 'Reject')]));
}

async function bkEntries(body, again) {
  const st = bkEntries.st || 'approved';
  const { accounts } = await get('/api/admin/books/settings');
  const { entries } = await get('/api/admin/books/entries?status=' + st);
  body.append(h('div', { class: 'tabs' }, ['approved', 'suggested', 'rejected'].map((k) => h('button', { class: k === st ? 'on' : '', onclick: () => { bkEntries.st = k; again(); } }, k === 'suggested' ? 'drafts' : k))));
  body.append(small('Approved entries cannot be edited or deleted. To undo one, reverse it: that adds an opposite entry and keeps the history.'));
  if (!entries.length) body.append(h('p', { class: 'muted' }, 'Nothing here.'));
  for (const e of entries.slice().reverse()) body.append(entryCard(e, accounts, again, st === 'approved' && !e.reverses
    ? [h('button', { class: 'btn small danger', onclick: (ev) => run(ev.target, async () => { if (!window.confirm('Reverse ' + e.id + '? An opposite entry will be added.')) return; await post('/api/admin/books/entries/' + e.id + '/reverse'); toast('Reversed.'); again(); }) }, 'Reverse')] : null));
}

async function bkAdd(body, again) {
  const { accounts, settings } = await get('/api/admin/books/settings');
  const kind = h('select', {}, opts([['expense', 'Money out (expense)'], ['income', 'Money in (income)']], 'expense'));
  const date = h('input', { required: true, type: 'date', value: todayStr(), max: todayStr() }); const memo = h('input', { required: true, maxlength: 80, placeholder: 'What it was' });
  const amt = h('input', { required: true, type: 'number', min: '0.01', step: '0.01' });
  const acct = h('select', {}); const fill = () => acct.replaceChildren(h('option', { value: '' }, 'Let the system suggest'), ...accounts.filter((a) => a.type === (kind.value === 'income' ? 'revenue' : 'expense')).map((a) => h('option', { value: a.code }, a.code + ' ' + a.name)));
  const vat = h('input', { type: 'checkbox' }); const vatRow = h('label', { class: 'check' }, vat, ' The amount includes VAT');
  const now = h('input', { type: 'checkbox', checked: true }); const nowRow = h('label', { class: 'check' }, now, ' Post to the books now (untick to keep it as a draft to review later)');
  const showVat = () => { vatRow.hidden = !(settings && settings.vatOn && kind.value === 'income'); if (vatRow.hidden) vat.checked = false; };
  fill(); showVat(); kind.addEventListener('change', () => { fill(); showVat(); });
  body.append(small('You type in the details and Books creates the ledger entry for you. Check the figures before you save: once an entry is posted it can only be reversed, not edited.'));
  body.append(h('form', { class: 'card form', onsubmit: (ev) => { ev.preventDefault(); run(ev.target.querySelector('button[type=submit]'), async () => {
    const posted = now.checked;
    await post('/api/admin/books/entries', { kind: kind.value, date: date.value, memo: memo.value.trim(), amountCents: toCents(amt.value), acct: acct.value || undefined, vat: vat.checked || undefined, approve: posted });
    toast(posted ? 'Entry posted to the books.' : 'Draft added. Approve it under To review.'); memo.value = ''; amt.value = ''; } ); } },
    h('h3', {}, 'Add an entry'), field('Type', kind), field('Date', date), field('What it was', memo), field('Amount (USD)', amt), field('Category', acct), vatRow, nowRow, h('button', { class: 'btn primary', type: 'submit' }, 'Save entry')));
  const file = h('input', { type: 'file', accept: '.csv,text/csv' }); const msg = h('p', { class: 'small-note' });
  body.append(h('div', { class: 'card stack' }, h('h3', {}, 'Import a bank statement'),
    small('A CSV file with at least a date column and a description (or memo) column, plus amounts. Rows already recorded are matched and skipped. New rows become drafts.'), file,
    h('div', { class: 'row' }, h('button', { class: 'btn small primary', onclick: (e) => run(e.target, async () => {
      const f = file.files[0]; if (!f) { toast('Choose a CSV file first.', true); return; } if (f.size > 900000) { toast('That file is too large (900 KB at most).', true); return; }
      const r = await post('/api/admin/books/import-csv', { csv: await f.text() }); msg.textContent = r.created + ' new draft(s), ' + r.matched + ' matched to existing entries, ' + r.skipped + ' skipped.'; file.value = ''; }) }, 'Import')), msg));
}

async function bkReports(body, again) {
  const from = h('input', { type: 'date', value: bkReports.from || '' }); const to = h('input', { type: 'date', value: bkReports.to || '' });
  const q = () => { const p = new URLSearchParams(); if (from.value) p.set('from', from.value); if (to.value) p.set('to', to.value); return p.toString() ? '?' + p : ''; };
  const { report: r, ageing } = await get('/api/admin/books/report' + q());
  const rows = (list) => list.length ? h('table', {}, h('tbody', {}, list.map((x) => h('tr', {}, h('td', {}, x.code + ' ' + x.name), h('td', {}, bk(x.v)))))) : h('p', { class: 'muted' }, 'Nothing.');
  const apply = () => { bkReports.from = from.value; bkReports.to = to.value; again(); };
  body.append(small('Approved entries only. Leave the dates empty for everything so far. "From" and "To" apply to the profit figures; the balance sheet is always up to the "To" date.'));
  body.append(h('div', { class: 'row' }, field('From', from), field('To', to), h('button', { class: 'btn small', onclick: apply }, 'Show')));
  body.append(h('div', { class: 'grid' }, ...[[bk(r.totalRevenue), 'Revenue'], [bk(r.totalExpenses), 'Expenses'], [bk(r.profit), 'Profit'], [bk(r.cashIn), 'Cash in'], [bk(r.cashOut), 'Cash out'], [bk(r.cashPosition), 'Cash position']].map(([n, t]) => h('div', { class: 'card stat' }, h('b', {}, n), h('span', {}, t)))));
  body.append(h('div', { class: 'card stack' }, h('h3', {}, 'Revenue'), rows(r.revenue), h('h3', {}, 'Expenses'), rows(r.expenses)));
  body.append(h('div', { class: 'card stack' }, h('h3', {}, 'Balance sheet'), h('p', { class: 'small-note' }, r.bs.balanced ? 'Balanced: assets equal liabilities plus equity.' : 'NOT balanced. Something is wrong in the entries.'),
    h('h3', {}, 'Assets'), rows(r.bs.assets), h('h3', {}, 'Liabilities'), rows(r.bs.liabilities), h('h3', {}, 'Equity'), rows(r.bs.equity), h('p', { class: 'small-note' }, 'Earnings to date: ' + bk(r.bs.earnings))));
  body.append(h('div', { class: 'card stack' }, h('h3', {}, 'Unpaid invoices by age'), h('table', {}, h('tbody', {}, [['Not yet due', ageing.notDue], ['1 to 30 days late', ageing.late1to30], ['31 to 60 days late', ageing.late31to60], ['Over 60 days late', ageing.over60]].map(([t, v]) => h('tr', {}, h('td', {}, t), h('td', {}, bk(v))))))));
  const dl = (path, name) => h('button', { class: 'btn small', onclick: () => saveFile(path + q(), name) }, name);
  const qs = () => { const p = {}; if (from.value) p.from = from.value; if (to.value) p.to = to.value; return p; };
  body.append(h('div', { class: 'card stack' }, h('h3', {}, 'Download or send'), small('Downloads and emailed reports use the dates in the boxes above.'),
    h('div', { class: 'row' }, dl('/api/admin/books/export/report.pdf', 'report.pdf'), dl('/api/admin/books/export/report.xlsx', 'report.xlsx'), dl('/api/admin/books/export/pnl.csv', 'profit-and-loss.csv'), h('button', { class: 'btn small', onclick: () => saveFile('/api/admin/books/export/ledger.csv', 'ledger.csv') }, 'ledger.csv')),
    h('div', { class: 'row' }, ['pdf', 'xlsx'].map((format) => h('button', { class: 'btn small primary', onclick: (e) => run(e.target, async () => { if (!window.confirm('Email the ' + format.toUpperCase() + ' report to your accountant?')) return; const x = await post('/api/admin/books/send', { format, ...qs() }); toast('Sent to ' + x.to + '.'); }) }, 'Email ' + format.toUpperCase() + ' to my accountant')))));
}

async function bkSettings(body, again) {
  const { settings: s, accounts, rules, emailConfigured } = await get('/api/admin/books/settings');
  const large = h('input', { type: 'number', min: '0', step: '1', value: String(s.large / 100) }); const vatOn = h('input', { type: 'checkbox', checked: !!s.vatOn }); const vat = h('input', { type: 'number', min: '0', max: '100', step: '0.5', value: String(s.vat) });
  const acc = h('input', { type: 'email', value: s.accountantEmail || '', placeholder: 'accountant@example.com' });
  body.append(h('form', { class: 'card form', onsubmit: (ev) => { ev.preventDefault(); run(ev.target.querySelector('button[type=submit]'), async () => {
    await api('PUT', '/api/admin/books/settings', { large: toCents(large.value), vatOn: vatOn.checked, vat: Number(vat.value), accountantEmail: acc.value.trim() }); toast('Saved.'); again(); }); } },
    h('h3', {}, 'Settings'), field('Flag amounts of this size or more (USD)', large), h('label', { class: 'check' }, vatOn, 'Charge sales tax on income'), field('Sales tax rate (%)', vat), field('Accountant email', acc),
    emailConfigured ? null : small('Email sending is not set up on the server, so reports cannot be emailed yet.'), h('button', { class: 'btn primary', type: 'submit' }, 'Save')));
  const code = h('input', { required: true, maxlength: 4, placeholder: '5040' }); const name = h('input', { required: true, maxlength: 40 }); const type = h('select', {}, opts(['asset', 'liability', 'equity', 'revenue', 'expense'], 'expense'));
  body.append(h('div', { class: 'card stack' }, h('h3', {}, 'Accounts'), h('div', { class: 'tablewrap' }, h('table', {}, h('tbody', {}, accounts.map((a) => h('tr', {}, h('td', {}, a.code), h('td', {}, a.name), h('td', {}, a.type)))))),
    h('form', { class: 'form', onsubmit: (ev) => { ev.preventDefault(); run(ev.target.querySelector('button[type=submit]'), async () => { await post('/api/admin/books/accounts', { code: code.value.trim(), name: name.value.trim(), type: type.value }); toast('Account added.'); again(); }); } },
      h('h3', {}, 'Add an account'), field('Code (4 digits)', code), field('Name', name), field('Type', type), h('button', { class: 'btn small primary', type: 'submit' }, 'Add account'))));
  const kw = h('input', { required: true, maxlength: 40, placeholder: 'Canva' }); const ra = h('select', {}, accounts.filter((a) => ['expense', 'revenue'].includes(a.type)).map((a) => h('option', { value: a.code }, a.code + ' ' + a.name)));
  body.append(h('div', { class: 'card stack' }, h('h3', {}, 'Sorting rules'), small('When an entry description contains the text, it is put in that category.'),
    rules.length ? h('div', { class: 'tablewrap' }, h('table', {}, h('tbody', {}, rules.map((x) => h('tr', {}, h('td', {}, x.kw), h('td', {}, x.acct)))))) : h('p', { class: 'muted' }, 'No rules.'),
    h('form', { class: 'form', onsubmit: (ev) => { ev.preventDefault(); run(ev.target.querySelector('button[type=submit]'), async () => { await post('/api/admin/books/rules', { kw: kw.value.trim(), acct: ra.value }); toast('Rule added.'); again(); }); } },
      field('Text', kw), field('Category', ra), h('button', { class: 'btn small primary', type: 'submit' }, 'Add rule'))));
  const { audit } = await get('/api/admin/books/audit');
  body.append(h('div', { class: 'card stack' }, h('h3', {}, 'Recent changes to the books'), audit.length ? h('div', { class: 'tablewrap' }, h('table', {}, h('tbody', {}, audit.map((a) => h('tr', {}, h('td', {}, when(a.at)), h('td', {}, a.user), h('td', {}, a.action)))))) : h('p', { class: 'muted' }, 'Nothing yet.')));
}
