'use strict';
/* Vintage HQ: Client Acquisition screens. Uses the helpers from app.js (h, get, post, patch, run, toast, pill, when, money).
   Rules shown on screen and enforced by the API: every email is a draft until you approve it; until live sending is switched on
   every "send" goes to you marked [TEST]; unsubscribes are permanent; nobody on the suppression list is ever contacted. */

(window.HQ_PAGES = window.HQ_PAGES || {}).acquisition = async function acquisition(view) {
  const parts = location.hash.split('/');           // #/acquisition/<tab>/<id>
  if (parts[2] === 'prospect' && parts[3]) return prospectPage(view, Number(parts[3]));
  const tab = parts[2] || 'pipeline';
  const tabs = [['pipeline', 'Prospects'], ['drafts', 'Drafts to approve'], ['followups', 'Follow-ups due'], ['profiles', 'Who we want'], ['suppressions', 'Do not contact'], ['settings', 'Sending settings'], ['report', 'Report']];
  const bar = h('div', { class: 'tabs' }, tabs.map(([k, l]) => h('button', { class: k === tab ? 'on' : '', onclick: () => { location.hash = '#/acquisition/' + k; } }, l)));
  const body = h('div', {});
  view.replaceChildren(h('h1', {}, 'Client Acquisition'), bar, body);
  await ({ pipeline: acqPipeline, drafts: acqDrafts, followups: acqFollowups, profiles: acqProfiles, suppressions: acqSuppressions, settings: acqSettings, report: acqReport }[tab] || acqPipeline)(body);
};

const STATUS_LIST = ['new', 'researched', 'queued', 'contacted', 'replied', 'interested', 'booked', 'won', 'lost', 'suppressed'];
const statusPill = (s) => h('span', { class: 'pill st-' + s }, s);
const prospectLink = (p, text) => h('a', { href: '#/acquisition/prospect/' + p }, text);

