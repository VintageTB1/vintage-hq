'use strict';
/* Vintage HQ: Company. Departments and positions, employee records, recruitment, staff permissions, client organisations.
   Uses the helpers from app.js, ops.js and business.js (h, get, post, patch, api, run, toast, when, usd, day, label, tabBar, small, field, opts, todayStr, tag).
   The API enforces every rule (who may see or change what, no loops, no deleting history) and says why when it refuses. Nothing is ever deleted here:
   departments and positions are archived, employee changes add history rows, and a candidate's details can be erased on request. */

(window.HQ_PAGES = window.HQ_PAGES || {}).company = async function company(view) {
  const tab = location.hash.split('/')[2] || 'leadership';
  const body = h('div', { class: 'stack' });
  const again = () => company(view);
  view.replaceChildren(h('h1', {}, 'Company'),
    tabBar([['leadership', 'Leadership'], ['structure', 'Departments and positions'], ['people', 'Employees'], ['recruitment', 'Recruitment'], ['access', 'Staff permissions'], ['orgs', 'Client organisations']], tab, '#/company/'), body);
  await ({ leadership: coLeadership, structure: coStructure, people: coPeople, recruitment: coRecruitment, access: coAccess, orgs: coOrgs }[tab] || coStructure)(body, again);
};

const EMP_TYPES = [['permanent', 'Permanent'], ['part_time', 'Part time'], ['contractor', 'Contractor'], ['consultant', 'Consultant'], ['intern', 'Intern']];
const deptOpts = (depts, cur, blank) => [blank ? h('option', { value: '' }, blank) : null, ...depts.filter((d) => !d.archived).map((d) => h('option', { value: d.id, selected: String(d.id) === String(cur) }, d.name))];
const posOpts = (pos, cur, blank) => [blank ? h('option', { value: '' }, blank) : null, ...pos.filter((p) => !p.archived).map((p) => h('option', { value: p.id, selected: String(p.id) === String(cur) }, p.title))];
const numOrNull = (v) => (v === '' || v == null ? null : Number(v));


/* ---------- leadership ---------- */
/* The leadership team is ordinary data: a "Leadership" department, a position for each title, and an employee record for each person who holds it.
   This page lists who holds a director-level title and can set the team up in one go, skipping anything that already exists.
   A title here does not decide who may sign contracts: signatories are named on the agreement itself. */
const LEADERS = [
  { name: 'Tanatswa Chifamba', title: 'Managing Director and CEO', level: 'Executive' },
  { name: 'Anenyasha Bonde', title: 'Marketing Director', level: 'Director' },
  { name: 'Akudzwe Hozheri', title: 'Creative Director', level: 'Director' },
];
const OPEN_ROLES = ['Technical Director', 'Sales or Business Development Director', 'Finance Director'];
async function coLeadership(body, again) {
  const [{ departments }, { positions }, { employees }] = await Promise.all([get('/api/admin/org/departments'), get('/api/admin/org/positions'), get('/api/admin/hr/employees')]);
  const pos = (id) => positions.find((p) => p.id === id);
  const isLead = (e) => { const t = (pos(e.positionId) || {}).title || ''; return /director|ceo|managing|chief/i.test(t); };
  const leaders = employees.filter(isLead);
  body.append(small('Who leads the company. A title here is a record of the role, and it does not decide who signs contracts: signatories are named on each agreement. Roles still to be filled: ' + OPEN_ROLES.join(', ') + '.'));
  body.append(h('div', { class: 'card stack' }, h('h3', {}, 'Leadership team'), leaders.length ? h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Name', 'Title', 'Started', 'Status'].map((t) => h('th', {}, t)))),
    h('tbody', {}, leaders.map((e) => h('tr', {}, h('td', {}, e.fullName), h('td', {}, (pos(e.positionId) || {}).title || ''), h('td', {}, day(e.startedOn)), h('td', {}, e.status === 'ended' ? tag('ended', [], ['ended']) : tag('active', ['active']))))))) : h('p', { class: 'muted' }, 'No one with a director-level title yet.')));
  const missing = LEADERS.filter((l) => !employees.some((e) => e.fullName.toLowerCase() === l.name.toLowerCase() && isLead(e)));
  if (!missing.length) { body.append(small('The three leadership titles are all recorded.')); return; }
  const start = h('input', { type: 'date', required: true, value: todayStr() });
  body.append(h('form', { class: 'card form', onsubmit: (ev) => { ev.preventDefault(); run(ev.target.querySelector('button[type=submit]'), async () => {
    if (!window.confirm('Add ' + missing.map((l) => l.name + ' as ' + l.title).join(', ') + '?')) return;
    let dept = departments.find((d) => !d.archived && d.name.toLowerCase() === 'leadership');
    if (!dept) dept = await post('/api/admin/org/departments', { name: 'Leadership', parentId: null });
    const deptId = dept.id != null ? dept.id : (dept.department || {}).id;
    const posId = {};
    for (const l of missing) {
      let p = positions.find((x) => !x.archived && x.title.toLowerCase() === l.title.toLowerCase());
      if (!p) p = await post('/api/admin/org/positions', { title: l.title, level: l.level, departmentId: deptId });
      posId[l.title] = p.id != null ? p.id : (p.position || {}).id;
    }
    const ceo = employees.find((e) => e.fullName.toLowerCase() === LEADERS[0].name.toLowerCase() && e.status === 'active');
    let ceoId = ceo ? ceo.id : null;
    for (const l of missing.filter((x) => x.title === LEADERS[0].title)) { const r = await post('/api/admin/hr/employees', { fullName: l.name, employmentType: 'permanent', startedOn: start.value, positionId: posId[l.title], departmentId: deptId, managerEmployeeId: null }); ceoId = r.id != null ? r.id : (r.employee || {}).id; }
    for (const l of missing.filter((x) => x.title !== LEADERS[0].title)) await post('/api/admin/hr/employees', { fullName: l.name, employmentType: 'permanent', startedOn: start.value, positionId: posId[l.title], departmentId: deptId, managerEmployeeId: ceoId });
    toast('Leadership team recorded.'); again(); }); } },
    h('h3', {}, 'Record the leadership team'), small('Adds, only where missing: ' + missing.map((l) => l.name + ' (' + l.title + ')').join(', ') + '. The Leadership department and the positions are created if they do not exist. The two directors report to the Managing Director.'),
    field('Start date for the new records', start), h('button', { class: 'btn primary', type: 'submit' }, 'Record leadership team')));
}

