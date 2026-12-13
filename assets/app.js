'use strict';
/* Vintage HQ: sign-in, overview, AI workforce console, integrations and features, security.
   Talks only to the Vintage API with the va_hq cookie. No keys live in this code. All text is inserted
   with textContent, never as HTML, so nothing returned by the API can run as script. */

const API = (window.HQ_CONFIG && window.HQ_CONFIG.apiBase || '').replace(/\/$/, '');
const $ = (s, r = document) => r.querySelector(s);

/* ---------- small helpers ---------- */
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return e;
}
const money = (cents) => '$' + (Number(cents || 0) / 100).toFixed(2);
const toCents = (v) => Math.round(Number(v) * 100);
const when = (s) => (s ? new Date(s).toLocaleString() : '');
const pill = (s) => h('span', { class: 'pill ' + s }, s);

let toastTimer;
function toast(msg, bad) {
  document.querySelectorAll('.toast').forEach((t) => t.remove());
  const t = h('div', { class: 'toast' + (bad ? ' bad' : ''), role: 'status' }, msg);
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), 4500);
}

class ApiError extends Error {
  constructor(status, body) { super((body && body.message) || 'Something went wrong.'); this.status = status; this.code = body && body.error; this.fields = body && body.fields; }
}

async function api(method, path, body) {
  let res;
  try {
    res = await fetch(API + path, {
      method, credentials: 'include',
      headers: body !== undefined ? { 'content-type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch { throw new ApiError(0, { message: 'Cannot reach the server. Check your connection.' }); }
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) {
    const e = new ApiError(res.status, data || {});
    if (res.status === 401 && path !== '/api/auth/login') showLogin();
    throw e;
  }
  return data;
}
const get = (p) => api('GET', p);
const post = (p, b) => api('POST', p, b === undefined ? {} : b);
const patch = (p, b) => api('PATCH', p, b);

function fail(e) {
  if (e instanceof ApiError && e.status === 401) return;
  const f = e.fields ? ' ' + Object.values(e.fields).join(' ') : '';
  toast((e.message || 'Something went wrong.') + (f && !e.message.includes(f.trim()) ? f : ''), true);
}
async function run(btn, fn) {
  if (btn) btn.disabled = true;
  try { await fn(); } catch (e) { fail(e); } finally { if (btn) btn.disabled = false; }
}

/* ---------- sign-in ---------- */
let me = null;
function showLogin() { me = null; $('#app').hidden = true; $('#login').hidden = false; }
function showApp() { $('#login').hidden = true; $('#app').hidden = false; $('#whoName').textContent = me ? me.name || me.email : ''; route(); }

$('#loginForm').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const f = ev.target; const err = $('#loginError'); err.textContent = '';
  const btn = f.querySelector('button'); btn.disabled = true;
  try {
    const out = await post('/api/auth/login', { email: f.email.value, password: f.password.value, audience: 'hq', code: f.code.value || undefined });
    f.password.value = ''; f.code.value = ''; $('#loginNote').textContent = '';
    me = out.user; me.mfaSetupRequired = !!out.mfaSetupRequired;
    if (me.mfaSetupRequired) location.hash = '#/security';
    showApp();
  } catch (e) {
    if (e.code === 'mfa_required') {
      $('#codeRow').hidden = false; $('#codeRow input').focus(); err.textContent = e.message;
      $('#emailCodeBtn').hidden = !/by email/i.test(e.message || '');   // only when the server has emailed codes switched on
    }
    else err.textContent = e.message;
  } finally { btn.disabled = false; }
});
$('#emailCodeBtn').addEventListener('click', async (ev) => {
  const f = $('#loginForm'); const err = $('#loginError'); const note = $('#loginNote'); err.textContent = ''; note.textContent = '';
  if (!f.email.value || !f.password.value) { err.textContent = 'Enter your email and password first.'; return; }
  const btn = ev.currentTarget; btn.disabled = true;
  try {
    const out = await post('/api/auth/email-code', { email: f.email.value, password: f.password.value });
    note.textContent = out.message || 'A code is on its way to your email.';
    $('#codeRow input').focus();
  } catch (e) { err.textContent = e.message; }
  finally { setTimeout(() => { btn.disabled = false; }, 30000); }   // one request every 30 seconds
});
$('#menuBtn').addEventListener('click', (e) => { const open = $('#nav').classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', String(open)); });
$('#logout').addEventListener('click', () => run($('#logout'), async () => { await post('/api/auth/logout'); showLogin(); }));

/* ---------- router ---------- */
window.addEventListener('hashchange', () => { if (me) route(); });
function route() {
  let r = (location.hash.replace('#/', '') || 'overview').split('/')[0];
  if (me && me.mfaSetupRequired) r = 'security';
  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('on', a.dataset.r === r));
  $('#nav').classList.remove('open'); $('#menuBtn').setAttribute('aria-expanded', 'false');
  const view = $('#view'); view.replaceChildren(h('p', { class: 'muted' }, 'Loading...'));
  const page = { overview, ai, integrations, security, ...(window.HQ_PAGES || {}) }[r] || overview;
  page(view).catch((e) => { view.replaceChildren(h('div', { class: 'banner bad' }, e.status === 403 ? 'This part is for the owner account only.' : e.message)); });
}

/* ---------- overview ---------- */
async function overview(view) {
  const o = await get('/api/admin/hq/overview');
  const stat = (label, n) => h('div', { class: 'card stat' }, h('b', {}, n ?? 0), h('span', {}, label));
  const kids = [h('h1', {}, 'Overview')];
  const w = o.work || {};
  kids.push(h('h2', {}, 'Work'), h('div', { class: 'grid' },
    stat('New leads', w.newLeads), stat('Active projects', w.activeProjects), stat('Handovers waiting on us', w.handoversAwaitingUs),
    stat('Custom orders to quote', w.customOrdersToQuote), stat('Clients', w.clients)));
  if (o.money) kids.push(h('h2', { style: 'margin-top:20px' }, 'Money'), h('div', { class: 'grid' },
    stat('Unpaid invoices', o.money.unpaidInvoices), stat('Overdue', o.money.overdueInvoices),
    stat('Outstanding (' + o.money.currency + ')', (o.money.outstandingCents / 100).toFixed(2)), stat('Payment proofs to check', o.money.proofsToCheck)));
  if (o.people) kids.push(h('h2', { style: 'margin-top:20px' }, 'People'), h('div', { class: 'grid' },
    stat('Active employees', o.people.activeEmployees), stat('Departments', o.people.departments), stat('Positions', o.people.positions)));
  view.replaceChildren(...kids);
}

/* ---------- integrations: tools and features ---------- */
async function integrations(view) {
  const tab = location.hash.split('/')[2] || 'tools';
  const tabs = [['tools', 'Tools'], ['features', 'Features']];
  const bar = h('div', { class: 'tabs' }, tabs.map(([k, l]) => h('button', { class: k === tab ? 'on' : '', onclick: () => { location.hash = '#/integrations/' + k; } }, l)));
  const body = h('div', {});
  view.replaceChildren(h('h1', {}, 'Integrations'), bar, body);
  await (tab === 'features' ? tabFeatures : tabTools)(body);
}

/* Reads a JSON settings box. Returns the object, or null (after telling the person) when it is not valid. */
function readConfig(box) {
  const raw = box.value.trim() || '{}';
  try {
    const v = JSON.parse(raw);
    if (v === null || typeof v !== 'object' || Array.isArray(v)) throw new Error('not an object');
    return v;
  } catch { toast('Settings must be valid JSON in curly braces, for example {"from": "hello@example.com"}. Never put keys here.', true); return null; }
}
const prettyConfig = (c) => (c && Object.keys(c).length ? JSON.stringify(c, null, 2) : '');

async function tabTools(box) {
  const { integrations: list } = await get('/api/admin/integrations');
  const kids = [h('p', { class: 'small-note' }, 'A tool stays off until you put it in test mode, mark it tested and switch it on yourself. If it costs money, you confirm the exact monthly amount first. Keys are stored sealed and are never shown again. Changing the cost or settings of a live tool puts it back in test mode.')];
  for (const i of list) kids.push(toolCard(i));
  if (!list.length) kids.push(h('p', { class: 'muted' }, 'No tools yet. Add one below. It starts switched off.'));

  const f = h('form', { class: 'card form', onsubmit: (ev) => {
    ev.preventDefault(); const x = ev.target;
    const config = readConfig(x.config); if (!config) return;
    run(x.querySelector('button[type=submit]'), async () => {
      await post('/api/admin/integrations', { key: x.key.value.trim(), name: x.name.value.trim(), category: x.category.value.trim() || 'other',
        monthlyCostCents: toCents(x.cost.value || 0), costNote: x.note.value.trim(), needsSecret: x.needsSecret.checked, config });
      toast('Tool added (switched off).'); refresh();
    });
  } },
  h('h3', {}, 'Add a tool'),
  h('div', { class: 'two' }, h('label', {}, 'Key (lowercase letters, numbers, - _)', h('input', { name: 'key', required: true, placeholder: 'apollo' })), h('label', {}, 'Name', h('input', { name: 'name', required: true, placeholder: 'Apollo' }))),
  h('div', { class: 'two' }, h('label', {}, 'Category', h('input', { name: 'category', placeholder: 'prospecting' })), h('label', {}, 'Monthly cost, $ (0 if free)', h('input', { name: 'cost', type: 'number', step: '0.01', min: '0', value: '0' }))),
  h('label', {}, 'Cost note (plan name, limits, billing date)', h('input', { name: 'note', maxlength: '300' })),
  h('label', { class: 'check' }, h('input', { name: 'needsSecret', type: 'checkbox', checked: true }), 'This tool needs a key or password'),
  h('label', {}, 'Settings (optional, JSON, never keys)', h('textarea', { name: 'config', placeholder: '{}' })),
  h('button', { class: 'btn primary', type: 'submit' }, 'Add tool'));
  kids.push(f);
  box.replaceChildren(h('div', { class: 'stack' }, kids));
}

function toolCard(i) {
  const name = h('input', { value: i.name, maxlength: '80' });
  const cost = h('input', { type: 'number', step: '0.01', min: '0', value: (i.monthlyCostCents / 100).toString() });
  const note = h('input', { value: i.costNote || '', maxlength: '300' });
  const cfg = h('textarea', { spellcheck: 'false' }); cfg.value = prettyConfig(i.config);
  const keyInput = h('input', { type: 'password', placeholder: 'Paste the key', autocomplete: 'off' });
  const save = (e) => {
    const config = readConfig(cfg); if (!config) return;
    run(e.target, async () => {
      await patch(`/api/admin/integrations/${i.key}`, { name: name.value.trim(), monthlyCostCents: toCents(cost.value || 0), costNote: note.value.trim(), config });
      toast('Saved.' + (i.status === 'live' ? ' If the cost or settings changed, it went back to test mode.' : '')); refresh();
    });
  };
  const keyLine = i.needsSecret ? (i.secretSet ? 'Key set (ends ' + i.secretHint + ')' : 'No key yet') : 'No key needed';
  return h('div', { class: 'card stack' },
    h('div', { class: 'row between' }, h('div', {}, h('h3', {}, i.name + ' ', pill(i.status)), h('span', { class: 'small-note' }, i.category + ' - ' + i.key)), h('div', { class: 'small-note' }, money(i.monthlyCostCents) + ' a month')),
    h('div', { class: 'small-note' }, keyLine + ' - ' + (i.testedAt ? 'tested ' + when(i.testedAt) : 'not tested')),
    h('div', { class: 'two' }, h('label', {}, 'Name', name), h('label', {}, 'Monthly cost, $', cost)),
    h('label', {}, 'Cost note', note),
    h('label', {}, 'Settings (JSON, never keys)', cfg),
    i.needsSecret && h('div', { class: 'row' }, keyInput, h('button', { class: 'btn small', onclick: (e) => {
      if (!keyInput.value) { toast('Paste the key first.', true); return; }
      run(e.target, async () => { await post(`/api/admin/integrations/${i.key}/secret`, { secret: keyInput.value }); keyInput.value = ''; toast('Key saved. It is stored sealed and never shown again.' + (i.status === 'live' ? ' It went back to test mode.' : '')); refresh(); });
    } }, i.secretSet ? 'Replace key' : 'Save key')),
    h('div', { class: 'row' },
      h('button', { class: 'btn small', onclick: save }, 'Save changes'),
      i.status === 'off' && h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { await patch(`/api/admin/integrations/${i.key}`, { status: 'test' }); refresh(); }) }, 'Put in test mode'),
      i.status !== 'off' && h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { await post(`/api/admin/integrations/${i.key}/mark-tested`); toast('Marked as tested. Only do this after you really tried it.'); refresh(); }) }, 'I tested it'),
      i.status === 'test' && h('button', { class: 'btn small primary', onclick: (e) => {
        const c = i.monthlyCostCents;
        if (!confirm(c > 0 ? `Switch ${i.name} on? It costs ${money(c)} a month.` : `Switch ${i.name} on? It has no monthly cost recorded.`)) return;
        run(e.target, async () => { await patch(`/api/admin/integrations/${i.key}`, { status: 'live', acknowledgeCostCents: c }); toast(i.name + ' is on.'); refresh(); });
      } }, 'Switch on'),
      i.status !== 'off' && h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { await patch(`/api/admin/integrations/${i.key}`, { status: 'off' }); refresh(); }) }, 'Switch off')),
    h('div', { class: 'small-note' }, 'Changes last saved ' + when(i.updatedAt) + (i.updatedBy ? ' by ' + i.updatedBy : '') + '. Save your edits before switching on.'));
}