/* ---------- prospects ---------- */
async function acqPipeline(box) {
  const status = sessionStorageGet('acqStatus');
  const [{ prospects }, { profiles }] = await Promise.all([get('/api/admin/acquisition/prospects' + (status ? '?status=' + status : '')), get('/api/admin/acquisition/profiles')]);
  const filter = h('select', { onchange: (e) => { sessionStorageSet('acqStatus', e.target.value); refresh(); } },
    h('option', { value: '' }, 'All statuses'), STATUS_LIST.map((s) => h('option', { value: s, selected: s === status }, s)));
  const live = profiles.filter((p) => !p.archived);
  const rows = prospects.map((p) => h('tr', {}, h('td', {}, prospectLink(p.id, p.company)), h('td', {}, p.contactName || '', p.contactRole ? h('div', { class: 'small-note' }, p.contactRole) : null),
    h('td', {}, p.country), h('td', {}, statusPill(p.status)), h('td', {}, p.score == null ? '-' : p.score), h('td', {}, when(p.updatedAt))));
  const kids = [
    h('p', { class: 'small-note' }, 'Zimbabwe and anyone on the do-not-contact list are never added. Prospects come from people you trust and lists you have the right to use; HQ does not scrape or buy lists.'),
    h('div', { class: 'row between' }, h('label', { class: 'inline' }, 'Show ', filter), h('span', { class: 'small-note' }, prospects.length + ' shown (best score first)')),
    prospects.length ? h('div', { class: 'card tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Company', 'Contact', 'Country', 'Status', 'Score', 'Updated'].map((x) => h('th', {}, x)))), h('tbody', {}, rows)))
      : h('p', { class: 'muted' }, 'No prospects here yet. Add one below.')];

  const f = h('form', { class: 'card form', onsubmit: (ev) => {
    ev.preventDefault(); const x = ev.target;
    run(x.querySelector('button[type=submit]'), async () => {
      const out = await post('/api/admin/acquisition/prospects', { company: x.company.value.trim(), contactEmail: x.email.value.trim(), contactName: x.cname.value.trim(), contactRole: x.role.value.trim(),
        country: x.country.value.trim(), industry: x.industry.value.trim(), website: x.website.value.trim(), source: x.source.value.trim(), sourceUrl: x.sourceUrl.value.trim() });
      toast('Prospect added.'); location.hash = '#/acquisition/prospect/' + out.prospect.id;
    });
  } },
  h('h3', {}, 'Add a prospect'),
  h('div', { class: 'two' }, h('label', {}, 'Company', h('input', { name: 'company', required: true })), h('label', {}, 'Contact email', h('input', { name: 'email', type: 'email', required: true }))),
  h('div', { class: 'two' }, h('label', {}, 'Contact name', h('input', { name: 'cname' })), h('label', {}, 'Their role (founder, CEO...)', h('input', { name: 'role' }))),
  h('div', { class: 'two' }, h('label', {}, 'Country', h('input', { name: 'country' })), h('label', {}, 'Industry', h('input', { name: 'industry' }))),
  h('label', {}, 'Website', h('input', { name: 'website', placeholder: 'https://' })),
  h('div', { class: 'two' }, h('label', {}, 'Where you found them', h('input', { name: 'source', placeholder: 'company website, LinkedIn page, referral...' })), h('label', {}, 'Link to that source', h('input', { name: 'sourceUrl', placeholder: 'https://' }))),
  h('button', { class: 'btn primary', type: 'submit' }, 'Add prospect'));
  kids.push(f);

  const csv = h('textarea', { placeholder: 'company,contactEmail,contactName,contactRole,country,industry,website,source,sourceUrl\nAcme Realty,jane@acme.example,Jane Doe,Founder,United Arab Emirates,real estate,https://acme.example,company website,https://acme.example/about', spellcheck: 'false' });
  kids.push(h('div', { class: 'card form' }, h('h3', {}, 'Import a list (CSV, up to 200)'),
    h('p', { class: 'small-note' }, 'First line is the column names. Excluded countries, duplicates and do-not-contact addresses are skipped and listed afterwards.'), csv,
    h('button', { class: 'btn', onclick: (e) => {
      let list; try { list = parseCsv(csv.value); } catch (err) { toast(err.message, true); return; }
      if (!list.length) { toast('Paste at least one row under the column names.', true); return; }
      run(e.target, async () => {
        const out = await post('/api/admin/acquisition/prospects/import', { prospects: list });
        toast('Added ' + out.created + '. Skipped ' + out.skipped.length + (out.skipped.length ? ': ' + out.skipped.slice(0, 3).map((s) => (s.email || '?') + ' (' + s.reason + ')').join('; ') : '') + '.');
        csv.value = ''; refresh();
      });
    } }, 'Import')));
  if (live.length) kids.push(h('p', { class: 'small-note' }, 'Open a prospect to score it against one of your profiles, write a research brief, and draft emails.'));
  box.replaceChildren(h('div', { class: 'stack' }, kids));
}

/* Small CSV reader: handles quoted fields and commas inside quotes. */
function parseCsv(text) {
  const rows = []; let row = []; let cur = ''; let q = false;
  const s = text.replace(/\r/g, '').trim();
  if (!s) return [];
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += ch;
  }
  row.push(cur); rows.push(row);
  const head = rows.shift().map((x) => x.trim());
  if (!head.includes('company') || !head.includes('contactEmail')) throw new Error('The first line must include the columns company and contactEmail.');
  if (rows.length > 200) throw new Error('At most 200 rows at a time.');
  return rows.filter((r) => r.some((c) => c.trim())).map((r) => Object.fromEntries(head.map((k, i) => [k, (r[i] || '').trim()])));
}
function sessionStorageGet(k) { try { return sessionStorage.getItem(k) || ''; } catch { return ''; } }
function sessionStorageSet(k, v) { try { sessionStorage.setItem(k, v); } catch { /* private mode */ } }

