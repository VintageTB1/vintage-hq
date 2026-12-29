'use strict';
/* Vintage HQ: business screens. Leads, billing (invoices, monthly services, clients, sent emails), team access, SEO register.
   Uses the helpers from app.js and ops.js (h, get, post, patch, api, run, toast, pill, when, toCents, usd, label, day, tabBar, small, viewFile).
   Nothing here decides money or access by itself: the API enforces every rule and says why when it refuses.
   Text from the API is always inserted as text, never as HTML. */

const BIZ = (window.HQ_PAGES = window.HQ_PAGES || {});
const todayStr = () => new Date().toISOString().slice(0, 10);
const plain = (v) => {   // a value that may be a JSON list written as text
  if (v == null || v === '') return '';
  if (Array.isArray(v)) return v.join(', ');
  const s = String(v);
  if (s.startsWith('[')) { try { const a = JSON.parse(s); if (Array.isArray(a)) return a.join(', '); } catch { /* plain text */ } }
  return s;
};
async function saveFile(path, name) {
  let res;
  try { res = await fetch(API + path, { credentials: 'include' }); } catch { toast('Cannot reach the server.', true); return; }
  if (!res.ok) { toast('Could not download that file.', true); return; }
  const blob = await res.blob(); const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
}
const field = (text, input) => h('label', {}, text, input);
const opts = (list, cur) => list.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, label(o)]; return h('option', { value: v, selected: v === cur }, l); });

/* =============================== leads =============================== */
async function convertLead(l, done) {
  const email = l.email || (window.prompt('This lead has no email address. Enter one for the client account:') || '').trim();
  if (!email) return;
  if (!window.confirm('Make ' + (l.name || email) + ' a client? A new account is emailed a link to choose a password.')) return;
  const url = '/api/admin/leads/' + l.id + '/convert';
  try { await post(url, { email }); }
  catch (err) {
    if (err.code !== 'client_exists') throw err;
    if (!window.confirm(err.message + ' Link this lead to that account?')) return;
    await post(url, { email, linkExisting: true });
  }
  toast('Lead converted to client.'); done();
}

/** A collapsed edit form that sends only the fields the person changed. */
function editForm(title, fields, url, done) {
  const inputs = fields.map(([name, , value]) => h('input', { name, value: value || '' }));
  const form = h('form', { class: 'stack' }, fields.map(([, label], i) => field(label, inputs[i])), h('button', { class: 'btn small primary', type: 'submit' }, 'Save details'));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    run(form.querySelector('button'), async () => {
      const changed = Object.fromEntries(inputs.filter((el, i) => el.value !== (fields[i][2] || '')).map((el) => [el.name, el.value]));
      if (!Object.keys(changed).length) return toast('Nothing changed.');
      await patch(url, changed); toast('Saved.'); done();
    });
  });
  return h('details', {}, h('summary', {}, title), form);
}

function addLeadForm(done) {
  const input = (name, extra) => h('input', { name, ...extra });
  const service = h('select', { name: 'service' }, opts(['Not sure yet', 'Website', 'Marketing', 'AI automation', 'Custom technology'].map((s) => [s, s]), 'Not sure yet'));
  const form = h('form', { class: 'stack' },
    field('Name', input('name', { required: true, maxlength: 100 })),
    field('Email', input('email', { type: 'email', maxlength: 200 })),
    field('Phone or WhatsApp', input('phone', { type: 'tel', maxlength: 30 })),
    field('Company', input('business', { maxlength: 300 })),
    field('Country', input('country', { maxlength: 100 })),
    field('Location', input('location', { maxlength: 200 })),
    field('Service', service),
    field('Enquiry', h('textarea', { name: 'enquiry', maxlength: 1500 })),
    field('Internal notes', h('textarea', { name: 'notes', maxlength: 2000 })),
    h('button', { class: 'btn small primary', type: 'submit' }, 'Add lead'));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    run(form.querySelector('button'), async () => {
      const data = Object.fromEntries(new FormData(form));
      try { await post('/api/admin/leads', data); }
      catch (err) {
        if (err.code !== 'possible_duplicate') throw err;
        if (!window.confirm('Possible duplicates:\n\n' + Object.values(err.fields || {}).join('\n') + '\n\nAdd as a separate lead anyway?')) return;
        await post('/api/admin/leads', { ...data, confirmDuplicate: true });
      }
      toast('Lead added.'); done();
    });
  });
  return h('details', { class: 'card' }, h('summary', {}, 'Add lead'), form);
}