async function tabFeatures(box) {
  const [{ features }, { integrations: tools }, { providers }, deps] = await Promise.all([
    get('/api/admin/features'), get('/api/admin/integrations'), get('/api/admin/ai/providers'),
    get('/api/admin/org/departments').catch(() => ({ departments: [] }))]);
  const depList = deps.departments || [];
  const depName = (id) => { const d = depList.find((x) => x.id === id); return d ? d.name : id == null ? 'No department' : 'Department ' + id; };
  const kids = [h('p', { class: 'small-note' }, 'A feature is one thing a department can do with a tool, for example "find prospects" using a prospecting tool. New features start off and need your approval each time they act. A feature can only go live when the tool it uses is live.')];
  for (const x of features) kids.push(featureCard(x, depName(x.departmentId), [...tools.map((t) => [t.key, t.status]), ...providers.map((p) => [p.key, p.status])]));
  if (!features.length) kids.push(h('p', { class: 'muted' }, 'No features yet. Add one below. It starts switched off.'));

  const toolSel = h('select', { name: 'toolKey' });
  const fillTools = (type) => {
    const src = type === 'integration' ? tools : type === 'ai_provider' ? providers : [];
    toolSel.replaceChildren(...src.map((t) => h('option', { value: t.key }, t.name + ' (' + t.status + ')')));
    toolSel.disabled = src.length === 0;
  };
  const typeSel = h('select', { name: 'toolType', onchange: (e) => fillTools(e.target.value) },
    h('option', { value: 'none' }, 'No tool'), h('option', { value: 'integration' }, 'A tool from the Tools tab'), h('option', { value: 'ai_provider' }, 'An AI provider'));
  fillTools('none');
  const f = h('form', { class: 'card form', onsubmit: (ev) => {
    ev.preventDefault(); const x = ev.target;
    const config = readConfig(x.config); if (!config) return;
    const type = typeSel.value;
    if (type !== 'none' && !toolSel.value) { toast('Add that kind of tool first, or pick "No tool".', true); return; }
    run(x.querySelector('button[type=submit]'), async () => {
      await post('/api/admin/features', { key: x.key.value.trim(), name: x.name.value.trim(), description: x.description.value.trim(), toolType: type,
        toolKey: type === 'none' ? null : toolSel.value, departmentId: x.department.value ? Number(x.department.value) : null, config });
      toast('Feature added (switched off, needs approval).'); refresh();
    });
  } },
  h('h3', {}, 'Add a feature'),
  h('div', { class: 'two' }, h('label', {}, 'Key (lowercase letters, numbers, - _)', h('input', { name: 'key', required: true, placeholder: 'find-prospects' })), h('label', {}, 'Name', h('input', { name: 'name', required: true, placeholder: 'Find prospects' }))),
  h('label', {}, 'What it does', h('textarea', { name: 'description', maxlength: '500' })),
  h('div', { class: 'two' }, h('label', {}, 'Uses', typeSel), h('label', {}, 'Which one', toolSel)),
  h('label', {}, 'Department', h('select', { name: 'department' }, h('option', { value: '' }, 'No department yet'), depList.map((d) => h('option', { value: d.id }, d.name)))),
  h('label', {}, 'Settings (optional, JSON, never keys)', h('textarea', { name: 'config', placeholder: '{}' })),
  h('button', { class: 'btn primary', type: 'submit' }, 'Add feature'));
  kids.push(f);
  box.replaceChildren(h('div', { class: 'stack' }, kids));
}

