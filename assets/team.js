'use strict';
/* Vintage HQ: AI team (the nine coded employees). Uses the helpers from app.js. Owner account only (the API enforces it).
   Everything shown comes from the API; nothing here is invented. Text is inserted as text, never as HTML.
   Rules shown to the person: employees only read records and write reports or drafts; approving records your decision and sends nothing. */

(window.HQ_PAGES = window.HQ_PAGES || {}).team = async function team(view) {
  const W = '/api/admin/workforce';
  const tab = team.tab || 'team'; const rerender = () => team(view);
  const tabs = [['team', 'Team'], ['reports', 'Reports and drafts'], ['tasks', 'Tasks'], ['memory', 'Memory'], ['activity', 'Activity']];
  const bar = h('div', { class: 'tabs' }, tabs.map(([k, label]) => h('button', { class: k === tab ? 'on' : '', onclick: () => { team.tab = k; rerender(); } }, label)));
  const body = h('div', { class: 'stack' });
  view.replaceChildren(h('h1', {}, 'AI team'), bar, body);
  await ({ team: teamTab, reports: reportsTab, tasks: tasksTab, memory: memoryTab, activity: activityTab }[tab])(body, W, rerender);
};

const STATUS_NOTE = {
  created: 'Not set up yet.', configured: 'Set up. Not tested.', testing: 'Being tested.', active: 'On duty.', paused: 'Paused.', suspended: 'Suspended.', retired: 'Retired.', archived: 'Archived.',
};
const ask = (msg) => { const v = window.prompt(msg); return v && v.trim() ? v.trim() : null; };
const lastRuns = {};   // code -> text of the last run result shown on this screen

async function teamTab(body, W, rerender) {
  const data = await get(W);
  const stop = h('div', { class: 'card row between' + (data.emergencyStop ? ' kill' : '') },
    h('div', {}, h('h3', {}, 'Emergency stop'), h('span', { class: 'small-note' }, data.emergencyStop ? 'ON: no employee can start or continue work.' : 'Off. Employees can work when they are on duty.' + (data.killSwitch ? ' The AI kill switch is also on, which stops them too.' : ''))),
    h('button', { class: 'btn ' + (data.emergencyStop ? '' : 'danger'), onclick: (e) => run(e.target, async () => { await post(W + '/emergency-stop', { on: !data.emergencyStop }); rerender(); }) }, data.emergencyStop ? 'Switch off' : 'Stop everyone'));
  body.append(stop);
  try { body.append(await scheduleCard(W, rerender)); } catch (e) { if (!(e instanceof ApiError) || e.status === 401) throw e; /* an older API without the schedule: show the rest */ }
  body.append(h('p', { class: 'small-note' }, 'These nine employees are coded routines. They read your own records and write reports or drafts for you. They never send, pay, publish, change or approve anything, and they do not use an AI service. If you give one a task it has no routine for, it hands it back to you.'));
  if (!data.employees.length) {
    body.append(h('div', { class: 'card stack' }, h('p', {}, 'The nine employees have not been created yet. Creating them switches nothing on.'), h('button', { class: 'btn primary', onclick: (e) => run(e.target, async () => { await post(W + '/seed'); rerender(); }) }, 'Create the nine employees')));
    return;
  }
  for (const e of data.employees) body.append(employeeCard(e, W, rerender));
}

