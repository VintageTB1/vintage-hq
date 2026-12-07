'use strict';
/* Vintage HQ: owner tasks. Payment proofs, custom orders, projects, client onboarding forms, handovers.
   Uses the helpers from app.js (h, get, post, patch, run, toast, pill, when, money, toCents, refresh, API).
   Nothing here decides money or access by itself: the API enforces every rule and says why when it refuses. */

const OPS = (window.HQ_PAGES = window.HQ_PAGES || {});
const label = (s) => String(s || '').replace(/_/g, ' ');
const usd = (cents, cur) => (cur && cur !== 'USD' ? cur + ' ' : '$') + (Number(cents || 0) / 100).toFixed(2);
const day = (s) => (s ? String(s).slice(0, 10) : '');
const sp = (cls) => h('span', { class: 'pill ' + cls }, '');
const tag = (s, good = [], bad = []) => h('span', { class: 'pill' + (good.includes(s) ? ' live' : bad.includes(s) ? ' dr-rejected' : ''), }, label(s));
const back = (href, text) => h('p', {}, h('a', { href }, '< ' + text));
const small = (t) => h('div', { class: 'small-note' }, t);
const tabBar = (tabs, cur, base) => h('div', { class: 'tabs' }, tabs.map(([k, l]) => h('button', { class: k === cur ? 'on' : '', onclick: () => { location.hash = base + k; } }, l)));

/* ---- viewing a file: fetched with the sign-in cookie, shown in a pop-up (images, PDFs) or saved (anything else) ---- */
async function viewFile(path, name, textMode) {
  let res;
  try { res = await fetch(API + path, { credentials: 'include' }); } catch { toast('Cannot reach the server.', true); return; }
  if (!res.ok) { toast('Could not open that file.', true); return; }
  const blob = await res.blob(); const url = URL.createObjectURL(blob); const type = blob.type || '';
  const close = () => { URL.revokeObjectURL(url); ov.remove(); };
  let body;
  if (type.startsWith('image/')) body = h('img', { src: url, alt: name, class: 'viewimg' });
  else if (type === 'application/pdf') body = h('iframe', { src: url, title: name, class: 'viewframe' });
  else if (textMode && type.startsWith('text/html')) { const f = h('iframe', { title: name, class: 'viewframe', sandbox: '' }); blob.text().then((t) => { f.srcdoc = t; }); body = f; }
  else body = h('a', { class: 'btn primary', href: url, download: name || 'file' }, 'Save ' + (name || 'file'));
  const ov = h('div', { class: 'modal', role: 'dialog' }, h('div', { class: 'modalbox' }, h('div', { class: 'row between' }, h('b', {}, name || 'File'), h('button', { class: 'btn small', onclick: close }, 'Close')), body));
  document.body.append(ov);
}
async function uploadRaw(path, file) {
  const res = await fetch(API + path, { method: 'POST', credentials: 'include', headers: { 'content-type': file.type || 'application/octet-stream' }, body: file });
  let data = null; try { data = await res.json(); } catch { /* none */ }
  if (!res.ok) throw new ApiError(res.status, data || {});
  return data;
}
const fileBtn = (f, path) => h('button', { class: 'btn small', onclick: () => viewFile(path, f.name) }, 'Open ' + f.name);

/* =============================== payment proofs =============================== */
OPS.payments = async function payments(view) {
  const tab = location.hash.split('/')[2] || 'todo';
  const { proofs } = await get('/api/admin/proofs');
  const todo = proofs.filter((p) => ['proof_submitted', 'under_verification'].includes(p.status));
  const done = proofs.filter((p) => ['verified', 'rejected'].includes(p.status));
  const show = tab === 'done' ? done : tab === 'all' ? proofs : todo;
  const body = h('div', { class: 'stack' });
  view.replaceChildren(h('h1', {}, 'Payments'), tabBar([['todo', 'To check (' + todo.length + ')'], ['done', 'Decided'], ['all', 'All']], tab, '#/payments/'),
    h('p', { class: 'small-note' }, 'Clients pay by bank transfer and upload proof. Open the proof, then check the real bank account. Only press Verify after you have seen the money there. Verifying marks the invoice paid and unlocks whatever depends on it.'), body);
  body.append(...(show.length ? show.map(proofCard) : [h('p', { class: 'muted' }, 'Nothing here.')]));
};

function proofCard(p) {
  const note = h('input', { placeholder: 'Note (required to reject)', maxlength: '500' });
  const seen = h('input', { type: 'checkbox' });
  const review = (action, extra) => (e) => run(e.target, async () => { await post(`/api/admin/proofs/${p.id}/review`, { action, note: note.value.trim(), ...extra }); toast(action === 'verify' ? 'Verified. The invoice is marked paid.' : action === 'reject' ? 'Rejected. The client can upload new proof.' : 'Marked as being checked.'); refresh(); });
  const open = ['proof_submitted', 'under_verification'].includes(p.status);
  const history = h('div', {});
  return h('div', { class: 'card stack' },
    h('div', { class: 'row between' }, h('h3', {}, p.invoice + ' - ' + (p.clientName || 'client') + ' '), tag(p.status, ['verified'], ['rejected'])),
    small('Client says they paid ' + (p.reportedAmount == null ? '(amount not given)' : p.reportedAmount.toFixed(2) + ' ' + p.currency) + ' - uploaded ' + when(p.submittedAt) + ' - ' + p.name),
    p.duplicateOf ? h('div', { class: 'banner bad' }, 'This is the same file as proof #' + p.duplicateOf + ' on another invoice. Look carefully.') : null,
    p.note ? small('Note: ' + p.note) : null,
    h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => viewFile(`/api/admin/proofs/${p.id}/file`, p.name) }, 'Open proof'),
      h('button', { class: 'btn small', onclick: async (e) => { const { events } = await get(`/api/admin/invoices/${p.invoice}/payment-history`).catch((x) => { fail(x); return { events: [] }; });
        history.replaceChildren(h('table', {}, h('tbody', {}, events.map((x) => h('tr', {}, h('td', {}, when(x.at)), h('td', {}, x.actor), h('td', {}, x.action), h('td', {}, x.detail)))))); e.target.remove(); } }, 'Payment history')),
    history,
    open ? h('div', { class: 'stack' }, note,
      h('label', { class: 'check' }, seen, 'I have seen this money in the real bank account'),
      h('div', { class: 'row' },
        p.status === 'proof_submitted' && h('button', { class: 'btn small', onclick: review('start_verification') }, 'Start checking'),
        h('button', { class: 'btn small primary', onclick: (e) => { if (!seen.checked) { toast('Tick the box only after you have seen the money in the bank.', true); return; } review('verify', { bankConfirmed: true })(e); } }, 'Verify: money received'),
        h('button', { class: 'btn small danger', onclick: (e) => { if (!note.value.trim()) { toast('Write why you are rejecting it.', true); return; } review('reject')(e); } }, 'Reject'))) : null);
}

/* =============================== custom orders =============================== */
OPS.orders = async function orders(view) {
  const parts = location.hash.split('/');
  if (parts[2] && !['open', 'all', 'closed'].includes(parts[2])) return orderPage(view, parts[2]);
  const tab = parts[2] || 'open';
  const { orders: list } = await get('/api/admin/custom-orders');
  const isOpen = (o) => !['cancelled', 'declined'].includes(o.status) && o.stage !== 'completed';
  const show = tab === 'all' ? list : tab === 'closed' ? list.filter((o) => !isOpen(o)) : list.filter(isOpen);
  view.replaceChildren(h('h1', {}, 'Custom orders'), tabBar([['open', 'Open'], ['closed', 'Closed'], ['all', 'All']], tab, '#/orders/'),
    show.length ? h('div', { class: 'card tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Order', 'Client', 'Stage', 'Total', 'Paid', 'Updated'].map((x) => h('th', {}, x)))),
      h('tbody', {}, show.map((o) => h('tr', {}, h('td', {}, h('a', { href: '#/orders/' + o.id }, o.id + ' ' + o.title), o.cancelRequested ? h('div', { class: 'small-note' }, 'asked to cancel') : null), h('td', {}, o.clientName), h('td', {}, tag(o.stage, ['completed', 'in_progress'], ['cancelled', 'declined'])),
        h('td', {}, o.totalCents == null ? '-' : usd(o.totalCents)), h('td', {}, o.paid == null ? '-' : '$' + o.paid.toFixed(2)), h('td', {}, when(o.updatedAt))))))) : h('p', { class: 'muted' }, 'No orders here.'));
};