/* ---------- departments and positions ---------- */
async function coStructure(body, again) {
  const [{ departments }, { positions }] = await Promise.all([get('/api/admin/org/departments'), get('/api/admin/org/positions')]);
  const dname = (id) => (departments.find((d) => d.id === id) || {}).name || '';
  body.append(small('The shape of the company is data you control. Departments can sit under other departments. Archiving hides one without losing history; a department or position that still has active people cannot be archived.'));
  body.append(h('div', { class: 'card stack' }, h('h3', {}, 'Departments'), departments.length ? h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Name', 'Sits under', 'Status', ''].map((t) => h('th', {}, t)))),
    h('tbody', {}, departments.map((d) => h('tr', {}, h('td', {}, d.name), h('td', {}, dname(d.parentId)), h('td', {}, d.archived ? tag('archived', [], ['archived']) : tag('active', ['active'])),
      h('td', {}, h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { await patch('/api/admin/org/departments/' + d.id, { archived: !d.archived }); again(); }) }, d.archived ? 'Restore' : 'Archive'))))))) : h('p', { class: 'muted' }, 'No departments yet.')));
  const dn = h('input', { required: true, maxlength: 100 }); const dp = h('select', {}, deptOpts(departments, '', 'Top level'));
  body.append(h('form', { class: 'card form', onsubmit: (ev) => { ev.preventDefault(); run(ev.target.querySelector('button[type=submit]'), async () => { await post('/api/admin/org/departments', { name: dn.value.trim(), parentId: numOrNull(dp.value) }); toast('Department added.'); again(); }); } },
    h('h3', {}, 'Add a department'), field('Name', dn), field('Sits under', dp), h('button', { class: 'btn primary', type: 'submit' }, 'Add department')));
  body.append(h('div', { class: 'card stack' }, h('h3', {}, 'Positions'), positions.length ? h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Title', 'Level', 'Department', 'Status', ''].map((t) => h('th', {}, t)))),
    h('tbody', {}, positions.map((p) => h('tr', {}, h('td', {}, p.title), h('td', {}, p.level), h('td', {}, dname(p.departmentId)), h('td', {}, p.archived ? tag('archived', [], ['archived']) : tag('active', ['active'])),
      h('td', {}, h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { await patch('/api/admin/org/positions/' + p.id, { archived: !p.archived }); again(); }) }, p.archived ? 'Restore' : 'Archive'))))))) : h('p', { class: 'muted' }, 'No positions yet.')));
  const pt = h('input', { required: true, maxlength: 100 }); const pl = h('input', { maxlength: 50, placeholder: 'Junior, Senior, Lead...' }); const pd = h('select', {}, deptOpts(departments, '', 'Any department'));
  body.append(h('form', { class: 'card form', onsubmit: (ev) => { ev.preventDefault(); run(ev.target.querySelector('button[type=submit]'), async () => { await post('/api/admin/org/positions', { title: pt.value.trim(), level: pl.value.trim(), departmentId: numOrNull(pd.value) }); toast('Position added.'); again(); }); } },
    h('h3', {}, 'Add a position'), field('Title', pt), field('Level', pl), field('Department', pd), h('button', { class: 'btn primary', type: 'submit' }, 'Add position')));
}