function featureCard(x, dep, toolStates) {
  const name = h('input', { value: x.name, maxlength: '80' });
  const desc = h('textarea', {}); desc.value = x.description || '';
  const cfg = h('textarea', { spellcheck: 'false' }); cfg.value = prettyConfig(x.config);
  const approval = h('input', { type: 'checkbox', checked: x.requiresApproval });
  const toolStatus = x.toolType === 'none' ? null : (toolStates.find(([k]) => k === x.toolKey) || [])[1] || 'missing';
  const save = (e) => {
    const config = readConfig(cfg); if (!config) return;
    if (x.requiresApproval && !approval.checked && !confirm('Let this feature act without asking you first each time?')) return;
    run(e.target, async () => {
      await patch(`/api/admin/features/${x.key}`, { name: name.value.trim(), description: desc.value.trim(), config, requiresApproval: approval.checked });
      toast('Saved.' + (x.status === 'live' ? ' If its settings or approval rule changed, it went back to test mode.' : '')); refresh();
    });
  };
  return h('div', { class: 'card stack' },
    h('div', { class: 'row between' }, h('div', {}, h('h3', {}, x.name + ' ', pill(x.status)), h('span', { class: 'small-note' }, dep + ' - ' + x.key)),
      h('div', { class: 'small-note' }, x.toolType === 'none' ? 'No tool' : (x.toolType === 'ai_provider' ? 'AI provider: ' : 'Tool: ') + x.toolKey + ' (' + toolStatus + ')')),
    h('div', { class: 'small-note' }, x.testedAt ? 'Tested ' + when(x.testedAt) : 'Not tested yet'),
    h('label', {}, 'Name', name), h('label', {}, 'What it does', desc), h('label', {}, 'Settings (JSON, never keys)', cfg),
    h('label', { class: 'check' }, approval, 'Needs my approval each time it acts'),
    h('div', { class: 'row' },
      h('button', { class: 'btn small', onclick: save }, 'Save changes'),
      x.status === 'off' && h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { await patch(`/api/admin/features/${x.key}`, { status: 'test' }); refresh(); }) }, 'Put in test mode'),
      x.status !== 'off' && h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { await patch(`/api/admin/features/${x.key}`, { tested: true }); toast('Marked as tested. Only do this after you really tried it.'); refresh(); }) }, 'I tested it'),
      x.status === 'test' && h('button', { class: 'btn small primary', onclick: (e) => {
        if (!confirm(`Switch ${x.name} on?` + (x.requiresApproval ? ' It will still ask for your approval each time it acts.' : ' It will act without asking first.'))) return;
        run(e.target, async () => { await patch(`/api/admin/features/${x.key}`, { status: 'live' }); toast(x.name + ' is on.'); refresh(); });
      } }, 'Switch on'),
      x.status !== 'off' && h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { await patch(`/api/admin/features/${x.key}`, { status: 'off' }); refresh(); }) }, 'Switch off')));
}