async function orderPage(view, id) {
  const { order: o, client, depositInvoice, balanceInvoice } = await get('/api/admin/custom-orders/' + id);
  const kids = [back('#/orders', 'All custom orders')];
  kids.push(h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, o.id + ' - ' + o.title + ' '), tag(o.stage, ['completed', 'in_progress'], ['cancelled', 'declined'])),
    small(client.name + ' - ' + client.email), small('Service: ' + o.service + (o.budget ? ' - budget: ' + o.budget : '') + (o.deadline ? ' - wanted by: ' + o.deadline : '')),
    h('pre', { class: 'plain' }, o.description),
    o.files.filter((f) => f.kind === 'brief').length ? h('div', { class: 'row' }, o.files.filter((f) => f.kind === 'brief').map((f) => fileBtn(f, `/api/admin/custom-orders/${o.id}/files/${f.id}`))) : null,
    o.cancelRequestedAt && o.status !== 'cancelled' ? h('div', { class: 'banner bad' }, 'The client asked to cancel' + (o.cancelReason ? ': ' + o.cancelReason : '') + '. Suggested refund: ' + usd(o.refundSuggestionCents) + '.') : null));

  if (o.quote) kids.push(h('div', { class: 'card stack' }, h('h3', {}, 'Quote'),
    h('table', {}, h('tbody', {}, o.quote.items.map((i) => h('tr', {}, h('td', {}, i.label), h('td', {}, usd(i.amountCents)))), h('tr', {}, h('td', {}, h('b', {}, 'Total')), h('td', {}, h('b', {}, usd(o.quote.totalCents)))))),
    small('Deposit ' + usd(o.quote.depositCents) + ' (' + o.quote.depositPercent + '%) - balance ' + usd(o.quote.balanceCents) + (o.quote.timelineDays ? ' - ' + o.quote.timelineDays + ' days' : '') + ' - valid until ' + day(o.quote.expiresAt) + (o.quote.expired ? ' (expired)' : '')),
    small('Deposit invoice: ' + (depositInvoice ? depositInvoice.id + ' ' + depositInvoice.status : 'not yet') + ' - balance invoice: ' + (balanceInvoice ? balanceInvoice.id + ' ' + balanceInvoice.status : 'not yet')),
    small('Revisions: ' + o.revisions.used + ' of ' + o.revisions.included + ' used' + (o.revisions.extra ? ' (' + o.revisions.extra + ' extra)' : '')), o.quote.note ? small('Note to client: ' + o.quote.note) : null));

  // actions by stage
  if (o.status === 'requested' || (o.status === 'quoted' && o.quote)) kids.push(quoteForm(o));
  if (o.status === 'requested') { const why = h('input', { placeholder: 'Reason (optional, sent to the client)' });
    kids.push(h('div', { class: 'card stack' }, h('h3', {}, 'Decline this request'), why, h('div', { class: 'row' }, h('button', { class: 'btn small danger', onclick: (e) => { if (confirm('Decline this request?')) run(e.target, async () => { await post(`/api/admin/custom-orders/${o.id}/reject`, { reason: why.value.trim() }); refresh(); }); } }, 'Decline')))); }
  if (o.stage === 'in_progress' || o.stage === 'deposit_pending') kids.push(h('div', { class: 'card stack' }, h('h3', {}, 'Work'),
    o.stage === 'deposit_pending' ? small('The deposit is not verified yet. Verify it under Payments, then start work.') : null,
    h('div', { class: 'row' }, h('button', { class: 'btn small primary', onclick: (e) => run(e.target, async () => { await post(`/api/admin/custom-orders/${o.id}/start`); toast('Work started. The client was told.'); refresh(); }) }, 'Mark work started'))));
  if (o.status === 'accepted') kids.push(deliverCard(o));
  if (o.status === 'delivered') kids.push(h('div', { class: 'card stack' }, h('h3', {}, 'Delivered'), small(o.deliveryReleased ? 'The balance is paid and the files are released to the client.' : 'Waiting for the balance. Files are released automatically once you verify it under Payments.'), o.deliveryNote ? small('Delivery note: ' + o.deliveryNote) : null,
    h('div', { class: 'row' }, o.files.filter((f) => f.kind === 'delivery').map((f) => fileBtn(f, `/api/admin/custom-orders/${o.id}/files/${f.id}`)))));
  if (!['cancelled', 'declined'].includes(o.status)) kids.push(cancelCard(o));

  // messages
  const msg = h('textarea', { placeholder: 'Message to the client (they get an email)', maxlength: '2000' });
  kids.push(h('div', { class: 'card stack' }, h('h3', {}, 'Messages'), o.messages.length ? h('div', { class: 'stack' }, o.messages.map((m) => h('div', { class: 'msg' }, h('b', {}, (m.name || m.role || '') + ' '), h('span', { class: 'small-note' }, when(m.at || m.createdAt)), h('div', {}, m.body)))) : small('No messages yet.'), msg,
    h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: (e) => { if (!msg.value.trim()) return; run(e.target, async () => { await post(`/api/admin/custom-orders/${o.id}/messages`, { body: msg.value.trim() }); refresh(); }); } }, 'Send message'))));
  view.replaceChildren(h('div', { class: 'stack' }, kids));
}

function quoteForm(o) {
  const rows = h('div', { class: 'stack' });
  const addRow = (label = '', amt = '') => { const l = h('input', { placeholder: 'What it covers', value: label, maxlength: '120' }); const a = h('input', { type: 'number', min: '0', step: '0.01', placeholder: '$', value: amt }); const r = h('div', { class: 'two qrow' }, l, h('span', { class: 'row' }, a, h('button', { type: 'button', class: 'btn small', onclick: () => r.remove() }, 'Remove'))); r._l = l; r._a = a; rows.append(r); };
  if (o.quote) o.quote.items.forEach((i) => addRow(i.label, (i.amountCents / 100).toString())); else addRow();
  const note = h('textarea', { placeholder: 'Note to the client (optional)' }); note.value = o.quote ? o.quote.note || '' : '';
  const valid = h('input', { type: 'number', min: '1', max: '90', value: '14' }); const days = h('input', { type: 'number', min: '1', max: '730', value: o.quote && o.quote.timelineDays ? o.quote.timelineDays : '' });
  const revs = h('input', { type: 'number', min: '0', max: '20', value: o.revisions.included });
  return h('div', { class: 'card stack' }, h('h3', {}, o.quote ? 'Send a new quote' : 'Send a quote'), small('One line per part of the work, so the client sees what they pay for. The deposit and balance are worked out for you.'), rows,
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn small', onclick: () => addRow() }, 'Add a line')), note,
    h('div', { class: 'two' }, h('label', {}, 'Valid for (days)', valid), h('label', {}, 'Estimated days to do it', days)), h('label', {}, 'Revision rounds included', revs),
    h('div', { class: 'row' }, h('button', { class: 'btn small primary', onclick: (e) => {
      const items = [...rows.children].map((r) => ({ label: r._l.value.trim(), amountCents: toCents(r._a.value || 0) })).filter((i) => i.label || i.amountCents);
      if (!items.length) { toast('Add at least one line with a price.', true); return; }
      run(e.target, async () => { await post(`/api/admin/custom-orders/${o.id}/quote`, { items, note: note.value.trim(), validDays: Number(valid.value || 14), timelineDays: days.value ? Number(days.value) : null, revisions: Number(revs.value || 0) }); toast('Quote sent to the client.'); refresh(); });
    } }, 'Send quote')));
}

