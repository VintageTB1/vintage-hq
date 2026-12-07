'use strict';
/* Vintage HQ: Reports. One month at a time: the work, the money, the people, the AI team, workflows and Client Acquisition.
   Each section appears only if the signed-in account may see it. Figures are counts and totals from your own records; nothing here changes anything.
   Uses the helpers from app.js and ops.js (h, get, usd, small). */

(window.HQ_PAGES = window.HQ_PAGES || {}).reports = async function reports(view) {
  const thisMonth = new Date().toISOString().slice(0, 7);
  const month = location.hash.split('/')[2] || thisMonth;
  const r = await get('/api/admin/reports/summary?month=' + encodeURIComponent(month));
  const stat = (name, value) => h('div', { class: 'card stat' }, h('b', {}, String(value ?? 0)), h('span', {}, name));
  const pick = h('input', { type: 'month', value: month, max: thisMonth, 'aria-label': 'Month' });
  pick.addEventListener('change', () => { if (pick.value) location.hash = '#/reports/' + pick.value; });
  const kids = [h('h1', {}, 'Reports'), h('div', { class: 'row' }, h('label', {}, 'Month ', pick),
    h('button', { class: 'btn small', onclick: () => { location.hash = '#/reports/' + thisMonth; } }, 'This month')),
    small('A month-by-month summary of the whole company. Money is in ' + ((r.money && r.money.currency) || 'USD') + '. For the full books, exports and tax-style reports, use Books.')];
  const w = r.work || {};
  kids.push(h('h2', {}, 'Work'), h('div', { class: 'grid' }, stat('New clients', w.newClients), stat('New leads', w.newLeads), stat('Projects started', w.projectsStarted), stat('Projects completed', w.projectsCompleted), stat('Custom orders requested', w.customOrdersRequested)));
  if (r.money) { const m = r.money; kids.push(h('h2', { style: 'margin-top:20px' }, 'Money'), h('div', { class: 'grid' },
    stat('Invoiced', usd(m.invoicedCents, m.currency)), stat('Received', usd(m.receivedCents, m.currency)), stat('Refunded', usd(m.refundedCents, m.currency)), stat('Unpaid right now', usd(m.outstandingNowCents, m.currency)))); }
  if (r.people) kids.push(h('h2', { style: 'margin-top:20px' }, 'People'), h('div', { class: 'grid' }, stat('Active employees', r.people.activeEmployees), stat('Hired', r.people.hired), stat('Left', r.people.left)));
  if (r.ai) kids.push(h('h2', { style: 'margin-top:20px' }, 'AI services'), h('div', { class: 'grid' }, stat('AI calls', r.ai.calls), stat('Spent', '$' + (Number(r.ai.spentCents || 0) / 100).toFixed(2)), stat('Blocked or failed', r.ai.blockedOrFailed)),
    small('The nine AI employees run as coded routines and do not use an AI service, so these figures only count the optional AI drafting tools.'));
  if (r.workflows) kids.push(h('h2', { style: 'margin-top:20px' }, 'Workflows'), h('div', { class: 'grid' }, stat('Runs', r.workflows.runs), stat('Failed', r.workflows.failed), stat('Waiting for approval now', r.workflows.awaitingApproval)));
  if (r.acquisition) kids.push(h('h2', { style: 'margin-top:20px' }, 'Client Acquisition'), h('div', { class: 'grid' }, stat('Prospects added', r.acquisition.prospectsAdded), stat('Emails sent', r.acquisition.emailsSent), stat('Won', r.acquisition.won)));
  view.replaceChildren(...kids);
};
