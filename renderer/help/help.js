'use strict';
/* global HELP, U, api */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const H = HELP;
let cur = 'accueil';
const hist = []; let hi = -1;
let lastTerms = [];

// ---------------------------------------------------------------- sommaire
function treeHTML(parent) {
  const kids = H.pages.filter((p) => p.parent === parent);
  if (!kids.length) return '';
  return `<ul class="${parent ? '' : 'tree'}">${kids.map((p) => {
    const sub = H.pages.some((c) => c.parent === p.id);
    return `<li class="${sub ? 'closed' : ''}" data-li="${p.id}"><div class="ti" data-page="${p.id}"><span class="tw">${sub ? '▸' : ''}</span>${sub ? '📘' : '📄'} ${U.esc(p.title)}</div>${treeHTML(p.id)}</li>`;
  }).join('')}</ul>`;
}
$('#pane-toc').innerHTML = treeHTML(null);
$('#pane-toc').addEventListener('click', (e) => {
  const ti = e.target.closest('.ti'); if (!ti) return;
  const li = ti.parentElement;
  if (e.target.classList.contains('tw') && li.querySelector('ul')) { toggleLi(li); return; }
  if (li.querySelector('ul') && li.classList.contains('closed')) toggleLi(li, true);
  go(ti.dataset.page);
});
function toggleLi(li, open) {
  const o = open ?? li.classList.contains('closed');
  li.classList.toggle('closed', !o);
  const tw = li.querySelector(':scope > .ti .tw'); if (tw && li.querySelector('ul')) tw.textContent = o ? '▾' : '▸';
  const ic = li.querySelector(':scope > .ti'); if (ic && li.querySelector('ul')) ic.innerHTML = ic.innerHTML.replace(o ? '📘' : '📖', o ? '📖' : '📘');
}
function syncTree() {
  $$('#pane-toc .ti.cur').forEach((x) => x.classList.remove('cur'));
  const ti = $(`#pane-toc .ti[data-page="${cur}"]`); if (!ti) return;
  ti.classList.add('cur');
  if (ti.parentElement.querySelector('ul')) toggleLi(ti.parentElement, true);
  let li = ti.parentElement.parentElement.closest('li');
  while (li) { toggleLi(li, true); li = li.parentElement.closest('li'); }
  ti.scrollIntoView({ block: 'nearest' });
}