const hh = (n) => String(n).padStart(2, '0') + ':00';
/* The hourly schedule: when the on-duty employees run by themselves, the "check now" button, and the on/off and hours controls. */
async function scheduleCard(W, rerender) {
  const sc = await get(W + '/schedule');
  const last = sc.lastResult;
  const lastText = !last ? 'No scheduled pass has run yet.' : when(last.at) + ': ' + (last.ran ? last.results.filter((r) => r.status === 'succeeded').length + ' of ' + last.results.length + ' employees finished' + (last.results.some((r) => r.status === 'failed') ? ', ' + last.results.filter((r) => r.status === 'failed').length + ' failed (see Activity)' : '') + '.' : last.reason);
  const hours = (val) => h('select', {}, Array.from({ length: 24 }, (_, n) => h('option', { value: n, selected: n === val }, hh(n))));
  const from = hours(sc.startHour); const to = hours(sc.endHour);
  const kids = [h('div', { class: 'row between' }, h('div', {}, h('h3', {}, 'Schedule'), h('span', { class: 'small-note' }, sc.enabled ? 'Every hour from ' + hh(sc.startHour) + ' to ' + hh(sc.endHour) + ', ' + sc.timezoneLabel + '.' : 'Switched off. Nobody runs on their own.')), pill(sc.enabled ? 'live' : 'off'))];
  kids.push(h('p', { class: 'small-note' }, (sc.employees.length ? sc.employees.length + ' employee' + (sc.employees.length === 1 ? '' : 's') + ' on duty will run: ' + sc.employees.join(', ') + '.' : 'Nobody is on duty yet, so nothing will run.') + (sc.enabled && sc.nextRunAt ? ' Next run: ' + when(sc.nextRunAt) + '.' : '')));
  kids.push(h('p', { class: 'small-note' }, 'Last pass: ' + lastText));
  if (sc.emergencyStop || sc.killSwitch) kids.push(h('p', { class: 'small-note' }, 'Held back right now by the ' + (sc.emergencyStop ? 'emergency stop' : 'AI kill switch') + '.'));
  kids.push(h('div', { class: 'row' },
    h('button', { class: 'btn small primary', onclick: (ev) => run(ev.target, async () => {
      const r = await post(W + '/run-all'); const ok = r.results.filter((x) => x.status === 'succeeded').length;
      toast(r.results.length ? ok + ' of ' + r.results.length + ' employees finished. Reports are under Reports and drafts.' : 'Nobody is on duty, so nobody ran.', ok < r.results.length); rerender(); }) }, 'Check everyone now'),
    h('button', { class: 'btn small ' + (sc.enabled ? 'danger' : ''), onclick: (ev) => run(ev.target, async () => { await patch(W + '/schedule', { enabled: !sc.enabled }); toast(sc.enabled ? 'Schedule switched off.' : 'Schedule switched on.'); rerender(); }) }, sc.enabled ? 'Switch schedule off' : 'Switch schedule on')));
  kids.push(h('div', { class: 'row' }, h('label', { class: 'inline' }, 'From', from), h('label', { class: 'inline' }, 'To (last run)', to),
    h('button', { class: 'btn small', onclick: (ev) => run(ev.target, async () => { await patch(W + '/schedule', { startHour: Number(from.value), endHour: Number(to.value) }); toast('Hours saved.'); rerender(); }) }, 'Save hours')));
  kids.push(h('p', { class: 'small-note' }, '"Check everyone now" runs everyone on duty once, right away, at any hour, even if the schedule is off. Scheduled runs add one report per employee per day, so your queue does not fill up.'));
  return h('div', { class: 'card stack' }, kids);
}