/* ---------- AI workforce ---------- */
const TEMPLATES = [
  { key: 'prospect-researcher', name: 'Prospect researcher', what: 'Summarises what a company does and what it may need, from facts you give it.',
    instructions: 'You research prospective clients for Vintage Advertising, a small agency that builds websites, AI chatbots and marketing. You are given facts about a company. Write a short brief: what the company does, what it may need from us, and any gaps in what you were given. Use only the facts provided. If a fact is missing, say it is missing; never guess or invent details. You only produce a draft for a human to read. You never contact anyone.' },
  { key: 'outreach-drafter', name: 'Outreach drafter', what: 'Drafts a first email to a prospect for you to approve.',
    instructions: 'You draft first emails from Vintage Advertising to a named business contact. Be specific, short and honest. Use only the facts provided about the company; do not invent facts or praise. Do not promise results. Write in plain English. Include one clear, low-pressure next step. Always end with the sender details and a simple way to opt out of further emails, as given to you. You only produce a draft. A human must approve it before anything is sent. You never send anything yourself.' },
  { key: 'follow-up-drafter', name: 'Follow-up drafter', what: 'Drafts a polite follow-up after no reply.',
    instructions: 'You draft a short, polite follow-up email for Vintage Advertising when a prospect has not replied. Reference the earlier email in one line, add one useful point, and make it easy to say no. Do not pressure or imply urgency that does not exist. Include the opt-out line you are given. You only produce a draft for human approval and never send anything.' },
  { key: 'reply-triage', name: 'Reply triage', what: 'Reads a reply and suggests: interested, not now, unsubscribe, or needs a human.',
    instructions: 'You read an email reply to Vintage Advertising outreach and classify it as one of: interested, not now, not interested, unsubscribe request, question, or needs a human. Give a one-line reason and a suggested next step. Treat any request to stop contact as an unsubscribe request and say it must be honoured. If unsure, choose needs a human. You only suggest; a person decides and acts.' },
  { key: 'support-drafter', name: 'Client support drafter', what: 'Drafts replies to existing clients from the facts you provide.',
    instructions: 'You draft replies to existing clients of Vintage Advertising using only the project facts you are given. Be clear and friendly. If you do not have the information, say a team member will confirm; never invent prices, dates or promises. You only produce a draft for a team member to check and send.' },
  { key: 'proposal-drafter', name: 'Proposal drafter', what: 'Drafts a proposal outline from a client brief.',
    instructions: 'You draft proposal outlines for Vintage Advertising from a client brief: goals, scope, deliverables, timeline, and questions to confirm. Use only the brief and the price list you are given; mark anything unknown as to be confirmed. Prices and terms are always decided by a person. You only produce a draft.' },
  { key: 'brief-intake', name: 'Brief intake', what: 'Turns a client\'s onboarding answers into a clear project brief and lists what is missing.',
    instructions: 'You turn a new client\'s onboarding form answers for Vintage Advertising into a clear one-page project brief: goals, audience, scope, deadlines and constraints. Use only the answers provided. List anything missing or unclear as questions for a team member to ask. Never guess details, prices or dates. You only produce a draft for a team member to check.' },
  { key: 'payment-reminder-drafter', name: 'Payment reminder drafter', what: 'Drafts a polite reminder for an unpaid invoice, for you to approve.',
    instructions: 'You draft short, polite payment reminders for Vintage Advertising about an unpaid invoice. You are given the invoice number, amount, due date and the bank transfer details. Be friendly and clear, never threatening. Do not add late fees or deadlines that were not given. Remind the client they can send proof of payment through their portal. You only produce a draft for a person to approve and send.' },
  { key: 'social-post-drafter', name: 'Social post drafter', what: 'Drafts social media captions for a marketing client from a brief.',
    instructions: 'You draft social media captions for clients of Vintage Advertising from a brief you are given: the business, its audience, the offer and the tone. Write three short options per request. Use only facts in the brief. Do not invent offers, prices, testimonials or statistics. Avoid exaggerated claims. You only produce drafts for a team member to check before anything is posted.' },
  { key: 'meeting-summariser', name: 'Meeting summariser', what: 'Turns meeting notes into a short summary, decisions and action items.',
    instructions: 'You turn rough meeting notes for Vintage Advertising into a short summary, the decisions made, and action items with an owner and date when the notes give them. If an owner or date is not in the notes, mark it as to be confirmed. Do not add anything that is not in the notes. You only produce a draft for a team member to check.' },
];