// ---------------------------------------------------------------- index
const IDX = {};
for (const p of H.pages) for (const k of [p.title.replace(/^[^\p{L}]+/u, ''), ...(p.keywords || [])]) {
  const key = k.charAt(0).toUpperCase() + k.slice(1);
  (IDX[key] = IDX[key] || new Set()).add(p.id);
}
const IDX_KEYS = Object.keys(IDX).sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }));
function drawIndex() {
  const q = U.norm($('#idx-q').value);
  const keys = q ? IDX_KEYS.filter((k) => U.norm(k).includes(q)).sort((a, b) => U.norm(a).startsWith(q) === U.norm(b).startsWith(q) ? 0 : U.norm(a).startsWith(q) ? -1 : 1) : IDX_KEYS;
  $('#idx-list').innerHTML = keys.map((k) => {
    const ids = [...IDX[k]];
    if (ids.length === 1) return `<div class="idx-k" data-page="${ids[0]}">${U.esc(k)}</div>`;
    return `<div class="idx-k" data-multi>${U.esc(k)} <small>(${ids.length})</small></div><div class="idx-sub" hidden>${ids.map((id) => `<div class="idx-k" data-page="${id}">${U.esc(H.byId[id].title)}</div>`).join('')}</div>`;
  }).join('') || '<div class="s-info">Aucun mot-clé.</div>';
}
$('#idx-q').addEventListener('input', drawIndex);
$('#idx-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { const f = $('#idx-list .idx-k'); if (f) f.click(); } });
$('#idx-list').addEventListener('click', (e) => {
  const k = e.target.closest('.idx-k'); if (!k) return;
  $$('#idx-list .idx-k.sel').forEach((x) => x.classList.remove('sel')); k.classList.add('sel');
  if (k.dataset.multi !== undefined) { const sub = k.nextElementSibling; sub.hidden = !sub.hidden; return; }
  go(k.dataset.page);
});
drawIndex();

// ---------------------------------------------------------------- recherche plein texte
const TEXT = Object.fromEntries(H.pages.map((p) => {
  const div = document.createElement('div'); div.innerHTML = H.render(p.html, 'app').replace(/</g, ' <');
  return [p.id, { raw: p.title + ' — ' + div.textContent.replace(/\s+/g, ' '), norm: U.norm(p.title + ' ' + (p.keywords || []).join(' ') + ' ' + div.textContent) }];
}));
function search() {
  const q = $('#s-q').value.trim();
  const terms = U.norm(q).split(' ').filter((w) => w.length > 1);
  lastTerms = terms;
  if (!terms.length) { $('#s-info').textContent = ''; $('#s-list').innerHTML = ''; return; }
  const res = [];
  for (const p of H.pages) {
    const t = TEXT[p.id].norm;
    if (!terms.every((w) => t.includes(w))) continue;
    let score = 0;
    for (const w of terms) {
      score += t.split(w).length - 1;
      if (U.norm(p.title).includes(w)) score += 20;
      if ((p.keywords || []).some((k) => U.norm(k).includes(w))) score += 8;
    }
    // extrait autour du premier terme
    const raw = TEXT[p.id].raw; const nr = U.norm(raw);
    const i = Math.max(0, nr.indexOf(terms[0]) - 40);
    let ex = U.esc(raw.slice(i, i + 140));
    for (const w of terms) ex = ex.replace(new RegExp(w.split('').map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\\u0300-\\u036f]?').join(''), 'gi'), (m) => `<mark>${m}</mark>`);
    res.push({ p, score, ex: (i ? '… ' : '') + ex + ' …' });
  }
  res.sort((a, b) => b.score - a.score);
  $('#s-info').textContent = res.length ? `${res.length} rubrique(s) trouvée(s)` : 'Aucune rubrique ne contient ces mots.';
  $('#s-list').innerHTML = res.map((r) => `<div class="s-r" data-page="${r.p.id}"><b>${U.esc(r.p.title)}</b><small>${r.ex}</small></div>`).join('');
}
$('#s-go').onclick = search;
$('#s-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') search(); });
$('#s-list').addEventListener('click', (e) => { const r = e.target.closest('.s-r'); if (r) go(r.dataset.page, { highlight: true }); });