function deliverCard(o) {
  const note = h('textarea', { placeholder: 'Delivery note for the client (optional)' }); const pick = h('input', { type: 'file' });
  return h('div', { class: 'card stack' }, h('h3', {}, 'Deliver'), small('Upload the final files first (kept private until the balance is paid), then press Deliver. That issues the balance invoice.'),
    o.files.filter((f) => f.kind === 'delivery').length ? h('div', { class: 'row' }, o.files.filter((f) => f.kind === 'delivery').map((f) => fileBtn(f, `/api/admin/custom-orders/${o.id}/files/${f.id}`))) : small('No delivery files uploaded yet.'),
    h('div', { class: 'row' }, pick, h('button', { class: 'btn small', onclick: (e) => { if (!pick.files[0]) { toast('Choose a file first.', true); return; }
      run(e.target, async () => { await uploadRaw(`/api/admin/custom-orders/${o.id}/files?name=${encodeURIComponent(pick.files[0].name)}`, pick.files[0]); toast('File uploaded.'); refresh(); }); } }, 'Upload file')),
    note, h('div', { class: 'row' }, h('button', { class: 'btn small primary', onclick: (e) => { if (!confirm('Mark as delivered and send the balance invoice to the client?')) return; run(e.target, async () => { await post(`/api/admin/custom-orders/${o.id}/deliver`, { note: note.value.trim() }); toast('Delivered. The balance invoice was issued.'); refresh(); }); } }, 'Deliver')));
}

function cancelCard(o) {
  const why = h('input', { placeholder: 'Reason' }); const ref = h('input', { type: 'number', min: '0', step: '0.01', placeholder: 'Refund $ (blank = suggested ' + (Number(o.refundSuggestionCents || 0) / 100).toFixed(2) + ')' });
  return h('details', { class: 'card' }, h('summary', {}, 'Cancel this order'), h('div', { class: 'stack', style: 'margin-top:8px' }, small('The refund itself is sent from the bank by you. This only records it and tells the client. Policy: ' + o.refundPolicyPercent + '% of the deposit if work has not started.'), why, ref,
    h('div', { class: 'row' }, h('button', { class: 'btn small danger', onclick: (e) => { if (!confirm('Cancel ' + o.id + '?')) return; run(e.target, async () => { const body = { reason: why.value.trim() }; if (ref.value !== '') body.refundCents = toCents(ref.value); const r = await post(`/api/admin/custom-orders/${o.id}/cancel`, body); toast('Cancelled. Refund to send from the bank: ' + usd(r.refundCents)); refresh(); }); } }, 'Cancel order'))));
}

/* =============================== projects =============================== */
OPS.projects = async function projects(view) {
  const parts = location.hash.split('/');
  if (parts[2]) return projectPage(view, parts[2]);
  const [{ projects: list }, ov, { clients }] = await Promise.all([get('/api/admin/projects'), get('/api/admin/projects-overview'), get('/api/admin/forms')]);
  const stat = (l, n) => h('div', { class: 'card stat' }, h('b', {}, n), h('span', {}, l));
  const cl = h('select', {}, clients.map((c) => h('option', { value: c.id }, c.name + ' (' + c.email + ')'))); const nm = h('input', { required: true, placeholder: 'Project name' }); const sv = h('select', {}, ['websites', 'marketing', 'ai', 'automation', 'seo', 'other'].map((x) => h('option', { value: x }, x)));
  const tg = h('input', { type: 'date' }); const dep = h('input', { placeholder: 'Deposit invoice number, e.g. INV-0001 (optional)' });
  const create = h('form', { class: 'card form', onsubmit: (ev) => { ev.preventDefault(); run(ev.target.querySelector('button[type=submit]'), async () => {
    const out = await post('/api/admin/projects', { clientId: cl.value, name: nm.value.trim(), service: sv.value, targetDate: tg.value || undefined, depositInvoiceId: dep.value.trim() || undefined }); toast('Project created.'); location.hash = '#/projects/' + out.id; }); } },
  h('h3', {}, 'New project'), clients.length ? null : small('No clients yet.'), h('label', {}, 'Client', cl), h('div', { class: 'two' }, h('label', {}, 'Name', nm), h('label', {}, 'Service', sv)), h('div', { class: 'two' }, h('label', {}, 'Target date', tg), h('label', {}, 'Deposit invoice', dep)),
    h('button', { class: 'btn primary', type: 'submit', disabled: !clients.length }, 'Create project'));
  view.replaceChildren(h('h1', {}, 'Projects'), h('div', { class: 'grid' }, Object.entries(ov.byStatus).map(([k, n]) => stat(label(k), n)), stat('Past target date', ov.pastTarget)),
    list.length ? h('div', { class: 'card tablewrap', style: 'margin-top:14px' }, h('table', {}, h('thead', {}, h('tr', {}, ['Project', 'Client', 'Status', 'Progress', 'Target', 'Updated'].map((x) => h('th', {}, x)))),
      h('tbody', {}, list.map((p) => h('tr', {}, h('td', {}, h('a', { href: '#/projects/' + p.id }, p.id + ' ' + p.name)), h('td', {}, p.clientName), h('td', {}, tag(p.status, ['completed'], ['cancelled'])), h('td', {}, p.progress + '%'), h('td', {}, day(p.target)), h('td', {}, when(p.updatedAt))))))) : h('p', { class: 'muted' }, 'No projects yet.'), create);
};
const PROJECT_STATUSES = ['enquiry', 'awaiting_agreement', 'awaiting_deposit', 'onboarding', 'in_progress', 'internal_review', 'client_review', 'revisions', 'awaiting_final_payment', 'ready_for_handover', 'completed', 'cancelled'];

