'use strict';
/* Vintage HQ: audit log (every change made in HQ). Uses the helpers from app.js (h, get, run, when). */

/* ---------- audit log ---------- */
(window.HQ_PAGES = window.HQ_PAGES || {}).audit = async function audit(view) {
  const prefix = (location.hash.split('/')[2] || '');
  const out = await get('/api/admin/audit?limit=50' + (prefix ? '&action=' + encodeURIComponent(prefix) : ''));
  const sel = h('select', { onchange: (e) => { location.hash = '#/audit/' + e.target.value; } }, [['', 'Everything'], ['org', 'Company structure'], ['hr', 'People'], ['permission', 'Access'], ['backup', 'Backups']]
    .map(([v, l]) => h('option', { value: v, selected: v === prefix }, l)));
  const brief = (s) => { if (!s || s === 'null') return ''; return s.length > 140 ? s.slice(0, 140) + '...' : s; };
  const more = h('div', { class: 'stack' });
  const rowsFor = (entries) => entries.map((e) => h('tr', {}, h('td', {}, when(e.at)), h('td', {}, e.user), h('td', {}, e.action), h('td', { class: 'small-note' }, brief(e.after) || brief(e.before))));
  const tbody = h('tbody', {}, rowsFor(out.entries));
  let next = out.next;
  const btn = h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => {
    const o = await get('/api/admin/audit?limit=50&before=' + next + (prefix ? '&action=' + encodeURIComponent(prefix) : '')); tbody.append(...rowsFor(o.entries)); next = o.next; if (!next) btn.remove();
  }) }, 'Older entries');
  view.replaceChildren(h('div', { class: 'stack' }, h('h1', {}, 'Audit log'), h('p', { class: 'small-note' }, 'Every change made in HQ: who, when, what. Keys and prompts are never recorded.'),
    h('label', { class: 'inline' }, 'Show ', sel), h('div', { class: 'card tablewrap' }, out.entries.length ? h('table', {}, h('thead', {}, h('tr', {}, ['When', 'Who', 'What', 'Change'].map((x) => h('th', {}, x)))), tbody) : h('p', { class: 'muted' }, 'Nothing recorded yet.')),
    next ? btn : null, more));
};