/* ---------- employees ---------- */
async function coPeople(body, again) {
  const [{ departments }, { positions }, { employees }] = await Promise.all([get('/api/admin/org/departments'), get('/api/admin/org/positions'), get('/api/admin/hr/employees')]);
  const dn = (id) => (departments.find((d) => d.id === id) || {}).name || '';
  const pn = (id) => (positions.find((p) => p.id === id) || {}).title || '';
  const en = (id) => (employees.find((e) => e.id === id) || {}).fullName || '';
  body.append(small('Employee records are history, not edits: a promotion, transfer, manager change or departure adds a dated row and nothing is overwritten. Recording a departure switches off the linked team account straight away, even if the date is later.'));
  body.append(employees.length ? h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Name', 'Type', 'Position', 'Department', 'Reports to', 'Started', 'Status', ''].map((t) => h('th', {}, t)))),
    h('tbody', {}, employees.map((e) => h('tr', {}, h('td', {}, e.fullName), h('td', {}, label(e.employmentType)), h('td', {}, pn(e.positionId)), h('td', {}, dn(e.departmentId)), h('td', {}, en(e.managerEmployeeId)), h('td', {}, day(e.startedOn)),
      h('td', {}, e.status === 'ended' ? tag('ended', [], ['ended']) : tag('active', ['active'])), h('td', {}, h('button', { class: 'btn small', onclick: () => empDetail(e, { departments, positions, employees }, again) }, 'History and changes'))))))) : h('p', { class: 'muted' }, 'No employee records yet.'));
  const name = h('input', { required: true, maxlength: 120 }); const mail = h('input', { type: 'email', placeholder: 'Optional' }); const type = h('select', {}, opts(EMP_TYPES, 'permanent'));
  const start = h('input', { required: true, type: 'date', value: todayStr() }); const pos = h('select', {}, posOpts(positions)); const dep = h('select', {}, deptOpts(departments));
  const mgr = h('select', {}, [h('option', { value: '' }, 'No manager'), ...employees.filter((e) => e.status === 'active').map((e) => h('option', { value: e.id }, e.fullName))]);
  body.append(h('form', { class: 'card form', onsubmit: (ev) => { ev.preventDefault(); run(ev.target.querySelector('button[type=submit]'), async () => {
    await post('/api/admin/hr/employees', { fullName: name.value.trim(), workEmail: mail.value.trim() || undefined, employmentType: type.value, startedOn: start.value, positionId: numOrNull(pos.value), departmentId: numOrNull(dep.value), managerEmployeeId: numOrNull(mgr.value) }); toast('Employee record added.'); again(); }); } },
    h('h3', {}, 'Add an employee record'), (!positions.length || !departments.length) ? small('Add a department and a position first (Departments and positions tab).') : null,
    field('Full name', name), field('Work email', mail), field('Type', type), field('Start date', start), field('Position', pos), field('Department', dep), field('Reports to', mgr), h('button', { class: 'btn primary', type: 'submit' }, 'Add record')));
}