BIZ.leads = async function leads(view) {
  const st = leads.st || ''; const q = leads.q || '';
  const qs = new URLSearchParams(); if (st) qs.set('status', st); if (q) qs.set('q', q);
  const { leads: rows, team, statuses } = await get('/api/admin/leads' + (qs.toString() ? '?' + qs : ''));
  const sel = h('select', {}, opts([['', 'all'], ...[...statuses, 'converted'].map((v) => [v, v.replace(/_/g, ' ')])], st));
  const search = h('input', { type: 'search', placeholder: 'Search name, email, business', value: q, style: 'max-width:320px' });
  const apply = () => { leads.st = sel.value; leads.q = search.value.trim(); leads(view); };
  sel.addEventListener('change', apply); search.addEventListener('keydown', (e) => { if (e.key === 'Enter') apply(); });
  const body = h('div', { class: 'stack' });
  view.replaceChildren(h('h1', {}, 'Leads'),
    h('p', { class: 'small-note' }, 'Enquiries from the website and leads added by the team. Change the status as you talk to them. Deleting a lead erases it for good, so use it only when someone asks for their data to be removed.'),
    h('div', { class: 'row' }, h('label', { class: 'inline' }, 'Show', sel), search, h('button', { class: 'btn small', onclick: apply }, 'Search'),
      h('button', { class: 'btn small', onclick: () => saveFile('/api/admin/leads.csv' + (qs.toString() ? '?' + qs : ''), 'vintage-leads.csv') }, 'Download CSV')), addLeadForm(() => leads(view)), body);
  if (!rows.length) { body.append(h('p', { class: 'muted' }, 'No leads here.')); return; }
  for (const l of rows) {
    const status = h('select', {}, opts((l.client_id ? ['converted'] : statuses).map((v) => [v, v.replace(/_/g, ' ')]), l.status));
    const owner = h('select', {}, opts([['', 'Not assigned'], ...team.map((m) => [m.id, m.name])], l.assigned_to || '')); const notes = h('textarea', { maxlength: 2000, placeholder: 'Notes' }, l.notes || '');
    notes.value = l.notes || '';
    const info = [['Email', l.email], ['WhatsApp', l.whatsapp], ['Business', l.business], ['Country', l.country], ['Location', l.location], ['Added by', l.created_by], ['Last activity', l.updated_at ? when(l.updated_at) : ''], ['Converted', l.converted_at ? when(l.converted_at) + ' by ' + l.converted_by : ''], ['Needs', plain(l.needs)], ['Goals', plain(l.goals)], ['Budget', l.budget], ['Timeline', l.timeline], ['Recommended', l.recommended], ['Consultation', l.consultation], ['Score', l.score]].filter(([, v]) => v !== '' && v != null);
    body.append(h('div', { class: 'card stack' },
      h('div', { class: 'row between' }, h('h3', {}, l.name || l.email || 'Lead'), h('span', { class: 'small-note' }, (l.source || 'website') + ' · ' + when(l.created_at))),
      h('div', { class: 'small-note' }, info.map(([k, v]) => h('div', {}, k + ': ' + v))),
      l.summary ? h('details', {}, h('summary', {}, 'Summary'), h('pre', { class: 'plain' }, l.summary)) : null,
      editForm('Edit details', [['name', 'Name', l.name], ['email', 'Email', l.email], ['phone', 'Phone or WhatsApp', l.whatsapp], ['business', 'Company', l.business], ['country', 'Country', l.country], ['location', 'Location', l.location]], '/api/admin/leads/' + l.id, () => leads(view)),
      h('div', { class: 'row' }, h('label', { class: 'inline' }, 'Status', status), h('label', { class: 'inline' }, 'Assigned to', owner), notes,
        h('button', { class: 'btn small primary', onclick: (e) => run(e.target, async () => { await patch('/api/admin/leads/' + l.id, { ...(l.client_id ? {} : { status: status.value }), notes: notes.value, assignedTo: owner.value }); toast('Saved.'); leads(view); }) }, 'Save'),
        l.client_id ? null : h('button', { class: 'btn small', onclick: (e) => run(e.target, () => convertLead(l, () => leads(view))) }, 'Convert to client'),
        h('button', { class: 'btn small danger', onclick: (e) => run(e.target, async () => { if (!window.confirm('Erase this lead for good? This cannot be undone.')) return; await api('DELETE', '/api/admin/leads/' + l.id); toast('Lead erased.'); leads(view); }) }, 'Erase'))));
  }
};