function employeeCard(e, W, rerender) {
  const step = (to, label, extra) => h('button', { class: 'btn small' + (to === 'active' ? ' primary' : ''), onclick: (ev) => run(ev.target, async () => {
    const reason = ['paused', 'suspended', 'retired'].includes(to) ? ask('Why? (required)') : undefined; if (['paused', 'suspended', 'retired'].includes(to) && !reason) return;
    await post(`${W}/employees/${e.code}/status`, { to, ...(reason ? { reason } : {}), ...(extra || {}) }); toast(e.position + ': ' + to + '.'); rerender(); }) }, label);
  const actions = [];
  if (e.engine === 'model') actions.push(h('span', { class: 'small-note' }, 'This employee is set to use an AI model. It needs a provider, a budget and a key, which are set in the AI workforce page.'));
  else {
    if (e.status === 'created') actions.push(step('configured', 'Set up'));
    if (e.status === 'configured') actions.push(step('testing', 'Start testing'));
    if (e.status === 'testing') {
      actions.push(h('button', { class: 'btn small', onclick: (ev) => run(ev.target, async () => { const r = await post(`${W}/employees/${e.code}/test-run`); toast(r.passed ? 'Readiness test passed.' : 'Readiness test failed. See Activity.', !r.passed); rerender(); }) }, 'Run readiness test'));
      if (e.testedAt) actions.push(step('active', 'Switch on'));
    }
    if (e.status === 'active') {
      actions.push(h('button', { class: 'btn small primary', onclick: (ev) => run(ev.target, async () => { const r = await post(`${W}/employees/${e.code}/run`); lastRuns[e.code] = r.run.result || ('Run ' + r.run.status); toast(r.run.status === 'succeeded' ? 'Done. A report is waiting under Reports and drafts.' : 'The run did not finish: ' + (r.run.stopReason || r.run.status), r.run.status !== 'succeeded'); rerender(); }) }, 'Run now'));
      actions.push(step('paused', 'Pause'));
    }
    if (e.status === 'paused') actions.push(step('testing', 'Re-test'), step('retired', 'Retire'));
  }
  const kids = [h('div', { class: 'row between' }, h('div', {}, h('h3', {}, e.position), h('span', { class: 'small-note' }, e.code + ' · ' + e.department + (e.managerCode ? ' · reports to ' + e.managerCode : ''))),
    h('div', { class: 'row' }, pill(e.status === 'active' ? 'live' : e.status === 'testing' ? 'test' : 'off'), h('span', { class: 'small-note' }, e.status)))];
  kids.push(h('p', { class: 'small-note' }, e.purpose));
  kids.push(h('p', { class: 'small-note' }, STATUS_NOTE[e.status] + (e.testedAt ? ' Last passed test: ' + when(e.testedAt) + '.' : '') + (e.status === 'active' && !e.mayRunNow ? ' Cannot run now: ' + e.blockedReason : '')));
  if (actions.length) kids.push(h('div', { class: 'row' }, actions));
  if (lastRuns[e.code]) kids.push(h('details', {}, h('summary', {}, 'Result of the last run you started here'), h('pre', { class: 'plain' }, lastRuns[e.code])));
  return h('div', { class: 'card stack' }, kids);
}

async function reportsTab(body, W, rerender) {
  const st = reportsTab.st || 'pending';
  body.append(h('div', { class: 'tabs' }, ['pending', 'approved', 'rejected'].map((s) => h('button', { class: s === st ? 'on' : '', onclick: () => { reportsTab.st = s; rerender(); } }, s))));
  body.append(h('p', { class: 'small-note' }, 'Approving records your decision only. Nothing is ever sent from here. Email drafts are text for you to check and use yourself; every fact in them must be verified first.'));
  const { proposals } = await get(W + '/proposals?status=' + st);
  if (!proposals.length) body.append(h('p', { class: 'muted' }, st === 'pending' ? 'Nothing is waiting for you.' : 'Nothing here.'));
  for (const p of proposals) {
    const note = h('input', { placeholder: 'Note (optional)' });
    const decide = (decision) => (ev) => run(ev.target, async () => { await post(`${W}/proposals/${p.id}/decide`, { decision, note: note.value }); toast('Recorded. Nothing was sent.'); rerender(); });
    body.append(h('div', { class: 'card stack' },
      h('div', { class: 'row between' }, h('h3', {}, p.title), h('span', { class: 'small-note' }, p.kind.replace('_', ' ') + ' · ' + p.employee + ' · ' + when(p.createdAt))),
      h('details', { open: true }, h('summary', {}, 'Read'), h('pre', { class: 'plain' }, p.body)),
      p.status === 'pending' ? h('div', { class: 'row' }, note, h('button', { class: 'btn small primary', onclick: decide('approved') }, 'Approve'), h('button', { class: 'btn small danger', onclick: decide('rejected') }, 'Reject'))
        : h('p', { class: 'small-note' }, p.status + ' by ' + p.decidedBy + ' · ' + when(p.decidedAt) + (p.note ? ' · ' + p.note : ''))));
  }
}

