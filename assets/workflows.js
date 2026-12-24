'use strict';
/* Vintage HQ: workflows screen and audit log. Uses the helpers from app.js.
   Rules (enforced by the API): a workflow cannot go live until a test-mode run of its current version succeeded;
   editing a live workflow puts it back in test mode; any step that sends email must come after an approval step. */

const pages = (window.HQ_PAGES = window.HQ_PAGES || {});

const EXAMPLE_STEPS = [
  { id: 'note', type: 'action', action: 'log', message: 'Started' },
  { id: 'ok', type: 'approval', title: 'Approve this?', minRole: 'owner' },
  { id: 'tell', type: 'action', action: 'notify_owner', subject: 'Workflow finished', body: 'It ran to the end.' },
];

/* One step in plain words, so you can read a workflow without reading JSON. */
function describeStep(s) {
  switch (s.type) {
    case 'set': return 'Remember ' + s.var + ' = ' + JSON.stringify(s.value);
    case 'condition': return 'Continue only if ' + s.left + ' ' + s.op + (s.right !== undefined ? ' ' + JSON.stringify(s.right) : '') + (s.else === 'stop' ? ' (otherwise stop)' : ' (otherwise skip ' + s.else + ')');
    case 'wait': return 'Wait ' + (s.seconds >= 86400 ? Math.round(s.seconds / 86400) + ' day(s)' : s.seconds >= 3600 ? Math.round(s.seconds / 3600) + ' hour(s)' : s.seconds + ' second(s)');
    case 'approval': return 'Ask ' + (s.minRole || 'admin') + ' to approve: ' + s.title;
    case 'action': return s.action === 'send_email' ? 'Email ' + s.to + ': ' + s.subject : s.action === 'notify_owner' ? 'Tell you: ' + s.subject : 'Write to the log: ' + s.message;
    case 'check_document': return 'Check the ' + s.kind + ' against the rules and keep the report as ' + s.saveAs;
    default: return s.type;
  }
}

pages.workflows = async function workflows(view) {
  const parts = location.hash.split('/');
  if (parts[2] === 'run' && parts[3]) return runPage(view, Number(parts[3]));
  const [{ workflows: list, paused }, { departments }] = await Promise.all([get('/api/admin/workflows'), get('/api/admin/org/departments').catch(() => ({ departments: [] }))]);
  const kids = [h('h1', {}, 'Workflows')];
  kids.push(h('div', { class: 'card row between' }, h('div', {}, h('h3', {}, 'Pause all workflows'), h('span', { class: 'small-note' }, paused ? 'ALL workflows are paused. Nothing runs.' : 'Workflows run normally.')),
    h('button', { class: 'btn ' + (paused ? '' : 'danger'), onclick: (e) => run(e.target, async () => { await post('/api/admin/workflows/pause', { on: !paused }); refresh(); }) }, paused ? 'Resume' : 'Pause all')));
  kids.push(h('p', { class: 'small-note' }, 'A workflow is a list of steps. Run it as a dry run first (nothing happens, you see what would), then in test mode. Only after a successful test run can you switch it on. Anything that emails a person must come after an approval step. Approvals waiting for you are under AI workforce > Approvals.'));
  for (const w of list) kids.push(workflowCard(w, departments));
  if (!list.length) kids.push(h('p', { class: 'muted' }, 'No workflows yet. Add one below.'));

  const key = h('input', { required: true, placeholder: 'welcome-new-lead' }); const name = h('input', { required: true, placeholder: 'Welcome a new lead' });
  const desc = h('input', { placeholder: 'What it is for' });
  const type = h('select', {}, h('option', { value: 'manual' }, 'I start it myself'), h('option', { value: 'event' }, 'Starts when an event happens'));
  const evt = h('input', { placeholder: 'Event name, like invoice.paid (only for events)' });
  const def = h('textarea', { spellcheck: 'false', class: 'code' }); def.value = JSON.stringify(EXAMPLE_STEPS, null, 2);
  kids.push(h('form', { class: 'card form', onsubmit: (ev) => { ev.preventDefault();
    const steps = readSteps(def); if (!steps) return;
    run(ev.target.querySelector('button[type=submit]'), async () => { await post('/api/admin/workflows', { key: key.value.trim(), name: name.value.trim(), description: desc.value.trim(), triggerType: type.value, triggerEvent: evt.value.trim(), definition: steps }); toast('Workflow added (switched off).'); refresh(); });
  } }, h('h3', {}, 'Add a workflow'), h('div', { class: 'two' }, h('label', {}, 'Key (lowercase, - _)', key), h('label', {}, 'Name', name)), h('label', {}, 'Description', desc),
  h('div', { class: 'two' }, h('label', {}, 'Starts', type), h('label', {}, 'Event', evt)),
  h('label', {}, 'Steps (JSON list). The example above is a safe starting point.', def),
  h('p', { class: 'small-note' }, 'Step types: set, condition, wait, approval, action (log, notify_owner, send_email), check_document. The server checks the steps and tells you what to fix.'),
  h('button', { class: 'btn primary', type: 'submit' }, 'Add workflow')));
  view.replaceChildren(h('div', { class: 'stack' }, kids));
};