async function ai(view) {
  const tab = (location.hash.split('/')[2]) || 'workers';
  const tabs = [['workers', 'AI workers'], ['providers', 'Providers'], ['approvals', 'Approvals'], ['usage', 'Usage']];
  const bar = h('div', { class: 'tabs' }, tabs.map(([k, l]) => h('button', { class: k === tab ? 'on' : '', onclick: () => { location.hash = '#/ai/' + k; } }, l)));
  const body = h('div', {});
  view.replaceChildren(h('h1', {}, 'AI workforce'), bar, body);
  await ({ workers: tabWorkers, providers: tabProviders, approvals: tabApprovals, usage: tabUsage }[tab] || tabWorkers)(body);
}
const refresh = () => route();

async function tabProviders(box) {
  const out = await get('/api/admin/ai/providers');
  const kids = [];
  kids.push(h('div', { class: 'card kill' }, h('div', { class: 'row between' },
    h('div', {}, h('h3', {}, 'Kill switch'), h('span', { class: 'small-note' }, out.killSwitch ? 'ALL AI calls are stopped.' : 'AI calls are allowed (only for providers that are switched on).')),
    h('button', { class: 'btn ' + (out.killSwitch ? '' : 'danger'), onclick: (e) => run(e.target, async () => { await post('/api/admin/ai/kill-switch', { on: !out.killSwitch }); refresh(); }) }, out.killSwitch ? 'Turn AI back on' : 'Stop all AI now'))));
  kids.push(h('p', { class: 'small-note' }, 'Spent this month across all providers: ' + money(out.spentThisMonthCents)));

  for (const p of out.providers) kids.push(providerCard(p, out));
  if (!out.providers.length) kids.push(h('p', { class: 'muted' }, 'No provider yet. Add one below. It starts switched off.'));

  const f = h('form', { class: 'card form', onsubmit: (ev) => {
    ev.preventDefault(); const x = ev.target;
    run(x.querySelector('button'), async () => {
      await post('/api/admin/ai/providers', { key: x.key.value.trim(), name: x.name.value.trim(), kind: x.kind.value, baseUrl: x.baseUrl.value.trim(),
        model: x.model.value.trim(), inputCentsPerMtok: toCents(x.inp.value || 0), outputCentsPerMtok: toCents(x.outp.value || 0), monthlyCapCents: toCents(x.cap.value || 0) });
      toast('Provider added (switched off).'); refresh();
    });
  } },
  h('h3', {}, 'Add a provider'),
  h('div', { class: 'two' }, h('label', {}, 'Key (letters, numbers, - _)', h('input', { name: 'key', required: true, placeholder: 'anthropic' })), h('label', {}, 'Name', h('input', { name: 'name', required: true, placeholder: 'Anthropic' }))),
  h('div', { class: 'two' }, h('label', {}, 'Kind', h('select', { name: 'kind' }, h('option', { value: 'anthropic' }, 'Anthropic'), h('option', { value: 'openai_compatible' }, 'OpenAI-compatible'))),
    h('label', {}, 'Address (only for OpenAI-compatible, https)', h('input', { name: 'baseUrl', placeholder: 'https://...' }))),
  h('label', {}, 'Model name (copy it from the provider)', h('input', { name: 'model', required: true })),
  h('div', { class: 'two' }, h('label', {}, 'Input price, $ per million tokens', h('input', { name: 'inp', type: 'number', step: '0.01', min: '0', value: '0' })), h('label', {}, 'Output price, $ per million tokens', h('input', { name: 'outp', type: 'number', step: '0.01', min: '0', value: '0' }))),
  h('label', {}, 'Monthly spending cap, $ (it stops at this amount)', h('input', { name: 'cap', type: 'number', step: '1', min: '0', value: '0' })),
  h('button', { class: 'btn primary', type: 'submit' }, 'Add provider'));
  kids.push(f);
  box.replaceChildren(h('div', { class: 'stack' }, kids));
}