async function empDetail(e, ctx, again) {
  let out;
  try { out = await get('/api/admin/hr/employees/' + e.id); } catch (err) { fail(err); return; }
  const { history, checklist } = out; const { departments, positions, employees } = ctx;
  const dn = (id) => (departments.find((d) => d.id === id) || {}).name || '-'; const pn = (id) => (positions.find((p) => p.id === id) || {}).title || '-'; const en = (id) => (employees.find((x) => x.id === id) || {}).fullName || '-';
  const kind = h('select', {}, opts([['promotion', 'Promotion (new position)'], ['transfer', 'Transfer (new department)'], ['manager_change', 'Change manager'], ['end', 'Departure (ends the record)']], 'promotion'));
  const on = h('input', { type: 'date', required: true, value: todayStr() }); const note = h('input', { maxlength: 500, placeholder: 'Note (optional)' });
  const pos = h('select', {}, posOpts(positions, e.positionId, 'Not changing')); const dep = h('select', {}, deptOpts(departments, e.departmentId, 'Not changing'));
  const mgr = h('select', {}, [h('option', { value: '' }, 'No manager'), ...employees.filter((x) => x.status === 'active' && x.id !== e.id).map((x) => h('option', { value: x.id, selected: x.id === e.managerEmployeeId }, x.fullName))]);
  const ov = h('div', { class: 'modal', role: 'dialog' });
  const close = () => ov.remove();
  const form = h('form', { class: 'form', onsubmit: (ev) => { ev.preventDefault(); run(ev.target.querySelector('button[type=submit]'), async () => {
    const k = kind.value; const b = { kind: k, effectiveOn: on.value, note: note.value.trim() };
    if (k === 'promotion') b.positionId = numOrNull(pos.value); if (k === 'transfer') { b.departmentId = numOrNull(dep.value); if (pos.value) b.positionId = Number(pos.value); }
    if (k === 'manager_change') b.managerEmployeeId = numOrNull(mgr.value);
    if (k === 'end' && !window.confirm('End ' + e.fullName + "'s record? This cannot be undone.")) return;
    const r = await post('/api/admin/hr/employees/' + e.id + '/changes', b); toast(r.notice || 'Recorded.'); close(); again(); }); } },
    h('h3', {}, 'Record a change'), field('What happened', kind), field('Effective on', on), field('New position (promotion, or transfer)', pos), field('New department (transfer)', dep), field('New manager (manager change)', mgr), field('Note', note),
    e.status === 'ended' ? small('This record has ended. No more changes can be added.') : h('button', { class: 'btn primary', type: 'submit' }, 'Record change'));
  const reopen = async () => { close(); const list = await get('/api/admin/hr/employees'); empDetail(list.employees.find((x) => x.id === e.id), { ...ctx, employees: list.employees }, again); };
  const acct = h('input', { type: 'email', placeholder: 'Team account email' });
  const onboarding = h('div', { class: 'stack' }, h('h3', {}, 'Onboarding'),
    checklist.map((c) => h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: !!c.doneAt, disabled: e.status === 'ended', onchange: (ev) => run(ev.target, async () => { await post(`/api/admin/hr/employees/${e.id}/checklist/${c.item}`, { done: ev.target.checked }); await reopen(); }) }), ' ' + c.label + (c.doneAt ? ` (${day(c.doneAt)}, ${c.doneBy})` : ''))),
    e.userId ? small('Team account linked.') : e.status === 'ended' ? null : h('div', { class: 'row' }, acct, h('button', { class: 'btn small', onclick: (ev) => run(ev.target, async () => { await post(`/api/admin/hr/employees/${e.id}/account`, { email: acct.value.trim() }); toast('Account linked.'); await reopen(); }) }, 'Link account')));
  ov.append(h('div', { class: 'modalbox' }, h('div', { class: 'row between' }, h('b', {}, e.fullName), h('button', { class: 'btn small', onclick: close }, 'Close')),
    h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Date', 'What', 'Position', 'Department', 'Manager', 'Note', 'By'].map((t) => h('th', {}, t)))),
      h('tbody', {}, history.map((x) => h('tr', {}, h('td', {}, day(x.effectiveOn)), h('td', {}, label(x.kind)), h('td', {}, pn(x.positionId)), h('td', {}, dn(x.departmentId)), h('td', {}, en(x.managerEmployeeId)), h('td', {}, x.note), h('td', {}, x.recordedBy)))))), onboarding, form));
  document.body.append(ov);
}