async function projectPage(view, id) {
  const p = await get('/api/admin/projects/' + id);
  const kids = [back('#/projects', 'All projects')];
  kids.push(h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, p.id + ' - ' + p.name + ' '), tag(p.status, ['completed'], ['cancelled'])), small(p.description || ''),
    small('Progress ' + p.progress + '% (' + p.milestonesDone + ' of ' + p.milestonesTotal + ' milestones) - ' + (p.start ? 'start ' + day(p.start) + ' - ' : '') + (p.target ? 'target ' + day(p.target) : 'no target date') + ' - assigned to ' + (p.assignedTo || 'nobody')),
    p.handover ? small('Handover: ' + p.handover.id + ' (' + label(p.handover.status) + ')') : small('No handover linked yet.'), small('Onboarding: ' + label(p.onboarding.status) + ' ' + p.onboarding.percent + '%'),
    p.depositException ? h('div', { class: 'banner' }, 'Work started without a verified deposit: ' + p.depositException) : null));

  // status
  const to = h('select', {}, PROJECT_STATUSES.filter((s) => s !== p.status).map((s) => h('option', { value: s }, label(s)))); const note = h('input', { placeholder: 'Note (required to cancel)' }); const exc = h('input', { placeholder: 'Exception reason (only if starting work without a paid deposit)' });
  if (!['completed', 'cancelled'].includes(p.status)) kids.push(h('div', { class: 'card stack' }, h('h3', {}, 'Change status'), small('The server checks the rules: deposit paid before work, milestones done before handover, client acceptance before completing.'), to, note, exc,
    h('div', { class: 'row' }, h('button', { class: 'btn small primary', onclick: (e) => { if (to.value === 'cancelled' && !confirm('Cancel this project?')) return; run(e.target, async () => { await post(`/api/admin/projects/${id}/status`, { status: to.value, note: note.value.trim(), exception: exc.value.trim() }); toast('Status changed.'); refresh(); }); } }, 'Change status'))));

  // milestones
  const mt = h('input', { placeholder: 'New milestone' }); const md = h('input', { type: 'date' });
  kids.push(h('div', { class: 'card stack' }, h('h3', {}, 'Milestones'), p.milestones.length ? h('table', {}, h('tbody', {}, p.milestones.map((m) => h('tr', {}, h('td', {}, m.title, m.due ? h('div', { class: 'small-note' }, 'due ' + day(m.due)) : null), h('td', {}, tag(m.status, ['done'], [])),
    h('td', {}, h('select', { onchange: (e) => { const v = e.target.value; if (!v) return; const body = { status: v }; if (v === 'skipped') { body.skipReason = prompt('Why is it skipped?') || ''; if (!body.skipReason) { refresh(); return; } } run(e.target, async () => { await patch(`/api/admin/projects/${id}/milestones/${m.id}`, body); refresh(); }); } }, h('option', { value: '' }, 'Set...'), ['pending', 'in_progress', 'done', 'skipped'].filter((s) => s !== m.status).map((s) => h('option', { value: s }, label(s))))))))) : small('No milestones yet.'),
    h('div', { class: 'row' }, mt, md, h('button', { class: 'btn small', onclick: (e) => { if (!mt.value.trim()) return; run(e.target, async () => { await post(`/api/admin/projects/${id}/milestones`, { title: mt.value.trim(), dueDate: md.value || undefined }); refresh(); }); } }, 'Add'))));

  // revisions
  const open = p.revisions.filter((v) => ['open', 'in_progress'].includes(v.status));
  if (p.revisions.length) kids.push(h('div', { class: 'card stack' }, h('h3', {}, 'Revision requests' + (open.length ? ' (' + open.length + ' open)' : '')), p.revisions.map((v) => {
    const resp = h('input', { placeholder: 'Response to the client', value: v.response || '' });
    return h('div', { class: 'stack' }, h('div', {}, tag(v.status, ['done'], ['declined']), ' ', v.body, h('div', { class: 'small-note' }, when(v.at))),
      ['open', 'in_progress'].includes(v.status) ? h('div', { class: 'row' }, resp, ['in_progress', 'done', 'declined'].map((s) => h('button', { class: 'btn small' + (s === 'declined' ? ' danger' : ''), onclick: (e) => run(e.target, async () => { await patch(`/api/admin/projects/${id}/revisions/${v.id}`, { status: s, response: resp.value.trim() }); refresh(); }) }, label(s)))) : null);
  })));

  // updates and messages
  const upd = h('textarea', { placeholder: 'Progress update' }); const vis = h('input', { type: 'checkbox' }); const msg = h('textarea', { placeholder: 'Message to the client (they get an email)' });
  kids.push(h('div', { class: 'card stack' }, h('h3', {}, 'Updates'), p.updates.slice(0, 8).map((u) => h('div', { class: 'msg' }, h('b', {}, u.author + ' '), h('span', { class: 'small-note' }, when(u.at) + (u.internal ? ' - internal only' : ' - shown to client')), h('div', {}, u.body))), upd,
    h('label', { class: 'check' }, vis, 'Show this to the client (they get an email)'), h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: (e) => { if (!upd.value.trim()) return; run(e.target, async () => { await post(`/api/admin/projects/${id}/updates`, { body: upd.value.trim(), visible: vis.checked }); refresh(); }); } }, 'Post update'))));
  kids.push(h('div', { class: 'card stack' }, h('h3', {}, 'Messages'), p.messages.slice(-10).map((m) => h('div', { class: 'msg' }, h('b', {}, m.author + ' (' + m.from + ') '), h('span', { class: 'small-note' }, when(m.at)), h('div', {}, m.body))), msg,
    h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: (e) => { if (!msg.value.trim()) return; run(e.target, async () => { await post(`/api/admin/projects/${id}/messages`, { body: msg.value.trim() }); refresh(); }); } }, 'Send message'))));

  if (p.files.length) kids.push(h('div', { class: 'card stack' }, h('h3', {}, 'Files'), h('div', { class: 'row' }, p.files.map((f) => h('span', {}, fileBtn(f, `/api/admin/projects/${id}/files/${f.id}`), f.kind !== 'client_upload' && !f.released ? h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { await post(`/api/admin/projects/${id}/files/${f.id}/release`); refresh(); }) }, 'Release to client') : null)))));
  kids.push(h('div', { class: 'card tablewrap' }, h('h3', {}, 'History'), h('table', {}, h('tbody', {}, p.history.slice(0, 30).map((e) => h('tr', {}, h('td', {}, when(e.at)), h('td', {}, e.actor), h('td', {}, label(e.action) + (e.to ? ': ' + label(e.from) + ' to ' + label(e.to) : '')), h('td', { class: 'small-note' }, e.note || '')))))));
  view.replaceChildren(h('div', { class: 'stack' }, kids));
}

/* =============================== client onboarding forms =============================== */
OPS.onboarding = async function onboarding(view) {
  const parts = location.hash.split('/');
  if (parts[2] && parts[3]) return formPage(view, parts[2], parts[3]);
  if (parts[2]) return clientForms(view, parts[2]);
  const q = sessionStorageGet('obq'); const status = sessionStorageGet('obs');
  const data = await get('/api/admin/forms' + (status ? '?onboarding=' + status : ''));
  const sel = h('select', { onchange: (e) => { sessionStorageSet('obs', e.target.value); refresh(); } }, [['', 'All clients'], ['awaiting_review', 'Waiting for me'], ['corrections_requested', 'Sent back'], ['in_progress', 'In progress'], ['not_started', 'Not started'], ['completed', 'Completed']].map(([v, l]) => h('option', { value: v, selected: v === status }, l)));
  const s = data.stats; const rows = data.clients.filter((c) => !q || (c.name + c.email + c.business).toLowerCase().includes(q.toLowerCase()));
  view.replaceChildren(h('h1', {}, 'Client onboarding'), small(s.total + ' clients: ' + s.awaiting_review + ' waiting for review, ' + s.corrections_requested + ' sent back, ' + s.in_progress + ' in progress, ' + s.completed + ' completed.'),
    h('div', { class: 'row' }, h('label', { class: 'inline' }, 'Show ', sel), h('input', { placeholder: 'Search name, email, business', value: q, onchange: (e) => { sessionStorageSet('obq', e.target.value); refresh(); } })),
    rows.length ? h('div', { class: 'card tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Client', 'Business', 'Services', 'Onboarding', 'Waiting', 'Last activity'].map((x) => h('th', {}, x)))),
      h('tbody', {}, rows.map((c) => h('tr', {}, h('td', {}, h('a', { href: '#/onboarding/' + c.id }, c.name), h('div', { class: 'small-note' }, c.email)), h('td', {}, c.business), h('td', {}, (c.services || []).join(', ')), h('td', {}, tag(c.onboarding.status, ['completed'], ['corrections_requested']), ' ' + c.onboarding.percent + '%'), h('td', {}, c.waiting ? label(String(c.waiting)) : ''), h('td', {}, when(c.lastActivity))))))) : h('p', { class: 'muted' }, 'No clients match.'));
};

async function clientForms(view, clientId) {
  const d = await get('/api/admin/forms/' + clientId);
  const t = (f) => (f.no ? f.no + ' ' : '') + (f.title || label(f.key));
  view.replaceChildren(h('div', { class: 'stack' }, back('#/onboarding', 'All clients'), h('div', { class: 'card stack' }, h('h2', {}, d.client.name), small(d.client.email), small('Services: ' + ((d.services.services || []).map((s) => d.serviceLabels[s] || s).join(', ') || 'none') + ' - onboarding ' + label(d.onboarding.status) + ' ' + d.onboarding.percent + '%'),
    d.outstandingDocs && d.outstandingDocs.length ? small('Still outstanding: ' + d.outstandingDocs.map((x) => (x.label || x.title || x)).join(', ')) : null),
    servicesCard(clientId, d),
    h('div', { class: 'card tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Form', 'Status', ''].map((x) => h('th', {}, x)))), h('tbody', {}, d.forms.map((f) => h('tr', {}, h('td', {}, t(f)), h('td', {}, f.unlocked === false ? 'locked' : tag(f.status, ['approved', 'countersigned', 'completed'], ['changes_requested', 'rejected'])), h('td', {}, (f.status && f.status !== 'new') ? h('a', { href: '#/onboarding/' + clientId + '/' + f.key }, 'Open') : (f.kind === 'agreement' && f.unlocked !== false) ? h('a', { href: '#/onboarding/' + clientId + '/' + f.key }, 'Prepare') : null)))))),
    h('div', { class: 'card tablewrap' }, h('h3', {}, 'History'), h('table', {}, h('tbody', {}, (d.audit || []).slice(0, 30).map((e) => h('tr', {}, h('td', {}, when(e.at)), h('td', {}, e.actor), h('td', {}, e.action || ''), h('td', { class: 'small-note' }, e.detail || ''))))))));
}