/* ---------- one prospect ---------- */
async function prospectPage(view, id) {
  const [{ prospect: p, drafts, events }, { profiles }, { workers }, { settings }] = await Promise.all([
    get('/api/admin/acquisition/prospects/' + id), get('/api/admin/acquisition/profiles'), get('/api/admin/ai/workers'), get('/api/admin/acquisition/settings')]);
  const kids = [h('p', {}, h('a', { href: '#/acquisition/pipeline' }, '< All prospects'))];
  kids.push(h('div', { class: 'card stack' },
    h('div', { class: 'row between' }, h('h2', {}, p.company + ' '), statusPill(p.status)),
    h('div', { class: 'small-note' }, [p.contactName, p.contactRole, p.contactEmail].filter(Boolean).join(' - ')),
    h('div', { class: 'small-note' }, [p.country, p.industry].filter(Boolean).join(' - ')),
    p.website ? h('div', { class: 'small-note' }, 'Website: ' + p.website) : null,
    p.source ? h('div', { class: 'small-note' }, 'Found via: ' + p.source + (p.sourceUrl ? ' (' + p.sourceUrl + ')' : '')) : null,
    h('div', {}, 'Score: ', h('b', {}, p.score == null ? 'not scored' : p.score), p.scoreReasons.length ? h('div', { class: 'small-note' }, p.scoreReasons.join(', ')) : null)));

  if (p.status === 'suppressed') { kids.push(h('div', { class: 'banner bad' }, 'This person is on the do-not-contact list. Nothing can be sent or changed.')); }
  else {
    // score
    const profSel = h('select', {}, profiles.filter((x) => !x.archived).map((x) => h('option', { value: x.id }, x.name)));
    if (profiles.some((x) => !x.archived)) kids.push(h('div', { class: 'card row' }, h('label', { class: 'inline' }, 'Score against ', profSel),
      h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { const r = await post(`/api/admin/acquisition/prospects/${id}/score`, { profileId: Number(profSel.value) }); toast('Score ' + r.score); refresh(); }) }, 'Score')));
    else kids.push(h('p', { class: 'small-note' }, 'Create a profile under "Who we want" to score prospects.'));

    // brief
    const brief = h('textarea', { spellcheck: 'true' }); brief.value = p.brief;
    const srcs = h('textarea', { placeholder: 'One web link per line', spellcheck: 'false' }); srcs.value = p.briefSources.join('\n');
    kids.push(h('div', { class: 'card stack' }, h('h3', {}, 'Research brief'),
      h('p', { class: 'small-note' }, 'Only facts you can point to. Every brief needs at least one source link. The AI worker uses this and nothing else, so anything missing here will not be invented.'),
      brief, h('label', {}, 'Sources', srcs),
      h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => {
        await patch('/api/admin/acquisition/prospects/' + id, { brief: brief.value.trim(), briefSources: srcs.value.split('\n').map((x) => x.trim()).filter(Boolean) }); toast('Brief saved.'); refresh();
      }) }, 'Save brief'))));

    // status
    const setStatus = (s) => (e) => run(e.target, async () => { await patch('/api/admin/acquisition/prospects/' + id, { status: s }); refresh(); });
    kids.push(h('div', { class: 'card row' }, h('span', { class: 'small-note' }, 'Move to:'),
      ['researched', 'queued', 'booked', 'won', 'lost'].filter((s) => s !== p.status).map((s) => h('button', { class: 'btn small', onclick: setStatus(s) }, s))));

    // new draft
    const open = drafts.some((d) => d.status === 'draft' || d.status === 'approved');
    const workerSel = h('select', {}, h('option', { value: '' }, 'I will write it myself'), workers.filter((w) => w.status !== 'off').map((w) => h('option', { value: w.key }, 'AI worker: ' + w.name + ' (' + w.status + ')')));
    const subj = h('input', { placeholder: 'Subject', maxlength: '150' }); const text = h('textarea', { placeholder: 'Email text. No signature or unsubscribe line: they are added automatically.' });
    if (!open && !['replied', 'interested', 'booked', 'won', 'lost'].includes(p.status)) kids.push(h('div', { class: 'card stack' }, h('h3', {}, 'New email draft (email ' + (drafts.filter((d) => d.status !== 'rejected').length + 1) + ' of ' + settings.maxSteps + ')'),
      h('label', {}, 'Who writes it', workerSel), subj, text,
      h('div', { class: 'row' }, h('button', { class: 'btn small primary', onclick: (e) => run(e.target, async () => {
        const body = workerSel.value ? { workerKey: workerSel.value } : { subject: subj.value.trim(), body: text.value.trim() };
        await post(`/api/admin/acquisition/prospects/${id}/draft`, body); toast('Draft created. Nothing is sent until you approve it.'); refresh();
      }) }, 'Create draft'), h('span', { class: 'small-note' }, 'AI drafts need a brief with sources first.'))));
  }

  // drafts
  if (drafts.length) kids.push(h('h3', { style: 'margin-top:8px' }, 'Emails'), ...drafts.map((d) => draftCard(d, settings)));

  // reply
  if (p.status !== 'suppressed') {
    const kind = h('select', {}, [['interested', 'They are interested'], ['not_now', 'Not now'], ['wrong_person', 'Wrong person'], ['out_of_office', 'Out of office'], ['unsubscribe', 'They asked to stop (unsubscribe)']].map(([v, l]) => h('option', { value: v }, l)));
    const note = h('input', { placeholder: 'Note (optional)', maxlength: '1000' });
    kids.push(h('div', { class: 'card stack' }, h('h3', {}, 'Log a reply'), h('p', { class: 'small-note' }, 'HQ does not read your inbox yet. When someone replies, record it here. Any unsent follow-up is cancelled, and "unsubscribe" is permanent.'),
      h('div', { class: 'two' }, kind, note), h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: (e) => {
        if (kind.value === 'unsubscribe' && !confirm('Add them to the do-not-contact list permanently?')) return;
        run(e.target, async () => { await post(`/api/admin/acquisition/prospects/${id}/reply`, { kind: kind.value, note: note.value.trim() }); toast('Reply logged.'); refresh(); });
      } }, 'Log reply'))));
  }

  // history
  kids.push(h('div', { class: 'card tablewrap' }, h('h3', {}, 'History'), events.length ? h('table', {}, h('tbody', {}, events.slice().reverse().map((e) => h('tr', {}, h('td', {}, when(e.at)), h('td', {}, e.kind), h('td', {}, e.detail), h('td', { class: 'small-note' }, e.by))))) : h('p', { class: 'muted' }, 'Nothing yet.')));
  view.replaceChildren(h('div', { class: 'stack' }, kids));
}