// ---------------------------------------------------------------- affichage d'une page
function crumb(id) {
  const parts = []; let p = H.byId[id];
  while (p && p.parent) { p = H.byId[p.parent]; if (p) parts.unshift(`<a data-page="${p.id}">${U.esc(p.title)}</a>`); }
  return ['<a data-page="accueil">Aide</a>', ...parts].join(' › ');
}
function highlight(el, terms) {
  if (!terms.length) return;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
  let first = null;
  for (const n of nodes) {
    const norm = U.norm(n.textContent).replace(/ /g, ' ');
    // correspondance tolérante aux accents : on compare sur une version sans accents caractère par caractère
    const plain = n.textContent.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    if (plain.length !== n.textContent.length) continue;
    const ranges = [];
    for (const w of terms) { let i = plain.indexOf(w); while (i >= 0) { ranges.push([i, i + w.length]); i = plain.indexOf(w, i + w.length); } }
    if (!ranges.length) continue; void norm;
    ranges.sort((a, b) => a[0] - b[0]);
    const frag = document.createDocumentFragment(); let pos = 0;
    for (const [a, b] of ranges) { if (a < pos) continue; frag.append(n.textContent.slice(pos, a)); const m = document.createElement('mark'); m.textContent = n.textContent.slice(a, b); frag.append(m); first = first || m; pos = b; }
    frag.append(n.textContent.slice(pos)); n.replaceWith(frag);
  }
  if (first) setTimeout(() => first.scrollIntoView({ block: 'center' }), 30);
}
function show(id, opts = {}) {
  const p = H.byId[id] || H.byId.accueil; cur = p.id;
  const i = H.order.indexOf(cur);
  const prev = H.byId[H.order[i - 1]], next = H.byId[H.order[i + 1]];
  const c = $('#h-content');
  c.innerHTML = `<div class="crumb">${crumb(cur)}</div><article class="doc"><h1>${U.esc(p.title)}</h1>${H.render(p.html, 'app', 'img')}</article>
    <div class="pn">${prev ? `<a data-page="${prev.id}">◀ ${U.esc(prev.title)}</a>` : '<span></span>'}${next ? `<a data-page="${next.id}">${U.esc(next.title)} ▶</a>` : '<span></span>'}</div>`;
  c.scrollTop = 0;
  if (opts.highlight) highlight($('.doc', c), lastTerms);
  document.title = p.title + ' — Aide de Mes Tâches';
  syncTree();
  $('#h-back').disabled = hi <= 0; $('#h-fwd').disabled = hi >= hist.length - 1;
}
function go(id, opts) {
  if (!H.byId[id]) return;
  if (hist[hi] !== id) { hist.splice(hi + 1); hist.push(id); hi = hist.length - 1; }
  show(id, opts);
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('#h-content [data-page]'); if (!a) return;
  e.preventDefault(); go(a.dataset.page);
});

// ---------------------------------------------------------------- barre d'outils
$$('.h-tabs button').forEach((b) => b.onclick = () => selTab(b.dataset.tab));
function selTab(t) {
  $$('.h-tabs button').forEach((x) => x.classList.toggle('on', x.dataset.tab === t));
  ['toc', 'index', 'search'].forEach((k) => { $('#pane-' + k).hidden = k !== t; });
  if (t === 'index') $('#idx-q').focus(); if (t === 'search') $('#s-q').focus();
}
$('#h-back').onclick = () => { if (hi > 0) { hi--; show(hist[hi]); } };
$('#h-fwd').onclick = () => { if (hi < hist.length - 1) { hi++; show(hist[hi]); } };
$('#h-home').onclick = () => go('accueil');
$('#h-toggle').onclick = () => $('#h-nav').classList.toggle('hide');
$('#h-print').onclick = () => window.print();
$('#h-pdf').onclick = async () => { $('#h-pdf').disabled = true; await api.helpPdf(); $('#h-pdf').disabled = false; };
let fs = 14.5;
const setFs = (d) => { fs = Math.max(12, Math.min(20, fs + d)); $('#h-content').style.setProperty('--fs', fs + 'px'); };
$('#h-smaller').onclick = () => setFs(-1); $('#h-bigger').onclick = () => setFs(1);
document.addEventListener('keydown', (e) => {
  if (e.altKey && e.key === 'ArrowLeft') $('#h-back').click();
  if (e.altKey && e.key === 'ArrowRight') $('#h-fwd').click();
  if (e.ctrlKey && e.key.toLowerCase() === 'f') { e.preventDefault(); selTab('search'); }
  if (e.ctrlKey && e.key.toLowerCase() === 'p') { e.preventDefault(); window.print(); }
  if (e.key === 'Escape') api.helpClose();
});

// ---------------------------------------------------------------- démarrage
api.onHelpPage((id) => go(id || 'accueil'));
(async () => {
  try { const d = await api.getData(); U.applyAppearance(d.settings); } catch (e) { /* ignore */ }
  const m = /page=([a-z0-9-]+)/.exec(location.hash);
  go(m ? m[1] : 'accueil');
})();
