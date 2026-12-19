'use strict';
/* Vintage HQ: manual database backup (owner only). Uses the helpers from app.js.
   The file is built and checked by the API and downloaded straight to this device. Nothing is stored in HQ. */

(window.HQ_PAGES = window.HQ_PAGES || {}).backup = async function backup(view) {
  const st = await get('/api/admin/backup/status');
  const kids = [h('h1', {}, 'Backup')];
  kids.push(h('div', { class: 'banner' + (st.stale ? ' bad' : ''), style: st.stale ? '' : 'border-color:var(--ok);color:var(--ok)' },
    st.lastBackupAt ? 'Last backup: ' + when(st.lastBackupAt) + ' (' + st.ageDays + ' day(s) ago)' + (st.stale ? '. That is too long ago: take a new one.' : '.') : 'No backup has been taken yet. Take one now.'));
  kids.push(h('p', { class: 'small-note' }, 'The hosting plan has no automatic backups yet, so this button is the only safety copy of your clients, invoices, payments, books and people records. Take one at least once a week and before any update goes live. Database size now: ' + (st.databaseBytes / 1048576).toFixed(1) + ' MB.'));
  const pass = h('input', { type: 'password', autocomplete: 'new-password', placeholder: 'Passphrase (recommended, at least 12 characters)' });
  const msg = h('p', { class: 'small-note' });
  const go = h('button', { class: 'btn primary', type: 'submit' }, 'Download backup');
  kids.push(h('form', { class: 'card form', onsubmit: (ev) => { ev.preventDefault(); run(go, async () => {
    const p = pass.value; msg.textContent = 'Preparing and checking the copy...';
    let res;
    try { res = await fetch(API + '/api/admin/backup/download', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify(p ? { passphrase: p } : {}) }); }
    catch { msg.textContent = ''; throw new ApiError(0, { message: 'Cannot reach the server. Check your connection.' }); }
    if (!res.ok) { msg.textContent = ''; let data = null; try { data = await res.json(); } catch { /* not json */ } throw new ApiError(res.status, data || {}); }
    const blob = await res.blob(); const name = 'vintage-backup-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + (p ? '.vbk' : '.db');   // the browser cannot read the server's file name across sites
    const url = URL.createObjectURL(blob); const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    pass.value = ''; msg.textContent = 'Downloaded: ' + name + ' (' + (blob.size / 1048576).toFixed(1) + ' MB). The copy passed its integrity check before it was sent. Move it from your downloads to a safe private place now.';
    toast('Backup downloaded.');
  }); } },
    h('h3', {}, 'Take a backup'), h('label', {}, 'Passphrase', pass),
    h('p', { class: 'small-note' }, 'With a passphrase the file is locked: without it nobody can open it, including you, and it cannot be recovered. Without one the file is plain and holds all client and payment records and password records, so keep it private. We never store the passphrase.'),
    go, msg));
  kids.push(h('p', { class: 'small-note' }, 'To check a backup works, ask Claude to run the restore check on the file. Restoring into the live system is a manual step and has not been rehearsed yet.'));
  view.replaceChildren(h('div', { class: 'stack' }, kids));
};