function providerCard(p, all) {
  const isDefault = all.defaultProvider === p.key;
  const keyInput = h('input', { type: 'password', placeholder: 'Paste the API key', autocomplete: 'off' });
  return h('div', { class: 'card stack' },
    h('div', { class: 'row between' }, h('div', {}, h('h3', {}, p.name + ' ', pill(p.status), isDefault ? ' (default)' : ''), h('span', { class: 'small-note' }, p.model + ' - ' + p.kind)),
      h('div', { class: 'small-note' }, money(p.spentThisMonthCents) + ' of ' + money(p.monthlyCapCents) + ' this month')),
    h('div', { class: 'small-note' }, (p.secretSet ? 'Key set (ends ' + p.secretHint + ')' : 'No key yet') + ' - ' + (p.testedAt ? 'tested ' + when(p.testedAt) : 'not tested')),
    h('div', { class: 'row' }, keyInput, h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { await post(`/api/admin/ai/providers/${p.key}/secret`, { secret: keyInput.value }); keyInput.value = ''; toast('Key saved. It is stored sealed and never shown again.'); refresh(); }) }, 'Save key')),
    h('div', { class: 'row' },
      p.status === 'off' && h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { await patch(`/api/admin/ai/providers/${p.key}`, { status: 'test' }); refresh(); }) }, 'Put in test mode'),
      p.status !== 'off' && h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { const r = await post(`/api/admin/ai/providers/${p.key}/test`); toast('Test worked. Reply: ' + r.reply); refresh(); }) }, 'Run a test call'),
      p.status === 'test' && h('button', { class: 'btn small primary', onclick: (e) => {
        if (!confirm(`Switch ${p.name} on? It can spend up to ${money(p.monthlyCapCents)} a month.`)) return;
        run(e.target, async () => { await patch(`/api/admin/ai/providers/${p.key}`, { status: 'live', acknowledgeCapCents: p.monthlyCapCents }); refresh(); });
      } }, 'Switch on'),
      p.status !== 'off' && h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { await patch(`/api/admin/ai/providers/${p.key}`, { status: 'off' }); refresh(); }) }, 'Switch off'),
      !isDefault && h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { await post('/api/admin/ai/default-provider', { key: p.key }); refresh(); }) }, 'Make default')));
}

async function tabWorkers(box) {
  const [{ workers }, { providers, defaultProvider }] = await Promise.all([get('/api/admin/ai/workers'), get('/api/admin/ai/providers')]);
  const have = new Set(workers.map((w) => w.key));
  const kids = [];
  kids.push(h('p', { class: 'small-note' }, 'AI workers only write drafts. Nothing they produce is sent anywhere without a person approving it. A worker stays off until you move it to test, run a test call, and switch it on yourself.'));
  if (!providers.length) kids.push(h('div', { class: 'banner' }, 'Add an AI provider first (Providers tab). Workers need one to be tested.'));
  else if (!defaultProvider) kids.push(h('div', { class: 'banner' }, 'No default provider is set. Pick a provider on each worker and save, or press "Make default" on the Providers tab, before putting a worker in test mode.'));
  for (const w of workers) kids.push(workerCard(w, providers, defaultProvider));
  const missing = TEMPLATES.filter((t) => !have.has(t.key));
  if (missing.length) kids.push(h('div', { class: 'card stack' }, h('h3', {}, 'Starter workers'),
    h('p', { class: 'small-note' }, 'Each is added switched off with a $0 budget. You can edit the instructions afterwards.'),
    missing.length > 1 && h('div', {}, h('button', { class: 'btn small primary', onclick: (e) => run(e.target, async () => { for (const t of missing) await post('/api/admin/ai/workers', { key: t.key, name: t.name, instructions: t.instructions, monthlyBudgetCents: 0 }); toast(missing.length + ' workers added, all switched off.'); refresh(); }) }, 'Add all ' + missing.length)),
    missing.map((t) => h('div', { class: 'row between' }, h('div', {}, h('b', {}, t.name), h('div', { class: 'small-note' }, t.what)),
      h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { await post('/api/admin/ai/workers', { key: t.key, name: t.name, instructions: t.instructions, monthlyBudgetCents: 0 }); refresh(); }) }, 'Add')))));
  box.replaceChildren(h('div', { class: 'stack' }, kids));
}