/* =============================== billing =============================== */
BIZ.billing = async function billing(view) {
  const tab = location.hash.split('/')[2] || 'summary';
  const body = h('div', { class: 'stack' });
  view.replaceChildren(h('h1', {}, 'Billing'),
    tabBar([['summary', 'Summary'], ['invoices', 'Invoices'], ['services', 'Monthly services'], ['clients', 'Clients'], ['emails', 'Sent emails']], tab, '#/billing/'), body);
  const again = () => billing(view);
  await ({ summary: billSummary, invoices: billInvoices, services: billServices, clients: billClients, emails: billEmails }[tab] || billSummary)(body, again);
};

async function billSummary(body, again) {
  const s = await get('/api/admin/summary');
  const stat = (n, t) => h('div', { class: 'card stat' }, h('b', {}, n), h('span', {}, t));
  body.append(h('div', { class: 'grid' }, stat(usd(s.collectedCents, s.currency), 'Collected'), stat(usd(s.outstandingCents, s.currency), 'Waiting to be paid'), stat(usd(s.refundedCents, s.currency), 'Refunded'),
    stat(usd(s.monthlyRecurringCents, s.currency), 'Monthly services, per month'), stat(String(s.activeServices), 'Active monthly services'), stat(String(s.newLeads), 'New leads')));
  body.append(h('div', { class: 'card stack' }, h('h3', {}, 'Monthly billing'),
    small('The system issues monthly invoices by itself every hour. Press this to run it now. It never charges anyone: it only creates invoices and emails them.'),
    h('div', { class: 'row' }, h('button', { class: 'btn small primary', onclick: (e) => run(e.target, async () => {
      const r = await post('/api/admin/billing/run'); const od = Array.isArray(r.markedOverdue) ? r.markedOverdue.length : Number(r.markedOverdue || 0);
      toast(r.invoiced.length + ' invoice(s) created, ' + od + ' marked overdue.'); again(); }) }, 'Run monthly billing now'))));
}

async function billInvoices(body, again) {
  const [{ invoices }, { clients }] = await Promise.all([get('/api/admin/invoices'), get('/api/admin/clients')]);
  const cur = billInvoices.f || 'unpaid';
  const shown = invoices.filter((i) => cur === 'all' || i.status === cur);
  body.append(h('div', { class: 'tabs' }, [['unpaid', 'Unpaid'], ['paid', 'Paid'], ['all', 'All']].map(([k, l]) => h('button', { class: k === cur ? 'on' : '', onclick: () => { billInvoices.f = k; again(); } }, l))));
  body.append(small('Clients pay by bank transfer. Check proofs of payment under Payments. Mark an invoice paid here only after you have seen the money in the real bank account. Refunds go through the Refunds page.'));
  const act = (i) => {
    const a = [h('button', { class: 'btn small', onclick: () => viewFile('/api/admin/invoices/' + i.id + '/pdf', i.id + '.pdf') }, 'PDF')];
    if (i.status === 'unpaid') {
      a.push(h('button', { class: 'btn small primary', onclick: (e) => run(e.target, async () => { if (!window.confirm('Only press OK if you have seen ' + usd(i.amountCents, i.currency) + ' in the real bank account for ' + i.id + '.')) return; await post('/api/admin/invoices/' + i.id + '/mark-paid'); toast('Marked paid. The client was emailed.'); again(); }) }, 'Payment received'));
      a.push(h('button', { class: 'btn small danger', onclick: (e) => run(e.target, async () => { if (!window.confirm('Void ' + i.id + '? It will no longer be payable.')) return; await post('/api/admin/invoices/' + i.id + '/void'); again(); }) }, 'Void'));
    }
    if (i.status === 'paid' && i.project && i.project.role === 'deposit' && !i.project.balanceInvoice)
      a.push(h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { if (!window.confirm('Is the package finished? This invoices the balance and emails the client.')) return; await post('/api/admin/invoices/' + i.id + '/invoice-balance'); toast('Balance invoice sent.'); again(); }) }, 'Invoice the balance'));
    return h('div', { class: 'row' }, a);
  };
  body.append(shown.length ? h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Invoice', 'Client', 'For', 'Amount', 'Status', 'Due', ''].map((t) => h('th', {}, t)))),
    h('tbody', {}, shown.map((i) => h('tr', {}, h('td', {}, i.id), h('td', {}, i.clientName), h('td', {}, i.desc + (i.proofCount ? ' (' + i.proofCount + ' proof' + (i.proofCount === 1 ? '' : 's') + ' uploaded)' : '')),
      h('td', {}, usd(i.amountCents, i.currency)), h('td', {}, tag(i.status, ['paid'], ['void'])), h('td', {}, day(i.due)), h('td', {}, act(i)))))))
    : h('p', { class: 'muted' }, 'No invoices here.'));
  const who = h('select', {}, clients.map((c) => h('option', { value: c.id }, c.name + ' (' + c.email + ')')));
  const desc = h('input', { required: true, maxlength: 80, placeholder: 'What it is for' }); const amt = h('input', { required: true, type: 'number', min: '0.01', step: '0.01', placeholder: '0.00' });
  const due = h('input', { type: 'number', min: '0', max: '365', value: '7' });
  body.append(h('form', { class: 'card form', onsubmit: (ev) => { ev.preventDefault(); run(ev.target.querySelector('button[type=submit]'), async () => {
    await post('/api/admin/invoices', { clientId: who.value, description: desc.value.trim(), amountCents: toCents(amt.value), dueInDays: Number(due.value || 7) }); toast('Invoice created and emailed.'); desc.value = ''; amt.value = ''; again(); }); } },
    h('h3', {}, 'New invoice'), clients.length ? null : small('No clients yet. Add one under Clients first.'), field('Client', who), field('For', desc), field('Amount (USD)', amt), field('Due in days', due), h('button', { class: 'btn primary', type: 'submit', disabled: !clients.length }, 'Create and email invoice')));
}