function draftCard(d, settings) {
  const subj = h('input', { value: d.subject, maxlength: '150' }); const text = h('textarea', {}); text.value = d.body;
  const editable = d.status === 'draft';
  const test = !settings.live;
  const sentNote = d.status === 'sent' ? (d.sent_test ? 'Test copy sent to you ' : 'Sent ') + when(d.sent_at) : '';
  return h('div', { class: 'card stack' },
    h('div', { class: 'row between' }, h('h3', {}, 'Email ' + d.step + ' '), h('span', {}, h('span', { class: 'pill dr-' + d.status }, d.status), ' ', h('span', { class: 'small-note' }, 'by ' + d.created_by))),
    editable ? h('label', {}, 'Subject', subj) : h('div', {}, h('b', {}, d.subject)),
    editable ? text : h('pre', { class: 'plain' }, d.body),
    sentNote ? h('div', { class: 'small-note' }, sentNote) : null,
    h('div', { class: 'small-note' }, 'Your identity and a one-click unsubscribe link are added at the bottom automatically.'),
    h('div', { class: 'row' },
      editable && h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { await patch('/api/admin/acquisition/drafts/' + d.id, { subject: subj.value.trim(), body: text.value.trim() }); toast('Saved.'); refresh(); }) }, 'Save edits'),
      editable && h('button', { class: 'btn small primary', onclick: (e) => run(e.target, async () => {
        // Save what is on screen first so the approved wording is exactly what you read.
        await patch('/api/admin/acquisition/drafts/' + d.id, { subject: subj.value.trim(), body: text.value.trim() });
        await post(`/api/admin/acquisition/drafts/${d.id}/decide`, { approve: true }); toast('Approved. The wording is now locked.'); refresh();
      }) }, 'Approve'),
      editable && h('button', { class: 'btn small danger', onclick: (e) => run(e.target, async () => { await post(`/api/admin/acquisition/drafts/${d.id}/decide`, { approve: false }); refresh(); }) }, 'Reject'),
      d.status === 'approved' && h('button', { class: 'btn small primary', onclick: (e) => {
        if (!test && !confirm('Send this email to the real person now?')) return;
        run(e.target, async () => { const r = await post(`/api/admin/acquisition/drafts/${d.id}/send`); toast(r.live ? 'Sent to the prospect.' : 'Test copy sent to you. Nothing went to the prospect.'); refresh(); });
      } }, test ? 'Send test copy to me' : 'Send to prospect')));
}