function readSteps(box) {
  try { const v = JSON.parse(box.value); if (!Array.isArray(v)) throw new Error('not a list'); return v; }
  catch { toast('The steps must be a valid JSON list, starting with [ and ending with ].', true); return null; }
}

function workflowCard(w, departments) {
  const def = h('textarea', { spellcheck: 'false', class: 'code' }); def.value = JSON.stringify(w.definition, null, 2);
  const name = h('input', { value: w.name, maxlength: '80' });
  const dep = (departments || []).find((d) => d.id === w.departmentId);
  const steps = h('ol', { class: 'steps' }, w.definition.map((s) => h('li', {}, describeStep(s))));
  const save = (e) => { const d = readSteps(def); if (!d) return;
    run(e.target, async () => { await patch('/api/admin/workflows/' + w.key, { name: name.value.trim(), definition: d }); toast('Saved.' + (w.status === 'live' ? ' Because the steps may have changed it went back to test mode.' : '')); refresh(); }); };
  const go = (mode) => (e) => {
    if (mode === 'live' && !confirm('Run "' + w.name + '" live? Real actions will happen.')) return;
    run(e.target, async () => { const r = await post(`/api/admin/workflows/${w.key}/run`, { mode }); location.hash = '#/workflows/run/' + r.run.id; });
  };
  return h('div', { class: 'card stack' },
    h('div', { class: 'row between' }, h('div', {}, h('h3', {}, w.name + ' ', pill(w.status), ' ', h('span', { class: 'small-note' }, 'version ' + w.version)),
      h('span', { class: 'small-note' }, (w.trigger.type === 'event' ? 'Starts on: ' + w.trigger.event : 'You start it') + (dep ? ' - ' + dep.name : '') + ' - ' + w.key)),
      h('span', { class: 'small-note' }, w.testedAt ? 'Live since ' + when(w.testedAt) : '')),
    w.description ? h('div', { class: 'small-note' }, w.description) : null, steps,
    h('details', {}, h('summary', {}, 'Edit steps'), h('div', { class: 'stack', style: 'margin-top:8px' }, h('label', {}, 'Name', name), def,
      h('p', { class: 'small-note' }, 'Changing the steps makes a new version. A live workflow goes back to test mode and must be tested again.'), h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: save }, 'Save changes')))),
    h('div', { class: 'row' },
      h('button', { class: 'btn small', onclick: go('dry_run') }, 'Dry run'),
      w.status !== 'off' && h('button', { class: 'btn small', onclick: go('test') }, 'Run in test mode'),
      w.status === 'live' && h('button', { class: 'btn small primary', onclick: go('live') }, 'Run live'),
      w.status === 'off' && h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { await patch('/api/admin/workflows/' + w.key, { status: 'test' }); refresh(); }) }, 'Put in test mode'),
      w.status === 'test' && h('button', { class: 'btn small primary', onclick: (e) => { if (!confirm('Switch "' + w.name + '" on?')) return; run(e.target, async () => { await patch('/api/admin/workflows/' + w.key, { status: 'live' }); toast(w.name + ' is on.'); refresh(); }); } }, 'Switch on'),
      w.status !== 'off' && h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { await patch('/api/admin/workflows/' + w.key, { status: 'off' }); refresh(); }) }, 'Switch off'),
      h('button', { class: 'btn small', onclick: () => { location.hash = '#/workflows/runs/' + w.key; } }, 'Past runs')));
}