async function billServices(body, again) {
  const [{ subscriptions }, { clients }] = await Promise.all([get('/api/admin/subscriptions'), get('/api/admin/clients')]);
  body.append(small('A monthly service is an ongoing plan, such as a care plan or marketing. The system invoices it each month. Cancelling stops future invoices only.'));
  body.append(subscriptions.length ? h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Service', 'Client', 'Plan', 'Per month', 'Next invoice', 'Status'].map((t) => h('th', {}, t)))),
    h('tbody', {}, subscriptions.map((s) => {
      const st = h('select', {}, opts(['active', 'due', 'overdue', 'cancelled'], s.status));
      st.addEventListener('change', () => run(st, async () => { if (st.value === 'cancelled' && !window.confirm('Cancel ' + s.id + '? No more invoices will be made.')) { st.value = s.status; return; } await patch('/api/admin/subscriptions/' + s.id, { status: st.value }); toast('Saved.'); again(); }));
      return h('tr', {}, h('td', {}, s.id), h('td', {}, s.clientName), h('td', {}, s.plan), h('td', {}, usd(s.amountCents)), h('td', {}, day(s.next)), h('td', {}, st));
    })))) : h('p', { class: 'muted' }, 'No monthly services yet.'));
  const who = h('select', {}, clients.map((c) => h('option', { value: c.id }, c.name + ' (' + c.email + ')')));
  const plan = h('input', { required: true, maxlength: 80, placeholder: 'For example Website care plan, Growth' }); const amt = h('input', { required: true, type: 'number', min: '0.01', step: '0.01' });
  const next = h('input', { type: 'number', min: '0', max: '365', value: '30' });
  body.append(h('form', { class: 'card form', onsubmit: (ev) => { ev.preventDefault(); run(ev.target.querySelector('button[type=submit]'), async () => {
    await post('/api/admin/subscriptions', { clientId: who.value, plan: plan.value.trim(), amountCents: toCents(amt.value), nextInDays: Number(next.value || 30) }); toast('Monthly service added.'); plan.value = ''; amt.value = ''; again(); }); } },
    h('h3', {}, 'Add a monthly service'), field('Client', who), field('Plan', plan), field('Amount per month (USD)', amt), field('First invoice in (days)', next), h('button', { class: 'btn primary', type: 'submit', disabled: !clients.length }, 'Add service')));
}