/* Per-client services: the services decide which forms unlock. Services that come from orders or from the client's own onboarding answers
   are shown but cannot be switched off here; the ones you tick here are added by you. */
function servicesCard(clientId, d) {
  const sv = d.services || {}; const labels = d.serviceLabels || {};
  const manual = new Set(sv.manual || []); const auto = new Set([...(sv.auto || []), ...(sv.fromForm || [])]);
  const boxes = Object.keys(labels).map((k) => {
    const locked = auto.has(k) && !manual.has(k);
    const box = h('input', { type: 'checkbox', value: k, checked: manual.has(k) || auto.has(k), disabled: locked });
    return h('label', { class: 'check' }, box, labels[k] + (auto.has(k) ? (sv.auto || []).includes(k) ? ' (from an order)' : ' (from their onboarding answers)' : ''));
  });
  return h('div', { class: 'card stack' }, h('h3', {}, 'Services for this client'),
    small('Ticking a service here unlocks its forms in the client portal. Services that come from an order or from the client\'s own answers are shown ticked and cannot be removed here.'),
    h('div', { class: 'stack' }, boxes),
    h('div', { class: 'row' }, h('button', { class: 'btn small primary', onclick: (e) => run(e.target, async () => {
      const picked = boxes.map((l) => l.querySelector('input')).filter((i) => i.checked && !i.disabled).map((i) => i.value);
      await post('/api/admin/forms/' + clientId + '/services', { services: picked }); toast('Services saved.'); refresh(); }) }, 'Save services')));
}


/* Agreement details: the owner fills in what is specific to this client, then the client reads and signs.
   The server checks every field, picks the agreement reference if left empty, and emails the client when it is saved. */
function prepareCard(clientId, key, f) {
  const fields = f.preparedFields || []; const have = f.prepared || {}; const sug = f.suggestPrepared || {};
  if (!fields.length) return null;
  const inputs = fields.map((fd) => {
    const val = have[fd.id] != null && have[fd.id] !== '' ? have[fd.id] : (sug[fd.id] != null ? sug[fd.id] : '');
    const el = fd.type === 'textarea' ? h('textarea', { maxlength: fd.max || 4000, placeholder: fd.placeholder || '' }) : h('input', { type: fd.type === 'date' ? 'date' : 'text', maxlength: fd.max || 300, placeholder: fd.placeholder || '' });
    el.value = val;
    return { fd, el };
  });
  const prepared = f.status === 'prepared';
  return h('form', { class: 'card form', onsubmit: (ev) => { ev.preventDefault(); run(ev.target.querySelector('button[type=submit]'), async () => {
    const out = {}; for (const { fd, el } of inputs) out[fd.id] = el.value.trim();
    if (!confirm((prepared ? 'Save these changes and email the client again?' : 'Save these details and email the client to review and sign?'))) return;
    await post(`/api/admin/forms/${clientId}/${key}/prepare`, { prepared: out }); toast('Saved. The client was emailed.'); refresh(); }); } },
    h('h3', {}, prepared ? 'Agreement details (the client has not signed yet)' : 'Prepare this agreement'),
    small('Fill in what is specific to this client. Leave the reference empty and one is chosen for you. Once the client signs, these details are locked.'),
    ...inputs.map(({ fd, el }) => field(fd.label + (fd.required && fd.id !== 'agreementNumber' ? ' *' : ''), el)),
    h('button', { class: 'btn primary', type: 'submit' }, prepared ? 'Save changes' : 'Save and email the client'));
}

async function formPage(view, clientId, key) {
  const f = await get(`/api/admin/forms/${clientId}/${key}`);
  const kids = [back('#/onboarding/' + clientId, 'Client forms')];
  const title = (f.def && f.def.title) || key;
  kids.push(h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, title + ' '), tag(f.status, ['approved', 'countersigned'], ['changes_requested', 'rejected'])),
    f.signed ? small('Signed by ' + f.signed.name + ' on ' + when(f.signed.at)) : null, f.counter ? small('Countersigned by ' + f.counter.name + ' (' + f.counter.role + ') on ' + when(f.counter.at)) : null, f.adminNote ? small('Your last note to the client: ' + f.adminNote) : null,
    h('div', { class: 'row' }, h('button', { class: 'btn small primary', onclick: () => viewFile(`/api/admin/forms/${clientId}/${key}/document`, title, true) }, 'Read the full form'),
      f.files.map((x) => h('button', { class: 'btn small', onclick: () => viewFile('/api/admin/form-files/' + x.id, x.name) }, 'Open ' + x.name)))));
  if (f.def && f.def.kind === 'agreement' && (f.status === 'new' || f.status === 'prepared')) { const pc = prepareCard(clientId, key, f); if (pc) kids.push(pc); }
  // review
  const note = h('textarea', { placeholder: 'Explanation for the client (required unless approving)' });
  const act = (action) => (e) => { if (action !== 'approve' && !note.value.trim()) { toast('Write what the client should change.', true); return; } run(e.target, async () => { await patch(`/api/admin/forms/${clientId}/${key}`, { action, note: note.value.trim() }); toast('Done. The client was told.'); refresh(); }); };
  if (f.status !== 'new' && !(f.def && f.def.kind === 'agreement' && f.status === 'prepared')) kids.push(h('div', { class: 'card stack' }, h('h3', {}, 'Review'), note, h('div', { class: 'row' },
    h('button', { class: 'btn small primary', onclick: act('approve') }, 'Approve'), h('button', { class: 'btn small', onclick: act('changes') }, 'Ask for changes'), h('button', { class: 'btn small danger', onclick: act('reject') }, 'Reject'), h('button', { class: 'btn small', onclick: act('reopen') }, 'Let them edit again'))));
  // countersign (agreements)
  if (f.status === 'signed') { const nm = h('input', { placeholder: 'Your full name' }); const rl = h('input', { placeholder: 'Your role', value: 'Managing Director and CEO' });
    kids.push(h('div', { class: 'card stack' }, h('h3', {}, 'Countersign'), small('The client has signed. Adding your name makes it signed by both sides.'), h('div', { class: 'two' }, nm, rl), h('div', { class: 'row' }, h('button', { class: 'btn small primary', onclick: (e) => { if (!nm.value.trim() || !rl.value.trim()) { toast('Add your name and role.', true); return; } if (!confirm('Countersign this agreement?')) return; run(e.target, async () => { await post(`/api/admin/forms/${clientId}/${key}/countersign`, { name: nm.value.trim(), role: rl.value.trim() }); refresh(); }); } }, 'Countersign')))); }
  // notes
  const nb = h('input', { placeholder: 'Private note (the client does not see this)' });
  kids.push(h('div', { class: 'card stack' }, h('h3', {}, 'Private notes'), (f.notes || []).map((n) => h('div', { class: 'msg' }, h('span', { class: 'small-note' }, when(n.at)), h('div', {}, n.body))), h('div', { class: 'row' }, nb, h('button', { class: 'btn small', onclick: (e) => { if (!nb.value.trim()) return; run(e.target, async () => { await post(`/api/admin/forms/${clientId}/${key}/notes`, { body: nb.value.trim() }); refresh(); }); } }, 'Add note'))));
  kids.push(h('div', { class: 'card tablewrap' }, h('h3', {}, 'History'), h('table', {}, h('tbody', {}, (f.events || []).slice().reverse().slice(0, 30).map((e) => h('tr', {}, h('td', {}, when(e.at)), h('td', {}, e.actor), h('td', {}, e.action), h('td', { class: 'small-note' }, e.detail || '')))))));
  view.replaceChildren(h('div', { class: 'stack' }, kids));
}