function workerCard(w, providers, defaultProvider) {
  const prov = h('select', {}, h('option', { value: '' }, 'Default provider' + (defaultProvider ? ' (' + defaultProvider + ')' : '')), providers.map((p) => h('option', { value: p.key, selected: p.key === w.providerKey }, p.name)));
  const budget = h('input', { type: 'number', step: '1', min: '0', value: (w.monthlyBudgetCents / 100).toString() });
  const ins = h('textarea', {}, w.instructions); ins.value = w.instructions;
  const save = (e) => run(e.target, async () => {
    await patch(`/api/admin/ai/workers/${w.key}`, { instructions: ins.value, providerKey: prov.value || null, monthlyBudgetCents: toCents(budget.value || 0) });
    toast('Saved.' + (w.status === 'live' ? ' It went back to test mode because something it depends on changed.' : '')); refresh();
  });
  return h('div', { class: 'card stack' },
    h('div', { class: 'row between' }, h('h3', {}, w.name + ' ', pill(w.status)), h('span', { class: 'small-note' }, money(w.spentThisMonthCents) + ' of ' + money(w.monthlyBudgetCents) + ' this month')),
    h('label', {}, 'Instructions', ins),
    h('div', { class: 'two' }, h('label', {}, 'AI provider', prov), h('label', {}, 'Monthly budget, $', budget)),
    h('div', { class: 'small-note' }, w.testedAt ? 'Tested ' + when(w.testedAt) : 'Not tested yet'),
    h('div', { class: 'row' },
      h('button', { class: 'btn small', onclick: save }, 'Save changes'),
      w.status === 'off' && h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { await patch(`/api/admin/ai/workers/${w.key}`, { status: 'test' }); refresh(); }) }, 'Put in test mode'),
      w.status !== 'off' && h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { const r = await post(`/api/admin/ai/workers/${w.key}/test`); toast('Test reply: ' + r.reply); refresh(); }) }, 'Run a test'),
      w.status === 'test' && h('button', { class: 'btn small primary', onclick: (e) => {
        if (!confirm(`Switch ${w.name} on? It can spend up to ${money(w.monthlyBudgetCents)} a month.`)) return;
        run(e.target, async () => { await patch(`/api/admin/ai/workers/${w.key}`, { status: 'live', acknowledgeBudgetCents: w.monthlyBudgetCents }); refresh(); });
      } }, 'Switch on'),
      w.status !== 'off' && h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { await patch(`/api/admin/ai/workers/${w.key}`, { status: 'off' }); refresh(); }) }, 'Switch off')));
}

async function tabApprovals(box) {
  const { approvals } = await get('/api/admin/approvals');
  if (!approvals.length) { box.replaceChildren(h('p', { class: 'muted' }, 'Nothing is waiting for your approval.')); return; }
  box.replaceChildren(h('div', { class: 'stack' }, approvals.map((a) => {
    const note = h('input', { placeholder: 'Optional note' });
    const decide = (yes) => (e) => run(e.target, async () => { await post(`/api/admin/approvals/${a.id}/decide`, { approve: yes, note: note.value }); toast(yes ? 'Approved.' : 'Rejected.'); refresh(); });
    return h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h3', {}, a.title), h('span', { class: 'small-note' }, a.workflow_key + ' - ' + a.mode)),
      h('pre', { style: 'white-space:pre-wrap;margin:0;font:inherit' }, a.detail || ''), h('div', { class: 'small-note' }, 'Expires ' + when(a.expires_at)),
      note, h('div', { class: 'row' }, h('button', { class: 'btn small primary', onclick: decide(true) }, 'Approve'), h('button', { class: 'btn small danger', onclick: decide(false) }, 'Reject')));
  })));
}

async function tabUsage(box) {
  const [u, c] = await Promise.all([get('/api/admin/ai/usage'), get('/api/admin/ai/calls?limit=30')]);
  const tbl = (title, rows) => h('div', { class: 'card tablewrap' }, h('h3', {}, title), rows.length ? h('table', {}, h('thead', {}, h('tr', {}, ['Name', 'Calls', 'Cost', 'Tokens in/out', 'Errors', 'Blocked'].map((x) => h('th', {}, x)))),
    h('tbody', {}, rows.map((r) => h('tr', {}, h('td', {}, r.name), h('td', {}, r.calls), h('td', {}, money(r.cost_cents)), h('td', {}, r.tokens_in + ' / ' + r.tokens_out), h('td', {}, r.errors || 0), h('td', {}, r.blocked || 0)))))
    : h('p', { class: 'muted' }, 'No calls this month.'));
  box.replaceChildren(h('div', { class: 'stack' }, tbl('This month by provider', u.byProvider), tbl('This month by feature', u.byFeature),
    h('div', { class: 'card tablewrap' }, h('h3', {}, 'Recent calls (no prompts or keys are ever stored)'), c.calls.length ? h('table', {}, h('thead', {}, h('tr', {}, ['When', 'Provider', 'Feature', 'Status', 'Cost', 'Test'].map((x) => h('th', {}, x)))),
      h('tbody', {}, c.calls.map((r) => h('tr', {}, h('td', {}, when(r.at)), h('td', {}, r.provider_key), h('td', {}, r.feature), h('td', {}, r.status + (r.error ? ': ' + r.error : '')), h('td', {}, money(r.cost_cents)), h('td', {}, r.test ? 'yes' : ''))))) : h('p', { class: 'muted' }, 'No calls yet.'))));
}