async function tasksTab(body, W, rerender) {
  const { employees } = await get(W);
  const st = tasksTab.st || '';
  const sel = h('select', {}, h('option', { value: '' }, 'all'), ['assigned', 'in_progress', 'waiting_approval', 'escalated', 'blocked', 'completed', 'failed', 'cancelled'].map((s) => h('option', { value: s, selected: s === st }, s)));
  sel.addEventListener('change', () => { tasksTab.st = sel.value; rerender(); });
  body.append(h('label', { class: 'inline' }, 'Show', sel));
  const { tasks } = await get(W + '/tasks' + (st ? '?status=' + st : ''));
  const move = (t, to, label, cls) => h('button', { class: 'btn small ' + (cls || ''), onclick: (ev) => run(ev.target, async () => { await post(`${W}/tasks/${t.id}/status`, { to, note: ask('Note (optional, press OK to continue)') || '' }); rerender(); }) }, label);
  for (const t of tasks) {
    const open = !['completed', 'failed', 'cancelled'].includes(t.status);
    body.append(h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h3', {}, '#' + t.id + ' ' + t.title), h('span', { class: 'small-note' }, t.status.replace('_', ' '))),
      h('p', { class: 'small-note' }, 'For ' + t.assignee + ' · from ' + t.createdBy + ' · ' + when(t.createdAt) + (t.needsApproval ? ' · needs your approval' : '')),
      t.detail ? h('pre', { class: 'plain' }, t.detail) : null, t.result ? h('p', { class: 'small-note' }, 'Result: ' + t.result) : null,
      open ? h('div', { class: 'row' }, t.status === 'waiting_approval' ? [move(t, 'completed', 'Approve', 'primary'), move(t, 'cancelled', 'Reject', 'danger')] : [t.status === 'escalated' ? move(t, 'completed', 'Mark done', 'primary') : null, move(t, 'cancelled', 'Cancel', 'danger')]) : null));
  }
  if (!tasks.length) body.append(h('p', { class: 'muted' }, 'No tasks.'));
  body.append(h('p', { class: 'small-note' }, 'Tasks that a coded employee has no routine for come back here as "escalated". Only "Daily review" tasks can be done by the routines.'));
  const who = h('select', {}, employees.filter((e) => !['retired', 'archived', 'suspended'].includes(e.status)).map((e) => h('option', { value: e.code }, e.position + ' (' + e.code + ')')));
  const title = h('input', { required: true, maxlength: 120, placeholder: 'Daily review' }); const detail = h('textarea', { placeholder: 'Details (optional)' });
  const appr = h('input', { type: 'checkbox' });
  body.append(h('form', { class: 'card form', onsubmit: (ev) => { ev.preventDefault(); run(ev.target.querySelector('button[type=submit]'), async () => { await post(W + '/tasks', { assignee: who.value, title: title.value.trim(), detail: detail.value.trim(), needsApproval: appr.checked }); toast('Task given.'); rerender(); }); } },
    h('h3', {}, 'Give a task'), h('label', {}, 'To', who), h('label', {}, 'Title', title), h('label', {}, 'Details', detail), h('label', { class: 'check' }, appr, 'It needs my approval before it counts as done'), h('button', { class: 'btn primary', type: 'submit' }, 'Give task')));
}