/* ---------- recruitment ---------- */
const NEXT_STAGES = { applied: ['screening', 'rejected'], screening: ['interview', 'rejected'], interview: ['offer', 'rejected'], offer: ['interview', 'rejected'] };
async function coRecruitment(body, again) {
  const [{ departments }, { positions }, { openings }, { candidates }, pipe] = await Promise.all([get('/api/admin/org/departments'), get('/api/admin/org/positions'), get('/api/admin/recruitment/openings'), get('/api/admin/recruitment/candidates'), get('/api/admin/recruitment/pipeline')]);
  const ot = (id) => (openings.find((o) => o.id === id) || {}).title || '';
  const stages = ['applied', 'screening', 'interview', 'offer', 'hired', 'rejected'];
  body.append(h('div', { class: 'grid' }, ...stages.map((s) => h('div', { class: 'card stat' }, h('b', {}, String(pipe.stages[s] || 0)), h('span', {}, s))), h('div', { class: 'card stat' }, h('b', {}, String(pipe.openOpenings)), h('span', {}, 'open roles'))));
  body.append(small('Candidates move one step at a time. Hiring creates the employee record from an accepted offer. People who give consent on the public careers page appear here by themselves. Erasing removes their personal details but keeps the counts.'));
  /* openings */
  body.append(h('div', { class: 'card stack' }, h('h3', {}, 'Openings'), openings.length ? h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Role', 'Type', 'Status', ''].map((t) => h('th', {}, t)))),
    h('tbody', {}, openings.map((o) => {
      const st = h('select', {}, opts(['draft', 'open', 'closed'], o.status)); st.addEventListener('change', () => run(st, async () => { await patch('/api/admin/recruitment/openings/' + o.id, { status: st.value }); toast(st.value === 'open' ? 'Role is now public on the careers page.' : 'Saved.'); again(); }));
      return h('tr', {}, h('td', {}, o.title), h('td', {}, label(o.employmentType)), h('td', {}, st), h('td', {}, ''));
    })))) : h('p', { class: 'muted' }, 'No openings yet.')));
  const title = h('input', { required: true, maxlength: 120 }); const desc = h('textarea', { maxlength: 4000, placeholder: 'Needed before a role can be opened to the public' }); const type = h('select', {}, opts(EMP_TYPES, 'permanent'));
  const dep = h('select', {}, deptOpts(departments)); const pos = h('select', {}, posOpts(positions, '', 'No position yet'));
  body.append(h('form', { class: 'card form', onsubmit: (ev) => { ev.preventDefault(); run(ev.target.querySelector('button[type=submit]'), async () => {
    await post('/api/admin/recruitment/openings', { title: title.value.trim(), description: desc.value.trim(), employmentType: type.value, departmentId: numOrNull(dep.value), positionId: numOrNull(pos.value) }); toast('Opening saved as a draft.'); again(); }); } },
    h('h3', {}, 'New opening'), departments.length ? null : small('Add a department first (Departments and positions tab).'), field('Title', title), field('Description', desc), field('Type', type), field('Department', dep), field('Position', pos), h('button', { class: 'btn primary', type: 'submit', disabled: !departments.length }, 'Save as draft')));
  /* candidates */
  body.append(h('h2', { style: 'margin-top:20px' }, 'Candidates'));
  if (!candidates.length) body.append(h('p', { class: 'muted' }, 'No candidates yet.'));
  for (const c of candidates) {
    const moves = (NEXT_STAGES[c.stage] || []).map((s) => h('button', { class: 'btn small' + (s === 'rejected' ? ' danger' : ''), onclick: (e) => run(e.target, async () => { await patch('/api/admin/recruitment/candidates/' + c.id, { stage: s }); again(); }) }, s === 'rejected' ? 'Reject' : 'Move to ' + s));
    const notes = h('textarea', { maxlength: 3000, placeholder: 'Notes' }); notes.value = c.notes || '';
    const act = c.erased ? [h('span', { class: 'small-note' }, 'Details erased.')] : [...moves,
      c.stage === 'offer' ? h('button', { class: 'btn small primary', onclick: (e) => run(e.target, async () => {
        const s = window.prompt('Start date (YYYY-MM-DD)?', todayStr()); if (!s) return;
        const op = openings.find((o) => o.id === c.openingId) || {}; const body2 = { startedOn: s }; if (!op.positionId) { const p = window.prompt('This role has no position set. Type the position number from the Departments and positions tab:'); if (!p) return; body2.positionId = Number(p); }
        await post('/api/admin/recruitment/candidates/' + c.id + '/hire', body2); toast('Hired. The employee record was created.'); again(); }) }, 'Hire') : null,
      h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { await patch('/api/admin/recruitment/candidates/' + c.id, { notes: notes.value }); toast('Notes saved.'); }) }, 'Save notes'),
      h('button', { class: 'btn small danger', onclick: (e) => run(e.target, async () => { if (!window.confirm('Erase this person\'s details for good? Their name, email, phone, messages and notes are removed.')) return; await post('/api/admin/recruitment/candidates/' + c.id + '/erase'); toast('Erased.'); again(); }) }, 'Erase details')];
    body.append(h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h3', {}, c.name), tag(c.stage, ['hired', 'offer'], ['rejected'])),
      h('p', { class: 'small-note' }, ot(c.openingId) + ' · ' + (c.email || '') + (c.phone ? ' · ' + c.phone : '') + ' · ' + c.source + ' · applied ' + day(c.appliedAt)),
      c.message ? h('details', {}, h('summary', {}, 'Their message'), h('pre', { class: 'plain' }, c.message)) : null, c.erased ? null : notes, h('div', { class: 'row' }, act)));
  }
  const cn = h('input', { required: true, maxlength: 120 }); const ce = h('input', { required: true, type: 'email' }); const cp = h('input', { maxlength: 40 }); const co = h('select', {}, openings.map((o) => h('option', { value: o.id }, o.title)));
  body.append(h('form', { class: 'card form', onsubmit: (ev) => { ev.preventDefault(); run(ev.target.querySelector('button[type=submit]'), async () => { await post('/api/admin/recruitment/candidates', { name: cn.value.trim(), email: ce.value.trim(), phone: cp.value.trim(), openingId: numOrNull(co.value) }); toast('Candidate added.'); again(); }); } },
    h('h3', {}, 'Add a candidate by hand'), small('Only add someone who has agreed to be considered.'), field('Name', cn), field('Email', ce), field('Phone', cp), field('Role', co), h('button', { class: 'btn primary', type: 'submit', disabled: !openings.length }, 'Add candidate')));
}

