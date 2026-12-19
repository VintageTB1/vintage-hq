'use strict';
/* Vintage HQ: sign-in, router, overview and security (two-factor). Every other screen lives in its own file and registers itself on window.HQ_PAGES.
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
  const pages = { overview, security, ...(window.HQ_PAGES || {}) };
  let r = (location.hash.replace('#/', '') || 'overview').split('/')[0];
  if (me && me.mfaSetupRequired) r = 'security';
  if (!Object.prototype.hasOwnProperty.call(pages, r)) { r = 'overview'; history.replaceState(null, '', '#/overview'); }   // unknown or removed address: show the overview
  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('on', a.dataset.r === r));
  $('#nav').classList.remove('open'); $('#menuBtn').setAttribute('aria-expanded', 'false');
  const view = $('#view'); view.replaceChildren(h('p', { class: 'muted' }, 'Loading...'));
  pages[r](view).catch((e) => { view.replaceChildren(h('div', { class: 'banner bad' }, e.status === 403 ? 'This part is for the owner account only.' : e.message)); });
}
const refresh = () => route();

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
    h('p', { class: 'muted' }, 'On this device, tap the button below. If it does not open your app, choose "enter a setup key" in the app and type in this key:'),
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
    h('p', { class: 'muted' }, 'If you lose your phone or app, each of these codes lets you sign in once. They are shown only now. Save them somewhere safe that is not on this device only (for example a password manager).'),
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