/* ---------- a run, and runs of one workflow ---------- */
async function runPage(view, id) {
  const { run: r, steps, approvals } = await get('/api/admin/workflow-runs/' + id);
  const inProgress = ['running', 'waiting_approval', 'waiting_time'].includes(r.status);
  view.replaceChildren(h('div', { class: 'stack' }, h('p', {}, h('a', { href: '#/workflows' }, '< Workflows')),
    h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, r.workflow_key + ' - run ' + r.id), h('span', { class: 'pill rn-' + r.status }, r.status)),
      h('div', { class: 'small-note' }, 'Mode: ' + r.mode + ' - version ' + r.version + ' - started ' + when(r.started_at) + ' by ' + r.started_by + (r.finished_at ? ' - finished ' + when(r.finished_at) : '')),
      r.mode === 'dry_run' ? h('div', { class: 'small-note' }, 'Dry run: nothing really happened. This shows what would.') : null,
      r.error ? h('div', { class: 'banner bad' }, r.error) : null, r.resume_at ? h('div', { class: 'small-note' }, 'Waiting until ' + when(r.resume_at)) : null,
      inProgress && h('div', { class: 'row' }, h('button', { class: 'btn small danger', onclick: (e) => { if (confirm('Cancel this run?')) run(e.target, async () => { await post(`/api/admin/workflow-runs/${id}/cancel`); refresh(); }); } }, 'Cancel run'),
        h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { await post('/api/admin/workflows/tick'); refresh(); }) }, 'Check for due steps now'))),
    h('div', { class: 'card tablewrap' }, h('h3', {}, 'Steps'), steps.length ? h('table', {}, h('thead', {}, h('tr', {}, ['#', 'Step', 'Type', 'Result', 'Detail'].map((x) => h('th', {}, x)))),
      h('tbody', {}, steps.map((s) => h('tr', {}, h('td', {}, s.step_index + 1), h('td', {}, s.step_id), h('td', {}, s.type), h('td', {}, s.status), h('td', {}, s.detail))))) : h('p', { class: 'muted' }, 'No steps have run.')),
    approvals.length ? h('div', { class: 'card tablewrap' }, h('h3', {}, 'Approvals'), h('table', {}, h('tbody', {}, approvals.map((a) => h('tr', {}, h('td', {}, a.title), h('td', {}, a.status), h('td', {}, a.decided_by ? 'by ' + a.decided_by : 'expires ' + when(a.expires_at))))))) : null));
}
const origWorkflows = pages.workflows;
pages.workflows = async function (view) {
  const parts = location.hash.split('/');
  if (parts[2] === 'runs' && parts[3]) {
    const { runs } = await get(`/api/admin/workflows/${parts[3]}/runs`);
    view.replaceChildren(h('div', { class: 'stack' }, h('p', {}, h('a', { href: '#/workflows' }, '< Workflows')), h('h1', {}, 'Past runs: ' + parts[3]),
      runs.length ? h('div', { class: 'card tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Run', 'Mode', 'Status', 'Started', ''].map((x) => h('th', {}, x)))),
        h('tbody', {}, runs.map((r) => h('tr', {}, h('td', {}, r.id), h('td', {}, r.mode), h('td', {}, r.status), h('td', {}, when(r.started_at)), h('td', {}, h('a', { href: '#/workflows/run/' + r.id }, 'Open'))))))) : h('p', { class: 'muted' }, 'No runs yet.')));
    return;
  }
  return origWorkflows(view);
};

/* ---------- audit log ---------- */
pages.audit = async function audit(view) {
  const prefix = (location.hash.split('/')[2] || '');
  const out = await get('/api/admin/audit?limit=50' + (prefix ? '&action=' + encodeURIComponent(prefix) : ''));
  const sel = h('select', { onchange: (e) => { location.hash = '#/audit/' + e.target.value; } }, [['', 'Everything'], ['integration', 'Integrations'], ['ai', 'AI'], ['workflow', 'Workflows'], ['acquisition', 'Client Acquisition'], ['feature', 'Features'], ['approval', 'Approvals']]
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