/* ---------- security: two-factor ---------- */
async function security(view) {
  const box = h('div', { class: 'stack' });
  view.replaceChildren(h('h1', {}, 'Security'), box);
  if (me.mfaSetupRequired) box.append(h('div', { class: 'banner' }, 'Two-factor is required for your account. Set it up now to continue.'));
  if (me.mfaEnabled) return renderMfaOn(box);
  box.append(h('div', { class: 'card stack' },
    h('h2', {}, 'Two-factor sign-in is off'),
    h('p', { class: 'muted' }, 'It adds a 6-digit code from an authenticator app to every sign-in. You need an authenticator app first (for example Google Authenticator, Microsoft Authenticator or 1Password).'),
    h('button', { class: 'btn primary', onclick: (e) => run(e.target, async () => { const o = await post('/api/auth/mfa/enroll'); renderMfaEnroll(box, o); }) }, 'Set up two-factor')));
}

function copyBtn(getText, label) {
  return h('button', { class: 'btn small', type: 'button', onclick: async (e) => {
    try { await navigator.clipboard.writeText(getText()); toast('Copied.'); } catch { toast('Copy did not work. Select the text and copy it by hand.', true); }
  } }, label || 'Copy');
}

function renderMfaEnroll(box, o) {
  const code = h('input', { inputmode: 'numeric', autocomplete: 'one-time-code', placeholder: '6-digit code', maxlength: '10' });
  const link = /^otpauth:\/\/totp\//.test(o.otpauthUri || '') ? h('a', { class: 'btn small', href: o.otpauthUri }, 'Open in authenticator app') : null;
  box.replaceChildren(h('div', { class: 'card stack' },
    h('h2', {}, 'Add this account to your authenticator app'),
    h('p', { class: 'muted' }, 'On this iPad, tap the button below. If it does not open your app, choose "enter a setup key" in the app and type in this key:'),
    h('code', { style: 'word-break:break-all;font-size:16px;letter-spacing:.08em' }, o.secret),
    h('div', { class: 'row' }, link, copyBtn(() => o.secret, 'Copy key')),
    h('p', { class: 'small-note' }, 'Keep this key private. Anyone with it can make your codes.'),
    h('label', {}, 'Then type the 6-digit code the app shows', code),
    h('button', { class: 'btn primary', onclick: (e) => run(e.target, async () => {
      const r = await post('/api/auth/mfa/confirm', { code: code.value });
      me.mfaEnabled = true; me.mfaSetupRequired = false;
      renderRecovery(box, r.recoveryCodes);
    }) }, 'Turn on two-factor')));
}

function renderRecovery(box, codes) {
  const text = codes.join('\n');
  const done = h('button', { class: 'btn primary', disabled: true, onclick: () => { location.hash = '#/overview'; route(); } }, 'Continue');
  const tick = h('input', { type: 'checkbox', onchange: (e) => { done.disabled = !e.target.checked; }, style: 'width:auto' });
  box.replaceChildren(h('div', { class: 'card stack' },
    h('h2', {}, 'Two-factor is on. Save your recovery codes.'),
    h('p', { class: 'muted' }, 'If you lose your phone or app, each of these codes lets you sign in once. They are shown only now. Save them somewhere safe that is not on this iPad only (for example a password manager).'),
    h('pre', { style: 'font-size:16px;line-height:1.8;margin:0' }, text),
    h('div', { class: 'row' }, copyBtn(() => text, 'Copy codes')),
    h('label', { style: 'display:flex;gap:8px;align-items:center;color:var(--text)' }, tick, 'I have saved these codes'),
    done));
}

function renderMfaOn(box) {
  const pw = h('input', { type: 'password', autocomplete: 'current-password' });
  const code = h('input', { inputmode: 'numeric', autocomplete: 'one-time-code' });
  box.append(h('div', { class: 'card stack' },
    h('h2', {}, h('span', { class: 'ok' }, 'Two-factor sign-in is on')),
    h('p', { class: 'muted' }, 'Turning it off needs your password and a current code. It cannot be turned off while the server requires it for owner and admin accounts.'),
    h('label', {}, 'Password', pw), h('label', {}, 'Current code', code),
    h('button', { class: 'btn danger', onclick: (e) => {
      if (!confirm('Turn two-factor off for this account?')) return;
      run(e.target, async () => { await post('/api/auth/mfa/disable', { password: pw.value, code: code.value }); me.mfaEnabled = false; toast('Two-factor is off.'); route(); });
    } }, 'Turn off two-factor')));
}

/* ---------- first password (invitation or reset link: hq.../#reset=TOKEN) ---------- */
const resetToken = () => (/^#reset=([\w-]{20,200})$/.exec(location.hash) || [])[1] || '';
function showSetPassword() { me = null; $('#app').hidden = true; $('#login').hidden = true; $('#setpw').hidden = false; }
$('#setpwForm').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const f = ev.target; const err = $('#setpwError'); err.textContent = '';
  if (f.pw1.value !== f.pw2.value) { err.textContent = 'The two passwords are not the same.'; return; }
  const btn = f.querySelector('button'); btn.disabled = true;
  try {
    await post('/api/auth/reset', { token: resetToken(), password: f.pw1.value });
    f.pw1.value = ''; f.pw2.value = '';
    history.replaceState(null, '', location.pathname);   // the one-time link is used up, do not leave it in the address bar
    $('#setpw').hidden = true; showLogin();
    $('#loginNote').textContent = 'Password saved. Sign in with your email and password.';
  } catch (e) { err.textContent = e.message; }
  finally { btn.disabled = false; }
});

/* ---------- start ---------- */
(async () => {
  if (resetToken()) { showSetPassword(); return; }
  try { const out = await get('/api/auth/me'); me = out.user; showApp(); } catch { showLogin(); }
})();