/* ---------- drafts waiting ---------- */
async function acqDrafts(box) {
  const { prospects } = await get('/api/admin/acquisition/prospects?limit=100');
  const cands = prospects.filter((p) => !['suppressed', 'lost', 'won'].includes(p.status)).slice(0, 40);
  const details = await Promise.all(cands.map((p) => get('/api/admin/acquisition/prospects/' + p.id).catch(() => null)));
  const waiting = [];
  for (const d of details) if (d) for (const x of d.drafts) if (x.status === 'draft' || x.status === 'approved') waiting.push({ p: d.prospect, d: x });
  box.replaceChildren(h('div', { class: 'stack' }, h('p', { class: 'small-note' }, 'Checks your top 40 active prospects. Open one to read the whole draft, edit, approve and send.'),
    waiting.length ? h('div', { class: 'card tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Company', 'Email', 'Subject', 'State', ''].map((x) => h('th', {}, x)))),
      h('tbody', {}, waiting.map(({ p, d }) => h('tr', {}, h('td', {}, p.company), h('td', {}, 'Email ' + d.step), h('td', {}, d.subject), h('td', {}, h('span', { class: 'pill dr-' + d.status }, d.status)), h('td', {}, prospectLink(p.id, 'Open'))))))) : h('p', { class: 'muted' }, 'No drafts are waiting.')));
}

async function acqFollowups(box) {
  const { due } = await get('/api/admin/acquisition/followups-due');
  box.replaceChildren(h('div', { class: 'stack' }, h('p', { class: 'small-note' }, 'People who were emailed for real and have not replied within your follow-up gap. Nothing goes out by itself: open one and draft the next email.'),
    due.length ? h('div', { class: 'card tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Company', 'Last email', 'Sent', ''].map((x) => h('th', {}, x)))),
      h('tbody', {}, due.map((x) => h('tr', {}, h('td', {}, x.company), h('td', {}, 'Email ' + x.step), h('td', {}, when(x.last_sent)), h('td', {}, prospectLink(x.id, 'Open'))))))) : h('p', { class: 'muted' }, 'No follow-ups are due.')));
}

/* ---------- profiles ---------- */
async function acqProfiles(box) {
  const { profiles } = await get('/api/admin/acquisition/profiles');
  const kids = [h('p', { class: 'small-note' }, 'A profile describes the kind of company you want. Scores are simple and visible: industry +30, country +25, decision-maker role +25, has a website +10, researched with sources +10.')];
  for (const p of profiles.filter((x) => !x.archived)) kids.push(h('div', { class: 'card row between' }, h('div', {}, h('h3', {}, p.name), h('div', { class: 'small-note' }, ['industries', 'countries', 'roles'].map((k) => k + ': ' + ((p.criteria[k] || []).join(', ') || 'any')).join(' | '))),
    h('button', { class: 'btn small', onclick: (e) => { if (confirm('Archive this profile?')) run(e.target, async () => { await post(`/api/admin/acquisition/profiles/${p.id}/archive`); refresh(); }); } }, 'Archive')));
  const lines = (v) => v.split(',').map((x) => x.trim()).filter(Boolean);
  kids.push(h('form', { class: 'card form', onsubmit: (ev) => { ev.preventDefault(); const x = ev.target;
    run(x.querySelector('button[type=submit]'), async () => { await post('/api/admin/acquisition/profiles', { name: x.name.value.trim(), criteria: { industries: lines(x.industries.value), countries: lines(x.countries.value), roles: lines(x.roles.value) } }); toast('Profile added.'); refresh(); }); } },
  h('h3', {}, 'Add a profile'), h('label', {}, 'Name', h('input', { name: 'name', required: true, placeholder: 'Mid-size real estate, UAE' })),
  h('label', {}, 'Industries (comma separated)', h('input', { name: 'industries', placeholder: 'real estate, technology' })),
  h('label', {}, 'Countries (comma separated)', h('input', { name: 'countries', placeholder: 'united arab emirates, switzerland, monaco' })),
  h('label', {}, 'Roles to reach (comma separated)', h('input', { name: 'roles', placeholder: 'founder, ceo, managing director, head of marketing' })),
  h('button', { class: 'btn primary', type: 'submit' }, 'Add profile')));
  box.replaceChildren(h('div', { class: 'stack' }, kids));
}

