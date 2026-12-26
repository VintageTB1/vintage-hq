'use strict';
/* Vintage HQ: rule-based check of a pasted brief or contract. No AI; nothing is stored. Uses the helpers from app.js. */
(window.HQ_PAGES = window.HQ_PAGES || {}).documents = async function documents(view) {
  const kind = h('select', {}, h('option', { value: 'brief' }, 'Client brief'), h('option', { value: 'contract' }, 'Contract'));
  const text = h('textarea', { rows: '14', placeholder: 'Paste the text here' });
  const out = h('div', { class: 'stack' });
  const list = (title, items) => h('div', { class: 'card stack' }, h('h3', {}, title), items.length ? h('ul', {}, items.map((x) => h('li', {}, x))) : h('p', { class: 'small-note' }, 'None detected.'));
  const check = h('button', { class: 'btn primary', onclick: (e) => run(e.target, async () => {
    const r = await post('/api/admin/documents/check', { kind: kind.value, text: text.value });
    out.replaceChildren(
      list('Missing', r.missing),
      list('Warnings', r.warnings.map((w) => w.message + ': ' + w.excerpt)),
      list('Found', r.found.map((f) => f.item + ': ' + f.excerpt)),
      list('Figures and dates', [...r.facts.amounts, ...r.facts.percentages, ...r.facts.dates]),
      h('p', { class: 'small-note' }, r.note));
  }) }, 'Check');
  view.replaceChildren(h('h1', {}, 'Document check'), h('div', { class: 'card stack' }, kind, text, h('div', { class: 'row' }, check)), out);
};