async function billClients(body, again) {
  const { clients } = await get('/api/admin/clients');
  body.append(small('Clients sign up themselves in the portal, or you can invite them here. Switching a client off signs them out and stops them signing in. Their records stay.'));
  body.append(clients.length ? h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Name', 'Email', 'Email confirmed', 'Joined', 'Access'].map((t) => h('th', {}, t)))),
    h('tbody', {}, clients.map((c) => h('tr', {}, h('td', {}, c.name, h('div', { class: 'small-note' }, [c.company, c.phone, c.services, c.manager && 'Manager: ' + c.manager].filter(Boolean).join(' · ')), editForm('Edit', [['name', 'Name', c.name], ['company', 'Company', c.company], ['phone', 'Phone', c.phone], ['country', 'Country', c.country], ['location', 'Location', c.location], ['paymentArrangement', 'Payment arrangement', c.paymentArrangement], ['notes', 'Internal notes', c.notes]], '/api/admin/clients/' + c.id, again)), h('td', {}, c.email), h('td', {}, c.emailVerified ? 'yes' : 'no'), h('td', {}, day(c.createdAt)),
      h('td', {}, h('button', { class: 'btn small' + (c.active === false ? ' primary' : ' danger'), onclick: (e) => run(e.target, async () => {
        if (c.active !== false && !window.confirm('Switch off ' + c.name + '? They will be signed out.')) return;
        await patch('/api/admin/clients/' + c.id + '/status', { active: c.active === false }); again(); }) }, c.active === false ? 'Switch on' : 'Switch off'))))))) : h('p', { class: 'muted' }, 'No clients yet.'));
  body.append(await addClientForm(again));
}

async function addClientForm(done) {
  const { team } = await get('/api/admin/team');
  const input = (name, extra) => h('input', { name, ...extra });
  const manager = h('select', { name: 'managerId' }, opts([['', 'Not assigned'], ...team.filter((m) => m.active).map((m) => [m.id, m.name])], ''));
  const form = h('form', { class: 'card form', onsubmit: (ev) => {
    ev.preventDefault();
    run(form.querySelector('button[type=submit]'), async () => {
      const fd = new FormData(form);
      const data = { ...Object.fromEntries(fd), services: fd.getAll('services') };
      try { await post('/api/admin/clients', data); }
      catch (err) {
        if (err.code !== 'possible_duplicate') throw err;
        if (!window.confirm('Possible duplicates:\n\n' + Object.values(err.fields || {}).join('\n') + '\n\nAdd as a new client anyway?')) return;
        await post('/api/admin/clients', { ...data, confirmDuplicate: true });
      }
      toast('Client added. Invitation sent.'); done();
    });
  } },
    h('h3', {}, 'Add a client'),
    field('Name', input('name', { required: true, maxlength: 100 })),
    field('Email', input('email', { required: true, type: 'email' })),
    field('Company', input('company', { maxlength: 300 })),
    field('Phone', input('phone', { type: 'tel', maxlength: 30 })),
    field('Country', input('country', { maxlength: 100 })),
    field('Location', input('location', { maxlength: 200 })),
    h('fieldset', {}, h('legend', {}, 'Agreed services'), ['Website', 'Marketing', 'AI automation', 'Custom technology'].map((v) => h('label', { class: 'inline' }, h('input', { type: 'checkbox', name: 'services', value: v }), v))),
    field('Payment arrangement', h('textarea', { name: 'paymentArrangement', maxlength: 1000 })),
    field('Project manager', manager),
    field('Internal notes', h('textarea', { name: 'notes', maxlength: 2000 })),
    h('button', { class: 'btn primary', type: 'submit' }, 'Add client and send invitation'));
  return form;
}

async function billEmails(body) {
  const { mail } = await get('/api/admin/outbox');
  body.append(small('The last 100 emails the system tried to send. "failed" means it could not be delivered; the reason is shown.'));
  body.append(mail.length ? h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['When', 'To', 'Subject', 'Status'].map((t) => h('th', {}, t)))),
    h('tbody', {}, mail.map((m) => h('tr', {}, h('td', {}, when(m.created_at)), h('td', {}, m.to_addr), h('td', {}, m.subject), h('td', {}, tag(m.status, ['sent'], ['failed']), m.error ? h('div', { class: 'small-note' }, m.error) : null)))))) : h('p', { class: 'muted' }, 'Nothing sent yet.'));
}