/* ---------- staff permissions ---------- */
async function coAccess(body, again) {
  const [{ catalogue, grants }, { team }, { departments }] = await Promise.all([get('/api/admin/permissions'), get('/api/admin/team'), get('/api/admin/org/departments')]);
  const who = (id) => (team.find((t) => t.id === id) || {}).name || id; const dn = (id) => (id == null ? 'whole company' : (departments.find((d) => d.id === id) || {}).name || '');
  body.append(small('Beyond their role, a staff member or administrator can be given a specific permission, for the whole company or for one department. Only you can do this. You cannot grant permissions to yourself, and the owner already has all of them.'));
  body.append(h('div', { class: 'card stack' }, h('h3', {}, 'What each permission allows'), catalogue.map((p) => h('p', { class: 'small-note' }, p.permission + ': ' + p.description))));
  body.append(h('div', { class: 'card stack' }, h('h3', {}, 'Permissions given'), grants.length ? h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Person', 'Permission', 'Scope', 'Given by', ''].map((t) => h('th', {}, t)))),
    h('tbody', {}, grants.map((g) => h('tr', {}, h('td', {}, who(g.userId)), h('td', {}, g.permission), h('td', {}, dn(g.departmentId)), h('td', {}, g.grantedBy),
      h('td', {}, h('button', { class: 'btn small danger', onclick: (e) => run(e.target, async () => { if (!window.confirm('Take this permission away?')) return; await post('/api/admin/permissions/' + g.id + '/revoke'); again(); }) }, 'Revoke'))))))) : h('p', { class: 'muted' }, 'None given yet.')));
  const person = h('select', {}, team.filter((t) => t.active && ['admin', 'staff'].includes(t.role)).map((t) => h('option', { value: t.id }, t.name + ' (' + t.role + ')')));
  const perm = h('select', {}, catalogue.map((p) => h('option', { value: p.permission }, p.permission))); const dep = h('select', {}, deptOpts(departments, '', 'Whole company'));
  body.append(h('form', { class: 'card form', onsubmit: (ev) => { ev.preventDefault(); run(ev.target.querySelector('button[type=submit]'), async () => { await post('/api/admin/permissions', { userId: person.value, permission: perm.value, departmentId: numOrNull(dep.value) }); toast('Permission given.'); again(); }); } },
    h('h3', {}, 'Give a permission'), field('Person', person), field('Permission', perm), field('Applies to', dep), h('button', { class: 'btn primary', type: 'submit', disabled: !person.options.length }, 'Give permission')));
}

/* ---------- client organisations ---------- */
async function coOrgs(body) {
  const { organisations } = await get('/api/admin/organisations');
  body.append(small('Companies that have clients in the portal. Their own administrators invite and remove members; you can see how many people each has.'));
  body.append(organisations.length ? h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Organisation', 'Members', 'Status', 'Created'].map((t) => h('th', {}, t)))),
    h('tbody', {}, organisations.map((o) => h('tr', {}, h('td', {}, o.name), h('td', {}, String(o.members)), h('td', {}, o.status), h('td', {}, day(o.createdAt))))))) : h('p', { class: 'muted' }, 'No client organisations yet.'));
}