/* =============================== handovers =============================== */
const HANDOVER_ACTION = { submit_qa: 'Send to internal QA', approve_qa: 'Approve QA and send to client', qa_fail: 'QA failed: back to the team', revision_done: 'Revisions done: send back to client', verify_payment: 'Verify payment', release_package: 'Release package to client', reissue: 'Reissue to client', back_to_preparing: 'Back to preparing', close: 'Close the project', reopen: 'Reopen' };
OPS.handovers = async function handovers(view) {
  const parts = location.hash.split('/');
  if (parts[2]) return handoverPage(view, parts[2]);
  const [data, { clients }] = await Promise.all([get('/api/admin/handovers'), get('/api/admin/forms')]);
  const rows = data.handovers;
  const cl = h('select', {}, clients.map((c) => h('option', { value: c.id }, c.name + ' (' + c.email + ')'))); const ti = h('input', { required: true, placeholder: 'Title, e.g. Ana website' });
  const sv = h('select', {}, data.services.map((x) => h('option', { value: x.key }, x.label))); const du = h('input', { type: 'date' }); const dp = h('input', { placeholder: 'Deposit invoice number (optional)' });
  const create = h('form', { class: 'card form', onsubmit: (ev) => { ev.preventDefault(); run(ev.target.querySelector('button[type=submit]'), async () => {
    const out = await post('/api/admin/handovers', { clientId: cl.value, title: ti.value.trim(), service: sv.value, dueDate: du.value, depositInvoiceId: dp.value.trim() }); toast('Handover created with its checklist.'); location.hash = '#/handovers/' + out.id; }); } },
  h('h3', {}, 'New handover'), small('Start one when a project is nearly finished. It comes with a checklist for the work, internal QA and the package, and walks the client through review, payment check and acceptance.'),
    h('label', {}, 'Client', cl), h('label', {}, 'Title', ti), h('div', { class: 'two' }, h('label', {}, 'Service', sv), h('label', {}, 'Due date', du)), h('label', {}, 'Deposit invoice', dp), h('button', { class: 'btn primary', type: 'submit', disabled: !clients.length }, 'Create handover'));
  const stats = Object.entries(data.stats).filter(([, n]) => n > 0);
  view.replaceChildren(h('h1', {}, 'Handovers'), stats.length ? h('div', { class: 'tabs' }, stats.map(([k, n]) => h('span', { class: 'pill' }, label(k) + ': ' + n))) : null,
    rows.length ? h('div', { class: 'card tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Handover', 'Client', 'Status', 'Deliverables', 'Open feedback', 'Due'].map((x) => h('th', {}, x)))),
      h('tbody', {}, rows.map((x) => h('tr', {}, h('td', {}, h('a', { href: '#/handovers/' + x.id }, x.id + ' ' + x.title)), h('td', {}, x.clientName), h('td', {}, tag(x.status, ['handover_completed', 'closed'], []), x.overdue ? ' overdue' : ''), h('td', {}, x.deliverables), h('td', {}, x.openFeedback), h('td', {}, day(x.dueDate))))))) : h('p', { class: 'muted' }, 'No handovers yet.'), create);
};


/* Handover deliverables: a link, a written note, or a file (PNG, JPG, WebP or PDF up to 5 MB). Locked once the client has accepted the handover. */
function deliverableForm(id, locked) {
  if (locked) return small('This handover was accepted, so deliverables are locked. Reopen it to change them.');
  const kind = h('select', {}, opts([['link', 'Download link'], ['text', 'Written details'], ['file', 'File (PNG, JPG, WebP or PDF)']], 'link'));
  const title = h('input', { maxlength: 150, placeholder: 'Title, e.g. Final website files' }); const cat = h('input', { maxlength: 80, placeholder: 'Group (optional), e.g. Design' });
  const url = h('input', { type: 'url', maxlength: 800, placeholder: 'https://...' }); const body = h('textarea', { maxlength: 20000, placeholder: 'Details the client should read' }); const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,application/pdf' });
  const rows = { link: field('Link', url), text: field('Details', body), file: field('File', file) };
  const sync = () => { for (const k of Object.keys(rows)) rows[k].hidden = k !== kind.value; }; kind.addEventListener('change', sync);
  const form = h('form', { class: 'form', onsubmit: (ev) => { ev.preventDefault(); run(ev.target.querySelector('button[type=submit]'), async () => {
    if (!title.value.trim()) { toast('Give it a title.', true); return; }
    if (kind.value === 'file') {
      if (!file.files[0]) { toast('Choose a file.', true); return; }
      const q = new URLSearchParams({ kind: 'file', title: title.value.trim(), category: cat.value.trim(), name: file.files[0].name });
      await uploadRaw(`/api/admin/handovers/${id}/deliverables?${q}`, file.files[0]);
    } else await post(`/api/admin/handovers/${id}/deliverables`, { kind: kind.value, title: title.value.trim(), category: cat.value.trim(), url: url.value.trim(), body: body.value.trim() });
    toast('Deliverable added.'); refresh(); }); } },
    h('h4', {}, 'Add a deliverable'), field('Type', kind), field('Title', title), field('Group', cat), rows.link, rows.text, rows.file, h('button', { class: 'btn small primary', type: 'submit' }, 'Add deliverable'));
  sync(); return form;
}