/* ---------- do not contact ---------- */
async function acqSuppressions(box) {
  const { suppressions } = await get('/api/admin/acquisition/suppressions');
  const f = h('form', { class: 'card form', onsubmit: (ev) => { ev.preventDefault(); const x = ev.target;
    if (!confirm('Add to the do-not-contact list? This cannot be undone here.')) return;
    run(x.querySelector('button[type=submit]'), async () => { await post('/api/admin/acquisition/suppressions', { email: x.email.value.trim(), domain: x.domain.value.trim() }); toast('Added.'); refresh(); }); } },
  h('h3', {}, 'Add to the list'), h('div', { class: 'two' }, h('label', {}, 'Email address', h('input', { name: 'email', type: 'email' })), h('label', {}, 'or a whole domain', h('input', { name: 'domain', placeholder: 'example.com' }))),
  h('button', { class: 'btn primary', type: 'submit' }, 'Add'));
  box.replaceChildren(h('div', { class: 'stack' }, h('p', { class: 'small-note' }, 'Anyone here is never contacted again. Unsubscribe clicks and requests you log are added automatically and are permanent.'), f,
    suppressions.length ? h('div', { class: 'card tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Who', 'Why', 'Added'].map((x) => h('th', {}, x)))),
      h('tbody', {}, suppressions.map((s) => h('tr', {}, h('td', {}, s.email || '@' + s.domain), h('td', {}, s.reason), h('td', {}, when(s.added_at) + ' by ' + s.added_by)))))) : h('p', { class: 'muted' }, 'The list is empty.')));
}