async function memoryTab(body, W, rerender) {
  const { employees } = await get(W);
  const code = memoryTab.code || (employees[0] && employees[0].code);
  const pick = h('select', {}, employees.map((e) => h('option', { value: e.code, selected: e.code === code }, e.position)));
  pick.addEventListener('change', () => { memoryTab.code = pick.value; rerender(); });
  body.append(h('p', { class: 'small-note' }, 'Each employee has its own private memory. It refuses email addresses, phone numbers, web links and client record numbers, so it holds counts and lessons, not people. Things an employee wrote itself are "assumed" until you verify them.'));
  body.append(h('label', { class: 'inline' }, 'Employee', pick));
  if (code) {
    const { memory } = await get(`${W}/employees/${code}/memory`);
    for (const m of memory) body.append(h('div', { class: 'card row between' }, h('div', {}, h('p', {}, m.text), h('span', { class: 'small-note' }, m.category + ' · ' + m.source + ' · ' + when(m.createdAt))),
      h('div', { class: 'row' }, h('span', { class: 'pill ' + (m.verified ? 'live' : 'off') }, m.verified ? 'verified' : 'assumed'),
        m.verified ? null : h('button', { class: 'btn small', onclick: (ev) => run(ev.target, async () => { await post(`${W}/employees/${code}/memory/${m.id}/verify`); rerender(); }) }, 'Verify'),
        h('button', { class: 'btn small danger', onclick: (ev) => run(ev.target, async () => { if (!window.confirm('Forget this? The text is overwritten.')) return; await post(`${W}/employees/${code}/memory/${m.id}/forget`); rerender(); }) }, 'Forget'))));
    if (!memory.length) body.append(h('p', { class: 'muted' }, 'Nothing remembered yet.'));
    const cat = h('select', {}, ['semantic', 'procedural', 'episodic', 'working'].map((c) => h('option', { value: c }, c))); const text = h('textarea', { required: true, maxlength: 500 });
    body.append(h('form', { class: 'card form', onsubmit: (ev) => { ev.preventDefault(); run(ev.target.querySelector('button[type=submit]'), async () => { await post(`${W}/employees/${code}/memory`, { category: cat.value, text: text.value.trim() }); toast('Remembered (verified, because you said it).'); rerender(); }); } },
      h('h3', {}, 'Tell this employee something to remember'), h('label', {}, 'Kind', cat), h('label', {}, 'What (max 500 characters)', text), h('button', { class: 'btn primary', type: 'submit' }, 'Remember')));
  }
  const { knowledge } = await get(W + '/knowledge');
  body.append(h('h2', { style: 'margin-top:20px' }, 'Shared company knowledge'), h('p', { class: 'small-note' }, 'Only you can write here. Every employee can read it.'));
  for (const k of knowledge) body.append(h('div', { class: 'card row between' }, h('div', {}, h('h3', {}, k.topic), h('pre', { class: 'plain' }, k.text)), h('button', { class: 'btn small', onclick: (ev) => run(ev.target, async () => { await post(`${W}/knowledge/${k.id}/retire`); rerender(); }) }, 'Retire')));
  const topic = h('input', { required: true, maxlength: 80, placeholder: 'Topic' }); const kt = h('textarea', { required: true, maxlength: 2000 });
  body.append(h('form', { class: 'card form', onsubmit: (ev) => { ev.preventDefault(); run(ev.target.querySelector('button[type=submit]'), async () => { await post(W + '/knowledge', { topic: topic.value.trim(), text: kt.value.trim() }); rerender(); }); } },
    h('h3', {}, 'Add knowledge'), h('label', {}, 'Topic', topic), h('label', {}, 'Text', kt), h('button', { class: 'btn primary', type: 'submit' }, 'Add')));
}

async function activityTab(body, W) {
  const { runs } = await get(W + '/runs?limit=40');
  body.append(h('p', { class: 'small-note' }, 'Every run, including blocked ones, is recorded and cannot be edited or deleted.'));
  if (!runs.length) body.append(h('p', { class: 'muted' }, 'No runs yet.'));
  for (const r of runs) body.append(h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h3', {}, r.employee + ' · ' + r.mode), h('span', { class: 'pill rn-' + r.status }, r.status)),
    h('p', { class: 'small-note' }, when(r.startedAt) + ' · started by ' + r.startedBy + (r.stopReason ? ' · ' + r.stopReason : '')),
    r.result ? h('details', {}, h('summary', {}, 'Result'), h('pre', { class: 'plain' }, r.result)) : null));
}