async function handoverPage(view, id) {
  const d = await get('/api/admin/handovers/' + id);
  const hv = d.handover; const kids = [back('#/handovers', 'All handovers')];
  kids.push(h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, hv.id + ' - ' + hv.title + ' '), tag(hv.status, ['handover_completed', 'closed'], [])), small(d.client.name + ' - ' + d.client.email + ' - ' + hv.serviceLabel),
    small('Progress ' + (d.progress && d.progress.percent != null ? d.progress.percent + '%' : '')),
    h('div', {}, h('b', {}, 'Payment: '), d.payment.ok ? 'everything owed is paid' : 'outstanding ' + usd(d.payment.outstandingCents), d.payment.note ? h('div', { class: 'small-note' }, d.payment.note) : null, d.payment.lines.map((l) => h('div', { class: 'small-note' }, l.id + ' ' + l.description + ': ' + l.status + ' (' + usd(l.amountCents) + ')')))));

  // next steps
  const note = h('textarea', { placeholder: 'Note (needed when something is skipped or failed)' }); const method = h('input', { placeholder: 'How it is handed over (portal, email, meeting) - needed to release', value: hv.handover_method || '' });
  if (d.actions.length) kids.push(h('div', { class: 'card stack' }, h('h3', {}, 'Next step'), small('The server checks the rules and lists anything still missing.'), note, d.actions.includes('release_package') ? method : null,
    h('div', { class: 'row' }, d.actions.map((a) => h('button', { class: 'btn small' + (['qa_fail'].includes(a) ? ' danger' : ' primary'), onclick: (e) => { if (['close', 'reopen', 'release_package'].includes(a) && !confirm(HANDOVER_ACTION[a] + '?')) return; run(e.target, async () => { const body = { action: a, note: note.value.trim() }; if (a === 'release_package') body.method = method.value.trim(); await post(`/api/admin/handovers/${id}/transition`, body); toast('Done.'); refresh(); }); } }, HANDOVER_ACTION[a] || label(a))))));
  else kids.push(h('div', { class: 'card' }, small('Waiting for the client. Nothing for you to do right now.')));

  // checklist
  const byPhase = {}; for (const i of d.checklist) (byPhase[i.phase] = byPhase[i.phase] || []).push(i);
  kids.push(h('div', { class: 'card stack' }, h('h3', {}, 'Checklist'), Object.entries(byPhase).map(([ph, items]) => h('div', { class: 'stack' }, h('b', {}, label(ph)), items.map((i) => {
    const box = h('input', { type: 'checkbox', checked: !!i.done, disabled: !!i.auto && !['handover_completed', 'closed'].includes(hv.status), onchange: (e) => run(e.target, async () => { await patch(`/api/admin/handovers/${id}/checklist/${i.id}`, { done: e.target.checked }); refresh(); }) });
    return h('label', { class: 'check' }, box, i.label + (i.critical ? ' (required)' : '') + (i.exception_reason ? ' - exception: ' + i.exception_reason : '') + (i.auto ? ' (automatic)' : ''));
  })))));

  // deliverables, feedback
  const dLocked = ['handover_completed', 'closed'].includes(hv.status);
  kids.push(h('div', { class: 'card stack' }, h('h3', {}, 'Deliverables'), d.deliverables.length ? d.deliverables.map((x) => h('div', { class: 'row between' }, h('span', {}, x.title + ' ', h('span', { class: 'small-note' }, label(x.kind) + (x.category ? ' - ' + x.category : '') + (x.url ? ' - ' + x.url : ''))),
    h('span', { class: 'row' }, x.filename ? h('button', { class: 'btn small', onclick: () => viewFile(`/api/admin/handovers/${id}/files/${x.id}`, x.filename) }, 'Open') : null,
      dLocked ? null : h('button', { class: 'btn small danger', onclick: (e) => { if (!confirm('Remove "' + x.title + '"?')) return; run(e.target, async () => { await api('DELETE', `/api/admin/handovers/${id}/deliverables/${x.id}`); refresh(); }); } }, 'Remove')))) : small('None yet.'), deliverableForm(id, dLocked)));
  const reply = h('textarea', { placeholder: 'Reply to the client (shown to them)' });
  kids.push(h('div', { class: 'card stack' }, h('h3', {}, 'Client feedback'), d.feedback.length ? d.feedback.map((fb) => { const res = h('input', { placeholder: 'Explanation', value: fb.resolution || '' });
    return h('div', { class: 'stack msg' }, h('div', {}, h('b', {}, fb.author + ' - ' + label(fb.kind) + ' '), tag(fb.status, ['resolved'], ['declined']), h('div', {}, fb.body), h('div', { class: 'small-note' }, when(fb.created_at))),
      fb.kind !== 'reply' && ['open', 'in_progress'].includes(fb.status) ? h('div', { class: 'row' }, res, ['in_progress', 'resolved', 'declined'].map((s) => h('button', { class: 'btn small' + (s === 'declined' ? ' danger' : ''), onclick: (e) => { if (s === 'declined' && !res.value.trim()) { toast('Say why it is declined.', true); return; } run(e.target, async () => { await post(`/api/admin/handovers/${id}/feedback/${fb.id}`, { status: s, resolution: res.value.trim() }); refresh(); }); } }, label(s)))) : null);
  }) : small('No feedback.'), reply, h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: (e) => { if (!reply.value.trim()) return; run(e.target, async () => { await post(`/api/admin/handovers/${id}/reply`, { body: reply.value.trim() }); refresh(); }); } }, 'Send reply'))));
  if (d.acceptance) kids.push(h('div', { class: 'card stack' }, h('h3', {}, 'Acceptance'), small('Accepted by ' + (d.acceptance.accepted_by || d.acceptance.name || 'the client') + ' on ' + when(d.acceptance.accepted_at || d.acceptance.created_at))));
  kids.push(h('div', { class: 'card tablewrap' }, h('h3', {}, 'History'), h('table', {}, h('tbody', {}, d.history.slice().reverse().slice(0, 30).map((e) => h('tr', {}, h('td', {}, when(e.at)), h('td', {}, e.actor), h('td', {}, e.action), h('td', { class: 'small-note' }, e.note || '')))))));
  view.replaceChildren(h('div', { class: 'stack' }, kids));
}

/* =============================== refunds =============================== */
/* Clients ask from their portal. The owner reviews, decides the amount, sends the bank transfer and then records it here.
   Nothing here moves money: the transfer is made in the real bank. Marking it sent is what updates the books. */
const REFUND_TABS = [['new', 'New'], ['approved', 'To send'], ['done', 'Done'], ['all', 'All']];
OPS.refunds = async function refunds(view) {
  const parts = location.hash.split('/');
  if (parts[2] && !REFUND_TABS.some(([k]) => k === parts[2])) return refundPage(view, parts[2]);
  const tab = parts[2] || 'new';
  const { refunds: list, counts, overdue } = await get('/api/admin/refunds');
  const n = (...s) => s.reduce((a, k) => a + (counts[k] || 0), 0);
  const groups = { new: ['requested', 'under_review'], approved: ['approved'], done: ['paid', 'rejected', 'withdrawn'] };
  const show = tab === 'all' ? list : list.filter((x) => (groups[tab] || []).includes(x.status));
  view.replaceChildren(h('h1', {}, 'Refunds'),
    tabBar([['new', 'New (' + n('requested', 'under_review') + ')'], ['approved', 'To send (' + n('approved') + ')'], ['done', 'Done'], ['all', 'All']], tab, '#/refunds/'),
    ...(overdue ? [h('div', { class: 'banner bad' }, overdue + ' approved refund' + (overdue > 1 ? 's are' : ' is') + ' past the 1 to 2 working day promise. Send ' + (overdue > 1 ? 'them' : 'it') + ' now.')] : []),
    small('Clients ask for a refund from their portal. You decide the amount, send the bank transfer yourself, then record it here with the bank reference. Recording it is what updates the books.'),
    show.length ? h('div', { class: 'card tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Request', 'Client', 'Invoice', 'Paid', 'Refund', 'Status', 'Asked'].map((x) => h('th', {}, x)))),
      h('tbody', {}, show.map((x) => h('tr', {}, h('td', {}, h('a', { href: '#/refunds/' + x.id }, x.id)), h('td', {}, x.clientName), h('td', {}, x.invoice),
        h('td', {}, usd(x.invoiceCents, x.currency)), h('td', {}, x.approvedCents != null ? usd(x.approvedCents, x.currency) : 'policy ' + usd(x.suggestedCents, x.currency)),
        h('td', {}, tag(x.status, ['paid'], ['rejected']), x.overdue ? ' overdue' : ''), h('td', {}, when(x.requestedAt))))))) : h('p', { class: 'muted' }, 'Nothing here.'));
};