/* ---------- settings: live sending ---------- */
async function acqSettings(box) {
  const { settings: s } = await get('/api/admin/acquisition/settings');
  const kids = [];
  kids.push(h('div', { class: 'banner' + (s.live ? ' bad' : '') }, s.live ? 'LIVE: approved emails go to real people.' : 'TEST MODE: "send" only emails a copy to you, marked [TEST]. Nobody outside the company receives anything.'));
  if (s.paused) kids.push(h('div', { class: 'banner bad' }, 'Acquisition is paused. Nothing can be sent.'));
  if (!s.unsubscribeReady) kids.push(h('div', { class: 'banner bad' }, 'The server has no APP_SECRET, so unsubscribe links cannot work. Sending is blocked.'));
  kids.push(h('div', { class: 'card row between' }, h('div', {}, h('h3', {}, 'Pause everything'), h('span', { class: 'small-note' }, 'Stops all sending immediately. You can resume at any time.')),
    h('button', { class: 'btn ' + (s.paused ? '' : 'danger'), onclick: (e) => run(e.target, async () => { await post('/api/admin/acquisition/settings', { paused: !s.paused }); refresh(); }) }, s.paused ? 'Resume' : 'Pause')));

  const legal = h('input', { value: s.identity ? s.identity.legalName : '', placeholder: 'Registered business name', maxlength: '120' });
  const addr = h('textarea', { placeholder: 'Full postal address' }); addr.value = s.identity ? s.identity.address : '';
  const cap = h('input', { type: 'number', min: '1', max: '100', value: s.dailyCap }); const from = h('input', { type: 'number', min: '0', max: '23', value: s.sendFromHour }); const to = h('input', { type: 'number', min: '1', max: '24', value: s.sendToHour });
  const gap = h('input', { type: 'number', min: '1', max: '30', value: s.followupDays }); const steps = h('input', { type: 'number', min: '1', max: '5', value: s.maxSteps });
  const excl = h('input', { value: s.excludedCountries.join(', ') });
  kids.push(h('div', { class: 'card stack' }, h('h3', {}, 'Sender identity'), h('p', { class: 'small-note' }, 'Added to the bottom of every email. Real sending cannot be switched on without it. Use your real registered details; have a lawyer confirm what each target country requires.'),
    h('label', {}, 'Legal name', legal), h('label', {}, 'Postal address', addr),
    h('h3', { style: 'margin-top:6px' }, 'Limits (apply to live sending)'),
    h('div', { class: 'two' }, h('label', {}, 'Emails per day (max)', cap), h('label', {}, 'Days between emails to one person', gap)),
    h('div', { class: 'two' }, h('label', {}, 'Send from hour (UTC)', from), h('label', {}, 'Send until hour (UTC)', to)),
    h('label', {}, 'Emails per person in a sequence (max 5)', steps),
    h('label', {}, 'Countries never contacted (comma separated)', excl),
    h('div', { class: 'row' }, h('button', { class: 'btn primary small', onclick: (e) => {
      const body = { dailyCap: Number(cap.value), sendFromHour: Number(from.value), sendToHour: Number(to.value), followupDays: Number(gap.value), maxSteps: Number(steps.value), excludedCountries: excl.value.split(',').map((x) => x.trim()).filter(Boolean) };
      if (legal.value.trim() || addr.value.trim()) body.identity = { legalName: legal.value.trim(), address: addr.value.trim() };
      run(e.target, async () => { await post('/api/admin/acquisition/settings', body); toast('Saved.'); refresh(); });
    } }, 'Save settings'))));

  const ack = h('input', { placeholder: 'Type REAL_EMAILS to confirm', autocomplete: 'off' });
  kids.push(h('div', { class: 'card stack' }, h('h3', {}, s.live ? 'Go back to test mode' : 'Switch on real sending'),
    s.live ? h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { await post('/api/admin/acquisition/settings', { live: false }); toast('Back in test mode.'); refresh(); }) }, 'Back to test mode')
      : [h('p', { class: 'small-note' }, 'Do this only after: the sender identity is saved, a lawyer has confirmed the rules for each country you will email, and you have sent yourself test copies and checked the unsubscribe link works.'), ack,
        h('button', { class: 'btn small danger', onclick: (e) => { if (ack.value !== 'REAL_EMAILS') { toast('Type REAL_EMAILS exactly to confirm.', true); return; }
          if (!confirm('Approved emails will go to real people. Continue?')) return;
          run(e.target, async () => { await post('/api/admin/acquisition/settings', { live: true, acknowledge: 'REAL_EMAILS' }); toast('Real sending is ON.'); refresh(); }); } }, 'Switch on real sending')]));
  box.replaceChildren(h('div', { class: 'stack' }, kids));
}

/* ---------- report ---------- */
async function acqReport(box) {
  const r = await get('/api/admin/acquisition/report');
  const stat = (label, v) => h('div', { class: 'card stat' }, h('b', {}, v ?? '-'), h('span', {}, label));
  box.replaceChildren(h('div', { class: 'stack' }, h('div', { class: 'grid' }, stat('Emails sent (real)', r.emailsSent), stat('Replies', r.replied), stat('Reply rate', r.replyRate == null ? '-' : r.replyRate + '%'), stat('Won', r.won),
    stat('AI cost this month', money(r.aiCostThisMonthCents)), stat('AI cost per win', r.costPerWonCents == null ? '-' : money(r.costPerWonCents)), stat('Do not contact', r.suppressed)),
    h('div', { class: 'card tablewrap' }, h('h3', {}, 'Prospects by status'), h('table', {}, h('tbody', {}, STATUS_LIST.map((s) => h('tr', {}, h('td', {}, statusPill(s)), h('td', {}, r.prospects[s] || 0))))))));
}