/* =============================== team access =============================== */
BIZ.people = async function people(view) {
  const { team } = await get('/api/admin/team');
  const again = () => people(view);
  const mine = (typeof me !== 'undefined' && me) || {};
  const rows = team.map((m) => {
    const locked = m.role === 'owner' || m.id === mine.id;
    const role = h('select', { disabled: locked }, opts(m.role === 'owner' ? ['owner'] : ['admin', 'staff'], m.role));
    role.addEventListener('change', () => run(role, async () => { if (!window.confirm('Change ' + m.name + ' to ' + role.value + '? They will have to sign in again.')) { role.value = m.role; return; } await patch('/api/admin/team/' + m.id, { role: role.value }); toast('Role changed.'); again(); }));
    return h('tr', {}, h('td', {}, m.name + (m.id === mine.id ? ' (you)' : '')), h('td', {}, m.email), h('td', {}, role), h('td', {}, m.active ? tag('active', ['active']) : tag('switched off', [], ['switched off']), m.invitePending ? h('div', { class: 'small-note' }, 'Invitation not accepted yet') : null),
      h('td', {}, locked ? '' : [m.invitePending && m.active ? h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => {
        if (!window.confirm('Send a new invitation to ' + m.email + '? The earlier link will stop working.')) return;
        const out = await post('/api/admin/team/' + m.id + '/resend-invite'); toast(out.message || 'Invitation sent.'); }) }, 'Resend invitation') : null, ' ', h('button', { class: 'btn small' + (m.active ? ' danger' : ' primary'), onclick: (e) => run(e.target, async () => {
        if (m.active && !window.confirm('Switch off ' + m.name + '? They will be signed out and cannot sign in.')) return; await patch('/api/admin/team/' + m.id, { active: !m.active }); again(); }) }, m.active ? 'Switch off' : 'Switch on'), ' ',
        (mine.role === 'owner' || (mine.role === 'admin' && m.role === 'staff')) ? h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => {
          const reason = window.prompt('Reset two-factor for ' + m.name + '? They will be signed out everywhere and must set it up again. Why? (at least 5 characters)'); if (!reason) return;
          await post('/api/admin/team/' + m.id + '/reset-mfa', { reason }); toast('Two-factor reset for ' + m.name + '.'); again(); }) }, 'Reset two-factor') : null, ' ',
        mine.role === 'owner' ? h('button', { class: 'btn small danger', onclick: (e) => run(e.target, async () => {
          if (!window.confirm('Erase the account of ' + m.name + ' (' + m.email + ') for good? This cannot be undone. You can invite the same email again afterwards.')) return;
          await api('DELETE', '/api/admin/team/' + m.id); toast('Account erased.'); again(); }) }, 'Erase') : null]));
  });
  const name = h('input', { required: true, maxlength: 100 }); const email = h('input', { required: true, type: 'email' }); const role = h('select', {}, opts(['staff', 'admin'], 'staff'));
  view.replaceChildren(h('h1', {}, 'Team access'),
    h('p', { class: 'small-note' }, 'Owner: everything. Admin: money, books, approvals and quotes. Staff: leads, the client list and reading forms, handovers and orders. Nobody can change their own role or switch themselves off. New people get an email to choose a password.'),
    h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Name', 'Email', 'Role', 'Status', ''].map((t) => h('th', {}, t)))), h('tbody', {}, rows))),
    h('form', { class: 'card form', onsubmit: (ev) => { ev.preventDefault(); run(ev.target.querySelector('button[type=submit]'), async () => { await post('/api/admin/team', { name: name.value.trim(), email: email.value.trim(), role: role.value }); toast('Invitation sent.'); again(); }); } },
      h('h3', {}, 'Add a team member'), field('Name', name), field('Email', email), field('Role', role), small('Team members must set up two-factor sign-in before they can use HQ.'), h('button', { class: 'btn primary', type: 'submit' }, 'Send invitation')));
};