async function refundPage(view, id) {
  const d = await get('/api/admin/refunds/' + id);
  const r = d.refund; const p = d.policy; const kids = [back('#/refunds', 'All refunds')];
  kids.push(h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, r.id + ' - ' + r.clientName + ' '), tag(r.status, ['paid'], ['rejected'])), small(r.clientEmail),
    small('Invoice ' + r.invoice + ': ' + r.description + ' - paid ' + usd(r.invoiceCents, r.currency) + (d.refundedBefore ? ' (' + usd(d.refundedBefore, r.currency) + ' already refunded)' : '')),
    h('div', {}, h('b', {}, 'Why the client asked: '), r.reason), small('Asked ' + when(r.requestedAt)),
    h('div', { class: 'row' }, d.proofs.map((x) => h('button', { class: 'btn small', onclick: () => viewFile(`/api/admin/proofs/${x.id}/file`, x.filename) }, 'Open proof ' + x.filename))),
    h('div', { class: 'row' }, h('a', { class: 'btn small', href: '#/payments/all' }, 'Payments'))));
  kids.push(h('div', { class: 'card stack' }, h('h3', {}, 'What the policy says'), h('div', {}, 'Policy amount: ', h('b', {}, usd(r.suggestedCents, r.currency))), p.notes.map((x) => small(x))));

  const note = h('textarea', { placeholder: 'Note to the client (required to reject, or when the amount is not the policy amount)' });
  const amt = h('input', { type: 'number', min: '0', step: '0.01', value: (r.suggestedCents / 100).toFixed(2) });
  if (['requested', 'under_review'].includes(r.status)) kids.push(h('div', { class: 'card stack' }, h('h3', {}, 'Decide'),
    h('label', {}, 'Refund amount (' + r.currency + ')', amt), note,
    h('div', { class: 'row' },
      r.status === 'requested' && h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { await post(`/api/admin/refunds/${id}/start-review`, {}); toast('Marked as being reviewed.'); refresh(); }) }, 'Start review'),
      h('button', { class: 'btn small primary', onclick: (e) => { const cents = toCents(amt.value); if (!cents) { toast('Enter the refund amount.', true); return; }
        if (!confirm('Approve ' + usd(cents, r.currency) + '? The client is told, and you should send the transfer within 1 to 2 working days.')) return;
        run(e.target, async () => { await post(`/api/admin/refunds/${id}/approve`, { amountCents: cents, note: note.value.trim() }); toast('Approved. The client was told.'); refresh(); }); } }, 'Approve'),
      h('button', { class: 'btn small danger', onclick: (e) => { if (!note.value.trim()) { toast('Write the reason. The client will read it.', true); return; }
        if (!confirm('Reject this request?')) return; run(e.target, async () => { await post(`/api/admin/refunds/${id}/reject`, { note: note.value.trim() }); toast('Rejected. The client was told.'); refresh(); }); } }, 'Reject'))));

  const ref = h('input', { placeholder: 'Bank reference of your transfer', maxlength: '100' });
  if (r.status === 'approved') kids.push(h('div', { class: 'card stack' }, h('h3', {}, 'Send the money'),
    h('div', {}, 'Approved: ', h('b', {}, usd(r.approvedCents, r.currency)), ' - send by ', h('b', {}, day(r.dueBy)), r.overdue ? h('b', {}, ' (overdue)') : null),
    small('Pay it by bank transfer to the account the client paid from. Then enter the reference below. This records the refund in the books and emails the client.'), r.decisionNote ? small('Your note: ' + r.decisionNote) : null, ref,
    h('div', { class: 'row' }, h('button', { class: 'btn small primary', onclick: (e) => { if (!ref.value.trim()) { toast('Enter the bank reference.', true); return; }
      if (!confirm('I have sent ' + usd(r.approvedCents, r.currency) + ' from the bank. Record it?')) return; run(e.target, async () => { await post(`/api/admin/refunds/${id}/mark-sent`, { reference: ref.value.trim() }); toast('Recorded. The client was told.'); refresh(); }); } }, 'Mark as sent'))));
  if (r.status === 'paid') kids.push(h('div', { class: 'card' }, small('Sent ' + when(r.sentAt) + ' - ' + usd(r.approvedCents, r.currency) + ' - bank reference ' + r.bankReference)));
  if (r.status === 'rejected') kids.push(h('div', { class: 'card' }, small('Rejected. Reason given to the client: ' + r.decisionNote)));
  kids.push(h('div', { class: 'card tablewrap' }, h('h3', {}, 'History'), h('table', {}, h('tbody', {}, d.events.slice().reverse().map((e) => h('tr', {}, h('td', {}, when(e.at)), h('td', {}, e.actor), h('td', {}, label(e.action)), h('td', { class: 'small-note' }, e.detail || '')))))));
  view.replaceChildren(h('div', { class: 'stack' }, kids));
}

/* =============================== chatbot usage =============================== */
/* Every chatbot care plan includes a number of conversations a month. Chatbots do not report in by themselves yet,
   so you type in the month's count here. Extra conversations are invoiced by hand, once, after the month has finished. */
OPS.usage = async function usage(view) {
  const wanted = location.hash.split('/')[2];
  const d = await get('/api/admin/usage' + (wanted ? '?period=' + encodeURIComponent(wanted) : ''));
  const month = h('input', { type: 'month', value: d.period, max: d.thisMonth, onchange: (e) => { if (e.target.value) location.hash = '#/usage/' + e.target.value; } });
  const finished = d.period < d.thisMonth;
  const makeKey = (x) => (e) => {
    if (x.reporting && !confirm('Make a new key for ' + x.clientName + '? The current key stops working straight away.')) return;
    run(e.target, async () => {
      const r = await post(`/api/admin/usage/${x.subscription}/key`, {});
      const box = h('input', { readonly: true, value: r.key, style: 'width:100%;font-family:monospace', onclick: (ev) => ev.target.select() });
      document.getElementById('usageKey')?.remove();
      view.prepend(h('div', { class: 'card', id: 'usageKey' }, h('strong', {}, 'Key for ' + x.clientName), small(r.note + ' Put it in the chatbot\'s server settings as a secret.'), box,
        h('button', { class: 'btn small', onclick: () => { document.getElementById('usageKey').remove(); refresh(); } }, 'I have copied it')));
      box.select();
    });
  };
  const status = (x) => !x.reporting ? h('span', { class: 'muted' }, 'Not connected') : x.reporting.lastSeen ? h('span', {}, 'Reporting, last ' + when(x.reporting.lastSeen)) : h('span', { class: 'muted' }, 'Key made, nothing received yet');
  view.replaceChildren(h('h1', {}, 'Chatbot usage'),
    small('Each chatbot care plan includes a number of conversations a month. A conversation is one visitor chat session, however many messages it has. Extra conversations cost ' + usd(d.blockCents) + ' per ' + d.block + '. Connected chatbots report their own conversations. Type a count only to override what was reported (leave it empty to use the reported figure). Invoice the extra once the month has finished.'),
    h('div', { class: 'row' }, h('label', {}, 'Month ', month)),
    d.rows.length ? h('div', { class: 'card tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Client', 'Plan', 'Included', 'Reported', 'Typed count', 'Total', 'Extra', 'To invoice', 'Chatbot', ''].map((x) => h('th', {}, x)))),
      h('tbody', {}, d.rows.map((x) => {
        const count = h('input', { type: 'number', min: '0', step: '1', value: x.typed == null ? '' : String(x.typed), disabled: !!x.invoice, style: 'width:6rem' });
        return h('tr', {}, h('td', {}, x.clientName), h('td', {}, x.plan), h('td', {}, String(x.included)), h('td', {}, String(x.reported)), h('td', {}, count),
          h('td', {}, x.conversations == null ? '-' : String(x.conversations)), h('td', {}, x.conversations == null ? '-' : String(x.extra)),
          h('td', {}, x.conversations == null ? '-' : x.overageCents ? usd(x.overageCents) : 'nothing'), h('td', {}, status(x)),
          h('td', {}, x.invoice ? h('a', { href: '#/payments/all' }, 'Invoiced ' + x.invoice) : h('span', { class: 'row' },
            h('button', { class: 'btn small', onclick: (e) => { const raw = count.value.trim(); const n = raw === '' ? null : Number(raw); if (n !== null && (!Number.isInteger(n) || n < 0)) { toast('Enter a whole number of conversations.', true); return; }
              run(e.target, async () => { await post(`/api/admin/usage/${x.subscription}/${d.period}`, { conversations: n }); toast('Saved.'); refresh(); }); } }, 'Save'),
            x.overageCents ? h('button', { class: 'btn small primary', disabled: !finished, title: finished ? '' : 'Wait until the month has finished.', onclick: (e) => {
              if (!confirm('Invoice ' + usd(x.overageCents) + ' to ' + x.clientName + ' for ' + x.extra + ' extra conversations? The client is emailed.')) return;
              run(e.target, async () => { const r = await post(`/api/admin/usage/${x.subscription}/${d.period}/invoice`, {}); toast('Invoice ' + r.invoice.id + ' issued.'); refresh(); }); } }, 'Invoice extra') : null)), h('button', { class: 'btn small', onclick: makeKey(x) }, x.reporting ? 'New key' : 'Make key'));
      })))) : h('p', { class: 'muted' }, 'No active chatbot care plans yet.'));
};