/* =============================== SEO register =============================== */
BIZ.seo = async function seo(view) {
  const tab = location.hash.split('/')[2] || 'rankings';
  const { backlinks, rankings, note } = await get('/api/admin/seo');
  const again = () => seo(view);
  const body = h('div', { class: 'stack' });
  view.replaceChildren(h('h1', {}, 'SEO register'), small(note + ' Rankings need a source and the date they were measured, for example Google Search Console.'),
    tabBar([['rankings', 'Rankings (' + rankings.length + ')'], ['links', 'Backlinks (' + backlinks.length + ')']], tab, '#/seo/'), body);
  const del = (path) => (e) => run(e.target, async () => { if (!window.confirm('Delete this entry?')) return; await api('DELETE', path); again(); });
  if (tab === 'links') {
    body.append(backlinks.length ? h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Link from', 'To our page', 'Anchor', 'Type', 'Status', 'Note', ''].map((t) => h('th', {}, t)))),
      h('tbody', {}, backlinks.map((b) => {
        const st = h('select', {}, opts(['prospect', 'requested', 'live', 'lost', 'rejected'], b.status)); const nt = h('input', { maxlength: 500, value: b.note || '' });
        return h('tr', {}, h('td', {}, b.url), h('td', {}, b.target_page), h('td', {}, b.anchor), h('td', {}, b.kind), h('td', {}, st), h('td', {}, nt),
          h('td', {}, h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { await patch('/api/admin/seo/backlinks/' + b.id, { status: st.value, note: nt.value }); toast('Saved.'); again(); }) }, 'Save'), h('button', { class: 'btn small danger', onclick: del('/api/admin/seo/backlinks/' + b.id) }, 'Delete'))));
      })))) : h('p', { class: 'muted' }, 'No backlinks recorded.'));
    const url = h('input', { required: true, type: 'url', placeholder: 'https://' }); const target = h('input', { maxlength: 200, placeholder: '/' }); const anchor = h('input', { maxlength: 200 }); const kind = h('input', { maxlength: 60, placeholder: 'Directory, guest post, partner...' });
    const status = h('select', {}, opts(['prospect', 'requested', 'live', 'lost', 'rejected'], 'prospect')); const nt = h('input', { maxlength: 500 });
    body.append(h('form', { class: 'card form', onsubmit: (ev) => { ev.preventDefault(); run(ev.target.querySelector('button[type=submit]'), async () => { await post('/api/admin/seo/backlinks', { url: url.value.trim(), targetPage: target.value.trim(), anchor: anchor.value.trim(), kind: kind.value.trim(), status: status.value, note: nt.value.trim() }); toast('Added.'); again(); }); } },
      h('h3', {}, 'Add a backlink'), field('Page that links to us', url), field('Our page it points to', target), field('Anchor text', anchor), field('Type', kind), field('Status', status), field('Note', nt), h('button', { class: 'btn primary', type: 'submit' }, 'Add')));
    return;
  }
  body.append(rankings.length ? h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Measured', 'Keyword', 'Country', 'Page', 'Position', 'Impressions', 'Clicks', 'Source', ''].map((t) => h('th', {}, t)))),
    h('tbody', {}, rankings.map((r) => h('tr', {}, h('td', {}, r.measured_on), h('td', {}, r.keyword), h('td', {}, r.country), h('td', {}, r.page), h('td', {}, r.position ?? ''), h('td', {}, r.impressions ?? ''), h('td', {}, r.clicks ?? ''), h('td', {}, r.source),
      h('td', {}, h('button', { class: 'btn small danger', onclick: del('/api/admin/seo/rankings/' + r.id) }, 'Delete'))))))) : h('p', { class: 'muted' }, 'No rankings recorded.'));
  const kw = h('input', { required: true, maxlength: 120 }); const ct = h('input', { required: true, maxlength: 40 }); const pg = h('input', { maxlength: 200, placeholder: '/' });
  const pos = h('input', { type: 'number', min: '0', step: '0.1' }); const imp = h('input', { type: 'number', min: '0' }); const clk = h('input', { type: 'number', min: '0' });
  const src = h('input', { required: true, maxlength: 80, placeholder: 'Google Search Console' }); const on = h('input', { required: true, type: 'date', value: todayStr(), max: todayStr() });
  body.append(h('form', { class: 'card form', onsubmit: (ev) => { ev.preventDefault(); run(ev.target.querySelector('button[type=submit]'), async () => {
    const num = (i) => (i.value === '' ? null : Number(i.value));
    await post('/api/admin/seo/rankings', { keyword: kw.value.trim(), country: ct.value.trim(), page: pg.value.trim(), position: num(pos), impressions: num(imp), clicks: num(clk), source: src.value.trim(), measuredOn: on.value }); toast('Added.'); again(); }); } },
    h('h3', {}, 'Add a ranking'), field('Keyword', kw), field('Country', ct), field('Page', pg), field('Position', pos), field('Impressions', imp), field('Clicks', clk), field('Source', src), field('Date measured', on), h('button', { class: 'btn primary', type: 'submit' }, 'Add')));
};
