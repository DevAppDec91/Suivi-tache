'use strict';
/* global U, api */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
let D = null;            // données (tasks, links, meetings, settings)
let INFO = {};
let currentView = 'tasks';
const PALETTE = ['#3b82f6', '#f59e0b', '#10b981', '#a855f7', '#ef4444', '#14b8a6', '#ec4899', '#84cc16', '#f97316', '#6366f1', '#06b6d4', '#eab308'];

// ============================================================ Persistance (+ annuler / rétablir)
let saveT = null;
let pendingSave = false;
const UNDO = [], REDO = [];
let lastSnap = null;
const snapNow = () => JSON.stringify({ tasks: D.tasks, links: D.links, docs: D.docs, contacts: D.contacts, absences: D.absences, proposals: D.proposals, settings: D.settings });
function recordUndo() {
  const s = snapNow();
  if (lastSnap && s !== lastSnap) { UNDO.push(lastSnap); if (UNDO.length > 80) UNDO.shift(); REDO.length = 0; }
  lastSnap = s;
}
function save(now, noUndo) {
  clearTimeout(saveT);
  pendingSave = true;
  const go = () => { saveT = null; if (!noUndo) recordUndo(); return api.save({ tasks: D.tasks, links: D.links, docs: D.docs, contacts: D.contacts, absences: D.absences || [], proposals: D.proposals || [], settings: D.settings }).finally(() => { if (!saveT) pendingSave = false; }); };
  if (now) return go();
  saveT = setTimeout(go, 250);
}
function applySnap(s) {
  const o = JSON.parse(s);
  if (SHM()) {
    // version partagée : on n'annule que ce que j'ai modifié moi-même ; le travail des autres est conservé
    for (const k of ['tasks', 'links', 'docs', 'contacts', 'absences']) o[k] = undoShared(D[k] || [], o[k] || [], k);
    o.proposals = D.proposals; // les propositions ne s'annulent pas
    const keepShared = ['team', 'hierarchy', 'groups', 'noteAssoc', 'subtasks'];
    if (!isMgr()) keepShared.forEach((k) => { o.settings[k] = D.settings[k]; });
  }
  D.tasks = o.tasks; D.links = o.links; D.docs = o.docs || []; D.contacts = o.contacts || []; D.absences = o.absences || []; D.proposals = o.proposals || D.proposals || []; D.settings = o.settings; lastSnap = snapNow(); save(true, true); SEL.clear(); renderAll();
}
function undoShared(cur, old, kind) {
  const me = SH().user;
  const personal = (x) => (kind === 'tasks' ? x.private : kind === 'links' ? !x.common : false);
  const curById = new Map(cur.map((x) => [x.id, x]));
  const oldById = new Map(old.map((x) => [x.id, x]));
  const out = [];
  for (const c of cur) {
    const o2 = oldById.get(c.id);
    if (personal(c) && (!o2 || personal(o2))) { if (o2) out.push(o2); else if (!c._cu || c._cu !== me) out.push(c); continue; }
    if (!o2) { if (c._u === me && c._cu === me) continue; out.push(c); continue; } // créé par moi → annulé
    out.push(c._u === me ? { ...o2, _rev: c._rev } : c);
  }
  for (const o2 of old) if (!curById.has(o2.id) && (personal(o2) || isMgr())) out.push(o2);
  return out;
}
function undo() {
  if (saveT) { clearTimeout(saveT); saveT = null; recordUndo(); }
  if (!UNDO.length) return toast('Rien à annuler');
  REDO.push(snapNow()); applySnap(UNDO.pop()); toast('↶ Modification annulée');
}
function redo() {
  if (!REDO.length) return toast('Rien à rétablir');
  UNDO.push(snapNow()); applySnap(REDO.pop()); toast('↷ Modification rétablie');
}
// Données reçues du processus principal (synchro Outlook, ajout rapide, widget, rappel…).
// Si une modification locale n'est pas encore enregistrée, on la conserve et on ajoute seulement les nouveautés.
function receiveData(d) {
  if (D) D.shared = d.shared;
  if (pendingSave) {
    if (d.shared && d.shared.enabled) { // version partagée : ajoute les nouveautés venues de l'équipe
      for (const k of ['links', 'docs', 'contacts', 'absences', 'proposals']) { const ids = new Set((D[k] || []).map((x) => x.id)); (d[k] || []).forEach((x) => { if (!ids.has(x.id)) (D[k] = D[k] || []).push(x); }); }
    }
    D.meetings = d.meetings;
    D.settings.outlook.lastSync = d.settings.outlook.lastSync;
    D.settings.outlook.lastError = d.settings.outlook.lastError;
    const ids = new Set(D.tasks.map((t) => t.id));
    d.tasks.forEach((t) => { if (!ids.has(t.id)) D.tasks.push(t); });
  } else { D = d; lastSnap = snapNow(); }
  notifyDecisions();
  if (drag) return;
  if (typingInView()) { deferredRender = true; return; } // ne pas effacer une saisie en cours
  renderAll();
}
/** Une zone de saisie d'une vue (recherche, ajout rapide, édition en ligne…) a-t-elle le focus ? */
let deferredRender = false;
function typingInView() {
  const el = document.activeElement;
  return !!(el && el.closest && el.closest('.view') && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable) && !/^(checkbox|radio|button|range|color)$/.test(el.type || ''));
}
document.addEventListener('focusout', () => setTimeout(() => {
  if (deferredRender && !typingInView() && !drag) { deferredRender = false; renderAll(); }
}, 0));
function commit() { syncParents(); save(); renderAll(); }

// ============================================================ Version partagée (équipe)
const SH = () => (D && D.shared) || {};
const SHM = () => !!SH().enabled;
const isMineT = (t) => U.isMine(t, D.settings, SH());
const isMgr = () => !SHM() || !!SH().isManager;
/** Version partagée : on ne peut se déclarer que soi-même (matricule vide ou identique à la session Windows). */
/** Matricule = identifiant de session Windows : les deux sont tenus identiques (winUser sert à la reconnaissance). */
function setMat(p, v) { v = String(v || '').trim(); if (v) { p.mat = v.toUpperCase(); p.winUser = v; } else { delete p.mat; delete p.winUser; } }
const canBeMe = (m) => !SHM() || !m || !m.winUser || String(m.winUser).trim().toLowerCase() === String(SH().user || '').toLowerCase();
const ownRecent = (o) => SHM() && o && o._cu === SH().user && Date.now() - Date.parse(o._cat || 0) < 10 * 60000;
/** Droit de suppression (version partagée : responsables, ou auteur pendant 10 min, ou sa propre absence). */
function canDelete(o, kind) {
  if (!SHM() || isMgr() || !o) return true;
  if (kind === 'tasks' && o.private) return true;
  if (kind === 'links' && !o.common) return true;
  if (kind === 'absences' && o.member && o.member === D.settings.me) return true;
  return ownRecent(o);
}
const canArchive = (t) => !SHM() || !!t.private || isMgr();
/** Attribution des tâches d'équipe : réservée aux responsables (version partagée). */
const canAssign = (t) => !SHM() || isMgr() || !!(t && t.private);
const APPR = () => ({ enabled: true, newTasks: true, exempt: [], ...(D.settings.approval || {}) });
const needsApproval = () => SHM() && !isMgr() && APPR().enabled;
const PROPS = () => (D.proposals = Array.isArray(D.proposals) ? D.proposals : []);
const pendingProps = (taskId) => PROPS().filter((p) => p.status === 'pending' && (!taskId || p.target === taskId));
/** Prévient le membre quand un responsable a statué sur ses propositions. */
function notifyDecisions() {
  if (!D || !SHM()) return;
  const seen = new Set(D.settings.seenDecisions || []);
  const mine = PROPS().filter((p) => p.user === SH().user && (p.status === 'approved' || p.status === 'rejected') && !seen.has(p.id));
  if (!mine.length) return;
  mine.slice(0, 4).forEach((p) => toast(`${p.status === 'approved' ? '✅ Approuvée' : '❌ Refusée'} par ${p.decidedBy || 'un responsable'} : ${p.type === 'ajout' ? 'nouvelle tâche' : 'modification de'} « ${p.title} »${p.decisionComment ? ' — ' + p.decisionComment : ''}`, p.status === 'approved' ? 'ok' : 'err'));
  D.settings.seenDecisions = [...seen, ...mine.map((p) => p.id)].slice(-300);
  save(false, true);
}
const NO_RIGHT = 'Réservé aux responsables de l\'équipe';
function inScope(t, scope) {
  if (scope === 'mine') return isMineT(t);
  if (scope === 'mails') return !!(t.mailId || t.source === 'mail');
  if (scope === 'team') return !SHM() || !t.private;
  return true;
}
const TASK_SCOPE = () => (currentView === 'mytasks' ? 'mine' : currentView === 'mails' ? 'mails' : SHM() ? 'team' : 'all');
const VSCOPE = (v) => (SHM() ? ((D.settings.scopes || {})[v] || 'team') : 'all');
const SCOPE_VIEWS = ['kanban', 'calendar', 'gantt', 'stats'];
function renderScopeSel(v) {
  let sel = $('#view-' + v + ' .scope-sel');
  if (!sel) {
    sel = document.createElement('select'); sel.className = 'scope-sel'; sel.dataset.sv = v;
    sel.title = 'Tâches affichées';
    $('#view-' + v + ' .view-head h1').after(sel);
    sel.onchange = () => { D.settings.scopes = { ...(D.settings.scopes || {}), [v]: sel.value }; save(); renderView(); };
  }
  sel.hidden = !SHM();
  const cur = VSCOPE(v);
  sel.innerHTML = [['team', '👥 Tâches d\'équipe'], ['mine', '👤 Mes tâches'], ['all', '👥 + 🔒 Équipe et privées']].map(([k, l]) => `<option value="${k}" ${cur === k ? 'selected' : ''}>${l}</option>`).join('');
}
const fmtWhen = (iso) => (iso ? new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
function whoMeta(o) {
  if (!SHM() || !o || !o._cby) return '';
  return `Créé par ${U.esc(o._cby)}${o._cat ? ' le ' + fmtWhen(o._cat) : ''}${o._by && o._at && o._at !== o._cat ? ` · modifié par ${U.esc(o._by)} le ${fmtWhen(o._at)}` : ''}`;
}
function renderShStatus() {
  const b = $('#sh-status'); const s = SH();
  b.hidden = !s.enabled; if (!s.enabled) return;
  b.className = 'sh-status' + (s.online ? '' : ' off');
  if (s.blocked) b.className += ' off';
  b.innerHTML = `<span class="dot"></span>${s.online ? (s.blocked ? `⚠ ${s.blocked} écriture(s) bloquée(s)` : 'Équipe connectée') : 'Dossier commun injoignable'}${s.pending && !s.blocked ? ` · ${s.pending} en attente` : ''}<small>${U.esc(s.name || s.user || '')}${s.isManager && s.managers ? ' · responsable' : ''}${s.lastSync ? ' · ' + new Date(s.lastSync).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : ''}</small>`;
  b.title = s.online ? `Dossier commun : ${s.folder}\nCliquer pour synchroniser maintenant` : `Hors ligne : vos modifications sont gardées et seront envoyées au retour du réseau.\n${s.error || ''}`;
}
$('#sh-status').onclick = async () => { const s = await api.shared.sync(); D.shared = s; renderShStatus(); toast(s.online ? '⟳ Synchronisé avec le dossier commun' : 'Dossier commun injoignable : ' + (s.error || ''), s.online ? 'ok' : 'err'); };
api.shared.onStatus((s) => { if (D) { D.shared = s; renderShStatus(); } });
api.shared.onNotice((list) => (list || []).forEach((n) => toast((n.type === 'conflit' ? '⚠ ' : n.type === 'refus' ? '🔒 ' : '') + n.text, n.type === 'refus' || n.type === 'erreur' ? 'err' : '')));
function buildNav() {
  const sh = SHM();
  $$('#sidebar [data-sh]').forEach((e) => { e.hidden = !sh; });
  $('.nav[data-view="tasks"] .lbl').textContent = sh ? 'Tâches d\'équipe' : 'Tâches';
  $('.nav[data-view="tasks"] [data-ico]').textContent = sh ? '👥' : '✔';
  const isMail = (t) => t.mailId || t.source === 'mail';
  const fl = (D.settings.outlook || {}).flagged || {};
  $('.nav[data-view="mails"]').hidden = !fl.enabled && !D.tasks.some((t) => isMail(t) && !t.archived);
  $('#nav-mails').textContent = D.tasks.filter((t) => isMail(t) && !t.archived && !t.done).length || '';
  $('#nav-mails').style.background = 'var(--accent)';
  $('.nav[data-view="meetings"]').hidden = !(D.settings.outlook || {}).enabled && !(D.meetings || []).length;
  $('.nav[data-view="absences"]').hidden = !sh && !team().length;
  const ap = $('.nav[data-view="approvals"]');
  ap.hidden = !sh || (!APPR().enabled && !pendingProps().length);
  const np = isMgr() ? pendingProps().length : pendingProps().filter((p) => p.user === SH().user).length;
  $('#nav-appr').textContent = np || '';
  $('#nav-appr').style.background = isMgr() ? '' : 'var(--accent)';
  renderShStatus();
  orderNav();
}
async function showHistory(filter, title) {
  const list = await api.shared.history(filter || {});
  openModal({
    title: title || '🕘 Historique des modifications', wide: true,
    body: list.length ? `<div class="hist">${list.map((e) => `<div><small>${fmtWhen(e.at)}</small><b>${U.esc(e.name || e.user)}</b><span>${U.esc(e.action)} ${e.kind && e.kind !== 'settings' ? `<small>(${U.esc({ tasks: 'tâche', links: 'lien', docs: 'document', contacts: 'contact', absences: 'absence' }[e.kind] || e.kind)})</small>` : ''} « ${U.esc(e.title || '')} »${e.fields && e.fields.filter((f) => !FIELD_SKIP.includes(f)).length ? ` <small>— ${U.esc(e.fields.filter((f) => !FIELD_SKIP.includes(f)).map(fieldLabel).join(', '))}</small>` : ''}</span></div>`).join('')}</div>` : '<div class="empty">Aucune modification enregistrée sur les 3 derniers mois.</div>',
    footer: '<div class="spacer"></div><button class="btn" data-close>Fermer</button>'
  });
}
const FIELD_FR = { title: 'intitulé', description: 'description', deadline: 'échéance', start: 'début', progress: 'avancement', done: 'statut', assignees: 'attribution', theme: 'thème', priority: 'priorité', steps: 'étapes', notes: 'notes', attachments: 'pièces jointes', tags: 'étiquettes', parentId: 'tâche parente', archived: 'archivage', recur: 'récurrence', name: 'nom', target: 'cible', file: 'fichier', url: 'lien', from: 'du', to: 'au', type: 'type', member: 'personne', team: 'équipe', hierarchy: 'hiérarchie', groups: 'groupes', themes: 'thèmes' };
const FIELD_SKIP = ['archivedAt', 'doneAt', 'progressBefore', 'autoDone', 'stage', 'seriesId', 'recurIndex', 'label', 'createdAt'];
const fieldLabel = (k) => FIELD_FR[k] || k;
async function showSnapshots() {
  const list = await api.shared.snapshots();
  openModal({
    title: '💾 Sauvegardes de l\'équipe', wide: true,
    body: `<p class="hint">Une sauvegarde complète du dossier commun est faite chaque semaine par un responsable (8 dernières conservées, dans le sous-dossier « sauvegardes »). « Réintégrer » remet les éléments qui ont disparu depuis, sans modifier ceux qui existent encore.</p>` + (list.length ? `<div class="hist">${list.map((x) => `<div data-f="${U.esc(x.file)}" style="grid-template-columns:160px minmax(0,1fr) 200px"><b>${U.esc(U.fmtDate(x.date, { day: 'numeric', month: 'long', year: 'numeric' }))}</b><small>${U.esc(x.file)} · ${Math.round(x.size / 1024)} Ko</small><span><button class="btn small" data-sn>↩ Réintégrer les éléments disparus</button></span></div>`).join('')}</div>` : '<div class="empty">Aucune sauvegarde pour l\'instant (la première est faite dans la minute qui suit l\'ouverture par un responsable).</div>'),
    footer: '<div class="spacer"></div><button class="btn" data-close>Fermer</button>',
    onMount: (m) => m.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-sn]'); if (!b) return;
      const r = await api.shared.restoreSnapshot(b.closest('[data-f]').dataset.f);
      toast(r.ok ? `↩ ${r.count} élément(s) réintégré(s)` : r.error, r.ok ? 'ok' : 'err');
    })
  });
}
async function showTrash() {
  const list = await api.shared.trash();
  const K = { tasks: '✔ Tâche', links: '🔗 Lien', docs: '📑 Document', contacts: '📇 Contact', absences: '🌴 Absence' };
  openModal({
    title: '🗑 Corbeille de l\'équipe', wide: true,
    body: list.length ? `<div class="hist" id="trash-l">${list.map((t) => `<div data-f="${U.esc(t.file)}" style="grid-template-columns:120px minmax(0,1fr) 170px 190px"><small>${K[t.kind] || t.kind}</small><b>${U.esc(t.title)}</b><small>${U.esc(t.deletedBy || '')} · ${fmtWhen(t.deletedAt)}</small><span><button class="btn small" data-tr="restore">↩ Restaurer</button> <button class="btn small danger" data-tr="purge">Supprimer</button></span></div>`).join('')}</div>` : '<div class="empty"><div class="big">🗑</div>La corbeille est vide.</div>',
    footer: '<div class="spacer"></div><button class="btn" data-close>Fermer</button>',
    onMount: (m) => m.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-tr]'); if (!b) return;
      const row = b.closest('[data-f]');
      if (b.dataset.tr === 'purge' && !(await confirmBox('Supprimer définitivement cet élément de la corbeille ?', 'Supprimer', true))) return;
      const r = b.dataset.tr === 'restore' ? await api.shared.restore(row.dataset.f) : await api.shared.purge(row.dataset.f);
      if (!r.ok) return toast(r.error || 'Échec', 'err');
      row.remove(); toast(b.dataset.tr === 'restore' ? '↩ Élément restauré' : 'Supprimé définitivement', 'ok');
    })
  });
}

// ============================================================ Outils UI
function toast(msg, kind) {
  const el = document.createElement('div');
  el.className = 'toast ' + (kind || '');
  el.textContent = msg;
  $('#toasts').appendChild(el);
  while ($('#toasts').children.length > 4) $('#toasts').firstElementChild.remove();
  setTimeout(() => el.remove(), kind === 'err' ? 7000 : 3500);
}
function openModal({ title, body, footer, wide, onMount }) {
  const m = $('#modal');
  m.className = 'modal' + (wide ? ' wide' : '');
  m.innerHTML = `<header>${U.esc(title)}<button class="icon-btn" data-close>✕</button></header><div class="body">${body}</div>${footer ? `<footer>${footer}</footer>` : ''}`;
  $('#modal-bg').classList.add('open');
  $$('[data-close]', m).forEach((b) => b.addEventListener('click', closeModal));
  if (onMount) onMount(m);
  const first = $('input[type="text"], textarea', m);
  if (first) setTimeout(() => first.focus(), 30);
  return m;
}
function closeModal() { $('#modal-bg').classList.remove('open'); $('#modal').innerHTML = ''; }
$('#modal-bg').addEventListener('mousedown', (e) => { if (e.target.id === 'modal-bg') closeModal(); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('#modal-bg').classList.contains('open')) closeModal();
  if (e.key === 'F1') { e.preventDefault(); api.openHelp(HELP_PAGE()); return; }
  if (e.key === 'n' && e.ctrlKey) { e.preventDefault(); editTask(); }
  if (e.ctrlKey && !e.altKey && (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '0')) { e.preventDefault(); setZoomStep(e.key === '-' ? -1 : e.key === '0' ? 0 : 1); return; }
  const inField = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName);
  if (!inField && !$('#modal-bg').classList.contains('open')) {
    if (e.ctrlKey && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    if (e.ctrlKey && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) { e.preventDefault(); redo(); }
    if (e.ctrlKey && e.key.toLowerCase() === 'a' && ['tasks', 'mytasks', 'mails', 'myday'].includes(currentView)) { e.preventDefault(); $$('#view-' + VSEC() + ' .task-row').forEach((r) => SEL.add(r.dataset.id)); renderView(); }
    if (e.key === 'Escape' && SEL.size) { SEL.clear(); renderView(); }
    if (e.key === 'Delete' && SEL.size) deleteTasks(selTasks()).then((ok) => { if (ok) SEL.clear(); renderView(); });
  }
  if (e.key === 'f' && e.ctrlKey) { e.preventDefault(); const s = $(`#view-${VSEC()} input[type="search"]`); if (s) s.focus(); }
});
function confirmBox(text, okLabel, danger) {
  return new Promise((res) => {
    openModal({
      title: 'Confirmation', body: `<div>${text}</div>`,
      footer: `<button class="btn" data-close>Annuler</button><button class="btn ${danger ? 'danger' : 'primary'}" id="cf-ok">${okLabel || 'OK'}</button>`,
      onMount: (m) => {
        $('#cf-ok', m).onclick = () => { closeModal(); res(true); };
        $$('[data-close]', m).forEach((b) => b.addEventListener('click', () => res(false)));
      }
    });
  });
}
function themeOptions(sel, withEmpty, emptyLabel, addNew) {
  return (withEmpty ? `<option value="">${emptyLabel || '— Aucun —'}</option>` : '') +
    D.settings.themes.map((t) => `<option value="${t.id}" ${t.id === sel ? 'selected' : ''}>${U.esc(t.name)}</option>`).join('') +
    (addNew ? '<option value="__newtheme">＋ Nouveau thème…</option>' : '');
}
// ---- création d'un thème depuis n'importe quelle liste (sans fermer la fenêtre en cours)
function themeDialog(prefill) {
  return new Promise((res) => {
    const ov = document.createElement('div'); ov.className = 'modal-bg open'; ov.style.zIndex = 70;
    const color = PALETTE[D.settings.themes.length % PALETTE.length];
    ov.innerHTML = `<div class="modal" style="width:420px"><header>＋ Nouveau thème</header><div class="body">
      <label class="field"><span>Nom du thème</span><input type="text" id="nt-name" value="${U.esc(prefill || '')}" placeholder="ex. Qualité, Client X, Projet Y…"></label>
      <div class="field"><span>Couleur</span><div class="swatches">${PALETTE.map((c) => `<button class="sw ${c === color ? 'on' : ''}" data-c="${c}" style="--c:${c}"></button>`).join('')}<label class="sw custom" title="Autre couleur">🎨<input type="color" id="nt-color" value="${color}"></label></div></div>
      </div><footer><button class="btn" data-k="no">Annuler</button><button class="btn primary" data-k="ok">Créer le thème</button></footer></div>`;
    document.body.appendChild(ov);
    let col = color;
    const inp = $('#nt-name', ov); setTimeout(() => inp.focus(), 20);
    const end = (ok) => {
      const name = inp.value.trim();
      if (ok && !name) { inp.focus(); return; }
      ov.remove();
      if (!ok) return res('');
      const ex = D.settings.themes.find((t) => U.norm(t.name) === U.norm(name));
      if (ex) return res(ex.id);
      const th = { id: 'th-' + U.uid(), name, color: col };
      D.settings.themes.push(th); save(); toast(`🏷 Thème « ${name} » créé`, 'ok'); res(th.id);
    };
    ov.addEventListener('click', (e) => {
      const sw = e.target.closest('.sw[data-c]'); if (sw) { col = sw.dataset.c; $$('.sw', ov).forEach((x) => x.classList.toggle('on', x === sw)); return; }
      const b = e.target.closest('[data-k]'); if (b) end(b.dataset.k === 'ok');
    });
    $('#nt-color', ov).oninput = (e) => { col = e.target.value; $$('.sw', ov).forEach((x) => x.classList.remove('on')); };
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') end(true); if (e.key === 'Escape') end(false); });
  });
}
async function newTheme(prefill) { return themeDialog(prefill); }
// Toute liste de thèmes proposant « ＋ Nouveau thème… »
document.addEventListener('change', async (e) => {
  const sel = e.target;
  if (sel.tagName !== 'SELECT' || sel.value !== '__newtheme') return;
  e.stopImmediatePropagation();
  const prev = sel.dataset.prev || '';
  const id = await newTheme();
  const keepEmpty = sel.options[0] && sel.options[0].value === '';
  const emptyLabel = keepEmpty ? sel.options[0].textContent : '';
  sel.innerHTML = themeOptions(id || prev, keepEmpty, emptyLabel, true);
  sel.value = id || prev;
  sel.dataset.prev = sel.value;
  if (id) sel.dispatchEvent(new Event('change', { bubbles: true }));
}, true);
document.addEventListener('focusin', (e) => { if (e.target.tagName === 'SELECT') e.target.dataset.prev = e.target.value; });
function themeChip(id) {
  const t = U.themeOf(D.settings, id);
  if (!t) return '<span class="chip" style="--c:#64748b"><i></i>—</span>';
  return `<span class="chip" style="--c:${t.color};--hexbg:${U.hexA(t.color, 0.16)}"><i></i>${U.esc(t.name)}</span>`;
}
const STATUS_COLORS = { late: '#ef4444', today: '#f97316', soon: '#eab308', ok: '#22c55e', done: '#64748b', none: '#64748b' };
function taskColor(t) { return t.color || colorOf(t.theme); }
function ganttColor(t) {
  if (t.color) return t.color;
  if (gs().colorBy === 'etat') return STATUS_COLORS[U.status(t, D.settings.general.soonDays)];
  return colorOf(t.theme);
}
const GANTT_DEF = { height: 'normale', radius: 6, style: 'plein', label: 'titre-pct', labelPos: 'dedans', colorBy: 'theme', showProgress: true, shadow: false };
function gs() { D.settings.gantt = { ...GANTT_DEF, ...(D.settings.gantt || {}) }; return D.settings.gantt; }
function colorOf(themeId) { const t = U.themeOf(D.settings, themeId); return t ? t.color : '#64748b'; }

// Infobulles
const tip = $('#tip');
const TIPS = new Map();
document.addEventListener('mouseover', (e) => {
  const el = e.target.closest('[data-tip]');
  if (!el) { tip.hidden = true; return; }
  const html = TIPS.get(el.dataset.tip);
  if (!html) return;
  tip.innerHTML = html; tip.hidden = false;
});
document.addEventListener('mousemove', (e) => {
  if (tip.hidden) return;
  const r = tip.getBoundingClientRect();
  let x = e.clientX + 14, y = e.clientY + 14;
  if (x + r.width > innerWidth - 8) x = e.clientX - r.width - 14;
  if (y + r.height > innerHeight - 8) y = e.clientY - r.height - 14;
  tip.style.left = x + 'px'; tip.style.top = y + 'px';
});

// ============================================================ Navigation
const VIEWS = { approvals: () => renderApprovals(), tasks: () => renderTasks(), mytasks: () => renderTasks(), mails: () => renderTasks(), mylinks: () => renderLinks(), meetings: () => renderMeetings(), absences: () => renderAbsences(), myday: () => renderMyDay(), kanban: () => renderKanban(), calendar: () => renderCalendar(), gantt: () => renderGantt(), links: () => renderLinks(), docs: () => renderDocs(), archives: () => renderArchives(), stats: () => renderStats(), config: () => renderConfig() };
const VSEC = () => ({ mytasks: 'tasks', mails: 'tasks', mylinks: 'links' }[currentView] || currentView);
function setView(v) {
  if (!VIEWS[v]) v = 'tasks';
  currentView = v;
  if (D && v !== 'config') { const d = DSP(); if (!d.start && d.lastView !== v) { d.lastView = v; save(false, true); } }
  $$('.nav').forEach((n) => n.classList.toggle('active', n.dataset.view === v));
  const sec = { mytasks: 'tasks', mails: 'tasks', mylinks: 'links' }[v] || v;
  $$('.view').forEach((s) => s.classList.toggle('active', s.id === 'view-' + sec));
  if (sec !== v || v === 'tasks' || v === 'links') { SEL.clear(); }
  tip.hidden = true; hideCtx(); look.hidden = true;
  if (typeof lvPop !== 'undefined') lvPop.hidden = true;
  renderView();
  if (v === 'absences') scrollAbsToToday();
}
$$('.nav[data-view]').forEach((n) => n.addEventListener('click', () => setView(n.dataset.view)));
$('#nav-help').onclick = () => api.openHelp(HELP_PAGE());
const HELP_PAGE = () => ($('#modal-bg').classList.contains('open') ? 'fiche' : ({ approvals: 'droits', tasks: 'taches', mytasks: 'partage', mails: 'outlook', mylinks: 'liens', meetings: 'outlook', absences: 'absences', myday: 'ma-journee', kanban: 'kanban', calendar: 'calendrier', gantt: 'gantt', links: 'liens', docs: 'documents', stats: 'statistiques', archives: 'archives', config: CFG_TAB === 'affichage' ? 'affichage' : 'configuration' })[currentView] || 'accueil');

// ---------------------------------------------------------------- Mon affichage : disposition, menu, page d'accueil
const DSP = () => U.display(D.settings);
const NAV_MINE = ['myday', 'mytasks', 'mails', 'meetings', 'mylinks'];
const NAV_DEFAULT = $$('#sidebar .nav[data-view]').map((n) => n.dataset.view).filter((v) => v !== 'config');
const navLabel = (n) => { const c = n.cloneNode(true); $$('.count, .kbdh, .ico', c).forEach((x) => x.remove()); return c.textContent.replace(/\s+/g, ' ').trim(); };
/** Applique la disposition choisie (panneaux, bandeaux, taille de l'interface). */
function applyLayout() {
  const d = DSP();
  if (api.setZoom) api.setZoom(d.zoom);
  $('#view-myday .layout-tasks').dataset.side = d.mydaySide;
  $('#view-tasks .layout-tasks').dataset.side = d.tasksSide;
  $('#stats').classList.toggle('dsp-off', !d.tasksStats);
  $('#view-tasks .quick').classList.toggle('dsp-off', !d.tasksQuick);
}
/** Ordre et visibilité des pages dans le menu (chaque section garde ses pages). */
function orderNav() {
  const d = DSP();
  const secs = $$('#sidebar .nav-sec');
  const rank = (v) => { const i = d.nav.order.indexOf(v); return i < 0 ? 1000 + NAV_DEFAULT.indexOf(v) : i; };
  const navs = NAV_DEFAULT.map((v) => $(`#sidebar .nav[data-view="${v}"]`)).filter(Boolean);
  const mine = navs.filter((n) => NAV_MINE.includes(n.dataset.view)).sort((a, b) => rank(a.dataset.view) - rank(b.dataset.view));
  const rest = navs.filter((n) => !NAV_MINE.includes(n.dataset.view)).sort((a, b) => rank(a.dataset.view) - rank(b.dataset.view));
  let at = secs[0]; mine.forEach((n) => { at.after(n); at = n; });
  at = secs[1]; rest.forEach((n) => { at.after(n); at = n; });
  navs.forEach((n) => { n.classList.toggle('off-nav', d.nav.hidden.includes(n.dataset.view)); n.title = navLabel(n); });
  $('#nav-help').title = 'Aide (F1)';
}
/** Page ouverte au démarrage : celle choisie, sinon la dernière consultée. */
function startView() {
  const d = DSP();
  const ok = (v) => { const n = v && VIEWS[v] && $(`#sidebar .nav[data-view="${v}"]`); return n && !n.hidden && !n.classList.contains('off-nav'); };
  const want = d.start || d.lastView;
  if (ok(want)) return want;
  return ['tasks', ...NAV_DEFAULT].find(ok) || 'config';
}
/** Valeurs de départ des pages (tri, regroupements, cases à cocher) choisies dans « Mon affichage ». */
function applyViewDefaults() {
  const d = DSP();
  TF.sort = d.taskSort; TF.dir = 1;
  KB.group = d.kanbanGroup; $('#kb-done').checked = !!d.kanbanDone;
  $('#cal-meet').checked = !!d.calMeet; $('#cal-done').checked = !!d.calDone; $('#cal-ghost').checked = !!d.calGhost;
  G.group = d.ganttGroup; $('#g-meet').checked = !!d.ganttMeet; $('#g-done').checked = !!d.ganttDone; G.weeks = D.settings.general.ganttWeeks || 4; G.from = null;
  AB.weeks = +d.absWeeks || 8; AB.cat = d.absCat || '';
}
/** Taille de l'interface : Ctrl + molette, Ctrl + « + » / « - » / « 0 ». */
function setZoomStep(dir) {
  const steps = [0.8, 0.9, 1, 1.1, 1.25, 1.4, 1.5];
  const d = DSP(); const cur = +d.zoom || 1;
  let i = steps.findIndex((z) => z >= cur - 0.001); if (i < 0) i = steps.length - 1;
  d.zoom = dir === 0 ? 1 : steps[Math.max(0, Math.min(steps.length - 1, (steps[i] > cur + 0.001 && dir > 0 ? i - 1 : i) + dir))];
  api.setZoom(d.zoom); save(false, true);
  toast(`🔍 Taille de l'interface : ${Math.round(d.zoom * 100)} %`);
  if (currentView === 'config') renderConfig();
}
addEventListener('wheel', (e) => { if (!e.ctrlKey || !D) return; e.preventDefault(); setZoomStep(e.deltaY < 0 ? 1 : -1); }, { passive: false });
function renderAll() {
  U.applyAppearance(D.settings); applyLayout(); buildNav(); applyLinksTitle();
  const live = D.tasks.filter((t) => !t.archived && !t.done);
  const late = live.filter((t) => U.status(t) === 'late' && inScope(t, SHM() ? 'team' : 'all')).length;
  $('#nav-late').textContent = late || '';
  $('#nav-mine').textContent = live.filter((t) => U.status(t) === 'late' && isMineT(t)).length || '';
  const today = U.iso(new Date());
  $('#nav-myday').textContent = live.filter((t) => t.myDay === today).length || '';
  $('#nav-myday').style.background = 'var(--accent)';
  renderView();
}
function renderView() { if (D) VIEWS[currentView](); }

// ============================================================ Tâches : petits utilitaires
const PRIO = [
  { v: 0, l: 'Aucune', c: 'transparent', i: '' },
  { v: 1, l: 'Basse', c: '#3b82f6', i: '⚑' },
  { v: 2, l: 'Moyenne', c: '#f59e0b', i: '⚑' },
  { v: 3, l: 'Haute', c: '#ef4444', i: '⚑' }
];
const prioFlag = (p) => (p ? `<span class="prio p${p}" title="Priorité ${PRIO[p].l.toLowerCase()}">⚑</span>` : '');
const allTags = () => [...new Set(D.tasks.flatMap((t) => t.tags || []))].sort((a, b) => a.localeCompare(b, 'fr'));
const tagChips = (t) => (t.tags || []).map((g) => `<span class="tag" data-tag="${U.esc(g)}">@${U.esc(g)}</span>`).join('');
const stepsDone = (t) => (t.steps || []).filter((s) => s.done).length;
function syncSteps(t) {
  if (!t.steps || !t.steps.length || t.done) return false;
  t.progress = Math.round((stepsDone(t) / t.steps.length) * 100);
  return t.steps.every((s) => s.done);
}
async function setDone(t, done, keepProgress) {
  if (done) {
    const open = kidsOf(t).filter((k) => !k.done);
    if (open.length) {
      const c = await choiceBox('Sous-tâches en cours', `« ${U.esc(t.title)} » a encore <b>${open.length}</b> sous-tâche(s) non terminée(s).`, [['all', 'Terminer aussi les sous-tâches'], ['only', 'Terminer seulement la tâche principale']]);
      if (!c) return renderView();
      if (c === 'all') open.forEach((k) => U.completeTask(D, k));
    }
    delete t.autoDone;
    const nt = U.completeTask(D, t);
    toast('✔ « ' + t.title + ' » terminée' + (nt ? ` — prochaine occurrence le ${U.fmtDate(nt.deadline, { weekday: 'long', day: 'numeric', month: 'long' })}` : ''), 'ok');
  } else {
    t.done = false;
    if (!keepProgress) t.progress = t.progressBefore != null && t.progressBefore < 100 ? t.progressBefore : 0;
    delete t.doneAt;
    if (t.steps && t.steps.length) { t.steps.forEach((s) => { s.done = false; }); syncSteps(t); }
  }
  commit();
}
function archiveTask(t) { if (!canArchive(t)) { toast(NO_RIGHT + ' : archivage de « ' + t.title + ' »', 'err'); return false; } const now = new Date().toISOString(); t.archived = true; t.archivedAt = now; kidsOf(t).forEach((k) => { k.archived = true; k.archivedAt = now; }); }
async function deleteTasks(list) {
  const refused = list.filter((t) => !canDelete(t, 'tasks'));
  if (refused.length) { toast(`${NO_RIGHT} : suppression de ${refused.length > 1 ? refused.length + ' tâches' : '« ' + refused[0].title + ' »'}`, 'err'); list = list.filter((t) => canDelete(t, 'tasks')); }
  if (!list.length) return false;
  const txt = list.length === 1 ? `Supprimer définitivement « ${U.esc(list[0].title)} » ?` : `Supprimer définitivement ${list.length} tâches ?`;
  if (!(await confirmBox(txt + '<br><small style="color:var(--muted)">Ctrl+Z permet d\'annuler.</small>', 'Supprimer', true))) return false;
  const ids = new Set(list.map((t) => t.id));
  D.tasks.filter((x) => x.noteFor && ids.has(x.noteFor) && !x.done).forEach((x) => ids.add(x.id));
  const kids = D.tasks.filter((x) => x.parentId && ids.has(x.parentId) && !ids.has(x.id));
  if (kids.length) {
    const c = await choiceBox('Sous-tâches', `${kids.length} sous-tâche(s) dépendent de ${list.length > 1 ? 'ces tâches' : 'cette tâche'}.`, [['del', 'Les supprimer aussi'], ['keep', 'Les garder (elles deviennent des tâches indépendantes)']]);
    if (!c) return false;
    if (c === 'del') kids.forEach((k) => ids.add(k.id)); else kids.forEach((k) => { delete k.parentId; });
  }
  D.tasks = D.tasks.filter((x) => !ids.has(x.id));
  commit(); return true;
}
function dueText(t) {
  if (!t.deadline) return '—';
  return U.fmtDate(t.deadline, { weekday: 'short', day: '2-digit', month: 'short' }) + (U.hasTime(t.deadline) ? ' ' + t.deadline.slice(11, 16) : '');
}
const TODAY = () => U.iso(new Date());

// ============================================================ Équipe et sous-tâches
const team = () => (D.settings.team || []);
const activeTeam = () => team().filter((m) => m.active !== false);
const memberName = (id) => (U.memberOf(D.settings, id) || {}).name || '?';
const hier = () => U.hierarchy(D.settings);
const hierIds = () => U.hierIds(D.settings);
const isHierTask = (t) => (t.assignees || []).some((id) => hierIds().includes(id));
const avs = (t, size, max) => U.avatars(D.settings, t.assignees, size, max);
const kidsOf = (t, all) => D.tasks.filter((x) => x.parentId === t.id && (all || !x.archived));
const parentOf = (t) => (t.parentId ? D.tasks.find((x) => x.id === t.parentId) : null);
const isChild = (t) => !!(t.parentId && D.tasks.some((x) => x.id === t.parentId));
const ST = () => ({ autoProgress: true, autoComplete: true, ...(D.settings.subtasks || {}) });
/** Recalcule l'avancement des tâches qui ont des sous-tâches (et les termine automatiquement si toutes sont finies). */
function syncParents() {
  const st = ST();
  for (const p of D.tasks) {
    if (p.archived || p.parentId) continue;
    const kids = kidsOf(p); if (!kids.length) continue;
    if (st.autoProgress && !p.done) p.progress = Math.round(kids.reduce((a, k) => a + (k.done ? 100 : (k.progress || 0)), 0) / kids.length);
    const allDone = kids.every((k) => k.done);
    if (st.autoComplete && allDone && !p.done) { U.completeTask(D, p); p.autoDone = true; toast(`✔ Toutes les sous-tâches de « ${p.title} » sont terminées : tâche terminée`, 'ok'); }
    else if (p.done && p.autoDone && !allDone) { p.done = false; delete p.doneAt; delete p.autoDone; if (st.autoProgress) p.progress = Math.round(kids.reduce((a, k) => a + (k.done ? 100 : (k.progress || 0)), 0) / kids.length); }
  }
}
// ---- Note associée : sous-tâche attribuée au groupe hiérarchie
const NA = () => ({ title: 'Note associée : {tâche}', daysBefore: 2, priority: 2, ...(D.settings.noteAssoc || {}) });
const noteTitle = (t) => NA().title.replace(/\{t[âa]che\}/gi, t.title);
const noteTaskOf = (t) => D.tasks.find((x) => x.noteFor === t.id && !x.archived);
/** Coche / décoche « Note associée » sur une tâche. Retourne false si l'utilisateur annule. */
async function applyNote(t, on, quiet) {
  if (t.noteFor) return false;
  if (on) {
    t.noteAssoc = true;
    if (noteTaskOf(t)) return true;
    const na = NA();
    const today = TODAY();
    let dl = '';
    if (t.deadline) { dl = U.iso(U.addDays(U.parse(t.deadline), -(+na.daysBefore || 0))); if (dl < today) dl = t.deadline.slice(0, 10) < today ? t.deadline.slice(0, 10) : today; }
    const ids = U.hierIds(D.settings, true);
    D.tasks.push({
      id: U.uid(), parentId: t.parentId || t.id, noteFor: t.id, title: noteTitle(t), description: `Note à établir pour la hiérarchie concernant « ${t.title} ».`,
      theme: t.theme, priority: +na.priority || 0, tags: ['note'], steps: [], reminders: [], attachments: [], notes: [], assignees: ids,
      start: today < (dl || today) ? today : (dl || today), deadline: dl, progress: 0, done: false, archived: false, createdAt: new Date().toISOString(), source: 'note'
    });
    if (!quiet) toast(ids.length ? `📝 Sous-tâche « ${noteTitle(t)} » créée pour la hiérarchie` : '📝 Sous-tâche « Note associée » créée — définissez la hiérarchie dans la Configuration pour l\'attribuer automatiquement', ids.length ? 'ok' : 'err');
    return true;
  }
  const n = noteTaskOf(t);
  if (n && !n.done) {
    const c = await choiceBox('Note associée', `Que faire de la sous-tâche « ${U.esc(n.title)} » destinée à la hiérarchie ?`, [['del', 'La supprimer'], ['keep', 'La garder']]);
    if (!c) return false;
    if (c === 'del') D.tasks = D.tasks.filter((x) => x !== n); else delete n.noteFor;
  } else if (n) delete n.noteFor;
  t.noteAssoc = false;
  return true;
}
/** Filtre « personne » : '' tout le monde, '__me' moi, '__none' non attribuées, ou identifiant. */
function personMatch(t, sel) {
  if (!sel) return true;
  const a = t.assignees || [];
  if (sel === '__none') return !a.length;
  if (sel === '__hier') return a.some((id) => hierIds().includes(id));
  if (sel === '__me') return !!D.settings.me && U.concerns(D.settings, t, D.settings.me);
  if (U.isGroupId(sel)) return a.includes(sel);
  return U.concerns(D.settings, t, sel);
}
function personOptions(sel, allLabel) {
  const me = U.memberOf(D.settings, D.settings.me);
  return `<option value="">${allLabel || '👥 Toute l\'équipe'}</option>${me ? `<option value="__me" ${sel === '__me' ? 'selected' : ''}>👤 Mes tâches (${U.esc(me.name)})</option>` : ''}<option value="__none" ${sel === '__none' ? 'selected' : ''}>— Non attribuées —</option>` +
    activeTeam().map((m) => `<option value="${m.id}" ${sel === m.id ? 'selected' : ''}>${U.esc(m.name)}${m.role ? ' · ' + U.esc(m.role) : ''}</option>`).join('') +
    (U.groups(D.settings).length ? `<optgroup label="👥 Groupes">${U.groups(D.settings).map((g) => `<option value="${g.id}" ${sel === g.id ? 'selected' : ''}>👥 ${U.esc(g.name)}</option>`).join('')}</optgroup>` : '') +
    (hier().length ? `<optgroup label="🏛 Hiérarchie"><option value="__hier" ${sel === '__hier' ? 'selected' : ''}>🏛 Toute la hiérarchie</option>${hier().map((h) => `<option value="${h.id}" ${sel === h.id ? 'selected' : ''}>${U.esc(h.level ? h.level + ' · ' : '')}${U.esc(h.name)}</option>`).join('')}</optgroup>` : '');
}

// ============================================================ Tâches : liste
const TF = { status: 'all', sort: 'deadline', dir: 1, q: '', theme: '', tag: '', prio: '', person: '' };
const COLLAPSED = new Set();
const SEL = new Set();
const EXPANDED = new Set();

function filterTasks(list) {
  const q = U.norm(TF.q);
  return list.filter((t) => {
    if (TF.theme && t.theme !== TF.theme) return false;
    if (TF.tag && !(t.tags || []).includes(TF.tag)) return false;
    if (TF.prio !== '' && (t.priority || 0) !== +TF.prio) return false;
    if (!personMatch(t, TF.person)) return false;
    if (q && !U.norm(t.title + ' ' + (t.description || '') + ' ' + (t.tags || []).join(' ') + ' ' + (t.steps || []).map((s) => s.text).join(' ')).includes(q)) return false;
    return true;
  });
}
function sortTasks(list) {
  const k = TF.sort, dir = TF.dir;
  return list.sort((a, b) => {
    let r = 0;
    if (k === 'deadline') r = (a.deadline || '9999').localeCompare(b.deadline || '9999');
    else if (k === 'progress') r = (a.progress || 0) - (b.progress || 0);
    else if (k === 'title') r = a.title.localeCompare(b.title, 'fr');
    else if (k === 'priority') r = (b.priority || 0) - (a.priority || 0);
    else if (k === 'theme') r = (U.themeOf(D.settings, a.theme)?.name || '~').localeCompare(U.themeOf(D.settings, b.theme)?.name || '~', 'fr');
    return r * dir || (b.priority || 0) - (a.priority || 0) || (a.deadline || '9999').localeCompare(b.deadline || '9999');
  });
}

function renderTasks() {
  const soon = D.settings.general.soonDays;
  const scope = TASK_SCOPE();
  $('#view-tasks h1').textContent = { mine: 'Mes tâches', mails: 'Mails à traiter', team: 'Tâches d\'équipe', all: 'Tâches' }[scope];
  $('#btn-archive-done').hidden = SHM() && !isMgr() && scope !== 'mails';
  const live = D.tasks.filter((t) => !t.archived && inScope(t, scope));
  const active = live.filter((t) => !t.done);
  const cnt = {
    all: active.length,
    late: active.filter((t) => U.status(t, soon) === 'late').length,
    today: active.filter((t) => U.status(t, soon) === 'today').length,
    week: active.filter((t) => { const l = U.leftOf(t); return l !== null && l >= 0 && l <= 7; }).length,
    done: live.filter((t) => t.done).length
  };
  $('#stats').innerHTML = [
    ['all', 'En cours', ''], ['late', 'En retard', 'late'], ['today', 'Échéance aujourd\'hui', 'today'], ['week', 'Dans les 7 jours', 'soon'], ['done', 'Terminées', 'done']
  ].map(([k, l, c]) => `<div class="stat ${c} ${TF.status === k ? 'sel' : ''}" data-f="${k}"><div class="n">${cnt[k]}</div><div class="l">${l}</div></div>`).join('');
  $$('#stats .stat').forEach((s) => s.onclick = () => { TF.status = TF.status === s.dataset.f && s.dataset.f !== 'all' ? 'all' : s.dataset.f; renderTasks(); });

  $('#task-theme-filter').innerHTML = themeOptions(TF.theme, true, 'Tous les thèmes');
  $('#task-tag-filter').innerHTML = '<option value="">Toutes les étiquettes</option>' + allTags().map((g) => `<option value="${U.esc(g)}" ${TF.tag === g ? 'selected' : ''}>@${U.esc(g)}</option>`).join('');
  $('#task-person-filter').innerHTML = personOptions(TF.person);
  $('#task-person-filter').hidden = (!team().length && !hier().length) || scope === 'mine' || scope === 'mails';
  if (scope === 'mine' || scope === 'mails') TF.person = '';
  $('#task-prio-filter').innerHTML = '<option value="">Toutes priorités</option>' + PRIO.slice().reverse().map((p) => `<option value="${p.v}" ${TF.prio !== '' && +TF.prio === p.v ? 'selected' : ''}>${p.v ? '⚑ ' : ''}${p.l}</option>`).join('');
  const sf = D.settings.savedFilters || [];
  $('#task-saved').innerHTML = `<option value="">🔍 Filtres enregistrés${sf.length ? ` (${sf.length})` : ''}</option>` + sf.map((f) => `<option value="${f.id}">${U.esc(f.name)}</option>`).join('') + '<option value="__save">💾 Enregistrer le filtre actuel…</option>';
  const anyFilter = TF.q || TF.theme || TF.tag || TF.prio !== '' || TF.status !== 'all' || TF.person;
  $('#task-clear').hidden = !anyFilter;

  const statusOk = (t) => TF.status === 'all' ? true : TF.status === 'late' ? !t.done && U.status(t, soon) === 'late' : TF.status === 'today' ? !t.done && U.status(t, soon) === 'today' : TF.status === 'week' ? (() => { const l = U.leftOf(t); return !t.done && l !== null && l >= 0 && l <= 7; })() : t.done;
  const okSet = new Set(filterTasks(live).filter(statusOk).map((t) => t.id));
  const liveIds = new Set(live.map((t) => t.id));
  // arborescence : une tâche principale est affichée si elle-même ou une de ses sous-tâches correspond aux filtres
  const tops = live.filter((t) => !t.parentId || !liveIds.has(t.parentId));
  const visibleTop = tops.filter((t) => okSet.has(t.id) || kidsOf(t).some((k) => okSet.has(k.id)));
  const open = sortTasks(visibleTop.filter((t) => !t.done));
  const done = visibleTop.filter((t) => t.done).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
  const withKids = (t) => {
    const kids = kidsOf(t).filter((k) => !anyFilter || okSet.has(k.id) || TF.status === 'all' && !TF.person && !TF.q && !TF.theme && !TF.tag && TF.prio === '');
    kids.sort((a, b) => (a.done - b.done) || (a.deadline || '9').localeCompare(b.deadline || '9'));
    return taskRow(t, { dim: !okSet.has(t.id) }) + (COLLAPSED.has(t.id) ? '' : kids.map((k) => taskRow(k, { sub: true })).join(''));
  };

  const arrow = (k) => TF.sort === k ? (TF.dir > 0 ? ' ▲' : ' ▼') : '';
  let html = `<div class="task-head"><span data-sort="priority" title="Trier par priorité">⚑${arrow('priority')}</span><span data-sort="title">Tâche${arrow('title')}</span><span data-sort="theme">Thème · Équipe${arrow('theme')}</span><span data-sort="progress">Avancement${arrow('progress')}</span><span data-sort="deadline">Échéance${arrow('deadline')}</span><span></span></div>`;
  if (!open.length && !done.length) {
    html += `<div class="empty"><div class="big">${TF.status === 'late' ? '🎉' : '📝'}</div>${TF.status === 'late' ? 'Aucune tâche en retard.' : 'Aucune tâche ici.'}<br><br><button class="btn primary" id="empty-new">＋ Créer une tâche</button></div>`;
  }
  html += open.map(withKids).join('');
  if (done.length) html += `<div class="section-title">Terminées (${done.length})</div>` + done.map(withKids).join('');
  const box = $('#task-list');
  const st = box.scrollTop;
  box.innerHTML = html;
  box.scrollTop = st;
  $$('.task-head [data-sort]', box).forEach((h) => h.onclick = () => { if (TF.sort === h.dataset.sort) TF.dir *= -1; else { TF.sort = h.dataset.sort; TF.dir = 1; } renderTasks(); });
  const en = $('#empty-new', box); if (en) en.onclick = () => editTask();
  for (const id of [...SEL]) if (!D.tasks.some((t) => t.id === id && !t.archived)) SEL.delete(id);
  renderBulkBar();
  renderSidePanel();
}

function taskRow(t, opts) {
  opts = opts && typeof opts === 'object' ? opts : {};
  const st = U.status(t, D.settings.general.soonDays);
  const kids = opts.sub ? [] : kidsOf(t);
  const par = !opts.sub && opts.showParent !== false && t.parentId ? parentOf(t) : null;
  const left = U.leftOf(t);
  const c = taskColor(t);
  const sub = t.done ? 'Terminée' + (t.doneAt ? ' le ' + U.fmtDate(new Date(t.doneAt), { day: '2-digit', month: 'short' }) : '') : U.leftLabel(left);
  const nSteps = (t.steps || []).length;
  const icons = [
    t.milestone ? '<span class="ic" title="Jalon">◆</span>' : '',
    t.recur && t.recur.enabled ? `<span class="ic" title="Récurrente : ${U.esc(U.recurLabel(t.recur))}">🔁</span>` : '',
    t.myDay === TODAY() ? '<span class="ic" title="Dans « Ma journée »">☀</span>' : '',
    SHM() && t.private ? '<span class="ic priv-ic" title="Tâche privée : visible seulement par vous">🔒</span>' : '',
    SHM() && t.pendingApproval ? `<span class="ic appr-ic" title="Nouvelle tâche proposée par ${U.esc(t._cby || '?')}, en attente d'approbation">⏳ à approuver</span>` : '',
    SHM() && !t.pendingApproval && pendingProps(t.id).length ? `<span class="ic appr-ic" title="Modification proposée par ${U.esc(pendingProps(t.id).map((p) => p.by).join(', '))} : ${U.esc(pendingProps(t.id).flatMap((p) => Object.keys(p.changes)).map(fieldLabel).join(', '))}">⏳ modif. proposée</span>` : '',
    t.mailId ? '<span class="ic link-ic" data-act="mail" title="Ouvrir le mail dans Outlook">📧</span>' : '',
    t.noteAssoc ? (() => { const n = noteTaskOf(t); return `<span class="ic note-ic ${n && n.done ? 'ok' : ''}" title="Note associée${n ? (n.done ? ' : rédigée ✔' : ' : en attente (' + U.leftLabel(U.leftOf(n)) + ')') : ''}">📝${n && n.done ? '✔' : ''}</span>`; })() : '',
    t.noteFor ? '<span class="ic" title="Note associée destinée à la hiérarchie">🏛📝</span>' : '',
    (t.reminders || []).length ? `<span class="ic" title="${t.reminders.length} rappel(s) programmé(s)">🔔</span>` : '',
    (t.attachments || []).length ? `<span class="ic" title="${t.attachments.length} pièce(s) jointe(s)">📎${t.attachments.length}</span>` : '',
    (t.notes || []).length ? `<span class="ic" title="${t.notes.length} note(s)">💬${t.notes.length}</span>` : '',
    nSteps ? `<span class="ic steps-badge ${EXPANDED.has(t.id) ? 'open' : ''}" data-act="steps" title="Étapes">☑ ${stepsDone(t)}/${nSteps}</span>` : '',
    kids.length ? `<span class="ic steps-badge sub-badge ${COLLAPSED.has(t.id) ? '' : 'open'}" data-act="kids" title="${COLLAPSED.has(t.id) ? 'Afficher' : 'Masquer'} les sous-tâches">🧩 ${kids.filter((k) => k.done).length}/${kids.length} ${COLLAPSED.has(t.id) ? '▸' : '▾'}</span>` : ''
  ].join('');
  const stepsHtml = EXPANDED.has(t.id) ? `<div class="row-steps" data-id="${t.id}">${(t.steps || []).map((s) => `<label class="chk step ${s.done ? 'done' : ''}"><input type="checkbox" data-step="${s.id}" ${s.done ? 'checked' : ''}> ${U.esc(s.text)}</label>`).join('')}<input type="text" class="step-add" placeholder="＋ Ajouter une étape (Entrée)"></div>` : '';
  return `<div class="task-row ${t.done ? 'done' : ''} ${SEL.has(t.id) ? 'sel' : ''} ${opts.sub ? 'sub' : ''} ${opts.dim ? 'dim' : ''}" data-id="${t.id}" style="--c:${c}">
    <input type="checkbox" data-act="toggle" ${t.done ? 'checked' : ''} title="Marquer comme ${t.done ? 'non ' : ''}terminée">
    <div class="t-main">${par ? `<div class="t-parent" data-act="parent" title="Ouvrir la tâche principale">↳ ${U.esc(par.title)}</div>` : ''}<div class="t-title" data-act="edit">${opts.sub ? '<span class="sub-ic">↳</span>' : ''}${prioFlag(t.priority)}${U.esc(t.title)}${t.source && !['manuel'].includes(t.source) ? `<span class="chip src">${U.esc(t.source)}</span>` : ''}</div>
      <div class="t-sub">${icons}${tagChips(t)}${t.description ? `<span class="t-desc">${U.esc(t.description)}</span>` : ''}</div></div>
    <div class="t-who">${opts.sub ? '' : themeChip(t.theme)}${avs(t, 22, 3) || (opts.sub && team().length ? '<span class="nobody" title="Non attribuée">—</span>' : '')}</div>
    <div class="prog" style="--c:${c}"><input type="range" min="0" max="100" step="5" value="${t.progress || 0}" data-act="prog" ${(nSteps || (kids.length && ST().autoProgress)) && !t.done ? `disabled title="Calculé à partir des ${kids.length ? 'sous-tâches' : 'étapes'}"` : ''}><span class="pct">${t.progress || 0}%</span></div>
    <div class="due ${st}">${dueText(t)}<small>${sub}</small></div>
    <div class="row-actions">
      <button class="icon-btn ${t.myDay === TODAY() ? 'on' : ''}" data-act="myday" title="${t.myDay === TODAY() ? 'Retirer de' : 'Ajouter à'} « Ma journée »">☀</button>
      ${t.noteFor ? '<span class="icon-btn" style="visibility:hidden">📝</span>' : `<button class="icon-btn ${t.noteAssoc ? 'on note-on' : ''}" data-act="note" title="${t.noteAssoc ? 'Note associée cochée (cliquer pour décocher)' : 'Cocher « Note associée » : crée une sous-tâche pour la hiérarchie'}">📝</button>`}
      <button class="icon-btn" data-act="edit" title="Modifier">✎</button>
      ${canArchive(t) ? '<button class="icon-btn" data-act="archive" title="Archiver">🗄</button>' : ''}
      ${canDelete(t, 'tasks') ? '<button class="icon-btn" data-act="delete" title="Supprimer">🗑</button>' : ''}
    </div></div>${stepsHtml}`;
}

// Gestion commune des lignes de tâches (liste, Ma journée)
function bindTaskList(box) {
  box.addEventListener('click', async (e) => {
    const tagEl = e.target.closest('.tag[data-tag]');
    if (tagEl) { TF.tag = tagEl.dataset.tag; setView('tasks'); return; }
    const row = e.target.closest('.task-row'); if (!row) return;
    const t = D.tasks.find((x) => x.id === row.dataset.id); if (!t) return;
    const act = e.target.closest('[data-act]')?.dataset.act;
    // sélection multiple : Ctrl+clic / Maj+clic
    if ((e.ctrlKey || e.metaKey || e.shiftKey) && act !== 'toggle') {
      e.preventDefault();
      if (e.shiftKey && SEL.size) {
        const rows = $$('.task-row', box).map((r) => r.dataset.id);
        const last = [...SEL].pop(); const a = rows.indexOf(last), b = rows.indexOf(t.id);
        rows.slice(Math.min(a, b), Math.max(a, b) + 1).forEach((id) => SEL.add(id));
      } else if (SEL.has(t.id)) SEL.delete(t.id); else SEL.add(t.id);
      return renderView();
    }
    if (act === 'toggle') setDone(t, e.target.checked);
    else if (act === 'edit') editTask(t);
    else if (act === 'steps') { if (EXPANDED.has(t.id)) EXPANDED.delete(t.id); else EXPANDED.add(t.id); renderView(); }
    else if (act === 'kids') { if (COLLAPSED.has(t.id)) COLLAPSED.delete(t.id); else COLLAPSED.add(t.id); renderView(); }
    else if (act === 'parent') { const p = parentOf(t); if (p) editTask(p); }
    else if (act === 'mail') { const r = await api.openMail(t.mailId); if (!r.ok) toast('Impossible d\'ouvrir le mail : ' + r.error, 'err'); }
    else if (act === 'myday') { t.myDay = t.myDay === TODAY() ? '' : TODAY(); commit(); }
    else if (act === 'note') { if (await applyNote(t, !t.noteAssoc)) commit(); }
    else if (act === 'archive') { if (archiveTask(t) !== false) { commit(); toast('Tâche archivée (Ctrl+Z pour annuler)', 'ok'); } }
    else if (act === 'delete') deleteTasks([t]);
  });
  box.addEventListener('input', (e) => {
    if (e.target.dataset.act !== 'prog') return;
    const row = e.target.closest('.task-row');
    e.target.nextElementSibling.textContent = e.target.value + '%';
    const t = D.tasks.find((x) => x.id === row.dataset.id); if (t) { t.progress = +e.target.value; save(); }
  });
  box.addEventListener('change', (e) => {
    if (e.target.dataset.step) {
      const t = D.tasks.find((x) => x.id === e.target.closest('.row-steps').dataset.id); if (!t) return;
      const s = t.steps.find((x) => x.id === e.target.dataset.step); if (s) s.done = e.target.checked;
      if (syncSteps(t)) return setDone(t, true);
      return commit();
    }
    if (e.target.dataset.act !== 'prog') return;
    const t = D.tasks.find((x) => x.id === e.target.closest('.task-row').dataset.id);
    if (!t) return;
    if (t.progress === 100 && !t.done) setDone(t, true);
    else if (t.progress < 100 && t.done) setDone(t, false, true);
    else commit();
  });
  box.addEventListener('keydown', (e) => {
    if (!e.target.classList.contains('step-add') || e.key !== 'Enter' || !e.target.value.trim()) return;
    const t = D.tasks.find((x) => x.id === e.target.closest('.row-steps').dataset.id); if (!t) return;
    (t.steps = t.steps || []).push({ id: U.uid(), text: e.target.value.trim(), done: false });
    syncSteps(t); commit();
    setTimeout(() => { const i = $(`.row-steps[data-id="${t.id}"] .step-add`); if (i) i.focus(); }, 30);
  });
}
bindTaskList($('#task-list'));

// ---- barre d'actions groupées
function renderBulkBar() {
  const bar = $('#bulk');
  const n = SEL.size;
  bar.hidden = !n;
  if (!n) return;
  $('#bulk-n').textContent = `${n} tâche${n > 1 ? 's' : ''} sélectionnée${n > 1 ? 's' : ''}`;
  $('#bulk-theme').innerHTML = '<option value="">Thème…</option>' + themeOptions('', true, '— Aucun thème —', true).replace('<option value="">— Aucun thème —', '<option value="__none">— Aucun thème —');
  $('#bulk-prio').innerHTML = '<option value="">Priorité…</option>' + PRIO.map((p) => `<option value="${p.v}">${p.l}</option>`).join('');
  $('#bulk-who').hidden = (!team().length && !hier().length) || !canAssign();
  $('#bulk [data-b="archive"]').hidden = SHM() && !isMgr() && selTasks().some((t) => !t.private);
  $('#bulk [data-b="delete"]').hidden = SHM() && !isMgr() && selTasks().some((t) => !canDelete(t, 'tasks'));
  $('#bulk-who').innerHTML = '<option value="">👥 Attribuer…</option>' + activeTeam().map((m) => `<option value="+${m.id}">＋ ${U.esc(m.name)}</option>`).join('') + U.groups(D.settings).map((g) => `<option value="+${g.id}">＋ 👥 ${U.esc(g.name)}</option>`).join('') + (SHM() ? '<option value="__priv">🔒 Rendre privée(s)</option><option value="__share">👥 Partager avec l\'équipe</option>' : '') + (hier().length ? '<option value="+__hier">＋ 🏛 Hiérarchie</option><option value="-__hier">− retirer la hiérarchie</option>' : '') + activeTeam().map((m) => `<option value="-${m.id}">− retirer ${U.esc(m.name)}</option>`).join('') + '<option value="__clear">— Retirer toutes les attributions —</option>';
}
const selTasks = () => D.tasks.filter((t) => SEL.has(t.id));
$('#bulk').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const list = selTasks();
  switch (b.dataset.b) {
    case 'done': list.filter((t) => !t.done).forEach((t) => U.completeTask(D, t)); toast(list.length + ' tâche(s) terminée(s)', 'ok'); break;
    case 'myday': { const all = list.every((t) => t.myDay === TODAY()); list.forEach((t) => { t.myDay = all ? '' : TODAY(); }); break; }
    case 'note': { const todo = list.filter((t) => !t.noteFor && !t.noteAssoc); for (const t of todo) await applyNote(t, true, true); toast(`📝 ${todo.length} note(s) associée(s) créée(s) pour la hiérarchie`, 'ok'); break; }
    case 'shift': {
      const n = +b.dataset.n;
      list.forEach((t) => { if (t.start) t.start = shiftDate(t.start, n); if (t.deadline) t.deadline = shiftDate(t.deadline, n); });
      toast(`Échéances décalées de ${n > 0 ? '+' : ''}${n} jour(s)`, 'ok'); break;
    }
    case 'archive': { const ok = list.filter(canArchive); if (ok.length < list.length) toast(NO_RIGHT + ' : ' + (list.length - ok.length) + ' tâche(s) non archivée(s)', 'err'); ok.forEach(archiveTask); if (ok.length) toast(ok.length + ' tâche(s) archivée(s)', 'ok'); SEL.clear(); break; }
    case 'delete': if (await deleteTasks(list)) SEL.clear(); return renderView();
    case 'all': $$('#view-' + VSEC() + ' .task-row').forEach((r) => SEL.add(r.dataset.id)); return renderView();
    case 'none': SEL.clear(); return renderView();
    default: return;
  }
  commit();
});
$('#bulk').addEventListener('change', (e) => {
  const v = e.target.value; if (!v) return;
  const list = selTasks();
  if (e.target.id === 'bulk-theme') list.forEach((t) => { t.theme = v === '__none' ? '' : v; });
  if (e.target.id === 'bulk-prio') list.forEach((t) => { t.priority = +v; });
  if (e.target.id === 'bulk-who') list.forEach((t) => {
    const a = new Set(t.assignees || []);
    if (v === '__priv' || v === '__share') { if (v === '__priv') t.private = true; else delete t.private; return; }
    if (v === '__clear') a.clear();
    else if (v.slice(1) === '__hier') hierIds().forEach((h) => (v[0] === '+' ? a.add(h) : a.delete(h)));
    else if (v[0] === '+') a.add(v.slice(1)); else a.delete(v.slice(1));
    t.assignees = [...a];
  });
  if (e.target.id === 'bulk-date') list.forEach((t) => { const time = U.hasTime(t.deadline) ? t.deadline.slice(10) : ''; if (t.start && t.deadline) { const d = U.days(U.parse(t.deadline), U.parse(v)); t.start = shiftDate(t.start, d); } t.deadline = v + time; });
  if (e.target.id === 'bulk-tag') { const g = v.trim().replace(/^@/, ''); if (g) list.forEach((t) => { t.tags = [...new Set([...(t.tags || []), g])]; }); }
  e.target.value = '';
  commit();
});

// ---- barre de saisie rapide
const quick = $('#quick-in');
function quickPreview() {
  const r = U.parseQuick(quick.value, D.settings);
  const chips = [];
  if (quick.value.trim()) {
    if (r.deadline) chips.push(`📅 ${U.fmtDate(r.deadline, { weekday: 'short', day: 'numeric', month: 'short' })}${U.hasTime(r.deadline) ? ' ' + r.deadline.slice(11, 16) : ''}`);
    if (r.themeName) chips.push('🏷 ' + U.esc(r.themeName) + (r.theme ? '' : ' <small>(nouveau thème)</small>'));
    r.tags.forEach((g) => chips.push('@' + U.esc(g)));
    if (r.priority) chips.push(`<span class="prio p${r.priority}">⚑</span> ${PRIO[r.priority].l}`);
    if (!canAssign()) r.assignees = [];
    r.assignees.forEach((id) => chips.push('👤 ' + U.esc(memberName(id))));
    r.unknownPeople.forEach((n) => chips.push(`<span style="color:var(--late)">👤 ${U.esc(n)} ?</span>`));
    if (r.recur) chips.push('🔁 ' + U.esc(U.recurLabel(r.recur)));
    if (r.myDay) chips.push('☀ Ma journée');
  }
  $('#quick-pv').innerHTML = chips.map((c) => `<span class="chip">${c}</span>`).join('');
  return r;
}
quick.addEventListener('input', quickPreview);
quick.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { quick.value = ''; quickPreview(); quick.blur(); }
  if (e.key !== 'Enter') return;
  const r = quickPreview(); if (!r.title) return;
  if (r.unknownPeople.length) toast(`Personne inconnue : ${r.unknownPeople.join(', ')} — ajoutez-la dans Configuration → Équipe`, 'err');
  const t = { id: U.uid(), title: r.title, description: '', theme: r.theme || TF.theme || '', priority: r.priority, tags: [...r.tags], assignees: r.assignees.length ? r.assignees : (TF.person && TF.person[0] !== '_' && canAssign() ? [TF.person] : (TF.person === '__me' || currentView === 'mytasks') && D.settings.me && canAssign() ? [D.settings.me] : []), ...(SHM() && ((D.settings.shared || {}).privateDefault || currentView === 'mails') ? { private: true } : {}), start: TODAY(), deadline: r.deadline || '', progress: 0, done: false, archived: false, createdAt: new Date().toISOString(), source: 'manuel' };
  if (!r.theme && r.themeName) { const th = { id: 'th-' + U.uid(), name: r.themeName, color: PALETTE[D.settings.themes.length % PALETTE.length] }; D.settings.themes.push(th); t.theme = th.id; toast(`🏷 Nouveau thème « ${r.themeName} » créé`, 'ok'); }
  if (t.deadline && t.deadline.slice(0, 10) < t.start) t.start = t.deadline.slice(0, 10);
  if (r.recur) { t.recur = r.recur; t.recurIndex = 0; t.start = r.deadline.slice(0, 10); }
  if (r.myDay || currentView === 'myday') t.myDay = TODAY();
  D.tasks.push(t); quick.value = ''; quickPreview(); commit();
  toast('＋ « ' + t.title + ' » ajoutée', 'ok');
});

// ---- filtres
$('#btn-new-task').onclick = () => editTask();
$('#btn-tpl').onclick = (e) => openTemplateMenu(e.currentTarget);
$('#task-search').oninput = (e) => { TF.q = e.target.value; renderTasks(); };
$('#task-theme-filter').onchange = (e) => { TF.theme = e.target.value; renderTasks(); };
$('#task-tag-filter').onchange = (e) => { TF.tag = e.target.value; renderTasks(); };
$('#task-prio-filter').onchange = (e) => { TF.prio = e.target.value; renderTasks(); };
$('#task-person-filter').onchange = (e) => { TF.person = e.target.value; renderTasks(); };
$('#task-clear').onclick = () => { Object.assign(TF, { status: 'all', q: '', theme: '', tag: '', prio: '', person: '' }); $('#task-search').value = ''; renderTasks(); };
$('#task-saved').onchange = async (e) => {
  const v = e.target.value; e.target.value = '';
  if (v === '__save') {
    const name = await promptBox('Nom du filtre', 'Ex. : Urgent travail', '');
    if (!name) return renderTasks();
    (D.settings.savedFilters = D.settings.savedFilters || []).push({ id: U.uid(), name, f: { status: TF.status, q: TF.q, theme: TF.theme, tag: TF.tag, prio: TF.prio, person: TF.person, sort: TF.sort, dir: TF.dir } });
    commit(); toast('Filtre « ' + name + ' » enregistré', 'ok'); return;
  }
  const f = (D.settings.savedFilters || []).find((x) => x.id === v);
  if (f) { Object.assign(TF, { person: '' }, f.f); $('#task-search').value = TF.q || ''; renderTasks(); toast('Filtre « ' + f.name + ' » appliqué'); }
};
$('#btn-archive-done').onclick = async () => {
  const done = D.tasks.filter((t) => t.done && !t.archived && inScope(t, TASK_SCOPE()) && canArchive(t));
  if (!done.length) return toast('Aucune tâche terminée à archiver');
  if (!(await confirmBox(`Archiver ${done.length} tâche(s) terminée(s) ?`, 'Archiver'))) return;
  done.forEach(archiveTask);
  commit(); toast(done.length + ' tâche(s) archivée(s)', 'ok');
};
function promptBox(title, placeholder, value) {
  return new Promise((res) => {
    let done = false;
    openModal({
      title, body: `<input type="text" id="pb-in" placeholder="${U.esc(placeholder)}" value="${U.esc(value || '')}" style="width:100%">`,
      footer: '<button class="btn" data-close>Annuler</button><button class="btn primary" id="pb-ok">OK</button>',
      onMount: (m) => {
        const ok = () => { done = true; const v = $('#pb-in', m).value.trim(); closeModal(); res(v); };
        $('#pb-ok', m).onclick = ok;
        $('#pb-in', m).onkeydown = (e) => { if (e.key === 'Enter') ok(); };
        $$('[data-close]', m).forEach((b) => b.addEventListener('click', () => { if (!done) res(null); }));
      }
    });
  });
}

// ============================================================ Modèles de tâches
function templateFrom(x, subsList) {
  const dl = U.parse(x.deadline), st = U.parse(x.start);
  return {
    title: x.title, description: x.description || '', theme: x.theme || '', priority: x.priority || 0, tags: [...(x.tags || [])],
    steps: (x.steps || []).map((s) => ({ text: s.text })), color: x.color, barStyle: x.barStyle, milestone: !!x.milestone,
    durationDays: dl && st ? Math.max(0, U.days(st, dl)) : 0, time: U.hasTime(x.deadline) ? x.deadline.slice(11, 16) : '',
    remindersRel: (x.reminders || []).map((r) => U.reminderOffset(x.deadline, r.at)).filter((v) => v != null),
    attachments: [...(x.attachments || [])], assignees: [...(x.assignees || [])],
    subs: (subsList || []).filter((c) => c.title && c.title.trim()).map((c) => ({ title: c.title, assignees: [...(c.assignees || [])], startOff: dl && c.start ? U.days(dl, U.parse(c.start)) : null, endOff: dl && c.deadline ? U.days(dl, U.parse(c.deadline)) : null }))
  };
}
function openTemplateMenu(anchor) {
  const tpls = D.settings.templates || [];
  ctx.innerHTML = `<div class="pop-title">Nouvelle tâche depuis un modèle</div>${tpls.length ? tpls.map((t) => `<button class="pop-item" data-tpl="${t.id}">🧩 ${U.esc(t.name)}<small style="color:var(--muted);margin-left:6px">${(t.data.steps || []).length ? (t.data.steps.length + ' étape(s)') : ''}</small></button>`).join('') : '<div class="status-line" style="padding:4px 8px">Aucun modèle. Ouvrez une tâche puis « Enregistrer comme modèle ».</div>'}`;
  const r = anchor.getBoundingClientRect();
  ctx.hidden = false; ctx.style.left = r.left + 'px'; ctx.style.top = (r.bottom + 6) + 'px';
  ctx.onclick = (e) => {
    const b = e.target.closest('[data-tpl]'); if (!b) return;
    const tp = tpls.find((x) => x.id === b.dataset.tpl); hideCtx(); if (!tp) return;
    const d = tp.data; const start = new Date();
    const dl = U.addDays(start, d.durationDays || 0);
    editTask(null, {
      title: d.title, description: d.description, theme: d.theme, priority: d.priority, tags: [...(d.tags || [])], color: d.color, barStyle: d.barStyle, milestone: d.milestone,
      steps: (d.steps || []).map((s) => ({ id: U.uid(), text: s.text, done: false })), start: U.iso(start), deadline: U.iso(dl) + (d.time ? 'T' + d.time : ''),
      reminders: (d.remindersRel || []).map((m) => { const base = U.parse(U.iso(dl) + 'T' + (d.time || '09:00')); const x = new Date(base - m * 60000); return { id: U.uid(), at: U.iso(x) + 'T' + String(x.getHours()).padStart(2, '0') + ':' + String(x.getMinutes()).padStart(2, '0') }; }),
      attachments: [...(d.attachments || [])], assignees: [...(d.assignees || [])],
      _subs: (d.subs || []).map((c) => ({ id: U.uid(), title: c.title, description: '', theme: d.theme, priority: 0, tags: [], steps: [], reminders: [], attachments: [], notes: [], assignees: [...(c.assignees || [])], start: c.startOff != null ? U.iso(U.addDays(dl, c.startOff)) : U.iso(start), deadline: c.endOff != null ? U.iso(U.addDays(dl, c.endOff)) : '', progress: 0, done: false, archived: false, createdAt: new Date().toISOString(), source: 'manuel', _new: true }))
    });
  };
}

// ============================================================ Fiche tâche
const clone = (o) => JSON.parse(JSON.stringify(o));
function newTaskBase(preset) {
  const extra = {};
  if (SHM() && ((D.settings.shared || {}).privateDefault || currentView === 'mails')) extra.private = true;
  if (currentView === 'mytasks' && D.settings.me && !(preset && preset.assignees) && canAssign()) extra.assignees = [D.settings.me];
  if (preset && preset.assignees && !canAssign(preset)) preset = { ...preset, assignees: [] };
  preset = { ...extra, ...(preset || {}) };
  return { id: U.uid(), title: '', description: '', theme: TF.theme || (D.settings.themes[0] || {}).id || '', priority: 0, tags: [], steps: [], reminders: [], attachments: [], notes: [], start: TODAY(), deadline: U.iso(U.addDays(new Date(), 7)), progress: 0, done: false, archived: false, createdAt: new Date().toISOString(), source: 'manuel', ...(preset || {}) };
}
const PRESET_OF = (r) => {
  if (!r) return 'semaine';
  if (r.freq === 'day' && r.skipNonWorking) return 'ouvre';
  const f = U.FREQ_PRESETS.find(([, , p]) => p && p.freq === r.freq && p.interval === (+r.interval || 1) && !p.skipNonWorking);
  return f ? f[0] : 'perso';
};

function editTask(t, preset) {
  const isNew = !t;
  const x = clone(t || newTaskBase(preset));
  ['steps', 'reminders', 'attachments', 'notes', 'tags', 'assignees'].forEach((k) => { x[k] = x[k] || []; });
  const wasRecurring = !!(t && t.recur && t.recur.enabled);
  const before = t ? clone(t) : null;
  const dl = (x.deadline || '').slice(0, 10), tm = U.hasTime(x.deadline) ? x.deadline.slice(11, 16) : '';
  // sous-tâches : copie de travail (enregistrée avec la fiche)
  let subs = t ? kidsOf(t).map(clone) : [];
  if (x._subs) { subs = x._subs; delete x._subs; }
  const removedSubs = [];
  let openAfter = null;
  const canHaveKids = !x.parentId;
  const canBeChild = !subs.length;
  const parentChoices = D.tasks.filter((p) => !p.archived && !p.parentId && p.id !== x.id);
  let tab = subs.length ? 'subs' : 'steps';
  const m = openModal({
    title: isNew ? 'Nouvelle tâche' : 'Modifier la tâche', wide: true,
    body: `<div class="tf-grid">
      <div class="tf-left">
        <label class="field"><span>Intitulé *</span><input type="text" id="f-title" value="${U.esc(x.title)}" maxlength="300"></label>
        <label class="field"><span>Description</span><textarea id="f-desc" rows="3">${U.esc(x.description || '')}</textarea></label>
        <div class="grid3">
          <label class="field"><span>Début</span><input type="date" id="f-start" value="${(x.start || '').slice(0, 10)}"></label>
          <label class="field"><span>Échéance</span><input type="date" id="f-dl" value="${dl}"></label>
          <label class="field"><span>Heure (facultatif)</span><input type="time" id="f-tm" value="${tm}"></label>
        </div>
        <div class="status-line" id="f-nw"></div>
        <div class="grid3">
          <label class="field"><span>Thème</span><select id="f-theme">${themeOptions(x.theme, true, '', true)}</select></label>
          <label class="field"><span>Priorité</span><select id="f-prio">${PRIO.map((p) => `<option value="${p.v}" ${(x.priority || 0) === p.v ? 'selected' : ''}>${p.v ? '⚑ ' : ''}${p.l}</option>`).join('')}</select></label>
          <label class="field"><span>Étiquettes</span><input type="text" id="f-tags" list="f-taglist" value="${U.esc((x.tags || []).join(', '))}" placeholder="client, urgent…"><datalist id="f-taglist">${allTags().map((g) => `<option value="${U.esc(g)}">`).join('')}</datalist></label>
        </div>
        <div class="field"><span>👥 Attribuée à</span><div class="who-pick" id="f-who">${activeTeam().length || hier().length ? activeTeam().map((mb) => `<button type="button" class="whob ${x.assignees.includes(mb.id) ? 'on' : ''}" data-mid="${mb.id}" title="${U.esc(mb.role || '')}">${U.avatar(mb, 20)} ${U.esc(mb.name)}</button>`).join('') + (hier().length ? `<span class="who-sep"></span><button type="button" class="whob hgrp ${hierIds().every((h) => x.assignees.includes(h)) ? 'on' : ''}" data-hgroup title="Attribuer à toute la hiérarchie">🏛 Hiérarchie</button>${hier().map((h) => `<button type="button" class="whob ${x.assignees.includes(h.id) ? 'on' : ''}" data-mid="${h.id}" title="${U.esc((h.level || '') + ' ' + (h.role || ''))}">${U.avatar(h, 20)} ${U.esc(h.name)}</button>`).join('')}` : '') + (U.groups(D.settings).length ? `<span class="who-sep"></span>${U.groups(D.settings).map((g) => `<button type="button" class="whob grp ${x.assignees.includes(g.id) ? 'on' : ''}" data-mid="${g.id}" style="--c:${g.color || '#64748b'}" title="Groupe : ${U.esc(U.groupMembers(D.settings, g.id).map((mm) => mm.name).join(', '))}">👥 ${U.esc(g.name)}</button>`).join('')}` : '') : '<span class="status-line" style="margin:0">Aucune équipe définie — <a href="#" id="f-team">composer l\'équipe dans la Configuration</a></span>'}</div><div class="who-ab" id="f-whoab"></div></div>
        ${canBeChild && parentChoices.length ? `<label class="field"><span>🧩 Sous-tâche de</span><select id="f-parent"><option value="">— Aucune : c'est une tâche principale —</option>${parentChoices.map((p) => `<option value="${p.id}" ${x.parentId === p.id ? 'selected' : ''}>${U.esc(p.title)}</option>`).join('')}</select></label>` : ''}
        <label class="field"><span>Avancement : <b id="f-pv">${x.progress || 0}%</b> <small id="f-pauto" style="color:var(--muted)"></small></span><input type="range" id="f-prog" min="0" max="100" step="5" value="${x.progress || 0}" style="accent-color:var(--accent)"></label>
        <div class="field"><span>Couleur et aspect de la barre (Gantt)</span><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><label class="chk"><input type="checkbox" id="f-cc" ${x.color ? 'checked' : ''}> Couleur personnalisée</label><input type="color" id="f-color" value="${x.color || colorOf(x.theme)}" class="color-in"><select id="f-bstyle"><option value="">Aspect par défaut</option>${BAR_STYLES.map(([k, l]) => `<option value="${k}" ${x.barStyle === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
        <div class="chk-row">
          <label class="chk"><input type="checkbox" id="f-ms" ${x.milestone ? 'checked' : ''}> ◆ Jalon</label>
          <label class="chk"><input type="checkbox" id="f-myday" ${x.myDay === TODAY() ? 'checked' : ''}> ☀ Ma journée</label>
          ${x.noteFor ? '<span class="chk" style="color:var(--muted)">🏛📝 Note pour la hiérarchie</span>' : `<label class="chk" title="Crée une sous-tâche « ${U.esc(NA().title)} » attribuée au groupe hiérarchie"><input type="checkbox" id="f-note" ${x.noteAssoc ? 'checked' : ''}> 📝 Note associée</label>`}
          <label class="chk"><input type="checkbox" id="f-done" ${x.done ? 'checked' : ''}> ✔ Terminée</label>
          ${SHM() ? `<label class="chk" title="Une tâche privée reste dans votre espace personnel : l'équipe ne la voit pas"><input type="checkbox" id="f-priv" ${x.private ? 'checked' : ''} ${x.mailId ? 'disabled' : ''}> 🔒 Privée</label>` : ''}
        </div>
        ${!isNew && whoMeta(t) ? `<div class="meta-line">${whoMeta(t)}</div>` : ''}
      </div>
      <div class="tf-right">
        <div class="tabs" id="f-tabs"></div>
        <div class="tab-body" id="f-tab"></div>
      </div></div>`,
    footer: `${isNew ? '' : `${canDelete(t, 'tasks') ? '<button class="btn danger" id="f-del">Supprimer</button>' : ''}${canArchive(t) ? '<button class="btn" id="f-arch">Archiver</button>' : ''}${SHM() && !t.private ? '<button class="btn" id="f-hist" title="Qui a modifié cette tâche et quand">🕘 Historique</button>' : ''}`}${x.mailId ? '<button class="btn" id="f-mail">📧 Ouvrir le mail</button>' : ''}<button class="btn" id="f-tpl" title="Réutiliser cette tâche comme modèle">🧩 Enregistrer comme modèle</button><div class="spacer"></div><button class="btn" data-close>Annuler</button><button class="btn primary" id="f-ok">${isNew ? 'Créer' : 'Enregistrer'}</button>`
  });

  if (!canAssign(x)) {
    $$('#f-who .whob', m).forEach((b) => { b.disabled = true; });
    $('#f-who', m).insertAdjacentHTML('afterend', '<div class="status-line" style="margin:2px 0 6px">🔒 Seuls les responsables attribuent les tâches d\'équipe.</div>');
  }
  if (!isNew && SHM()) {
    const props = pendingProps(t.id);
    if (t.pendingApproval || props.length) $('.tf-left', m).insertAdjacentHTML('afterbegin', `<div class="appr-box">${t.pendingApproval ? `⏳ <b>Nouvelle tâche proposée par ${U.esc(t._cby || '?')}</b>, en attente d'approbation.` : ''}${props.map((p) => `<div>⏳ <b>${U.esc(p.by)}</b> propose (${fmtWhen(p.at)}) : ${propDiff(p)}</div>`).join('')}${isMgr() ? `<div class="btns" style="margin-top:6px"><button class="btn small primary" id="f-appr">✅ Approuver</button><button class="btn small" id="f-rej">❌ Refuser…</button></div>` : needsApproval() ? '<div class="status-line" style="margin:4px 0 0">Vos modifications seront ajoutées à la proposition.</div>' : ''}</div>`);
    const fa2 = $('#f-appr', m), fr2 = $('#f-rej', m);
    if (fa2) fa2.onclick = () => { closeModal(); decide(t.pendingApproval ? [...pendingProps(t.id), ...PROPS().filter((p) => p.type === 'ajout' && p.target === t.id && p.status === 'pending')] : pendingProps(t.id), 'approved'); };
    if (fr2) fr2.onclick = async () => { const c = await promptBox('Motif du refus (facultatif, visible par l\'auteur)', '', ''); if (c === null) return; closeModal(); decide(pendingProps(t.id), 'rejected', c); };
  }
  if (needsApproval() && !isNew && !(t.pendingApproval && t._cu === SH().user)) $('#f-ok', m).textContent = '📨 Proposer la modification';
  $('#f-who', m).addEventListener('click', (e) => {
    const b = e.target.closest('.whob');
    if (b && b.dataset.hgroup !== undefined) { const on = !b.classList.contains('on'); b.classList.toggle('on', on); hierIds().forEach((id) => { const hb = $(`#f-who [data-mid="${id}"]`, m); if (hb) hb.classList.toggle('on', on); }); return; }
    if (b) { b.classList.toggle('on'); const g = $('#f-who [data-hgroup]', m); if (g) g.classList.toggle('on', hierIds().every((id) => $(`#f-who [data-mid="${id}"]`, m)?.classList.contains('on'))); return; }
    if (e.target.id === 'f-team') { e.preventDefault(); closeModal(); cfgGoto('cf-team'); }
    absWarn();
  });
  const absWarn = () => {
    const box = $('#f-whoab', m); if (!box) return;
    const ids = U.expandAssignees(D.settings, $$('#f-who .whob.on', m).map((b) => b.dataset.mid));
    const a = $('#f-start', m).value || $('#f-dl', m).value, b = $('#f-dl', m).value || a;
    box.innerHTML = a ? ids.map((id) => absencesOf(id, a, b).map((ab) => `⚠ ${U.esc(memberName(id))} : ${U.esc(absType(ab.type).label.toLowerCase())} ${absPeriod(ab)}`).join('<br>')).filter(Boolean).join('<br>') : '';
  };
  ['#f-start', '#f-dl'].forEach((sel) => $(sel, m).addEventListener('change', absWarn));
  setTimeout(absWarn, 0);
  const fh = $('#f-hist', m); if (fh) fh.onclick = () => showHistory({ id: t.id }, '🕘 Historique de « ' + t.title + ' »');
  const readMain = () => {
    if (canAssign(x)) x.assignees = $$('#f-who .whob.on', m).map((b) => b.dataset.mid);
    const pv = $('#f-priv', m); if (pv) { if (pv.checked) x.private = true; else delete x.private; }
    const ps = $('#f-parent', m); if (ps) { if (ps.value) x.parentId = ps.value; else delete x.parentId; }
    let start = $('#f-start', m).value, d = $('#f-dl', m).value;
    if (start && d && start > d) [start, d] = [d, start];
    const time = $('#f-tm', m).value;
    Object.assign(x, {
      title: $('#f-title', m).value.trim(), description: $('#f-desc', m).value.trim(), start, deadline: d ? (time ? d + 'T' + time : d) : '',
      theme: $('#f-theme', m).value, priority: +$('#f-prio', m).value, progress: +$('#f-prog', m).value, milestone: $('#f-ms', m).checked,
      tags: [...new Set($('#f-tags', m).value.split(/[,;]/).map((s) => s.trim().replace(/^@/, '')).filter(Boolean))]
    });
    if ($('#f-cc', m).checked) x.color = $('#f-color', m).value; else delete x.color;
    if ($('#f-bstyle', m).value) x.barStyle = $('#f-bstyle', m).value; else delete x.barStyle;
  };
  const refreshAuto = () => {
    const n = x.steps.length;
    if (n) { const p = Math.round((x.steps.filter((s) => s.done).length / n) * 100); $('#f-prog', m).value = p; $('#f-pv', m).textContent = p + '%'; }
    $('#f-prog', m).disabled = !!n;
    $('#f-pauto', m).textContent = n ? '(calculé à partir des étapes)' : '';
  };
  const refreshNW = () => {
    const d = $('#f-dl', m).value; const nw = d ? U.nonWorking(d, D.settings.calendar) : null;
    $('#f-nw', m).innerHTML = nw ? `<span style="color:${nw.color}">⚠ L'échéance tombe un jour non travaillé : ${U.esc(nw.label)}</span>` : '';
  };

  function drawTabs() {
    const r = x.recur && x.recur.enabled;
    const doneSubs = subs.filter((c) => c.done).length;
    const T = [...(canHaveKids && !$('#f-parent', m)?.value ? [['subs', `🧩 Sous-tâches${subs.length ? ` (${doneSubs}/${subs.length})` : ''}`]] : []), ['steps', `☑ Étapes${x.steps.length ? ` (${x.steps.filter((s) => s.done).length}/${x.steps.length})` : ''}`], ['recur', `🔁 Récurrence${r ? ' ✓' : ''}`], ['rem', `🔔 Rappels${x.reminders.length ? ` (${x.reminders.length})` : ''}`], ['att', `📎 Pièces jointes${x.attachments.length ? ` (${x.attachments.length})` : ''}`], ['notes', `💬 Notes${x.notes.length ? ` (${x.notes.length})` : ''}`]];
    $('#f-tabs', m).innerHTML = T.map(([k, l]) => `<button class="tab ${tab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('');
    const body = $('#f-tab', m);
    if (tab === 'subs') {
      const whoSel = (sel, attr) => `<select ${attr} ${canAssign(x) ? '' : 'disabled title="Seuls les responsables attribuent"'}><option value="">— personne —</option>${activeTeam().map((mb) => `<option value="${mb.id}" ${sel === mb.id ? 'selected' : ''}>${U.esc(mb.name)}</option>`).join('')}${U.groups(D.settings).map((g) => `<option value="${g.id}" ${sel === g.id ? 'selected' : ''}>👥 ${U.esc(g.name)}</option>`).join('')}${hier().length ? `<option value="__hier" ${sel === '__hier' ? 'selected' : ''}>🏛 Hiérarchie (groupe)</option>${hier().map((h) => `<option value="${h.id}" ${sel === h.id ? 'selected' : ''}>🏛 ${U.esc(h.name)}</option>`).join('')}` : ''}</select>`;
      body.innerHTML = `<div class="subs-ed">
        ${subs.length ? `<div class="sub-row head"><span></span><span>Sous-tâche</span><span>Responsable</span><span>Échéance</span><span>%</span><span></span></div>` : ''}
        ${subs.map((c, i) => `<div class="sub-row ${c.done ? 'done' : ''}" data-si="${i}">
          <input type="checkbox" data-sf="done" ${c.done ? 'checked' : ''} title="Terminée">
          <input type="text" data-sf="title" value="${U.esc(c.title)}">
          <span class="sub-who">${(() => { const hg = hierIds().length && hierIds().every((h) => (c.assignees || []).includes(h)); const rest = (c.assignees || []).filter((a) => !hg || !hierIds().includes(a)); return whoSel(hg ? '__hier' : rest[0] || '', 'data-sf="who"') + ((hg ? rest.length : rest.length - 1) > 0 ? `<small>+${hg ? rest.length : rest.length - 1}</small>` : ''); })()}</span>
          <input type="date" data-sf="deadline" value="${(c.deadline || '').slice(0, 10)}">
          <input type="number" data-sf="progress" min="0" max="100" step="5" value="${c.progress || 0}">
          <span class="sub-acts"><button class="icon-btn" data-sopen title="Enregistrer et ouvrir la fiche complète de la sous-tâche">↗</button><button class="icon-btn" data-srm title="Supprimer">✕</button></span>
        </div>`).join('')}
        <div class="sub-row new"><span>＋</span><input type="text" id="sub-new" placeholder="Nouvelle sous-tâche (Entrée)"><span class="sub-who">${whoSel('', 'id="sub-new-who"')}</span><input type="date" id="sub-new-dl" value="${$('#f-dl', m).value || ''}"><span></span><span></span></div>
      </div>
      <div class="status-line">${ST().autoProgress ? 'L\'avancement de la tâche est la moyenne de ses sous-tâches. ' : ''}${ST().autoComplete ? 'Quand toutes les sous-tâches sont terminées, la tâche l\'est aussi. ' : ''}Chaque sous-tâche a son responsable et ses dates (début modifiable dans sa fiche ↗), et apparaît dans la liste, le Kanban, le calendrier et le Gantt.${activeTeam().length ? '' : ' <b>Astuce :</b> composez votre équipe dans la Configuration pour attribuer les sous-tâches.'}</div>`;
    } else if (tab === 'steps') {
      body.innerHTML = `<div class="steps-ed">${x.steps.map((s, i) => `<div class="step-ed" data-i="${i}"><input type="checkbox" data-sd ${s.done ? 'checked' : ''}><input type="text" data-st value="${U.esc(s.text)}"><button class="icon-btn" data-up title="Monter">↑</button><button class="icon-btn" data-rm title="Supprimer">✕</button></div>`).join('')}</div>
        <input type="text" id="st-new" placeholder="＋ Nouvelle étape (Entrée)" style="width:100%;margin-top:6px">
        <div class="status-line">L'avancement est calculé automatiquement à partir des étapes cochées. Toutes cochées = tâche terminée.</div>`;
    } else if (tab === 'recur') {
      const rr = x.recur || { enabled: false, start: dlOrToday(), freq: 'week', interval: 1, weekdays: [U.parse(dlOrToday()).getDay()], monthMode: 'date', end: { type: 'never' }, workdaysOnly: false };
      x.recur = rr;
      const pre = PRESET_OF(rr);
      const st = U.parse(rr.start) || new Date();
      const nth = Math.ceil(st.getDate() / 7);
      body.innerHTML = `<label class="chk big"><input type="checkbox" id="r-on" ${rr.enabled ? 'checked' : ''}> Tâche récurrente</label>
        <div class="recur-box" ${rr.enabled ? '' : 'hidden'}>
          <div class="frow"><label>Date de début</label><input type="date" id="r-start" value="${rr.start}"></div>
          <div class="frow"><label>Récurrence</label><select id="r-preset">${U.FREQ_PRESETS.map(([k, l]) => `<option value="${k}" ${pre === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
          <div class="frow" ${pre === 'perso' ? '' : 'hidden'} id="r-custom"><label>Tous les</label><input type="number" id="r-int" min="1" max="365" value="${rr.interval || 1}"><select id="r-unit">${[['day', 'jour(s)'], ['week', 'semaine(s)'], ['month', 'mois'], ['year', 'an(s)']].map(([k, l]) => `<option value="${k}" ${rr.freq === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
          <div class="frow" ${rr.freq === 'week' ? '' : 'hidden'}><label>Jours</label><div class="wd">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<label class="wdb ${(rr.weekdays || []).includes(d) ? 'on' : ''}"><input type="checkbox" data-wd="${d}" ${(rr.weekdays || []).includes(d) ? 'checked' : ''}>${U.DAY_NAMES[d].slice(0, 3)}</label>`).join('')}</div></div>
          <div class="frow" ${rr.freq === 'month' ? '' : 'hidden'}><label>Chaque mois</label><select id="r-mm">
            <option value="date" ${rr.monthMode === 'date' ? 'selected' : ''}>le ${st.getDate()}</option>
            <option value="nth" ${rr.monthMode === 'nth' ? 'selected' : ''} ${nth > 4 ? 'disabled' : ''}>le ${nth === 1 ? '1er' : nth + 'e'} ${U.DAY_NAMES[st.getDay()]}</option>
            <option value="last" ${rr.monthMode === 'last' ? 'selected' : ''}>le dernier ${U.DAY_NAMES[st.getDay()]}</option>
            <option value="lastday" ${rr.monthMode === 'lastday' ? 'selected' : ''}>le dernier jour du mois</option></select></div>
          <div class="frow"><label>Fin de récurrence</label><div class="end-opts">
            <label class="chk"><input type="radio" name="r-end" value="never" ${rr.end.type === 'never' ? 'checked' : ''}> Jamais</label>
            <label class="chk"><input type="radio" name="r-end" value="date" ${rr.end.type === 'date' ? 'checked' : ''}> Le <input type="date" id="r-endd" value="${rr.end.date || ''}"></label>
            <label class="chk"><input type="radio" name="r-end" value="count" ${rr.end.type === 'count' ? 'checked' : ''}> Après <input type="number" id="r-endn" min="1" max="999" value="${rr.end.count || 10}" style="width:70px"> fois</label></div></div>
          <div class="frow"><label class="chk"><input type="checkbox" id="r-wd" ${rr.workdaysOnly ? 'checked' : ''} ${rr.skipNonWorking ? 'disabled' : ''}> Si la date tombe un jour non travaillé (week-end, férié, congé, RTT), la reporter au jour ouvré suivant</label></div>
          <div class="recur-next" id="r-next"></div>
          <div class="status-line">À chaque fois que vous cochez une occurrence, la suivante est créée automatiquement. Les occurrences futures apparaissent en pointillé dans le planning et le calendrier.</div>
        </div>`;
      drawNext();
    } else if (tab === 'rem') {
      body.innerHTML = `<div class="rem-list">${x.reminders.length ? x.reminders.map((r, i) => `<div class="rem" data-i="${i}">🔔 <input type="datetime-local" data-ra value="${r.at}"><input type="text" data-rn value="${U.esc(r.note || '')}" placeholder="Note (facultatif)"><button class="icon-btn" data-rm title="Supprimer">✕</button></div>`).join('') : '<div class="status-line">Aucun rappel personnalisé. Les rappels généraux (J-7, J-1…) restent actifs.</div>'}</div>
        <div class="btns"><button class="btn small" data-q="60">1 h avant</button><button class="btn small" data-q="day0">Le jour même 9 h</button><button class="btn small" data-q="day1">La veille 9 h</button><button class="btn small" data-q="day2">2 jours avant</button><button class="btn small" data-q="week">1 semaine avant</button><button class="btn small" data-q="free">＋ Date libre</button></div>`;
    } else if (tab === 'att') {
      body.innerHTML = `<div class="att-list">${x.attachments.length ? x.attachments.map((a, i) => `<div class="att" data-i="${i}"><span class="li">${LINK_ICONS[a.type] || '📄'}</span><div class="ln"><b>${U.esc(a.name)}</b><small>${U.esc(a.target)}</small></div><button class="icon-btn" data-open title="Ouvrir">↗</button><button class="icon-btn" data-rm title="Retirer">✕</button></div>`).join('') : ''}</div>
        <div class="drop-hint" id="att-drop">Glissez ici des fichiers ou dossiers<br>ou <button class="btn small" id="att-file">Fichier…</button> <button class="btn small" id="att-dir">Dossier…</button> <button class="btn small" id="att-web">Lien web…</button></div>`;
    } else {
      body.innerHTML = `<textarea id="n-new" rows="3" placeholder="Ajouter une note de suivi… (Ctrl+Entrée)"></textarea><div class="btns" style="margin:6px 0 10px"><button class="btn small primary" id="n-add">Ajouter la note</button></div>
        <div class="notes">${x.notes.slice().reverse().map((n) => `<div class="note" data-nid="${n.id}"><div class="nh">${new Date(n.at).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}<button class="icon-btn" data-rm title="Supprimer">✕</button></div><div class="nb">${U.esc(n.text).replace(/\n/g, '<br>')}</div></div>`).join('') || '<div class="status-line">Aucune note.</div>'}</div>`;
    }
  }
  const dlOrToday = () => $('#f-dl', m).value || TODAY();
  function readRecur() {
    const r = x.recur; if (!r) return;
    const q = (s) => $(s, m);
    if (!q('#r-on')) return;
    r.enabled = q('#r-on').checked;
    r.start = q('#r-start').value || dlOrToday();
    const pre = q('#r-preset').value;
    const p = (U.FREQ_PRESETS.find(([k]) => k === pre) || [])[2];
    delete r.skipNonWorking;
    if (p) Object.assign(r, { freq: p.freq, interval: p.interval }, p.skipNonWorking ? { skipNonWorking: true } : {});
    else { r.freq = q('#r-unit').value; r.interval = Math.max(1, +q('#r-int').value || 1); }
    r.weekdays = $$('[data-wd]', m).filter((c) => c.checked).map((c) => +c.dataset.wd);
    if (r.freq === 'week' && !r.weekdays.length) r.weekdays = [U.parse(r.start).getDay()];
    r.monthMode = q('#r-mm').value;
    const et = ($$('[name="r-end"]', m).find((c) => c.checked) || {}).value || 'never';
    r.end = { type: et, date: q('#r-endd').value, count: Math.max(1, +q('#r-endn').value || 1) };
    r.workdaysOnly = q('#r-wd').checked;
  }
  function drawNext() {
    const el = $('#r-next', m); if (!el || !x.recur || !x.recur.enabled) return;
    const occ = []; let guard = 0;
    for (let k = 0; occ.length < 6 && guard++ < 50; k++) {
      const o = U.recurOccurrence(x.recur, k, D.settings.calendar, occ.length ? occ[occ.length - 1].date : null);
      if (!o) break; occ.push(o); k = o.k;
    }
    el.innerHTML = occ.length ? `<b>Prochaines dates :</b> ` + occ.map((o) => { const nw = U.nonWorking(o.date, D.settings.calendar); return `<span class="chip" ${nw ? `title="${U.esc(nw.label)}" style="--hexbg:${U.hexA(nw.color, .2)}"` : ''}>${o.date.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: '2-digit' })}</span>`; }).join(' ') + ` <span style="color:var(--muted)">— ${U.esc(U.recurLabel(x.recur))}</span>` : '<span style="color:var(--late)">Aucune date ne correspond à cette règle.</span>';
  }

  drawTabs(); refreshAuto(); refreshNW();
  $('#f-tabs', m).onclick = (e) => { const b = e.target.closest('[data-tab]'); if (!b) return; if (tab === 'recur') readRecur(); tab = b.dataset.tab; drawTabs(); };
  $('#f-color', m).oninput = () => { $('#f-cc', m).checked = true; };
  $('#f-prog', m).oninput = (e) => { $('#f-pv', m).textContent = e.target.value + '%'; };
  $('#f-dl', m).onchange = refreshNW;
  if ($('#f-parent', m)) $('#f-parent', m).onchange = () => { if (tab === 'subs') tab = 'steps'; drawTabs(); };
  // ---- interactions des onglets
  const addSub = () => {
    const inp = $('#sub-new', m); const title = inp && inp.value.trim(); if (!title) return;
    const who = $('#sub-new-who', m).value;
    const whoIds = who === '__hier' ? [...hierIds()] : who ? [who] : [];
    subs.push({ id: U.uid(), title, description: '', theme: $('#f-theme', m).value, priority: 0, tags: [], steps: [], reminders: [], attachments: [], notes: [], assignees: whoIds, start: $('#f-start', m).value || TODAY(), deadline: $('#sub-new-dl', m).value || '', progress: 0, done: false, archived: false, createdAt: new Date().toISOString(), source: 'manuel', _new: true });
    drawTabs(); setTimeout(() => { const n = $('#sub-new', m); if (n) n.focus(); const w = $('#sub-new-who', m); if (w) w.value = who; }, 10);
  };
  $('#f-tab', m).addEventListener('input', (e) => {
    const el = e.target;
    const sr = el.closest('[data-si]');
    if (sr && el.dataset.sf === 'title') subs[+sr.dataset.si].title = el.value;
    if (el.dataset.st !== undefined) x.steps[+el.closest('.step-ed').dataset.i].text = el.value;
    if (el.dataset.ra !== undefined) x.reminders[+el.closest('.rem').dataset.i].at = el.value;
    if (el.dataset.rn !== undefined) x.reminders[+el.closest('.rem').dataset.i].note = el.value;
  });
  $('#f-tab', m).addEventListener('change', (e) => {
    const el = e.target;
    const sr = el.closest('[data-si]');
    if (sr && el.dataset.sf) {
      const c = subs[+sr.dataset.si]; const f = el.dataset.sf;
      if (f === 'done') { c.done = el.checked; if (c.done) { c.progressBefore = c.progress; c.progress = 100; c.doneAt = new Date().toISOString(); } else { c.progress = c.progressBefore != null && c.progressBefore < 100 ? c.progressBefore : 0; delete c.doneAt; } drawTabs(); }
      else if (f === 'who') { c.assignees = el.value === '__hier' ? [...hierIds()] : el.value ? [el.value] : []; }
      else if (f === 'start' || f === 'deadline') { const time = f === 'deadline' && U.hasTime(c.deadline) ? c.deadline.slice(10) : ''; c[f] = el.value ? el.value + time : ''; }
      else if (f === 'progress') { c.progress = Math.max(0, Math.min(100, +el.value || 0)); if (c.progress === 100 && !c.done) { c.done = true; c.doneAt = new Date().toISOString(); drawTabs(); } }
      return;
    }
    if (el.dataset.sd !== undefined) { x.steps[+el.closest('.step-ed').dataset.i].done = el.checked; refreshAuto(); drawTabs(); return; }
    if (tab === 'recur') {
      if (el.id === 'r-start') x.recur.start = el.value;
      readRecur();
      if (el.id === 'r-preset' || el.id === 'r-on' || el.id === 'r-unit' || el.id === 'r-start') { drawTabs(); return; }
      if (el.dataset.wd !== undefined) el.parentElement.classList.toggle('on', el.checked);
      drawNext();
    }
  });
  $('#f-tab', m).addEventListener('keydown', (e) => {
    if (e.target.id === 'sub-new' && e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); addSub(); return; }
    if (e.target.closest && e.target.closest('.sub-row') && e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); return; }
    if (e.target.id === 'st-new' && e.key === 'Enter' && e.target.value.trim()) { e.preventDefault(); e.stopPropagation(); x.steps.push({ id: U.uid(), text: e.target.value.trim(), done: false }); refreshAuto(); drawTabs(); setTimeout(() => $('#st-new', m).focus(), 10); }
    if (e.target.id === 'n-new' && e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); $('#n-add', m).click(); }
    if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.stopPropagation();
  });
  $('#f-tab', m).addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const row = b.closest('[data-i]'); const i = row ? +row.dataset.i : -1;
    if (tab === 'subs') {
      const si = +(b.closest('[data-si]') || {}).dataset?.si;
      if (b.dataset.srm !== undefined) { const [c] = subs.splice(si, 1); if (c && !c._new) removedSubs.push(c.id); drawTabs(); }
      if (b.dataset.sopen !== undefined) { const c = subs[si]; if (c) { openAfter = c.id; ok(); } }
      return;
    }
    if (tab === 'steps') {
      if (b.dataset.rm !== undefined) x.steps.splice(i, 1);
      if (b.dataset.up !== undefined && i > 0) [x.steps[i - 1], x.steps[i]] = [x.steps[i], x.steps[i - 1]];
      refreshAuto(); drawTabs();
    } else if (tab === 'rem') {
      if (b.dataset.rm !== undefined) x.reminders.splice(i, 1);
      if (b.dataset.q) {
        const d = $('#f-dl', m).value || TODAY(); const time = $('#f-tm', m).value || '09:00';
        const base = U.parse(d + 'T' + time); let at;
        const fmt = (z) => U.iso(z) + 'T' + String(z.getHours()).padStart(2, '0') + ':' + String(z.getMinutes()).padStart(2, '0');
        if (b.dataset.q === '60') at = fmt(new Date(base - 3600000));
        else if (b.dataset.q === 'free') { const n = new Date(Date.now() + 3600000); n.setMinutes(0); at = fmt(n); }
        else { const back = { day0: 0, day1: 1, day2: 2, week: 7 }[b.dataset.q]; const z = U.addDays(U.parse(d), -back); z.setHours(9, 0); at = fmt(z); }
        x.reminders.push({ id: U.uid(), at });
      }
      drawTabs();
    } else if (tab === 'att') {
      if (b.dataset.rm !== undefined) { x.attachments.splice(i, 1); drawTabs(); }
      else if (b.dataset.open !== undefined) { const r = await api.openLink(x.attachments[i]); if (!r.ok) toast('Impossible d\'ouvrir : ' + r.error, 'err'); }
      else if (b.id === 'att-file' || b.id === 'att-dir') {
        const ps = await api.pickFiles(b.id === 'att-dir');
        for (const p of ps) { const l = await linkFromPath(p); delete l.fromShortcut; x.attachments.push({ id: U.uid(), ...l, name: l.name || p.split(/[\\/]/).pop() }); }
        drawTabs();
      } else if (b.id === 'att-web') {
        const url = await promptBoxInline('Adresse web', 'https://…');
        if (url) x.attachments.push({ id: U.uid(), name: url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60), target: /^[a-z]+:/i.test(url) ? url : 'https://' + url, type: 'web' });
        drawTabs();
      }
    } else if (tab === 'notes') {
      if (b.id === 'n-add') { const v = $('#n-new', m).value.trim(); if (v) { x.notes.push({ id: U.uid(), at: new Date().toISOString(), text: v }); drawTabs(); } }
      if (b.dataset.rm !== undefined) { const id = b.closest('[data-nid]').dataset.nid; x.notes = x.notes.filter((n) => n.id !== id); drawTabs(); }
    }
  });
  // glisser-déposer de pièces jointes
  $('#f-tab', m).addEventListener('dragover', (e) => { if (tab === 'att') { e.preventDefault(); const d = $('#att-drop', m); if (d) d.classList.add('over'); } });
  $('#f-tab', m).addEventListener('drop', async (e) => {
    if (tab !== 'att') return; e.preventDefault();
    for (const f of e.dataTransfer.files) { const p = api.pathForFile(f); if (!p) continue; const l = await linkFromPath(p); delete l.fromShortcut; x.attachments.push({ id: U.uid(), ...l, name: l.name || p.split(/[\\/]/).pop() }); }
    const url = (e.dataTransfer.getData('text/uri-list') || '').split(/\r?\n/).find((s) => /^https?:/i.test(s));
    if (!e.dataTransfer.files.length && url) x.attachments.push({ id: U.uid(), name: url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60), target: url, type: 'web' });
    drawTabs();
  });
  // petite saisie sans fermer la fiche
  function promptBoxInline(label, ph) {
    return new Promise((res) => {
      const body = $('#f-tab', m);
      const div = document.createElement('div'); div.className = 'inline-prompt';
      div.innerHTML = `<input type="text" placeholder="${ph}" style="flex:1"><button class="btn small primary">OK</button><button class="btn small">Annuler</button>`;
      body.appendChild(div);
      const inp = $('input', div); inp.focus();
      const end = (v) => { div.remove(); res(v); };
      inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') end(inp.value.trim()); if (e.key === 'Escape') end(''); };
      const [okB, noB] = $$('button', div); okB.onclick = () => end(inp.value.trim()); noB.onclick = () => end('');
    });
  }

  // ---- enregistrement
  async function ok() {
    readMain(); if (tab === 'recur') readRecur();
    if (!x.title) { $('#f-title', m).focus(); return toast('L\'intitulé est obligatoire', 'err'); }
    x.steps = x.steps.filter((s) => s.text.trim());
    x.reminders = x.reminders.filter((r) => r.at);
    if (x.recur && !x.recur.enabled) { if (!wasRecurring) delete x.recur; }
    if (x.recur && x.recur.enabled) {
      if (!x.deadline) x.deadline = x.recur.start;
      if (isNew || !wasRecurring) {
        // la première occurrence = la date de début de récurrence (ou la suivante valide)
        const first = U.recurOccurrence(x.recur, 0, D.settings.calendar);
        if (first) {
          const time = U.hasTime(x.deadline) ? x.deadline.slice(10) : '';
          const durDays = x.start && x.deadline ? Math.max(0, U.days(U.parse(x.start), U.parse(x.deadline))) : 0;
          x.deadline = U.iso(first.date) + time; x.start = U.iso(U.addDays(first.date, -durDays)); x.recurIndex = first.k;
        }
      }
      x.seriesId = x.seriesId || x.id;
    }
    // modification d'une série : cette occurrence ou toute la série ?
    if (wasRecurring && x.recur && x.recur.enabled && !isNew) {
      const changedContent = ['title', 'description', 'theme', 'priority', 'color', 'barStyle', 'milestone'].some((k) => (before[k] ?? '') !== (x[k] ?? '')) || JSON.stringify((before.steps || []).map((s) => s.text)) !== JSON.stringify(x.steps.map((s) => s.text)) || JSON.stringify(before.tags || []) !== JSON.stringify(x.tags);
      if (changedContent) {
        const all = await choiceBox('Tâche récurrente', 'Appliquer ces modifications à :', [['one', 'Cette occurrence seulement'], ['all', 'Toute la série (occurrences futures)']]);
        if (!all) return;
        if (all === 'all') x.recur.template = templateFrom(x);
        else if (!x.recur.template) x.recur.template = templateFrom(before);
        if (!$('#modal-bg').classList.contains('open')) { /* la boîte de choix a fermé la fiche : on termine ici */ }
      }
    }
    if (x.recur && x.recur.enabled && x.recur.template) {
      // règle de date/durée toujours issue de la tâche courante
      const dlD = U.parse(x.deadline), stD = U.parse(x.start);
      x.recur.template.durationDays = dlD && stD ? Math.max(0, U.days(stD, dlD)) : 0;
      x.recur.template.time = U.hasTime(x.deadline) ? x.deadline.slice(11, 16) : '';
    }
    x.myDay = $('#f-myday', m) && $('#f-myday', m).checked ? TODAY() : (x.myDay === TODAY() ? '' : x.myDay || '');
    const doneNow = $('#f-done', m).checked;
    if (x.steps.length && !doneNow) x.progress = Math.round((x.steps.filter((s) => s.done).length / x.steps.length) * 100);
    let target;
    if (!isNew) { // la tâche a pu être remplacée (mise à jour venue de l'équipe) pendant l'édition
      const live = D.tasks.find((k) => k.id === x.id);
      if (!live) { closeModal(); return toast('Cette tâche a été supprimée entre-temps par un responsable : modification non enregistrée', 'err'); }
      t = live;
    }
    if (isNew) { D.tasks.push(x); target = x; }
    else { Object.keys(t).forEach((k) => delete t[k]); Object.assign(t, x); target = t; }
    // sous-tâches
    if (!target.parentId) {
      D.tasks = D.tasks.filter((k) => !removedSubs.includes(k.id));
      for (const c of subs) {
        if (!c.title.trim()) continue;
        const ex = D.tasks.find((k) => k.id === c.id);
        delete c._new; c.parentId = target.id;
        if (ex) Object.assign(ex, c); else D.tasks.push(c);
      }
    }
    closeModal();
    // note associée
    const fn = $('#f-note', m);
    if (fn) {
      const want = fn.checked, had = !!(before && before.noteAssoc);
      if (want !== had || (want && !noteTaskOf(target))) await applyNote(target, want);
      const n = noteTaskOf(target);
      if (want && n && before && n.title === noteTitle(before)) n.title = noteTitle(target);
    }
    let pr = null;
    if (doneNow && !target.done) pr = setDone(target, true);
    else if (!doneNow && target.done) pr = setDone(target, false, true);
    else commit();
    if (openAfter) { await pr; const c = D.tasks.find((k) => k.id === openAfter); if (c) setTimeout(() => editTask(c), 60); }
  }
  $('#f-ok', m).onclick = ok;
  m.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.closest('.tf-left')) ok(); });
  $('#f-tpl', m).onclick = async () => {
    readMain(); if (tab === 'recur') readRecur();
    const tpl = templateFrom(x, subs);
    const name = x.title || 'Modèle';
    (D.settings.templates = D.settings.templates || []).push({ id: U.uid(), name, data: tpl });
    save(); toast('🧩 Modèle « ' + name + ' » enregistré (bouton ▾ à côté de « Nouvelle tâche »)', 'ok');
  };
  if (x.mailId) $('#f-mail', m).onclick = async () => { const r = await api.openMail(x.mailId); if (!r.ok) toast('Impossible d\'ouvrir le mail : ' + r.error, 'err'); };
  if (!isNew) {
    const fd = $('#f-del', m); if (fd) fd.onclick = async () => { closeModal(); deleteTasks([D.tasks.find((k) => k.id === t.id) || t]); };
    const fa = $('#f-arch', m); if (fa) fa.onclick = () => { const live = D.tasks.find((k) => k.id === t.id) || t; if (archiveTask(live) === false) return; closeModal(); commit(); toast('Tâche archivée', 'ok'); };
  }
}
function choiceBox(title, text, choices) {
  return new Promise((res) => {
    const prev = $('#modal').innerHTML ? { html: null } : null;
    const ov = document.createElement('div'); ov.className = 'modal-bg open'; ov.style.zIndex = 60;
    ov.innerHTML = `<div class="modal" style="width:440px"><header>${U.esc(title)}</header><div class="body">${text}<div class="choice-list">${choices.map(([k, l]) => `<button class="btn" data-k="${k}">${l}</button>`).join('')}</div></div><footer><button class="btn" data-k="">Annuler</button></footer></div>`;
    document.body.appendChild(ov);
    ov.onclick = (e) => { const b = e.target.closest('[data-k]'); if (!b) return; ov.remove(); res(b.dataset.k); };
    void prev;
  });
}

function renderSidePanel() {
  const sp = $('#side-panel');
  const o = D.settings.outlook;
  const now = new Date();
  const horizon = U.addDays(U.today(), 8);
  const meets = (D.meetings || []).filter((m) => new Date(m.end || m.start) >= now && new Date(m.start) < horizon).slice(0, 25);
  let html = `<div class="card"><div class="section-title">📅 Réunions à venir ${o.enabled ? `<button class="icon-btn" id="sp-sync" title="Synchroniser Outlook" style="margin-left:auto">⟳</button>` : ''}</div>`;
  if (!o.enabled) html += `<div class="empty" style="padding:16px">Liaison Outlook désactivée.<br><br><button class="btn small" id="sp-cfg">Configurer Outlook</button></div>`;
  else if (!meets.length) html += `<div class="empty" style="padding:16px">Aucune réunion dans les 7 prochains jours.${o.lastError ? `<div class="status-line err">${U.esc(o.lastError)}</div>` : ''}</div>`;
  else {
    let lastDay = '';
    for (const m of meets) {
      const d = U.iso(new Date(m.start));
      if (d !== lastDay) { lastDay = d; html += `<div class="day-sep">${U.days(now, new Date(m.start)) === 0 ? 'Aujourd\'hui' : U.days(now, new Date(m.start)) === 1 ? 'Demain' : U.fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' })}</div>`; }
      html += `<div class="meet"><div class="time">${m.allDay ? 'Journée' : U.fmtTime(m.start)}</div><div style="min-width:0"><div class="s">${U.esc(m.subject || '(sans objet)')}</div>${m.location ? `<div class="loc">📍 ${U.esc(m.location)}</div>` : ''}</div><button class="icon-btn add" data-mid="${U.esc(m.id)}" title="Créer une tâche à partir de cette réunion">＋</button></div>`;
    }
  }
  html += '</div>';
  // prochains jours non travaillés
  const nws = [];
  for (let i = 0; i < 45 && nws.length < 5; i++) { const d = U.addDays(U.today(), i); const nw = U.nonWorking(d, D.settings.calendar); if (nw && nw.type !== 'weekend') nws.push([d, nw]); }
  if (nws.length) html += `<div class="card"><div class="section-title">🌴 Prochains jours non travaillés</div>${nws.map(([d, nw]) => `<div class="meet"><div class="time" style="color:${nw.color};width:70px">${d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}</div><div class="s">${U.esc(nw.label)}</div></div>`).join('')}</div>`;
  sp.innerHTML = html;
  const c = $('#sp-cfg', sp); if (c) c.onclick = () => setView('config');
  const s = $('#sp-sync', sp); if (s) s.onclick = doSync;
  $$('[data-mid]', sp).forEach((b) => b.onclick = () => meetingToTask(b.dataset.mid));
}
function meetingToTask(id) {
  const m = D.meetings.find((x) => x.id === id); if (!m) return;
  const d = U.iso(new Date(m.start));
  editTask(null, { title: 'Préparer : ' + (m.subject || 'réunion'), description: `Réunion du ${U.fmtDate(d)}${m.allDay ? '' : ' à ' + U.fmtTime(m.start)}${m.location ? ' — ' + m.location : ''}`, start: U.iso(U.addDays(new Date(m.start), -3)), deadline: m.allDay ? d : d + 'T' + U.fmtTime(m.start), source: 'outlook' });
}
async function doSync() {
  toast('Synchronisation Outlook…');
  const r = await api.syncOutlook();
  if (r.ok) toast(`Outlook : ${r.count} rendez-vous récupérés${r.extra || ''}`, 'ok'); else toast('Outlook : ' + r.error, 'err');
}

// ============================================================ Gantt
const G = { anchor: null, from: null, to: null, weeks: null, cw: 32, labelW: 290, keepScroll: null, theme: '', group: 'none', person: '' };
const DAYS_FR = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];

function ganttReset() {
  G.weeks = G.weeks || D.settings.general.ganttWeeks || 4;
  G.anchor = G.anchor || U.mondayOf(new Date());
  G.from = U.addDays(G.anchor, -14);
  G.to = U.addDays(G.anchor, G.weeks * 7 + 28);
  G.keepScroll = 'anchor';
}

function ganttHTML(from, to, cw, exp) {
  const cal = D.settings.calendar;
  const nDays = U.days(from, to) + 1;
  const W = nDays * cw;
  const today = new Date();
  const showDone = $('#g-done').checked, showMeet = $('#g-meet').checked;
  if (!exp) TIPS.clear();

  // ---- en-têtes
  let weeks = '', days = '', bg = '';
  for (let i = 0; i < nDays; i++) {
    const d = U.addDays(from, i);
    const wd = d.getDay();
    const nw = U.nonWorking(d, cal);
    const we = !!nw;
    const tint = nw && nw.type !== 'weekend' ? `background:${U.hexA(nw.color, 0.2)};` : '';
    const td = U.days(d, today) === 0;
    const m1 = d.getDate() === 1;
    if (wd === 1 || i === 0) {
      const len = Math.min(i === 0 ? ((8 - wd) % 7 || 7) : 7, nDays - i);
      weeks += `<div class="g-week" style="width:${len * cw}px"><b>S${U.weekNumber(d)}</b> · ${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}${len * cw > 150 ? ' ' + d.getFullYear() : ''}</div>`;
    }
    days += `<div class="g-day ${we ? 'we' : ''} ${td ? 'td' : ''} ${m1 ? 'm1' : ''}" style="width:${cw}px;${td ? '' : tint}" title="${d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}${nw && nw.type !== 'weekend' ? ' — ' + U.esc(nw.label) : ''}">${cw >= 26 ? DAYS_FR[wd] : ''}<b>${d.getDate()}</b>${nw && nw.type !== 'weekend' ? `<i class="nwdot" style="background:${nw.color}"></i>` : ''}</div>`;
    bg += `<span class="${we ? 'we' : ''} ${m1 ? 'm1' : ''}" style="width:${cw}px;${tint}"></span>`;
  }
  const todayX = (U.days(from, today) + (today.getHours() + today.getMinutes() / 60) / 24) * cw;

  // ---- lignes
  const rows = [];
  renderScopeSel('gantt');
  let tasks = D.tasks.filter((t) => !t.archived && inScope(t, VSCOPE('gantt')) && (showDone || !t.done) && (!G.theme || t.theme === G.theme || (t.parentId && (parentOf(t) || {}).theme === G.theme)) && (G.group === 'person' || !G.person || personMatch(t, G.person) || kidsOf(t).some((k) => personMatch(k, G.person))));
  const byStart = (a, b) => (a.start || a.deadline || '9').localeCompare(b.start || b.deadline || '9') || (a.deadline || '9').localeCompare(b.deadline || '9');
  tasks.sort(byStart);
  const shownIds = new Set(tasks.map((t) => t.id));
  // sous-tâches affichées juste sous leur tâche principale
  const pushTask = (t) => {
    rows.push({ type: 'task', t, sub: false });
    tasks.filter((k) => k.parentId === t.id).sort(byStart).forEach((k) => rows.push({ type: 'task', t: k, sub: true }));
  };
  const topTasks = tasks.filter((t) => !t.parentId || !shownIds.has(t.parentId));
  if (G.group === 'person') {
    const people = [...activeTeam(), ...(hier().length ? [{ id: '__hier', name: '🏛 Hiérarchie', role: hier().map((h) => h.name).join(', '), color: '#8b5cf6' }] : []), { id: '__none', name: 'Non attribuées', color: '#64748b' }].filter((mb) => !G.person || G.person === mb.id || (G.person === '__me' && mb.id === D.settings.me) || (mb.id === '__hier' && (G.person === '__hier' || hierIds().includes(G.person))));
    for (const mb of people) {
      const lst = tasks.filter((t) => mb.id === '__none' ? !(t.assignees || []).length && !kidsOf(t).length : mb.id === '__hier' ? isHierTask(t) : U.concerns(D.settings, t, mb.id));
      if (!lst.length) continue;
      rows.push({ type: 'group', label: mb.name + (mb.role ? ' · ' + mb.role : ''), color: mb.color, av: mb.id !== '__none' && mb.id !== '__hier' ? U.avatar(mb, 18) : '', count: lst.length });
      lst.forEach((t) => rows.push({ type: 'task', t, sub: false, showParent: true }));
    }
  } else if (G.group === 'theme') {
    const order = [...D.settings.themes.map((t) => t.id), ''];
    for (const th of order) {
      const lst = topTasks.filter((t) => (U.themeOf(D.settings, t.theme) ? t.theme : '') === th);
      if (!lst.length) continue;
      rows.push({ type: 'group', label: U.themeOf(D.settings, th)?.name || 'Sans thème', color: colorOf(th) });
      lst.forEach(pushTask);
    }
  } else topTasks.forEach(pushTask);

  // réunions : répartition sur plusieurs couloirs
  let meetLanes = [];
  if (showMeet && D.meetings && D.meetings.length) {
    const inRange = D.meetings.filter((m) => { const s = new Date(m.start); return s >= from && s <= U.addDays(to, 1); });
    const byDay = {};
    for (const m of inRange) (byDay[U.iso(new Date(m.start))] = byDay[U.iso(new Date(m.start))] || []).push(m);
    const maxL = Math.min(4, Math.max(0, ...Object.values(byDay).map((a) => a.length)));
    meetLanes = Array.from({ length: maxL }, () => []);
    for (const lst of Object.values(byDay)) {
      lst.sort((a, b) => a.start.localeCompare(b.start));
      lst.forEach((m, i) => {
        if (i < maxL - 1 || lst.length <= maxL) meetLanes[i].push({ m });
        else if (i === maxL - 1) meetLanes[i].push({ more: lst.slice(maxL - 1) });
      });
    }
    if (meetLanes.length) {
      const head = [{ type: 'group', label: `Réunions Outlook (${inRange.length})`, color: 'var(--accent)' },
        ...meetLanes.map((lane, i) => ({ type: 'meet', lane, first: i === 0 }))];
      if (tasks.length && G.group === 'none') head.push({ type: 'group', label: `Tâches (${tasks.length})`, color: 'var(--muted)' });
      rows.unshift(...head);
    }
  }

  let lanes = '';
  let k = 0;
  const pos = (col) => `grid-row:${k + 2};grid-column:${col};`;
  for (const r of rows) {
    k++;
    if (r.type === 'group') {
      lanes += `<div class="g-label group" style="${pos(1)}">${r.av || `<i style="background:${r.color}"></i>`}${U.esc(r.label)}${r.count ? ` <small style="margin-left:auto">${r.count}</small>` : ''}</div><div class="g-lane group" style="${pos(2)}"></div>`;
    } else if (r.type === 'meet') {
      let blocks = '';
      for (const it of r.lane) {
        if (it.more) {
          const d0 = new Date(it.more[0].start);
          const x = U.days(from, d0) * cw;
          const id = 'mm' + k + '_' + x;
          TIPS.set(id, `<b>${it.more.length} autres réunions</b>` + it.more.map((m) => `<div>${m.allDay ? 'Journée' : U.fmtTime(m.start)} — ${U.esc(m.subject)}</div>`).join(''));
          blocks += `<div class="g-meet" data-tip="${id}" style="left:${x + 1}px;width:${cw - 2}px;text-align:center">+${it.more.length}</div>`;
          continue;
        }
        const m = it.m; const s = new Date(m.start); const e = new Date(m.end || m.start);
        const span = m.allDay ? Math.max(1, U.days(s, e)) : 1;
        const x = U.days(from, s) * cw;
        const id = 'm_' + m.id;
        TIPS.set(id, `<b>📅 ${U.esc(m.subject || '(sans objet)')}</b><div>${U.fmtDate(U.iso(s), { weekday: 'long', day: 'numeric', month: 'long' })}</div><div class="r">${m.allDay ? 'Toute la journée' : U.fmtTime(m.start) + ' – ' + U.fmtTime(m.end)}</div>${m.location ? `<div class="r">📍 ${U.esc(m.location)}</div>` : ''}`);
        blocks += `<div class="g-meet" data-tip="${id}" style="left:${x + 1}px;width:${span * cw - 2}px">${cw >= 40 && !m.allDay ? `<small>${U.fmtTime(m.start)}</small>` : ''}${U.esc(m.subject || '')}</div>`;
      }
      lanes += `<div class="g-label" style="${pos(1)}"><span class="nm" style="color:var(--muted)">${r.first ? '📅 Agenda' : ''}</span></div><div class="g-lane" style="${pos(2)}">${blocks}</div>`;
    } else {
      const t = r.t;
      const c = ganttColor(t);
      const st = U.status(t, D.settings.general.soonDays);
      let s = U.parse(t.start);
      const e = U.parse(t.deadline);
      if (!s && e) s = U.parse(t.createdAt ? U.iso(new Date(t.createdAt)) : t.deadline);
      if (s && e && s > e) s = new Date(e);
      const id = 't_' + t.id;
      TIPS.set(id, `<b>${U.esc(t.title)}</b>${t.description ? `<div class="r">${U.esc(t.description)}</div>` : ''}<div>Début : ${t.start ? U.fmtDate(t.start) : '—'}</div><div>Échéance : ${t.deadline ? U.fmtDate(t.deadline) + (U.hasTime(t.deadline) ? ' ' + t.deadline.slice(11, 16) : '') : '—'} <b style="display:inline;color:var(--${st === 'ok' || st === 'none' ? 'muted' : st === 'done' ? 'ok' : st})">${t.done ? '✔ terminée' : U.leftLabel(U.leftOf(t))}</b></div><div>Avancement : ${t.progress || 0}%</div>${(t.assignees || []).length ? `<div>👥 ${t.assignees.map((id) => U.esc(memberName(id))).join(', ')}</div>` : ''}${t.parentId && parentOf(t) ? `<div class="r">↳ sous-tâche de « ${U.esc(parentOf(t).title)} »</div>` : ''}${U.themeOf(D.settings, t.theme) ? `<div class="r">Thème : ${U.esc(U.themeOf(D.settings, t.theme).name)}</div>` : ''}<div class="r" style="margin-top:4px;font-size:11px">Glisser : déplacer · bords : début / fin · clic droit : couleur et aspect</div>`);
      let bar = '';
      const g = gs();
      const fmtD = (d) => d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
      // occurrences futures d'une tâche récurrente (pointillés)
      if (t.recur && t.recur.enabled && !t.recurSpawned && e) {
        const dur = s ? U.days(s, e) : 0;
        for (const o of U.recurBetween(t.recur, U.addDays(from, -dur), to, cal, (t.recurIndex || 0) + 1)) {
          if (U.iso(o.date) <= U.iso(e)) continue;
          const gid = 'gh_' + t.id + '_' + o.k;
          TIPS.set(gid, `<b>🔁 ${U.esc(t.title)}</b><div>Occurrence à venir : ${o.date.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</div><div class="r">${U.esc(U.recurLabel(t.recur))}</div>`);
          if (t.milestone) bar += `<div class="g-ms ghost" data-tip="${gid}" style="left:${U.days(from, o.date) * cw + cw / 2}px;--c:${c}"></div>`;
          else bar += `<div class="g-ghost" data-tip="${gid}" style="left:${U.days(from, o.date) * cw - dur * cw + 2}px;width:${(dur + 1) * cw - 4}px;--c:${c};--r:${g.radius}px"></div>`;
        }
      }
      if (t.milestone && e) {
        const x = U.days(from, e) * cw + cw / 2;
        bar += `<div class="g-ms ${st === 'late' ? 'late' : ''} ${t.done ? 'done' : ''}" data-id="${t.id}" data-tip="${id}" style="left:${x}px;--c:${c}"></div><div class="g-out" style="left:${x + 14}px">◆ ${U.esc(t.title)} · ${fmtD(e)}</div>`;
      } else if (s && e) {
        const x = U.days(from, s) * cw;
        const w = (U.days(s, e) + 1) * cw;
        const pct = t.progress || 0;
        const lbl = { 'titre-pct': `${U.esc(t.title)} · ${pct}%`, titre: U.esc(t.title), pct: pct + '%', dates: `${fmtD(s)} → ${fmtD(e)}`, 'titre-dates': `${U.esc(t.title)} · ${fmtD(s)} → ${fmtD(e)}`, aucun: '' }[g.label] ?? U.esc(t.title);
        const style = t.barStyle || g.style;
        bar += `<div class="g-bar s-${style} ${st === 'late' ? 'late' : ''} ${t.done ? 'done' : ''} ${g.shadow ? 'shadow' : ''} ${g.labelPos === 'apres' ? 'lbl-out' : ''}" data-id="${t.id}" data-tip="${id}" style="left:${x + 2}px;width:${w - 4}px;--c:${c};--cbg:${U.hexA(c, 0.28)};--cl:${U.hexA(c, 0.55)};--r:${g.radius}px">${g.showProgress ? `<b style="width:${pct}%"></b>` : ''}<i class="h hl" title="Déplacer le début"></i><i class="h hr" title="Déplacer la fin"></i>${lbl && g.labelPos !== 'apres' ? `<span>${lbl}</span>` : ''}</div>${lbl && g.labelPos === 'apres' ? `<div class="g-out" style="left:${x + w + 4}px">${lbl}</div>` : ''}`;
      } else if (s) {
        bar += `<div class="g-ms" data-id="${t.id}" data-tip="${id}" style="left:${U.days(from, s) * cw + cw / 2}px;--c:${c}"></div>`;
      }
      const gpar = r.showParent && t.parentId ? parentOf(t) : null;
      const gk = r.sub ? [] : kidsOf(t);
      lanes += `<div class="g-label ${r.sub ? 'sub' : ''}" data-edit="${t.id}" style="${pos(1)}">${r.sub ? '<span class="sub-ic">↳</span>' : ''}<i style="background:${c}"></i><span class="nm ${t.done ? 'done' : ''}" title="${U.esc(t.title)}${gpar ? ' (sous-tâche de ' + U.esc(gpar.title) + ')' : ''}">${t.priority ? prioFlag(t.priority) : ''}${t.milestone ? '◆ ' : ''}${gpar ? `<span class="gpar">${U.esc(gpar.title)} › </span>` : ''}${U.esc(t.title)}${t.recur && t.recur.enabled ? ' 🔁' : ''}${gk.length ? ` <span class="gk">🧩${gk.filter((k) => k.done).length}/${gk.length}</span>` : ''}</span>${avs(t, 16, 2)}<small style="color:var(--${st === 'late' ? 'late' : st === 'today' ? 'today' : 'muted'})">${t.done ? '✔' : t.deadline ? U.leftLabel(U.leftOf(t)) : ''}</small></div><div class="g-lane" style="${pos(2)}">${bar}</div>`;
    }
  }
  if (!rows.length) lanes = `<div class="g-label" style="grid-row:3;grid-column:1/3;position:static;justify-content:center;height:120px;color:var(--muted)">Aucune tâche à afficher.</div>`;

  const nRows = Math.max(1, rows.length);
  const html = `<div class="g-grid" style="grid-template-columns:${G.labelW}px ${W}px;grid-template-rows:28px 34px repeat(${nRows}, auto)">
      <div class="g-corner" style="grid-row:1/3;grid-column:1">${tasks.length} tâche(s)${exp ? '' : ' · ' + G.weeks + ' semaines'}</div>
      <div class="g-weeks" style="grid-row:1;grid-column:2">${weeks}</div>
      <div class="g-days" style="grid-row:2;grid-column:2">${days}</div>
      <div style="grid-column:2;grid-row:3/-1;position:relative;pointer-events:none"><div class="g-bg">${bg}</div>${todayX >= 0 && todayX <= W ? `<div class="g-today" style="left:${todayX}px"></div>` : ''}</div>
      ${lanes}
    </div>`;
  return { html, W, nRows, count: tasks.length };
}

function renderGantt() {
  if (!G.from) ganttReset();
  $$('#g-range button').forEach((b) => b.classList.toggle('on', +b.dataset.w === G.weeks));
  $('#g-theme').innerHTML = themeOptions(G.theme, true, 'Tous les thèmes');
  $('#g-group').value = G.group;
  $('#g-group option[value="person"]').hidden = !team().length && !hier().length;
  $('#g-person').innerHTML = personOptions(G.person); $('#g-person').hidden = !team().length && !hier().length;
  const box = $('#gantt');
  const avail = Math.max(400, box.clientWidth - G.labelW - 2);
  G.cw = Math.max(18, Math.floor(avail / (G.weeks * 7)));
  const cw = G.cw;
  const { html } = ganttHTML(G.from, G.to, cw, false);
  box.className = 'gantt h-' + gs().height;
  const prevLeft = box.scrollLeft, prevTop = box.scrollTop;
  box.innerHTML = html;
  if (G.keepScroll === 'anchor') box.scrollLeft = U.days(G.from, G.anchor) * cw;
  else if (typeof G.keepScroll === 'number') box.scrollLeft = G.keepScroll;
  else box.scrollLeft = prevLeft;
  box.scrollTop = prevTop;
  G.keepScroll = null;
  const nwTypes = ['ferie', 'vacances', 'repos', 'rtt'].map((k) => `<span><i style="--c:${U.NW_TYPES[k].color}"></i>${U.NW_TYPES[k].label}</span>`).join('');
  $('#g-legend').innerHTML = D.settings.themes.map((t) => `<span><i style="--c:${t.color}"></i>${U.esc(t.name)}</span>`).join('') + '<span style="opacity:.5">|</span>' + nwTypes +
    '<span style="margin-left:auto">◆ jalon · pointillés = récurrences à venir · bordure rouge = en retard · Maj + molette pour défiler</span>';
}

// ---- export PDF / PNG / impression du planning affiché
async function exportGanttView(kind) {
  const box = $('#gantt');
  const start = U.addDays(G.from, Math.floor(box.scrollLeft / G.cw));
  const days = G.weeks * 7;
  const end = U.addDays(start, days - 1);
  const cw = Math.max(16, Math.min(60, Math.floor((1700 - G.labelW) / days)));
  const { html, W } = ganttHTML(start, end, cw, true);
  const head = `<div class="export-head"><span>Planning du ${start.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })} au ${end.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</span><small>Mes Tâches · exporté le ${new Date().toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</small></div>`;
  const legend = `<div class="legend" style="padding:8px 18px;color:#475569">${$('#g-legend').innerHTML.replace(/<span style="margin-left:auto">.*?<\/span>/, '')}</div>`;
  const full = `${head}<div class="gantt h-${gs().height}" style="width:${G.labelW + W}px">${html}</div>${legend}`;
  // mesure de la hauteur réelle
  const probe = document.createElement('div');
  probe.style.cssText = `position:absolute;left:-100000px;top:0;width:${G.labelW + W}px`;
  probe.innerHTML = full; document.body.appendChild(probe);
  const height = probe.scrollHeight + 48; probe.remove();
  toast(kind === 'print' ? 'Préparation de l\'impression…' : 'Export en cours…');
  const ok = await api.exportGantt({ html: full, width: G.labelW + W + 4, height, kind, title: 'Planning' });
  renderGantt();
  if (ok && kind !== 'print') toast('Planning exporté', 'ok');
}
$('#g-export-btn').onclick = (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  ctx.innerHTML = `<div class="pop-title">Exporter le planning affiché</div><button class="pop-item" data-x="pdf">📄 PDF (une page)</button><button class="pop-item" data-x="png">🖼 Image PNG</button><button class="pop-item" data-x="print">🖨 Imprimer…</button><div class="status-line" style="padding:4px 8px">Période exportée : les ${G.weeks} semaines visibles, avec les filtres actuels.</div>`;
  ctx.hidden = false; ctx.style.left = Math.min(r.left, innerWidth - 320) + 'px'; ctx.style.top = (r.bottom + 6) + 'px';
  ctx.onclick = (ev) => { const b = ev.target.closest('[data-x]'); if (!b) return; hideCtx(); exportGanttView(b.dataset.x); };
};

// défilement infini
$('#gantt').addEventListener('scroll', () => {
  const box = $('#gantt');
  if (!G.from || currentView !== 'gantt') return;
  const cw = G.cw;
  if (box.scrollLeft + box.clientWidth > box.scrollWidth - cw * 4) {
    G.to = U.addDays(G.to, 28); G.keepScroll = box.scrollLeft; renderGantt();
  } else if (box.scrollLeft < cw * 2) {
    G.from = U.addDays(G.from, -28); G.keepScroll = box.scrollLeft + 28 * cw; renderGantt();
  }
}, { passive: true });
// molette sur l'en-tête → défilement horizontal
$('#gantt').addEventListener('wheel', (e) => {
  if (e.target.closest('.g-weeks, .g-days') && !e.shiftKey) { e.preventDefault(); $('#gantt').scrollLeft += e.deltaY; }
}, { passive: false });

$('#g-prev').onclick = () => { G.anchor = U.addDays(G.anchor, -7); ganttReset(); renderGantt(); };
$('#g-next').onclick = () => { G.anchor = U.addDays(G.anchor, 7); ganttReset(); renderGantt(); };
$('#g-today').onclick = () => { G.anchor = U.mondayOf(new Date()); ganttReset(); renderGantt(); };
$$('#g-range button').forEach((b) => b.onclick = () => {
  const box = $('#gantt');
  G.anchor = U.addDays(G.from, Math.floor(box.scrollLeft / G.cw)); G.weeks = +b.dataset.w; ganttReset(); renderGantt();
});
$('#g-theme').onchange = (e) => { G.theme = e.target.value; renderGantt(); };
$('#g-group').onchange = (e) => { G.group = e.target.value; renderGantt(); };
$('#g-person').onchange = (e) => { G.person = e.target.value; renderGantt(); };
$('#g-meet').onchange = () => renderGantt();
$('#g-done').onchange = () => renderGantt();
$('#g-new').onclick = () => editTask();
$('#g-look-btn').onclick = () => { if (look.hidden) openLook(); else look.hidden = true; };
window.addEventListener('resize', () => { if (currentView === 'gantt') { G.keepScroll = 'anchor'; G.anchor = U.addDays(G.from, Math.floor($('#gantt').scrollLeft / G.cw)); renderGantt(); } });

// clic / glisser des barres : corps = déplacer, bord gauche = début, bord droit = fin
let drag = null;
const shiftDate = (str, n) => { if (!str) return str; const d = U.parse(str); const time = U.hasTime(str) ? str.slice(10) : ''; return U.iso(U.addDays(d, n)) + time; };
function barDates(t) {
  let s = t.start || (t.createdAt ? U.iso(new Date(t.createdAt)) : t.deadline);
  if (t.deadline && s && s.slice(0, 10) > t.deadline.slice(0, 10)) s = t.deadline.slice(0, 10);
  return { s, e: t.deadline };
}
$('#gantt').addEventListener('mousedown', (e) => {
  hideCtx();
  const lab = e.target.closest('[data-edit]');
  if (lab && e.button === 0) { const t = D.tasks.find((x) => x.id === lab.dataset.edit); if (t) editTask(t); return; }
  const bar = e.target.closest('.g-bar, .g-ms');
  if (!bar || e.button !== 0) return;
  const t = D.tasks.find((x) => x.id === bar.dataset.id); if (!t) return;
  const r = bar.getBoundingClientRect();
  const edge = Math.min(10, r.width / 3);
  let mode = 'move';
  if (bar.classList.contains('g-bar')) {
    if (e.target.classList.contains('hl') || e.clientX < r.left + edge) mode = 'start';
    else if (e.target.classList.contains('hr') || e.clientX > r.right - edge) mode = 'end';
  }
  drag = { t, bar, x0: e.clientX, left0: parseFloat(bar.style.left), w0: parseFloat(bar.style.width) || 0, mode, moved: false, delta: 0, out: bar.nextElementSibling && bar.nextElementSibling.classList.contains('g-out') ? bar.nextElementSibling : null };
  document.body.classList.add('dragging-' + mode);
  e.preventDefault();
});
window.addEventListener('mousemove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x0;
  if (Math.abs(dx) > 4) drag.moved = true;
  if (!drag.moved) return;
  const cw = G.cw;
  const days = Math.round(dx / cw);
  const wDays = Math.round((drag.w0 + 4) / cw);
  // bornes : la barre garde au moins 1 jour
  if (drag.mode === 'start') drag.delta = Math.min(days, wDays - 1);
  else if (drag.mode === 'end') drag.delta = Math.max(days, 1 - wDays);
  else drag.delta = days;
  const b = drag.bar;
  if (drag.mode === 'move') b.style.left = (drag.left0 + drag.delta * cw) + 'px';
  else if (drag.mode === 'end') b.style.width = (drag.w0 + drag.delta * cw) + 'px';
  else { b.style.left = (drag.left0 + drag.delta * cw) + 'px'; b.style.width = (drag.w0 - drag.delta * cw) + 'px'; }
  if (drag.out) drag.out.style.left = (parseFloat(b.style.left) + parseFloat(b.style.width) + 6) + 'px';
  b.classList.add('dragged');
  // infobulle en direct avec les nouvelles dates
  const { s, e: en } = barDates(drag.t);
  const ns = drag.mode === 'end' ? s : shiftDate(s, drag.delta);
  const ne = drag.mode === 'start' ? en : shiftDate(en, drag.delta);
  const lbl = { move: '↔ Déplacer', start: '⇤ Début', end: '⇥ Échéance' }[drag.mode];
  tip.innerHTML = `<b>${lbl}${drag.delta ? ` (${drag.delta > 0 ? '+' : ''}${drag.delta} j)` : ''}</b>${ns ? U.fmtDate(ns, { weekday: 'short', day: 'numeric', month: 'short' }) : '…'} → ${ne ? U.fmtDate(ne, { weekday: 'short', day: 'numeric', month: 'short' }) : '…'}${ne && ns ? `<div class="r">${U.days(U.parse(ns), U.parse(ne)) + 1} jour(s)</div>` : ''}`;
  tip.hidden = false;
  tip.style.left = (e.clientX + 14) + 'px'; tip.style.top = (e.clientY + 18) + 'px';
});
window.addEventListener('mouseup', () => {
  if (!drag) return;
  const { t, moved, delta, mode } = drag; drag = null; 
  document.body.classList.remove('dragging-move', 'dragging-start', 'dragging-end');
  tip.hidden = true;
  if (!moved) return editTask(t);
  if (!delta) return renderGantt();
  const { s } = barDates(t);
  if (mode === 'move') { t.start = shiftDate(s, delta); if (t.deadline) t.deadline = shiftDate(t.deadline, delta); }
  else if (mode === 'start') t.start = shiftDate(s, delta);
  else t.deadline = shiftDate(t.deadline, delta);
  toast(`« ${t.title} » : ${t.start ? U.fmtDate(t.start) : '…'} → ${t.deadline ? U.fmtDate(t.deadline) : '…'}`, 'ok');
  save(); renderAll();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && drag) { drag = null; document.body.classList.remove('dragging-move', 'dragging-start', 'dragging-end'); tip.hidden = true; renderGantt(); } });

// ---- menu contextuel d'une barre : couleur, aspect, actions rapides
const BAR_STYLES = [['plein', 'Plein'], ['degrade', 'Dégradé'], ['raye', 'Rayé'], ['contour', 'Contour'], ['pastel', 'Pastel'], ['fin', 'Trait fin']];
const ctx = document.createElement('div'); ctx.id = 'g-ctx'; ctx.className = 'popover'; ctx.hidden = true; document.body.appendChild(ctx);
function hideCtx() { ctx.hidden = true; }
document.addEventListener('mousedown', (e) => { if (!ctx.hidden && !ctx.contains(e.target)) hideCtx(); });
$('#gantt').addEventListener('contextmenu', (e) => {
  const el = e.target.closest('.g-bar, .g-ms, [data-edit]'); if (!el) return;
  e.preventDefault();
  const t = D.tasks.find((x) => x.id === (el.dataset.id || el.dataset.edit)); if (!t) return;
  openBarMenu(t, e.clientX, e.clientY);
});
function openBarMenu(t, x, y) {
  tip.hidden = true;
  const cur = t.color || '';
  ctx.innerHTML = `<div class="pop-title">${U.esc(t.title)}</div>
    <div class="pop-sec">Couleur de la barre</div>
    <div class="swatches">${PALETTE.map((c) => `<button class="sw ${cur.toLowerCase() === c ? 'on' : ''}" data-color="${c}" style="--c:${c}" title="${c}"></button>`).join('')}
      <label class="sw custom" title="Autre couleur…" style="--c:${cur || '#888888'}">🎨<input type="color" id="ctx-color" value="${cur || colorOf(t.theme)}"></label></div>
    <button class="pop-item ${cur ? '' : 'on'}" data-color="">↺ Couleur du thème</button>
    <div class="pop-sec">Aspect de la barre</div>
    <div class="styles">${[['', 'Par défaut'], ...BAR_STYLES].map(([k, l]) => `<button class="st-opt ${(t.barStyle || '') === k ? 'on' : ''}" data-style="${k}"><span class="g-bar s-${k || gs().style}" style="--c:${taskColor(t)};--cbg:${U.hexA(taskColor(t), 0.28)};--cl:${U.hexA(taskColor(t), 0.55)};--r:${gs().radius}px;position:relative;left:0;top:0;width:54px"><b style="width:50%"></b></span>${l}</button>`).join('')}</div>
    <div class="pop-sec">Avancement</div>
    <div class="pcts">${[0, 25, 50, 75, 100].map((p) => `<button class="btn small ${(t.progress || 0) === p ? 'primary' : ''}" data-pct="${p}">${p}%</button>`).join('')}</div>
    <div class="pop-sep"></div>
    <button class="pop-item" data-act="edit">✎ Modifier la tâche…</button>
    <button class="pop-item" data-act="done">${t.done ? '↺ Marquer non terminée' : '✔ Marquer terminée'}</button>
    <button class="pop-item" data-act="look">🎨 Apparence de toutes les barres…</button>`;
  ctx.hidden = false;
  const r = ctx.getBoundingClientRect();
  ctx.style.left = Math.min(x, innerWidth - r.width - 8) + 'px';
  ctx.style.top = Math.min(y, innerHeight - r.height - 8) + 'px';
  ctx.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.color !== undefined) { t.color = b.dataset.color || undefined; if (!t.color) delete t.color; }
    else if (b.dataset.style !== undefined) { if (b.dataset.style) t.barStyle = b.dataset.style; else delete t.barStyle; }
    else if (b.dataset.pct !== undefined) { t.progress = +b.dataset.pct; if (t.progress === 100 && !t.done) { hideCtx(); return setDone(t, true); } if (t.progress < 100 && t.done) { hideCtx(); return setDone(t, false, true); } }
    else if (b.dataset.act === 'edit') { hideCtx(); return editTask(t); }
    else if (b.dataset.act === 'done') { hideCtx(); return setDone(t, !t.done); }
    else if (b.dataset.act === 'look') { hideCtx(); return openLook(); }
    commit(); openBarMenu(t, parseFloat(ctx.style.left), parseFloat(ctx.style.top));
  };
  $('#ctx-color', ctx).onchange = (e) => { t.color = e.target.value; commit(); openBarMenu(t, parseFloat(ctx.style.left), parseFloat(ctx.style.top)); };
}

// ---- panneau « Apparence » (réglages communs à toutes les barres, appliqués en direct)
const look = document.createElement('div'); look.id = 'g-look'; look.className = 'popover'; look.hidden = true; document.body.appendChild(look);
document.addEventListener('mousedown', (e) => { if (!look.hidden && !look.contains(e.target) && !e.target.closest('#g-look-btn')) look.hidden = true; });
function openLook() {
  const g = gs();
  const sel = (k, opts) => `<select data-g="${k}">${opts.map(([v, l]) => `<option value="${v}" ${String(g[k]) === String(v) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  look.innerHTML = `<div class="pop-title">🎨 Apparence des barres</div>
    <div class="lk"><label>Style</label>${sel('style', BAR_STYLES)}</div>
    <div class="lk"><label>Épaisseur</label>${sel('height', [['fine', 'Fine'], ['normale', 'Normale'], ['epaisse', 'Épaisse']])}</div>
    <div class="lk"><label>Coins arrondis</label><input type="range" min="0" max="15" value="${g.radius}" data-g="radius" data-num></div>
    <div class="lk"><label>Couleur selon</label>${sel('colorBy', [['theme', 'Le thème'], ['etat', 'L\'état (retard, bientôt…)']])}</div>
    <div class="lk"><label>Texte affiché</label>${sel('label', [['titre-pct', 'Titre + %'], ['titre', 'Titre'], ['titre-dates', 'Titre + dates'], ['dates', 'Dates'], ['pct', 'Pourcentage'], ['aucun', 'Aucun']])}</div>
    <div class="lk"><label>Position du texte</label>${sel('labelPos', [['dedans', 'Dans la barre'], ['apres', 'À droite de la barre']])}</div>
    <div class="lk"><label class="chk"><input type="checkbox" data-g="showProgress" ${g.showProgress ? 'checked' : ''}> Afficher l'avancement dans la barre</label></div>
    <div class="lk"><label class="chk"><input type="checkbox" data-g="shadow" ${g.shadow ? 'checked' : ''}> Ombre portée</label></div>
    <div class="pop-sep"></div>
    <div class="lk" style="justify-content:space-between"><button class="btn small" id="lk-reset">Réinitialiser</button><button class="btn small" id="lk-clear" title="Retirer les couleurs et styles définis tâche par tâche">Effacer les personnalisations</button></div>
    <div class="status-line" style="font-size:11.5px">Astuce : clic droit sur une barre pour changer sa couleur ou son style individuellement.</div>`;
  const btn = $('#g-look-btn').getBoundingClientRect();
  look.hidden = false;
  look.style.top = (btn.bottom + 6) + 'px';
  look.style.left = Math.min(btn.left, innerWidth - look.offsetWidth - 10) + 'px';
}
look.addEventListener('input', (e) => {
  const k = e.target.dataset.g; if (!k) return;
  const g = gs();
  g[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.dataset.num !== undefined ? +e.target.value : e.target.value;
  save(); renderGantt();
});
look.addEventListener('click', async (e) => {
  if (e.target.id === 'lk-reset') { D.settings.gantt = { ...GANTT_DEF }; save(); renderGantt(); openLook(); }
  if (e.target.id === 'lk-clear') {
    const n = D.tasks.filter((t) => t.color || t.barStyle).length;
    if (!n) return toast('Aucune barre personnalisée');
    D.tasks.forEach((t) => { delete t.color; delete t.barStyle; }); commit(); toast(n + ' barre(s) remise(s) par défaut', 'ok'); openLook();
  }
});

// ============================================================ Liens
const isShortcutPath = (p) => /\.(lnk|url|website)$/i.test(p || '');
/** Fichier ou dossier déposé/choisi → lien ; un raccourci (.lnk / .url) est remplacé par sa cible réelle. */
async function linkFromPath(p) {
  const r = isShortcutPath(p) ? await api.resolveShortcut(p) : null;
  if (r) return { ...r, fromShortcut: true };
  const isDir = await api.isDirectory(p);
  const name = p.split(/[\\/]/).pop().replace(/\.(exe|appref-ms|lnk|url)$/i, '');
  return { name, type: isDir ? 'dossier' : /\.(exe|bat|cmd|appref-ms|lnk)$/i.test(p) ? 'appli' : 'fichier', target: p, args: '', cwd: '' };
}
const LINK_ICONS = { dossier: '📁', fichier: '📄', appli: '🧩', web: '🌐' };
// ---- réglages d'affichage de la page Liens (taille, disposition, intitulés…)
const LV_DEF = { title: 'Liens utiles', layout: 'colonnes', size: 'normal', width: 320, cols: 0, sort: 'manuel', showTarget: false, showIcons: true, showCount: true, showEmpty: true, showHidden: false, noTheme: 'Sans thème', order: [], hidden: [], collapsed: [], wide: [], alias: {} };
/** Page de liens : 'perso' (Mes liens), 'commun' (Liens communs) ou 'all' (version seule). */
const LINK_SCOPE = () => (currentView === 'mylinks' ? 'perso' : SHM() ? 'commun' : 'all');
const LV_KEY = (sc) => ((sc || LINK_SCOPE()) === 'commun' ? 'linksViewCommon' : 'linksView');
const LV_TITLE = (sc) => ({ commun: 'Liens communs', perso: 'Mes liens' }[sc || LINK_SCOPE()] || 'Liens utiles');
const linkInScope = (l, sc) => { sc = sc || LINK_SCOPE(); return sc === 'all' || (sc === 'commun' ? !!l.common : !l.common); };
function lv(sc) {
  const key = LV_KEY(sc);
  const v = D.settings[key] && typeof D.settings[key] === 'object' ? D.settings[key] : (D.settings[key] = {});
  for (const k in LV_DEF) if (v[k] === undefined) v[k] = JSON.parse(JSON.stringify(LV_DEF[k]));
  ['order', 'hidden', 'collapsed', 'wide'].forEach((k) => { if (!Array.isArray(v[k])) v[k] = []; });
  if (!v.alias || typeof v.alias !== 'object') v.alias = {};
  if (!v.colOf || typeof v.colOf !== 'object') v.colOf = {};
  // 2.7 : disposition en colonnes libres et chemins masqués par défaut
  if (!v.mig27) { v.mig27 = true; v.showTarget = false; v.layout = 'colonnes'; }
  return v;
}
/** Nombre de colonnes affichées (fixe, ou selon la largeur de la fenêtre). */
function linkColCount(v) {
  if (+v.cols) return +v.cols;
  const w = $('#links-grid').clientWidth || ($('#main') || document.body).clientWidth - 60;
  return Math.max(1, Math.floor((w + 14) / ((Math.max(160, +v.width || 320)) + 14)));
}
let LINK_NCOL = 0;
addEventListener('resize', () => { if ((currentView === 'links' || currentView === 'mylinks') && lv().layout === 'colonnes' && linkColCount(lv()) !== LINK_NCOL) renderLinks(); });
const LV_SIZES = [['mini', 'Mini'], ['compact', 'Compacte'], ['normal', 'Normale'], ['grand', 'Grande']];
const toggleIn = (arr, id, on) => { const i = arr.indexOf(id); if (on && i < 0) arr.push(id); if (!on && i >= 0) arr.splice(i, 1); };
const linksTitle = (sc) => { const t = lv(sc).title; return !t || t === LV_DEF.title ? LV_TITLE(sc) : t; };
function applyLinksTitle() {
  $('#view-links h1').textContent = linksTitle();
  const nav = $('.nav[data-view="links"] .lbl'); if (nav) nav.textContent = linksTitle(SHM() ? 'commun' : 'all');
  const nav2 = $('.nav[data-view="mylinks"] .lbl'); if (nav2) nav2.textContent = SHM() ? linksTitle('perso') : 'Mes liens';
}
/** Encarts (un par thème + « Sans thème ») dans l'ordre choisi par l'utilisateur. */
function linkGroups(sc) {
  const v = lv(sc);
  const all = [...D.settings.themes.map((t) => ({ id: t.id, theme: t.name, color: t.color })), { id: '', theme: v.noTheme || LV_DEF.noTheme, color: '#64748b' }];
  all.forEach((g, i) => { g.name = v.alias[g.id] || g.theme; g.rank = v.order.indexOf(g.id) < 0 ? 1e4 + i : v.order.indexOf(g.id); });
  return all.sort((a, b) => a.rank - b.rank);
}
function moveGroup(id, to) {
  const v = lv(); const ids = linkGroups().map((g) => g.id);
  const from = ids.indexOf(id); if (from < 0) return;
  const tgt = typeof to === 'string' ? ids.indexOf(to) : -1; // déposé sur un encart : prend sa place
  ids.splice(from, 1);
  let at;
  if (to && typeof to === 'object') { const r = ids.indexOf(to.before ?? to.after); at = r < 0 ? ids.length : r + (to.after !== undefined ? 1 : 0); }
  else at = typeof to === 'number' ? Math.max(0, Math.min(ids.length, from + to)) : to === 'start' ? 0 : to === 'end' ? ids.length : tgt < 0 ? ids.length : tgt;
  ids.splice(at, 0, id); v.order = ids;
}
const linkShowsTarget = (l, v) => (l.showTarget === undefined ? v.showTarget : l.showTarget);
let linkQ = '';
function renderLinks() {
  const v = lv(); applyLinksTitle();
  const q = U.norm(linkQ);
  const grid = $('#links-grid');
  const masonry = v.layout === 'colonnes';
  grid.className = 'links-grid sz-' + v.size + (v.showIcons ? '' : ' no-ic') + (masonry ? ' masonry' : '');
  const ncol = LINK_NCOL = masonry ? linkColCount(v) : 0;
  grid.style.gridTemplateColumns = masonry ? `repeat(${ncol}, minmax(0, 1fr))` : +v.cols ? `repeat(${+v.cols}, minmax(0, 1fr))` : `repeat(auto-fill, minmax(${Math.max(160, +v.width || 320)}px, 1fr))`;
  const cols = Array.from({ length: ncol }, () => ({ html: '', h: 0 }));
  const list = D.links.filter((l) => linkInScope(l) && (!l.hidden || v.showHidden) && (!q || U.norm(l.name + ' ' + l.target).includes(q)));
  const nHid = D.links.filter((l) => linkInScope(l) && l.hidden).length, gHid = v.hidden.length;
  let html = '';
  for (const g of linkGroups()) {
    const gHidden = v.hidden.includes(g.id);
    if (gHidden && !v.showHidden) continue;
    let items = list.filter((l) => (U.themeOf(D.settings, l.theme) ? l.theme : '') === g.id);
    if (v.sort === 'nom') items = [...items].sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));
    if (!items.length && (g.id === '' || q || !v.showEmpty)) continue;
    const coll = v.collapsed.includes(g.id) && !q;
    const gh = `<div class="lgroup${coll ? ' coll' : ''}${gHidden ? ' lhid' : ''}" data-theme="${g.id}" style="--c:${g.color};--cbg:${U.hexA(g.color, 0.15)}${!masonry && v.wide.includes(g.id) && !+v.cols ? ';grid-column:span 2' : ''}">
      <h3 draggable="true" title="Glisser pour déplacer l'encart · double-clic pour renommer · clic droit pour les options"><button class="icon-btn gtog" data-gact="toggle" title="${coll ? 'Déplier' : 'Réduire'}">${coll ? '▸' : '▾'}</button><i></i><span class="gname">${U.esc(g.name)}${gHidden ? ' <em>(masqué)</em>' : ''}</span>${v.showCount ? `<small>${items.length}</small>` : '<small></small>'}<button class="icon-btn" data-gact="menu" title="Options de l'encart">⋯</button><button class="icon-btn" data-addto="${g.id}" title="Ajouter un lien dans ce thème">＋</button></h3>
      ${coll ? '' : items.map((l) => `<div class="link${l.hidden ? ' lhid' : ''}" draggable="true" data-id="${l.id}" title="${U.esc(l.target)}${l.args ? ' ' + U.esc(l.args) : ''}">
        ${v.showIcons ? `<div class="li">${U.esc(l.icon || LINK_ICONS[l.type] || '🔗')}</div>` : ''}
        <div class="ln"><b>${U.esc(l.name)}${l.hidden ? ' <em>(masqué)</em>' : ''}</b>${linkShowsTarget(l, v) ? `<small>${U.esc(l.target)}${l.args ? ' ' + U.esc(l.args) : ''}</small>` : ''}</div>
        <div class="acts"><button class="icon-btn" data-lact="edit" title="Modifier">✎</button>${canDelete(l, 'links') ? '<button class="icon-btn" data-lact="del" title="Supprimer">🗑</button>' : ''}</div>
      </div>`).join('') || '<div class="drop-hint" style="margin:10px;border-width:1px">Glissez un élément ici</div>'}
    </div>`;
    if (!masonry) { html += gh; continue; }
    // colonne choisie par l'utilisateur, sinon la moins remplie
    let c = v.colOf[g.id];
    c = c === undefined ? cols.reduce((best, x, i) => (x.h < cols[best].h ? i : best), 0) : Math.min(ncol - 1, Math.max(0, +c));
    cols[c].html += gh; cols[c].h += 1.6 + (coll ? 0 : Math.max(1, items.length));
  }
  if (masonry && cols.some((c) => c.html)) html = cols.map((c, i) => `<div class="lcol" data-col="${i}">${c.html}<div class="lcol-end" title="Déposez un encart ici pour le mettre en bas de cette colonne"></div></div>`).join('');
  if (!html) html = `<div class="empty card" style="grid-column:1/-1"><div class="big">🔗</div>Aucun lien${q ? ' ne correspond' : ''}.</div>`;
  if ((nHid || gHid) && !v.showHidden) html += `<div class="status-line" style="grid-column:1/-1">👁 ${[nHid ? nHid + ' lien(s) masqué(s)' : '', gHid ? gHid + ' encart(s) masqué(s)' : ''].filter(Boolean).join(' et ')} — <a href="#" id="lv-showhid" style="color:var(--accent2)">afficher</a></div>`;
  html += '<div class="drop-hint" id="drop-any" style="grid-column:1/-1">Déposez ici des dossiers, fichiers, applications (.exe / raccourcis) ou adresses web pour les ajouter</div>';
  grid.innerHTML = html;
}
$('#link-search').oninput = (e) => { linkQ = e.target.value; renderLinks(); };
$('#btn-new-link').onclick = () => editLink();
$('#btn-new-ltheme').onclick = async () => { const id = await newTheme(); if (id) renderLinks(); };
function placeCtx(x, y) { ctx.hidden = false; const r = ctx.getBoundingClientRect(); ctx.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px'; ctx.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px'; }
async function renameGroup(id) {
  const v = lv(); const g = linkGroups().find((x) => x.id === id); if (!g) return;
  const n = await promptBox('Intitulé de l\'encart (vide = nom du thème)', g.theme, v.alias[id] || '');
  if (n === null || n === undefined) return;
  if (n.trim() && n.trim() !== g.theme) v.alias[id] = n.trim(); else delete v.alias[id];
  save(); renderLinks();
}
function openGroupMenu(id, x, y) {
  const v = lv(); const g = linkGroups().find((z) => z.id === id); if (!g) return;
  const th = D.settings.themes.find((t) => t.id === id);
  const coll = v.collapsed.includes(id), wide = v.wide.includes(id), hid = v.hidden.includes(id);
  ctx.innerHTML = `<div class="pop-title">${U.esc(g.name)}</div>
    <button class="pop-item" data-g="toggle">${coll ? '▸ Déplier l\'encart' : '▾ Réduire l\'encart'}</button>
    ${v.layout === 'colonnes' ? '' : `<button class="pop-item" data-g="wide">${wide ? '⬌ Largeur simple' : '⬌ Largeur double'}</button>`}
    <div class="pop-sec">Position</div>
    ${v.layout === 'colonnes' ? '<button class="pop-item" data-g="colL">⇐ Colonne de gauche</button><button class="pop-item" data-g="colR">⇒ Colonne de droite</button>' : ''}
    <button class="pop-item" data-g="start">⇤ En premier</button>
    <button class="pop-item" data-g="prev">← Avant (gauche / haut)</button>
    <button class="pop-item" data-g="next">→ Après (droite / bas)</button>
    <button class="pop-item" data-g="end">⇥ En dernier</button>
    <div class="pop-sec">Intitulé</div>
    <button class="pop-item" data-g="rename">✎ Renommer l'encart…</button>
    ${v.alias[id] ? '<button class="pop-item" data-g="unalias">↺ Reprendre le nom du thème</button>' : ''}
    ${th ? `<label class="pop-item">🎨 Couleur du thème <input type="color" id="lg-color" value="${th.color}" style="float:right;width:34px;height:20px;border:0;padding:0;background:none"></label>` : ''}
    <div class="pop-sep"></div>
    <button class="pop-item" data-g="hide">${hid ? '👁 Afficher cet encart' : '🙈 Masquer cet encart'}</button>
    <button class="pop-item" data-g="add">＋ Ajouter un lien ici</button>
    <button class="pop-item" data-g="look">⚙ Affichage de la page…</button>`;
  placeCtx(x, y);
  ctx.onclick = (e) => {
    const b = e.target.closest('button[data-g]'); if (!b) return;
    const a = b.dataset.g; hideCtx();
    if (a === 'toggle') toggleIn(v.collapsed, id, !coll);
    else if (a === 'wide') toggleIn(v.wide, id, !wide);
    else if (a === 'start' || a === 'end') moveGroup(id, a);
    else if (a === 'colL' || a === 'colR') {
      $$('#links-grid .lcol').forEach((c) => $$(':scope > .lgroup', c).forEach((g) => { if (v.colOf[g.dataset.theme] === undefined) v.colOf[g.dataset.theme] = +c.dataset.col; }));
      const cur = +(v.colOf[id] ?? 0); v.colOf[id] = Math.max(0, Math.min(LINK_NCOL - 1, cur + (a === 'colR' ? 1 : -1)));
    }
    else if (a === 'prev') moveGroup(id, -1);
    else if (a === 'next') moveGroup(id, 1);
    else if (a === 'rename') return renameGroup(id);
    else if (a === 'unalias') delete v.alias[id];
    else if (a === 'hide') { toggleIn(v.hidden, id, !hid); if (!hid) toast('Encart masqué — « ⚙ Affichage » pour le réafficher'); }
    else if (a === 'add') return editLink(null, { theme: id });
    else if (a === 'look') return openLinksLook();
    save(); renderLinks();
  };
  const c = $('#lg-color', ctx); if (c) c.oninput = (e) => { th.color = e.target.value; save(); renderAll(); };
}
function openLinkMenu(l, x, y) {
  const v = lv(); const shows = linkShowsTarget(l, v);
  ctx.innerHTML = `<div class="pop-title">${U.esc(l.name)}</div>
    <button class="pop-item" data-k="open">↗ Ouvrir</button>
    <button class="pop-item" data-k="edit">✎ Modifier…</button>
    <button class="pop-item" data-k="rename">🏷 Renommer (intitulé affiché)…</button>
    <button class="pop-item" data-k="icon">🙂 Changer l'icône…</button>
    <div class="pop-sep"></div>
    <button class="pop-item" data-k="target">${shows ? '🔗 Ne pas afficher le chemin / l\'adresse' : '🔗 Afficher le chemin / l\'adresse'}</button>
    ${l.showTarget !== undefined ? '<button class="pop-item" data-k="tdef">↺ Chemin : suivre le réglage général</button>' : ''}
    <button class="pop-item" data-k="hide">${l.hidden ? '👁 Afficher ce lien' : '🙈 Masquer ce lien'}</button>
    <button class="pop-item" data-k="copy">📋 Copier le chemin / l'adresse</button>
    ${SHM() ? `<button class="pop-item" data-k="share">${l.common ? '🔖 Retirer du partage (garder dans Mes liens)' : '👥 Partager avec l\'équipe (Liens communs)'}</button>` : ''}
    ${canDelete(l, 'links') ? '<button class="pop-item" data-k="del" style="color:var(--red)">🗑 Supprimer</button>' : ''}
    ${SHM() && l.common && whoMeta(l) ? `<div class="pop-sec" style="text-transform:none;letter-spacing:0">${whoMeta(l)}</div>` : ''}`;
  placeCtx(x, y);
  ctx.onclick = async (e) => {
    const b = e.target.closest('button[data-k]'); if (!b) return;
    const k = b.dataset.k; hideCtx();
    if (k === 'open') { const r = await api.openLink(l); if (!r.ok) toast('Impossible d\'ouvrir : ' + (r.error || l.target), 'err'); return; }
    if (k === 'edit') return editLink(l);
    if (k === 'rename') { const n = await promptBox('Intitulé du lien', '', l.name); if (n && n.trim()) { l.name = n.trim(); commit(); } return; }
    if (k === 'icon') { const n = await promptBox('Icône (un emoji ; vide = icône du type)', '📌', l.icon || ''); if (n === null || n === undefined) return; if (n.trim()) l.icon = [...n.trim()].slice(0, 2).join(''); else delete l.icon; return commit(); }
    if (k === 'target') { l.showTarget = !shows; if (l.showTarget === v.showTarget) delete l.showTarget; }
    if (k === 'tdef') delete l.showTarget;
    if (k === 'hide') { l.hidden = !l.hidden; if (!l.hidden) delete l.hidden; else toast('Lien masqué — « ⚙ Affichage » → Afficher les éléments masqués'); }
    if (k === 'copy') { try { await navigator.clipboard.writeText(l.target + (l.args ? ' ' + l.args : '')); toast('Copié', 'ok'); } catch (_) { toast('Copie impossible', 'err'); } return; }
    if (k === 'share') { if (l.common) delete l.common; else l.common = true; commit(); toast(l.common ? '👥 Lien partagé : il est maintenant dans « Liens communs »' : '🔖 Lien retiré du partage : il est dans « Mes liens »', 'ok'); return; }
    if (k === 'del') { if (await confirmBox(`Supprimer le lien « ${U.esc(l.name)} » ?`, 'Supprimer', true)) { D.links = D.links.filter((z) => z !== l); commit(); } return; }
    commit();
  };
}
$('#links-grid').addEventListener('contextmenu', (e) => {
  const h = e.target.closest('.lgroup h3'); const el = e.target.closest('.link');
  if (el) { const l = D.links.find((x) => x.id === el.dataset.id); if (l) { e.preventDefault(); openLinkMenu(l, e.clientX, e.clientY); } return; }
  if (h) { e.preventDefault(); openGroupMenu(h.parentElement.dataset.theme, e.clientX, e.clientY); }
});
$('#links-grid').addEventListener('dblclick', (e) => { const h = e.target.closest('.lgroup h3'); if (h && !e.target.closest('button')) renameGroup(h.parentElement.dataset.theme); });
$('#links-grid').addEventListener('click', async (e) => {
  if (e.target.id === 'lv-showhid') { e.preventDefault(); lv().showHidden = true; save(); return renderLinks(); }
  const add = e.target.closest('[data-addto]');
  if (add) return editLink(null, { theme: add.dataset.addto });
  const ga = e.target.closest('[data-gact]');
  if (ga) {
    const id = ga.closest('.lgroup').dataset.theme;
    if (ga.dataset.gact === 'menu') { const r = ga.getBoundingClientRect(); return openGroupMenu(id, r.left, r.bottom + 4); }
    const v = lv(); toggleIn(v.collapsed, id, !v.collapsed.includes(id)); save(); return renderLinks();
  }
  const el = e.target.closest('.link'); if (!el) return;
  const l = D.links.find((x) => x.id === el.dataset.id); if (!l) return;
  const act = e.target.closest('[data-lact]')?.dataset.lact;
  if (act === 'edit') return editLink(l);
  if (act === 'del') { if (await confirmBox(`Supprimer le lien « ${U.esc(l.name)} » ?`, 'Supprimer', true)) { D.links = D.links.filter((x) => x !== l); commit(); } return; }
  const r = await api.openLink(l);
  if (!r.ok) toast('Impossible d\'ouvrir : ' + (r.error || l.target), 'err');
});
// glisser-déposer (réorganisation des liens et des encarts + ajout depuis l'Explorateur / le navigateur)
$('#links-grid').addEventListener('dragstart', (e) => {
  const h = e.target.closest && e.target.closest('.lgroup h3');
  if (h) { DRAG_G = h.parentElement.dataset.theme; e.dataTransfer.setData('application/x-lgroup', DRAG_G); e.dataTransfer.effectAllowed = 'move'; h.parentElement.classList.add('dragging'); $('#links-grid').classList.add('gdrag'); return; }
  const el = e.target.closest('.link'); if (!el) return;
  e.dataTransfer.setData('application/x-link', el.dataset.id); e.dataTransfer.effectAllowed = 'move'; el.classList.add('dragging');
});
let DRAG_G = null;
const clearGDrop = () => $$('#links-grid .drop-before, #links-grid .drop-after, #links-grid .lcol.drop-end').forEach((x) => x.classList.remove('drop-before', 'drop-after', 'drop-end'));
$('#links-grid').addEventListener('dragend', () => { DRAG_G = null; clearGDrop(); $('#links-grid').classList.remove('gdrag'); $$('.link.dragging, .lgroup.dragging').forEach((x) => x.classList.remove('dragging')); });
/** Où tomberait l'encart glissé : { col, before } (before = id de l'encart suivant, null = bas de colonne). */
function groupDropTarget(e) {
  const grid = $('#links-grid');
  let col = e.target.closest('.lcol');
  if (!col) { // entre deux colonnes : la plus proche horizontalement
    const cs = $$('.lcol', grid); if (!cs.length) return null;
    col = cs.reduce((best, c) => { const r = c.getBoundingClientRect(); const d = Math.abs(e.clientX - (r.left + r.width / 2)); return d < best.d ? { c, d } : best; }, { c: cs[0], d: Infinity }).c;
  }
  const gs = $$(':scope > .lgroup', col).filter((g) => g.dataset.theme !== DRAG_G);
  const next = gs.find((g) => { const r = g.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; });
  return { col: +col.dataset.col, colEl: col, before: next ? next.dataset.theme : null, beforeEl: next || null };
}
$('#links-grid').addEventListener('dragover', (e) => {
  if (DRAG_G !== null && lv().layout === 'colonnes') {
    e.preventDefault(); clearGDrop();
    const t = groupDropTarget(e); if (!t) return;
    if (t.beforeEl) t.beforeEl.classList.add('drop-before'); else t.colEl.classList.add('drop-end');
    return;
  }
  const g = e.target.closest('.lgroup, #drop-any'); if (!g) return;
  e.preventDefault(); $$('.lgroup.drop, .drop-hint.over').forEach((x) => x.classList.remove('drop', 'over'));
  g.classList.add(g.id === 'drop-any' ? 'over' : 'drop');
});
$('#links-grid').addEventListener('dragleave', (e) => { if (!e.relatedTarget || !$('#links-grid').contains(e.relatedTarget)) $$('.lgroup.drop, .drop-hint.over').forEach((x) => x.classList.remove('drop', 'over')); });
$('#links-grid').addEventListener('drop', async (e) => {
  if (DRAG_G !== null && lv().layout === 'colonnes') {
    e.preventDefault(); clearGDrop();
    const t = groupDropTarget(e); const id = DRAG_G; DRAG_G = null; $('#links-grid').classList.remove('gdrag');
    if (!t) return;
    const v = lv();
    // fige la position actuelle de tous les encarts, puis place celui-ci
    $$('#links-grid .lcol').forEach((c) => $$(':scope > .lgroup', c).forEach((g) => { v.colOf[g.dataset.theme] = +c.dataset.col; }));
    v.colOf[id] = t.col;
    if (t.before !== null) moveGroup(id, { before: t.before });
    else { const inCol = linkGroups().filter((g) => g.id !== id && v.colOf[g.id] === t.col); if (inCol.length) moveGroup(id, { after: inCol[inCol.length - 1].id }); }
    save(); renderLinks(); return;
  }
  const g = e.target.closest('.lgroup, #drop-any'); if (!g) return;
  e.preventDefault(); $$('.lgroup.drop, .drop-hint.over').forEach((x) => x.classList.remove('drop', 'over'));
  const theme = g.dataset.theme ?? '';
  const movingGroup = e.dataTransfer.types.includes('application/x-lgroup') ? e.dataTransfer.getData('application/x-lgroup') : null;
  if (movingGroup !== null) {
    if (g.dataset.theme !== undefined && g.dataset.theme !== movingGroup) { moveGroup(movingGroup, g.dataset.theme); save(); renderLinks(); }
    return;
  }
  const moving = e.dataTransfer.getData('application/x-link');
  if (moving) {
    const l = D.links.find((x) => x.id === moving);
    if (l && g.dataset.theme !== undefined) {
      l.theme = theme;
      const over = e.target.closest('.link');
      if (over && over.dataset.id !== l.id) { D.links = D.links.filter((x) => x !== l); D.links.splice(D.links.findIndex((x) => x.id === over.dataset.id), 0, l); }
      commit();
    }
    return;
  }
  const added = [];
  let converted = 0, unresolved = 0;
  for (const f of e.dataTransfer.files) {
    const p = api.pathForFile(f); if (!p) continue;
    const l = await linkFromPath(p);
    if (l.fromShortcut) converted++; else if (isShortcutPath(p)) unresolved++;
    delete l.fromShortcut;
    if (!l.args) delete l.args; if (!l.cwd) delete l.cwd;
    added.push({ id: U.uid(), ...l, theme, ...(LINK_SCOPE() === 'commun' ? { common: true } : {}) });
  }
  if (converted) toast(`🔗 ${converted} raccourci(s) remplacé(s) par leur cible réelle`, 'ok');
  if (unresolved) toast(`${unresolved} raccourci(s) n'ont pas pu être lus (ex. application du Microsoft Store) : le raccourci lui-même est utilisé`, 'err');
  if (!added.length) {
    const url = (e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain') || '').split(/\r?\n/).find((s) => /^https?:\/\//i.test(s.trim()));
    if (url) { let name = url; try { name = new URL(url).hostname.replace(/^www\./, ''); } catch (_) { /* ignore */ } added.push({ id: U.uid(), name, type: 'web', target: url.trim(), theme, ...(LINK_SCOPE() === 'commun' ? { common: true } : {}) }); }
  }
  if (added.length) {
    D.links.push(...added); commit(); toast(added.length + ' lien(s) ajouté(s)', 'ok');
  }
});

// ---- panneau « ⚙ Affichage » de la page Liens
const lvPop = document.createElement('div'); lvPop.id = 'lv-look'; lvPop.className = 'popover'; lvPop.hidden = true; document.body.appendChild(lvPop);
document.addEventListener('mousedown', (e) => { if (!lvPop.hidden && !lvPop.contains(e.target) && !e.target.closest('#btn-links-look') && !e.target.closest('.modal-bg')) lvPop.hidden = true; });
function openLinksLook() {
  const v = lv();
  const sel = (k, opts) => `<select data-v="${k}">${opts.map(([val, l]) => `<option value="${val}" ${String(v[k]) === String(val) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  const chk = (k, l) => `<div class="lk"><label class="chk"><input type="checkbox" data-v="${k}" ${v[k] ? 'checked' : ''}> ${l}</label></div>`;
  const groups = linkGroups();
  lvPop.innerHTML = `<div class="pop-title">⚙ Affichage des liens</div>
    <div class="lk"><label>Intitulé de la page</label><input type="text" data-v="title" value="${U.esc(v.title)}" style="flex:1;min-width:0"></div>
    <div class="lk"><label>Disposition</label>${sel('layout', [['colonnes', 'Colonnes libres (encarts empilés)'], ['grille', 'Grille alignée']])}</div>
    <div class="lk"><label>Taille des encarts</label>${sel('size', LV_SIZES)}</div>
    <div class="lk"><label>Colonnes</label>${sel('cols', [['0', 'Automatique'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5'], ['6', '6']])}</div>
    <div class="lk" ${+v.cols ? 'style="opacity:.45"' : ''}><label>Largeur mini</label><input type="range" min="180" max="560" step="10" value="${v.width}" data-v="width" data-num ${+v.cols ? 'disabled' : ''}><small style="width:44px;text-align:right">${v.width} px</small></div>
    <div class="lk"><label>Ordre des liens</label>${sel('sort', [['manuel', 'Manuel (glisser-déposer)'], ['nom', 'Alphabétique']])}</div>
    ${chk('showTarget', 'Afficher le chemin / l\'adresse sous le nom')}
    ${chk('showIcons', 'Afficher les icônes')}
    ${chk('showCount', 'Afficher le nombre de liens par encart')}
    ${chk('showEmpty', 'Afficher les thèmes sans lien')}
    ${chk('showHidden', 'Afficher les liens et encarts masqués')}
    <div class="pop-sec">Position et visibilité des encarts</div>
    <div class="lv-order">${groups.map((g, i) => `<div class="lv-row" data-id="${g.id}" style="--c:${g.color}">
      <input type="checkbox" data-vis title="Afficher / masquer cet encart" ${v.hidden.includes(g.id) ? '' : 'checked'}><i></i>
      <input type="text" data-alias value="${U.esc(v.alias[g.id] || '')}" placeholder="${U.esc(g.theme)}" title="Intitulé de l'encart (vide = nom du thème)">
      <button class="icon-btn" data-mv="-1" ${i ? '' : 'disabled'} title="Monter / vers la gauche">▲</button><button class="icon-btn" data-mv="1" ${i < groups.length - 1 ? '' : 'disabled'} title="Descendre / vers la droite">▼</button>
      <button class="icon-btn" data-coll title="${v.collapsed.includes(g.id) ? 'Déplier' : 'Réduire'}">${v.collapsed.includes(g.id) ? '▸' : '▾'}</button></div>`).join('')}</div>
    <div class="pop-sep"></div>
    <div class="lk" style="justify-content:space-between"><button class="btn small" id="lv-collall">▸ Tout réduire</button><button class="btn small" id="lv-expall">▾ Tout déplier</button><button class="btn small" id="lv-reset">Réinitialiser</button></div>
    ${v.layout === 'colonnes' ? '<div class="lk"><button class="btn small" id="lv-recol" title="Oublie les colonnes choisies : les encarts se répartissent automatiquement">↺ Répartir automatiquement les encarts</button></div>' : ''}
    <div class="status-line" style="font-size:11.5px">Astuces : glissez le titre d'un encart vers une autre colonne ou entre deux encarts pour le déplacer, double-cliquez dessus pour le renommer ; clic droit sur un lien pour le masquer, le renommer ou cacher son chemin.</div>`;
  const btn = $('#btn-links-look').getBoundingClientRect();
  lvPop.hidden = false;
  lvPop.style.top = (btn.bottom + 6) + 'px';
  lvPop.style.left = Math.max(8, Math.min(btn.left, innerWidth - lvPop.offsetWidth - 10)) + 'px';
}
lvPop.addEventListener('input', (e) => {
  const v = lv(); const t = e.target;
  if (t.dataset.alias !== undefined) {
    const id = t.closest('.lv-row').dataset.id; const val = t.value.trim();
    const g = linkGroups().find((x) => x.id === id);
    if (val && (!g || val !== g.theme)) v.alias[id] = val; else delete v.alias[id];
    save(); return renderLinks();
  }
  const k = t.dataset.v; if (!k) return;
  v[k] = t.type === 'checkbox' ? t.checked : t.dataset.num !== undefined ? +t.value : t.value;
  if (k === 'width') t.nextElementSibling.textContent = t.value + ' px';
  save(); renderLinks();
  if (k === 'cols' || k === 'showHidden' || k === 'showEmpty' || k === 'layout') openLinksLook();
});
lvPop.addEventListener('change', (e) => {
  if (e.target.dataset.vis === undefined) return;
  const v = lv(); toggleIn(v.hidden, e.target.closest('.lv-row').dataset.id, !e.target.checked); save(); renderLinks();
});
lvPop.addEventListener('click', (e) => {
  const v = lv(); const b = e.target.closest('button'); if (!b) return;
  const row = b.closest('.lv-row');
  if (row && b.dataset.mv) moveGroup(row.dataset.id, +b.dataset.mv);
  else if (row && b.dataset.coll !== undefined) toggleIn(v.collapsed, row.dataset.id, !v.collapsed.includes(row.dataset.id));
  else if (b.id === 'lv-collall') v.collapsed = linkGroups().map((g) => g.id);
  else if (b.id === 'lv-expall') v.collapsed = [];
  else if (b.id === 'lv-reset') { D.settings.linksView = { ...JSON.parse(JSON.stringify(LV_DEF)), mig27: true }; }
  else if (b.id === 'lv-recol') { v.colOf = {}; }
  else return;
  save(); renderLinks(); openLinksLook();
});
$('#btn-links-look').onclick = () => { if (lvPop.hidden) openLinksLook(); else lvPop.hidden = true; };

function editLink(l, preset) {
  const isNew = !l;
  const x = l ? { ...l } : { id: U.uid(), name: '', type: 'web', target: '', theme: (preset && preset.theme) ?? (D.settings.themes[0] || {}).id ?? '', ...(LINK_SCOPE() === 'commun' ? { common: true } : {}) };
  openModal({
    title: isNew ? 'Ajouter un lien' : 'Modifier le lien',
    body: `
      <div class="grid2">
        <label class="field"><span>Nom *</span><input type="text" id="l-name" value="${U.esc(x.name)}"></label>
        <label class="field"><span>Type</span><select id="l-type">
          <option value="web" ${x.type === 'web' ? 'selected' : ''}>🌐 Site internet</option>
          <option value="dossier" ${x.type === 'dossier' ? 'selected' : ''}>📁 Dossier</option>
          <option value="fichier" ${x.type === 'fichier' ? 'selected' : ''}>📄 Fichier</option>
          <option value="appli" ${x.type === 'appli' ? 'selected' : ''}>🧩 Application</option>
        </select></label>
      </div>
      <label class="field"><span id="l-tl">Adresse / chemin *</span>
        <div style="display:flex;gap:8px"><input type="text" id="l-target" value="${U.esc(x.target)}" style="flex:1" placeholder="https://…  ou  C:\\Dossier  ou  \\\\serveur\\partage"><button class="btn" id="l-browse">Parcourir…</button></div></label>
      <div class="grid2" id="l-appf"><label class="field"><span>Arguments (facultatif)</span><input type="text" id="l-args" value="${U.esc(x.args || '')}" placeholder="ex. /v:serveur01"></label><label class="field"><span>Dossier de démarrage (facultatif)</span><input type="text" id="l-cwd" value="${U.esc(x.cwd || '')}"></label></div>
      ${SHM() ? `<label class="chk" style="margin:-2px 0 10px"><input type="checkbox" id="l-common" ${x.common ? 'checked' : ''}> 👥 Lien commun : visible par toute l'équipe (sinon dans « Mes liens »)</label>` : ''}
      <div class="grid2"><label class="field"><span>Thème</span><select id="l-theme">${themeOptions(x.theme, true, '', true)}</select></label>
        <label class="field"><span>Icône (emoji, facultatif)</span><input type="text" id="l-icon" value="${U.esc(x.icon || '')}" placeholder="${LINK_ICONS[x.type] || '🔗'}  (par défaut selon le type)"></label></div>
      <div class="grid2"><label class="field"><span>Chemin / adresse sous le nom</span><select id="l-showt">
          <option value="" ${x.showTarget === undefined ? 'selected' : ''}>Selon le réglage d'affichage</option>
          <option value="1" ${x.showTarget === true ? 'selected' : ''}>Toujours afficher</option>
          <option value="0" ${x.showTarget === false ? 'selected' : ''}>Ne pas afficher</option></select></label>
        <div class="field"><span>Visibilité</span><label class="chk" style="height:36px"><input type="checkbox" id="l-hidden" ${x.hidden ? 'checked' : ''}> Masquer ce lien de la page</label></div></div>
      <div class="status-line" id="l-info">Les variables d'environnement sont acceptées (ex. <code>%USERPROFILE%\\Documents</code>). Un raccourci (.lnk, .url) est automatiquement remplacé par sa cible réelle. Pour une application : chemin du .exe ou commande simple (notepad, calc.exe…).</div>`,
    footer: `<button class="btn" id="l-test">Tester</button><div class="spacer"></div><button class="btn" data-close>Annuler</button><button class="btn primary" id="l-ok">${isNew ? 'Ajouter' : 'Enregistrer'}</button>`,
    onMount: (m) => {
      const upd = () => { $('#l-browse', m).style.display = $('#l-type', m).value === 'web' ? 'none' : ''; $('#l-appf', m).style.display = $('#l-type', m).value === 'appli' ? '' : 'none'; };
      $('#l-type', m).onchange = upd; upd();
      // un raccourci saisi, collé ou choisi est remplacé par sa cible
      const applyShortcut = async (p) => {
        const r = await linkFromPath(p);
        $('#l-target', m).value = r.target; $('#l-type', m).value = r.type;
        $('#l-args', m).value = r.args || ''; $('#l-cwd', m).value = r.cwd || '';
        if (!$('#l-name', m).value) $('#l-name', m).value = r.name;
        upd();
        if (r.fromShortcut) $('#l-info', m).innerHTML = `✓ Raccourci remplacé par sa cible : <code>${U.esc(r.target)}</code>${r.args ? ` <code>${U.esc(r.args)}</code>` : ''}`;
        return r;
      };
      $('#l-browse', m).onclick = async () => { const p = await api.pickPath($('#l-type', m).value); if (p) await applyShortcut(p); };
      $('#l-target', m).addEventListener('change', (e) => { if (isShortcutPath(e.target.value.trim())) applyShortcut(e.target.value.trim()); });
      // glisser un fichier ou un raccourci directement sur la fiche
      m.addEventListener('dragover', (e) => e.preventDefault());
      m.addEventListener('drop', async (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; const p = f && api.pathForFile(f); if (p) await applyShortcut(p); });
      const read = () => { const y = { ...x, name: $('#l-name', m).value.trim(), type: $('#l-type', m).value, target: $('#l-target', m).value.trim(), theme: $('#l-theme', m).value, args: $('#l-args', m).value.trim(), cwd: $('#l-cwd', m).value.trim(), icon: [...$('#l-icon', m).value.trim()].slice(0, 2).join(''), hidden: $('#l-hidden', m).checked, showTarget: { '1': true, '0': false }[$('#l-showt', m).value] }; if (y.type !== 'appli' || !y.args) delete y.args; if (y.type !== 'appli' || !y.cwd) delete y.cwd; ['icon', 'hidden', 'showTarget'].forEach((k) => { if (y[k] === '' || y[k] === false && k === 'hidden' || y[k] === undefined) delete y[k]; }); return y; };
      $('#l-test', m).onclick = async () => { const r = await api.openLink(read()); if (!r.ok) toast('Échec : ' + r.error, 'err'); };
      $('#l-ok', m).onclick = async () => {
        if (isShortcutPath($('#l-target', m).value.trim())) await applyShortcut($('#l-target', m).value.trim());
        const y = read();
        if (!y.target) return toast('L\'adresse ou le chemin est obligatoire', 'err');
        if (!y.name) { try { y.name = y.type === 'web' ? new URL(/^[a-z]+:/i.test(y.target) ? y.target : 'https://' + y.target).hostname : y.target.split(/[\\/]/).filter(Boolean).pop(); } catch (_) { y.name = y.target; } }
        if (y.type === 'web' && !/^[a-z][a-z0-9+.-]*:/i.test(y.target)) y.target = 'https://' + y.target;
        const lc = $('#l-common', m); if (lc) { if (lc.checked) y.common = true; else delete y.common; }
        if (!isNew) { const live = D.links.find((z) => z.id === y.id); if (!live) { closeModal(); return toast('Ce lien a été supprimé entre-temps', 'err'); } l = live; }
        if (isNew) D.links.push(y); else { Object.assign(l, y); ['args', 'cwd', 'icon', 'hidden', 'showTarget', 'common'].forEach((k) => { if (!(k in y)) delete l[k]; }); }
        closeModal(); commit();
      };
    }
  });
}

// ============================================================ Documents utiles
const DOCS = () => (D.docs = Array.isArray(D.docs) ? D.docs : []);
const CONTACTS = () => (D.contacts = Array.isArray(D.contacts) ? D.contacts : []);
const DOC_DEF = { copyToData: false, method: 'outlook', display: true, attach: true, insertLink: true, insertPath: false, subject: 'Document : {nom}', body: 'Bonjour,\n\n{intro}\n\n{liens}{chemins}Cordialement,', lastTo: [] };
function ds() { const s = D.settings.docs && typeof D.settings.docs === 'object' ? D.settings.docs : (D.settings.docs = {}); for (const k in DOC_DEF) if (s[k] === undefined) s[k] = JSON.parse(JSON.stringify(DOC_DEF[k])); return s; }
const baseName = (p) => String(p || '').split(/[\\/]/).filter(Boolean).pop() || '';
function docIcon(d) {
  if (!d.file) return '🌐';
  const ext = (/\.([a-z0-9]+)$/i.exec(d.file) || [])[1] || '';
  const m = { pdf: '📕', doc: '📘', docx: '📘', odt: '📘', rtf: '📘', xls: '📗', xlsx: '📗', xlsm: '📗', csv: '📗', ods: '📗', ppt: '📙', pptx: '📙', odp: '📙', png: '🖼', jpg: '🖼', jpeg: '🖼', gif: '🖼', bmp: '🖼', svg: '🖼', zip: '🗜', '7z': '🗜', rar: '🗜', msg: '✉', eml: '✉', txt: '📝', md: '📝', vsd: '📐', vsdx: '📐', dwg: '📐', mp4: '🎞', mp3: '🎵' };
  return m[ext.toLowerCase()] || '📄';
}
const fmtSize = (n) => (n == null ? '' : n < 1024 ? n + ' o' : n < 1048576 ? Math.round(n / 1024) + ' Ko' : (n / 1048576).toFixed(n < 10485760 ? 1 : 0).replace('.', ',') + ' Mo');
const isUrl = (s) => /^[a-z][a-z0-9+.-]*:\/\//i.test(String(s || '').trim()) || /^www\./i.test(String(s || '').trim());
const normUrl = (s) => { s = String(s || '').trim(); return !s || /^[a-z][a-z0-9+.-]*:/i.test(s) || /^\\\\/.test(s) || /^[a-z]:\\/i.test(s) ? s : 'https://' + s; };
const contactLabel = (c) => (c.name && c.email ? `${c.name} <${c.email}>` : c.email || c.name);
const validEmail = (s) => /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(String(s || '').trim());
/** Ajoute ou met à jour des personnes dans le carnet (dédoublonnage sur l'adresse e-mail). */
function upsertContacts(list, source) {
  let added = 0, updated = 0; const out = [];
  for (const c of list) {
    const email = String(c.email || '').trim();
    const ex = CONTACTS().find((x) => email ? (x.email || '').toLowerCase() === email.toLowerCase() : U.norm(x.name) === U.norm(c.name || ''));
    if (ex) { ['name', 'title', 'dept', 'company', 'phone'].forEach((k) => { if (c[k] && !ex[k]) ex[k] = c[k]; }); if (c.list) ex.list = true; updated++; out.push(ex); continue; }
    const n = { id: 'ct-' + U.uid(), name: c.name || email, email, title: c.title || '', dept: c.dept || '', company: c.company || '', phone: c.phone || '', group: c.group || '', fav: false, source: source || 'manuel' };
    if (c.list) n.list = true;
    CONTACTS().push(n); out.push(n); added++;
  }
  return { added, updated, items: out };
}
/** « Nom <a@b.fr>; c@d.fr, … » → [{ name, email }] */
function parseAddresses(txt) {
  const out = [];
  for (const part of String(txt || '').split(/[;,\n]+/)) {
    const p = part.trim(); if (!p) continue;
    const m = /^(.*?)<([^>]+)>$/.exec(p);
    if (m) out.push({ name: m[1].replace(/["']/g, '').trim(), email: m[2].trim() });
    else if (validEmail(p)) out.push({ name: '', email: p });
    else { const e = (p.match(/[^\s<>]+@[^\s<>]+/) || [])[0]; if (e) out.push({ name: p.replace(e, '').replace(/["'<>]/g, '').trim(), email: e }); }
  }
  return out.filter((c) => validEmail(c.email));
}
async function pickFromOutlook() {
  toast('📇 Ouverture de l\'annuaire Outlook… (fenêtre « Sélectionner des noms »)');
  const r = await api.pickContacts();
  if (!r.ok) { toast('Annuaire Outlook indisponible : ' + r.error, 'err'); return []; }
  if (r.canceled || !r.items.length) return [];
  const noMail = r.items.filter((c) => !c.email);
  if (noMail.length) toast(`${noMail.length} entrée(s) sans adresse e-mail ignorée(s)`, 'err');
  const res = upsertContacts(r.items.filter((c) => c.email), 'outlook');
  save();
  toast(`📇 ${res.added} personne(s) ajoutée(s) au carnet${res.updated ? `, ${res.updated} déjà présente(s)` : ''}`, 'ok');
  return res.items;
}

const DF = { q: '', theme: '' };
const DSEL = new Set();
function renderDocs() {
  const q = U.norm(DF.q);
  const sel = $('#doc-theme');
  sel.innerHTML = '<option value="">Tous les thèmes</option>' + themeOptions(DF.theme, false) + '<option value="__none">Sans thème</option>';
  sel.value = DF.theme;
  const list = DOCS().filter((d) => (!DF.theme || (DF.theme === '__none' ? !U.themeOf(D.settings, d.theme) : d.theme === DF.theme))
    && (!q || U.norm([d.name, d.description, d.file, d.url].join(' ')).includes(q)))
    .sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));
  [...DSEL].forEach((id) => { if (!DOCS().some((d) => d.id === id)) DSEL.delete(id); });
  $('#btn-doc-send').disabled = !DSEL.size;
  $('#btn-doc-send').textContent = DSEL.size > 1 ? `✉ Envoyer la sélection (${DSEL.size})` : '✉ Envoyer la sélection';
  let html = `<div class="doc-row head"><input type="checkbox" id="doc-all" title="Tout sélectionner" ${list.length && list.every((d) => DSEL.has(d.id)) ? 'checked' : ''}><span></span><span>Document</span><span>Thème</span><span>Fichier</span><span>Lien</span><span>Dernier envoi</span><span></span></div>`;
  html += list.map((d) => {
    const last = (d.sent || []).slice(-1)[0];
    return `<div class="doc-row" data-id="${d.id}">
      <input type="checkbox" data-dsel ${DSEL.has(d.id) ? 'checked' : ''}>
      <div class="dic">${docIcon(d)}</div>
      <div class="dn"><b>${d.fav ? '<span class="star" title="Favori">★</span> ' : ''}${U.esc(d.name)}</b><small>${U.esc(d.description || (d.file ? baseName(d.file) : d.url) || '')}</small></div>
      <div>${d.theme ? themeChip(d.theme) : '<span class="muted">—</span>'}</div>
      <div>${d.file ? `<button class="btn small" data-da="open" title="${U.esc(d.file)}">📄 Ouvrir</button><button class="icon-btn" data-da="folder" title="Afficher dans l'Explorateur">📂</button>` : '<span class="muted">—</span>'}</div>
      <div>${d.url ? `<button class="btn small" data-da="url" title="${U.esc(d.url)}">🔗 Lien</button>` : '<span class="muted">—</span>'}</div>
      <div class="dsent">${last ? `<span title="${U.esc((d.sent || []).slice(-5).reverse().map((s) => new Date(s.at).toLocaleString('fr-FR') + ' → ' + (s.to || []).join(', ')).join('\n'))}">${U.fmtDate(new Date(last.at), { day: '2-digit', month: 'short' })} · ${U.esc((last.to || []).slice(0, 2).join(', '))}${(last.to || []).length > 2 ? '…' : ''}</span>` : '<span class="muted">—</span>'}</div>
      <div class="dacts"><span class="splitbtn"><button class="btn small primary" data-da="send" title="Envoyer par mail">✉ Envoyer</button><button class="btn small primary" data-da="quick" title="Transfert rapide à…">▾</button></span><button class="icon-btn" data-da="edit" title="Modifier">✎</button>${canDelete(d, 'docs') ? '<button class="icon-btn" data-da="del" title="Supprimer">🗑</button>' : ''}</div>
    </div>`;
  }).join('');
  if (!list.length) html += `<div class="empty"><div class="big">📑</div>${DOCS().length ? 'Aucun document ne correspond.' : 'Aucun document pour l\'instant.<br><small>Ajoutez un document (fichier), un lien, ou les deux — ou glissez-les ici depuis l\'Explorateur ou le navigateur.</small>'}</div>`;
  html += '<div class="drop-hint" id="doc-drop" style="margin:12px">Déposez ici des fichiers (ou raccourcis) et des adresses web — déposés sur un document existant, ils complètent son fichier ou son lien</div>';
  $('#docs-list').innerHTML = html;
}
$('#doc-search').oninput = (e) => { DF.q = e.target.value; renderDocs(); };
$('#doc-theme').onchange = (e) => { if (e.target.value === '__newtheme') return; DF.theme = e.target.value; renderDocs(); };
$('#btn-new-doc').onclick = () => editDoc();
$('#btn-doc-send').onclick = () => { const l = DOCS().filter((d) => DSEL.has(d.id)); if (l.length) openSendDocs(l); };
$('#docs-list').addEventListener('change', (e) => {
  if (e.target.id === 'doc-all') { $$('#docs-list .doc-row[data-id]').forEach((r) => (e.target.checked ? DSEL.add(r.dataset.id) : DSEL.delete(r.dataset.id))); return renderDocs(); }
  if (e.target.dataset.dsel !== undefined) { const id = e.target.closest('.doc-row').dataset.id; if (e.target.checked) DSEL.add(id); else DSEL.delete(id); renderDocs(); }
});
$('#docs-list').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-da]'); const row = e.target.closest('.doc-row[data-id]');
  if (!row) return;
  const d = DOCS().find((x) => x.id === row.dataset.id); if (!d) return;
  const a = b ? b.dataset.da : null;
  if (a === 'open') { const r = await api.openLink({ type: 'fichier', target: d.file }); if (!r.ok) toast('Impossible d\'ouvrir : ' + (r.error || d.file), 'err'); }
  else if (a === 'folder') { if (!(await api.docShow(d.file))) toast('Fichier introuvable : ' + d.file, 'err'); }
  else if (a === 'url') { const r = await api.openLink({ type: isUrl(d.url) ? 'web' : 'dossier', target: d.url }); if (!r.ok) toast('Impossible d\'ouvrir : ' + (r.error || d.url), 'err'); }
  else if (a === 'send') openSendDocs([d]);
  else if (a === 'quick') { const r = b.getBoundingClientRect(); openQuickSend([d], r.left, r.bottom + 4); }
  else if (a === 'edit') editDoc(d);
  else if (a === 'del') { if (!canDelete(d, 'docs')) return toast(NO_RIGHT, 'err'); if (await confirmBox(`Supprimer « ${U.esc(d.name)} » de la liste ?${/^%MTDATA%/i.test(d.file || '') ? '<br><br><small>La copie du fichier reste dans MesTaches-data\\Documents.</small>' : '<br><br><small>Le fichier lui-même n\'est pas supprimé.</small>'}`, 'Supprimer', true)) { D.docs = DOCS().filter((x) => x !== d); DSEL.delete(d.id); commit(); } }
  else if (!e.target.closest('input,button')) editDoc(d);
});
$('#docs-list').addEventListener('dblclick', (e) => { const row = e.target.closest('.doc-row[data-id]'); if (row && !e.target.closest('button,input')) { const d = DOCS().find((x) => x.id === row.dataset.id); if (d && d.file) api.openLink({ type: 'fichier', target: d.file }); } });
$('#docs-list').addEventListener('contextmenu', (e) => {
  const row = e.target.closest('.doc-row[data-id]'); if (!row) return; e.preventDefault();
  const d = DOCS().find((x) => x.id === row.dataset.id); if (d) openQuickSend([d], e.clientX, e.clientY, true);
});
// glisser-déposer : nouveaux documents, ou compléter un document existant
$('#view-docs').addEventListener('dragover', (e) => { e.preventDefault(); $$('#view-docs .over').forEach((x) => x.classList.remove('over')); const t = e.target.closest('.doc-row[data-id], #doc-drop'); if (t) t.classList.add('over'); });
$('#view-docs').addEventListener('dragleave', (e) => { if (!e.relatedTarget || !$('#view-docs').contains(e.relatedTarget)) $$('#view-docs .over').forEach((x) => x.classList.remove('over')); });
$('#view-docs').addEventListener('drop', async (e) => {
  e.preventDefault(); $$('#view-docs .over').forEach((x) => x.classList.remove('over'));
  const row = e.target.closest('.doc-row[data-id]'); const target = row && DOCS().find((x) => x.id === row.dataset.id);
  const files = [];
  for (const f of e.dataTransfer.files) { const p = api.pathForFile(f); if (p) files.push(await linkFromPath(p)); }
  const url = files.length ? '' : ((e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain') || '').split(/\r?\n/).map((s) => s.trim()).find((s) => isUrl(s)) || '');
  const asDoc = async (r) => (r.type === 'web' ? { url: r.target } : { file: ds().copyToData && r.type !== 'dossier' ? await storeOrKeep(r.target) : r.target });
  if (target) {
    if (files[0]) Object.assign(target, await asDoc(files[0]));
    else if (url) target.url = url; else return;
    commit(); return toast(`« ${target.name} » complété`, 'ok');
  }
  const theme = DF.theme && DF.theme !== '__none' ? DF.theme : '';
  const added = [];
  for (const r of files) added.push({ id: 'doc-' + U.uid(), name: r.name || baseName(r.target), file: '', url: '', theme, description: '', createdAt: new Date().toISOString(), sent: [], ...(await asDoc(r)) });
  if (url) { let name = url; try { name = new URL(normUrl(url)).hostname.replace(/^www\./, ''); } catch (_) { /* ignore */ } added.push({ id: 'doc-' + U.uid(), name, file: '', url: normUrl(url), theme, description: '', createdAt: new Date().toISOString(), sent: [] }); }
  if (!added.length) return;
  DOCS().push(...added); commit(); toast(`📑 ${added.length} document(s) ajouté(s)`, 'ok');
  if (added.length === 1) editDoc(added[0]);
});
async function storeOrKeep(p) {
  if (!p || /^%MTDATA%/i.test(p)) return p;
  const r = await api.docStore(p);
  if (!r.ok) { toast('Copie impossible (' + r.error + ') : le document d\'origine est utilisé', 'err'); return p; }
  return r.path;
}
function editDoc(d0) {
  const isNew = !d0;
  const x = d0 ? { ...d0 } : { id: 'doc-' + U.uid(), name: '', file: '', url: '', theme: DF.theme && DF.theme !== '__none' ? DF.theme : '', description: '', createdAt: new Date().toISOString(), sent: [] };
  openModal({
    title: isNew ? 'Ajouter un document utile' : 'Modifier le document',
    body: `
      <label class="field"><span>Nom *</span><input type="text" id="d-name" value="${U.esc(x.name)}" placeholder="ex. Procédure qualité, Fiche de frais…"></label>
      <div class="status-line" style="margin-top:-4px">Renseignez un <b>document</b>, un <b>lien</b>, ou les deux (par exemple le PDF et sa page SharePoint).</div>
      <label class="field"><span>📄 Document (fichier)</span>
        <div style="display:flex;gap:8px"><input type="text" id="d-file" value="${U.esc(x.file || '')}" style="flex:1" placeholder="C:\\…\\document.pdf  ou  \\\\serveur\\partage\\document.docx"><button class="btn" id="d-browse">Parcourir…</button></div></label>
      <div style="margin:-4px 0 12px"><label class="chk"><input type="checkbox" id="d-copy" ${/^%MTDATA%/i.test(x.file || '') ? 'checked disabled' : ds().copyToData && isNew ? 'checked' : ''}> Copier le document dans les données de Mes Tâches</label><div class="status-line" style="margin:2px 0 0 26px">Copie dans MesTaches-data\\Documents : le document reste disponible même si l'original est déplacé ou supprimé.</div></div>
      <label class="field"><span>🔗 Lien (adresse web, SharePoint, Teams, dossier réseau…)</span>
        <div style="display:flex;gap:8px"><input type="text" id="d-url" value="${U.esc(x.url || '')}" style="flex:1" placeholder="https://…"><button class="btn" id="d-turl">Tester</button></div></label>
      <div class="grid2"><label class="field"><span>Thème</span><select id="d-theme">${themeOptions(x.theme, true, '', true)}</select></label>
        <div class="field"><span>Favori</span><label class="chk" style="height:36px"><input type="checkbox" id="d-fav" ${x.fav ? 'checked' : ''}> ★ Afficher en tête de liste</label></div></div>
      <label class="field"><span>Description</span><textarea id="d-desc" rows="2" placeholder="Facultatif">${U.esc(x.description || '')}</textarea></label>
      <div class="status-line" id="d-info"></div>`,
    footer: `${isNew ? '' : '<button class="btn" id="d-send">✉ Envoyer…</button>'}<div class="spacer"></div><button class="btn" data-close>Annuler</button><button class="btn primary" id="d-ok">${isNew ? 'Ajouter' : 'Enregistrer'}</button>`,
    onMount: (m) => {
      const info = async () => {
        const f = $('#d-file', m).value.trim();
        if (!f) { $('#d-info', m).textContent = ''; return; }
        const i = await api.docInfo(f);
        $('#d-info', m).innerHTML = i.exists ? `✓ ${i.dir ? 'Dossier' : 'Fichier'} trouvé${i.dir ? '' : ' · ' + fmtSize(i.size)}${i.dir ? ' — un dossier ne peut pas être joint à un mail (utilisez plutôt « Lien »)' : ''}` : '⚠ Fichier introuvable à cet emplacement';
      };
      const setFile = async (p) => {
        const r = await linkFromPath(p);
        if (r.type === 'web') { $('#d-url', m).value = r.target; }
        else { $('#d-file', m).value = r.target; if (!$('#d-name', m).value) $('#d-name', m).value = r.name.replace(/\.[a-z0-9]{1,5}$/i, ''); }
        info();
      };
      $('#d-browse', m).onclick = async () => { const p = await api.pickPath('fichier'); if (p) setFile(p); };
      $('#d-file', m).addEventListener('change', (e) => { const v = e.target.value.trim(); if (isShortcutPath(v)) setFile(v); else info(); });
      $('#d-turl', m).onclick = async () => { const u = normUrl($('#d-url', m).value); if (!u) return; const r = await api.openLink({ type: isUrl(u) ? 'web' : 'dossier', target: u }); if (!r.ok) toast('Échec : ' + r.error, 'err'); };
      m.addEventListener('dragover', (e) => e.preventDefault());
      m.addEventListener('drop', async (e) => {
        e.preventDefault(); const f = e.dataTransfer.files[0]; const p = f && api.pathForFile(f);
        if (p) return setFile(p);
        const u = (e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain') || '').split(/\r?\n/).find((s) => isUrl(s.trim()));
        if (u) $('#d-url', m).value = u.trim();
      });
      info();
      const read = async () => {
        const y = { ...x, name: $('#d-name', m).value.trim(), file: $('#d-file', m).value.trim(), url: normUrl($('#d-url', m).value), theme: $('#d-theme', m).value, description: $('#d-desc', m).value.trim(), fav: $('#d-fav', m).checked };
        if (!y.fav) delete y.fav;
        if (!y.file && !y.url) { toast('Indiquez un document, un lien, ou les deux', 'err'); return null; }
        if (!y.name) { try { y.name = y.file ? baseName(y.file).replace(/\.[a-z0-9]{1,5}$/i, '') : new URL(y.url).hostname.replace(/^www\./, ''); } catch (_) { y.name = y.url; } }
        if (y.file && $('#d-copy', m).checked && !/^%MTDATA%/i.test(y.file)) y.file = await storeOrKeep(y.file);
        return y;
      };
      const ok = async () => {
        const y = await read(); if (!y) return null;
        if (!isNew) { const live = DOCS().find((z) => z.id === y.id); if (!live) { closeModal(); toast('Ce document a été supprimé entre-temps', 'err'); return null; } d0 = live; }
        if (isNew) DOCS().push(y); else Object.assign(d0, y);
        if (!y.fav && d0) delete d0.fav;
        closeModal(); commit(); return isNew ? y : d0;
      };
      $('#d-ok', m).onclick = ok;
      const sb = $('#d-send', m); if (sb) sb.onclick = async () => { const d = await ok(); if (d) openSendDocs([d]); };
    }
  });
}

// ---- transfert rapide : menu des favoris, groupes et derniers destinataires
function openQuickSend(docs, x, y, full) {
  const favs = CONTACTS().filter((c) => c.fav && c.email);
  const groups = [...new Set(CONTACTS().map((c) => (c.group || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
  const last = (ds().lastTo || []).filter(Boolean);
  const d = docs[0];
  ctx.innerHTML = `<div class="pop-title">${docs.length > 1 ? docs.length + ' documents' : U.esc(d.name)}</div>
    ${full ? `${d.file ? '<button class="pop-item" data-q="open">📄 Ouvrir le document</button><button class="pop-item" data-q="folder">📂 Afficher dans l\'Explorateur</button>' : ''}${d.url ? '<button class="pop-item" data-q="url">🔗 Ouvrir le lien</button>' : ''}<button class="pop-item" data-q="edit">✎ Modifier…</button><div class="pop-sep"></div>` : ''}
    <div class="pop-sec">⚡ Transfert rapide (${ds().method === 'mailto' ? 'messagerie par défaut' : ds().display ? 'ouvre le mail prêt à envoyer' : 'envoi immédiat'})</div>
    ${last.length ? `<button class="pop-item" data-q="last">↺ Derniers destinataires <small class="muted">${U.esc(last.slice(0, 3).join(', '))}${last.length > 3 ? '…' : ''}</small></button>` : ''}
    ${favs.map((c) => `<button class="pop-item" data-q="c:${c.id}">★ ${U.esc(c.name)} <small class="muted">${U.esc(c.email)}</small></button>`).join('')}
    ${groups.map((g) => `<button class="pop-item" data-q="g:${U.esc(g)}">👥 Groupe ${U.esc(g)} <small class="muted">${CONTACTS().filter((c) => c.group === g && c.email).length} pers.</small></button>`).join('')}
    ${!last.length && !favs.length && !groups.length ? '<div class="status-line" style="padding:2px 8px">Marquez des personnes ★ favorites ou classez-les en groupes dans Configuration → 📇 Carnet d\'adresses pour les retrouver ici.</div>' : ''}
    <button class="pop-item" data-q="me">📤 Mail vide avec le document (choisir dans Outlook)</button>
    <div class="pop-sep"></div>
    <button class="pop-item" data-q="custom">✉ Personnaliser l'envoi…</button>`;
  placeCtx(x, y);
  ctx.onclick = async (e) => {
    const b = e.target.closest('button[data-q]'); if (!b) return;
    const q = b.dataset.q; hideCtx();
    if (q === 'open') return api.openLink({ type: 'fichier', target: d.file });
    if (q === 'folder') return api.docShow(d.file);
    if (q === 'url') return api.openLink({ type: isUrl(d.url) ? 'web' : 'dossier', target: d.url });
    if (q === 'edit') return editDoc(d);
    if (q === 'custom') return openSendDocs(docs);
    let to = [];
    if (q === 'last') to = last;
    else if (q.startsWith('c:')) to = [CONTACTS().find((c) => c.id === q.slice(2))].filter(Boolean).map((c) => c.email);
    else if (q.startsWith('g:')) to = CONTACTS().filter((c) => c.group === q.slice(2) && c.email).map((c) => c.email);
    const s = ds();
    if (q === 'me') return doSend(docs, { to: [], cc: [], display: true, method: s.method });
    return doSend(docs, { to, cc: [], display: s.display, method: s.method });
  };
}
/** Texte du message à partir du modèle (Configuration → Envoi de documents). */
function composeMail(docs, o, infos) {
  const s = ds();
  const names = docs.map((d) => d.name);
  const files = docs.filter((d) => d.file);
  const withAtt = o.attach && files.length;
  const one = docs.length === 1;
  const intro = withAtt
    ? (one ? `Veuillez trouver ci-joint le document « ${names[0]} ».` : `Veuillez trouver ci-joint les documents suivants :\n${names.map((n) => '• ' + n).join('\n')}`)
    : (one ? `Voici le document « ${names[0]} ».` : `Voici les documents suivants :\n${names.map((n) => '• ' + n).join('\n')}`);
  const urls = o.insertLink ? docs.filter((d) => d.url) : [];
  const liens = urls.length ? (urls.length === 1 && one ? `Lien : ${urls[0].url}\n\n` : 'Liens :\n' + urls.map((d) => `• ${d.name} : ${d.url}`).join('\n') + '\n\n') : '';
  const paths = o.insertPath ? files.map((d) => ({ d, p: (infos[d.id] && infos[d.id].path) || d.file })) : [];
  const chemins = paths.length ? (paths.length === 1 && one ? `Emplacement : ${paths[0].p}\n\n` : 'Emplacements :\n' + paths.map((x) => `• ${x.d.name} : ${x.p}`).join('\n') + '\n\n') : '';
  const documents = one ? `le document « ${names[0]} »` : `les documents ${names.map((n) => '« ' + n + ' »').join(', ')}`;
  const fill = (t) => String(t || '').replace(/\{nom\}/g, names.join(', ')).replace(/\{documents\}/g, documents).replace(/\{intro\}/g, intro).replace(/\{liens\}/g, liens).replace(/\{chemins\}/g, chemins).replace(/\{date\}/g, new Date().toLocaleDateString('fr-FR'));
  let body = fill(s.body);
  if (liens && !/\{liens\}/.test(s.body)) body += '\n\n' + liens.trim();
  if (chemins && !/\{chemins\}/.test(s.body)) body += '\n\n' + chemins.trim();
  return { subject: fill(s.subject), text: body.replace(/\n{3,}/g, '\n\n') };
}
async function doSend(docs, o) {
  const s = ds();
  const infos = {};
  for (const d of docs) if (d.file) infos[d.id] = await api.docInfo(d.file);
  const attachable = docs.filter((d) => d.file && infos[d.id] && infos[d.id].exists && !infos[d.id].dir);
  const opts = { attach: o.attach ?? s.attach, insertLink: o.insertLink ?? s.insertLink, insertPath: o.insertPath ?? s.insertPath };
  if (opts.attach && !attachable.length) opts.attach = false;
  // sans pièce jointe possible ni lien, on insère au moins l'emplacement
  if (!opts.attach && !opts.insertPath && !(opts.insertLink && docs.some((d) => d.url)) && docs.some((d) => d.file)) opts.insertPath = true;
  const missing = docs.filter((d) => d.file && !(infos[d.id] && infos[d.id].exists));
  if (opts.attach && missing.length) toast('Introuvable, non joint : ' + missing.map((d) => d.name).join(', '), 'err');
  const mail = o.subject !== undefined ? { subject: o.subject, text: o.text } : composeMail(docs, opts, infos);
  const r = await api.sendMail({ to: o.to, cc: o.cc, subject: mail.subject, text: mail.text, attachments: opts.attach ? attachable.map((d) => d.file) : [], display: o.display, method: o.method });
  if (!r.ok) { toast('Envoi impossible : ' + r.error, 'err'); return false; }
  const names = [...o.to, ...o.cc].map((a) => { const c = CONTACTS().find((x) => (x.email || '').toLowerCase() === String(a).toLowerCase()); return c ? c.name : a; });
  if (r.method === 'outlook' && !r.sent) toast('✉ Mail prêt dans Outlook : vérifiez-le puis cliquez sur Envoyer', 'ok');
  else if (r.method === 'outlook') toast(`✉ Mail envoyé à ${names.join(', ')}`, 'ok');
  else toast(`✉ Message ouvert dans votre messagerie${r.manualAttach ? ' — joignez le fichier depuis le dossier qui vient de s\'ouvrir' : ''}${r.fallback ? ' (Outlook classique introuvable)' : ''}`, 'ok');
  if (o.to.length || o.cc.length) {
    s.lastTo = [...o.to, ...o.cc].slice(0, 20);
    const at = new Date().toISOString();
    for (const d of docs) { d.sent = (d.sent || []).concat({ at, to: names, method: r.method }).slice(-30); }
  }
  commit();
  return true;
}

// ---- fenêtre d'envoi : destinataires (carnet, groupes, annuaire Outlook), message, options
function openSendDocs(docs) {
  const s = ds();
  const R = { to: [], cc: [] };
  let dirty = false, cq = '';
  const infos = {};
  const hasFile = docs.some((d) => d.file), hasUrl = docs.some((d) => d.url);
  const opts = { attach: s.attach && hasFile, insertLink: s.insertLink && hasUrl, insertPath: s.insertPath && hasFile, display: s.display, method: s.method };
  openModal({
    title: '✉ Envoyer ' + (docs.length > 1 ? docs.length + ' documents' : '« ' + docs[0].name + ' »'),
    wide: true,
    body: `<div class="send-grid">
      <div class="send-main">
        <div class="field"><span>À</span><div class="rcpt" id="sd-to"></div></div>
        <div class="field"><span>Cc</span><div class="rcpt" id="sd-cc"></div></div>
        <div style="display:flex;gap:8px;margin-bottom:10px"><input type="text" id="sd-add" style="flex:1" placeholder="Saisir une adresse (ou « Nom <adresse> ») puis Entrée"><button class="btn small" id="sd-addcc" title="Ajouter l'adresse saisie en copie">+ Cc</button></div>
        <label class="field"><span>Objet</span><input type="text" id="sd-subj"></label>
        <label class="field"><span>Message</span><textarea id="sd-text" rows="9"></textarea></label>
        <div class="sd-opts">
          <label class="chk ${hasFile ? '' : 'dis'}"><input type="checkbox" data-o="attach" ${opts.attach ? 'checked' : ''} ${hasFile ? '' : 'disabled'}> 📎 Joindre le document</label>
          <label class="chk ${hasUrl ? '' : 'dis'}"><input type="checkbox" data-o="insertLink" ${opts.insertLink ? 'checked' : ''} ${hasUrl ? '' : 'disabled'}> 🔗 Insérer le lien</label>
          <label class="chk ${hasFile ? '' : 'dis'}"><input type="checkbox" data-o="insertPath" ${opts.insertPath ? 'checked' : ''} ${hasFile ? '' : 'disabled'}> 📂 Insérer l'emplacement du fichier</label>
          <label class="chk"><input type="checkbox" data-o="display" ${opts.display ? 'checked' : ''}> 👁 Vérifier le mail dans Outlook avant l'envoi</label>
          <label class="chk">Messagerie : <select data-o="method"><option value="outlook" ${opts.method !== 'mailto' ? 'selected' : ''}>Outlook (pièces jointes)</option><option value="mailto" ${opts.method === 'mailto' ? 'selected' : ''}>Messagerie par défaut (sans pièce jointe)</option></select></label>
        </div>
        <div class="sd-docs" id="sd-docs"></div>
      </div>
      <div class="send-side">
        <div class="sd-head"><b>📇 Carnet d'adresses</b><button class="btn small" id="sd-ol" title="Fenêtre « Sélectionner des noms » d'Outlook : les personnes choisies sont ajoutées au carnet et aux destinataires">Annuaire Outlook…</button></div>
        <input type="search" id="sd-q" placeholder="Rechercher une personne…">
        <div class="sd-groups" id="sd-groups"></div>
        <div class="sd-contacts" id="sd-contacts"></div>
      </div></div>`,
    footer: `<span class="status-line" id="sd-st" style="margin:0"></span><div class="spacer"></div><button class="btn" data-close>Annuler</button><button class="btn primary" id="sd-go"></button>`,
    onMount: async (m) => {
      const goLabel = () => { $('#sd-go', m).textContent = opts.method === 'mailto' ? '✉ Ouvrir dans ma messagerie' : opts.display ? '✉ Préparer dans Outlook' : '✉ Envoyer maintenant'; };
      const recompose = () => { if (dirty) return; const c = composeMail(docs, opts, infos); $('#sd-subj', m).value = c.subject; $('#sd-text', m).value = c.text; };
      const chip = (a, k) => { const c = CONTACTS().find((x) => (x.email || '').toLowerCase() === a.toLowerCase()); return `<span class="rc" data-k="${k}" data-a="${U.esc(a)}" title="${U.esc(a)} — clic : passer en ${k === 'to' ? 'Cc' : 'À'}">${U.esc(c ? c.name : a)}<button data-rm title="Retirer">✕</button></span>`; };
      const drawR = () => {
        $('#sd-to', m).innerHTML = R.to.map((a) => chip(a, 'to')).join('') || '<span class="muted">Choisissez dans le carnet à droite, ou saisissez une adresse</span>';
        $('#sd-cc', m).innerHTML = R.cc.map((a) => chip(a, 'cc')).join('') || '<span class="muted">—</span>';
        drawC();
      };
      const add = (a, k) => { a = String(a || '').trim(); if (!a) return; const low = a.toLowerCase(); R.to = R.to.filter((x) => x.toLowerCase() !== low); R.cc = R.cc.filter((x) => x.toLowerCase() !== low); R[k].push(a); };
      const drawC = () => {
        const groups = [...new Set(CONTACTS().map((c) => (c.group || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
        const last = (s.lastTo || []).filter(Boolean);
        $('#sd-groups', m).innerHTML = (last.length ? `<button class="gchip" data-last title="${U.esc(last.join(', '))}">↺ Derniers</button>` : '') + groups.map((g) => `<button class="gchip" data-g="${U.esc(g)}" title="Ajouter tout le groupe">👥 ${U.esc(g)}</button>`).join('');
        const q = U.norm(cq);
        const list = CONTACTS().filter((c) => c.email && (!q || U.norm([c.name, c.email, c.title, c.dept, c.company, c.group].join(' ')).includes(q)))
          .sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));
        const inR = (c) => R.to.concat(R.cc).some((a) => a.toLowerCase() === c.email.toLowerCase());
        $('#sd-contacts', m).innerHTML = list.map((c) => `<div class="sc ${inR(c) ? 'on' : ''}" data-id="${c.id}"><div class="scn"><b>${c.fav ? '★ ' : ''}${U.esc(c.name)}</b><small>${U.esc([c.email, c.title || c.dept, c.group].filter(Boolean).join(' · '))}</small></div><button class="btn small" data-to>À</button><button class="btn small" data-cc>Cc</button></div>`).join('')
          || `<div class="status-line">${CONTACTS().length ? 'Aucune personne ne correspond.' : 'Carnet vide. Cliquez sur « Annuaire Outlook… » ou ajoutez des personnes dans Configuration → 📇 Carnet d\'adresses.'}</div>`;
      };
      $('#sd-to', m).parentElement.parentElement.addEventListener('click', (e) => {
        const rc = e.target.closest('.rc'); if (!rc) return;
        const a = rc.dataset.a, k = rc.dataset.k;
        if (e.target.closest('[data-rm]')) R[k] = R[k].filter((x) => x !== a); else add(a, k === 'to' ? 'cc' : 'to');
        drawR();
      });
      $('.send-side', m).addEventListener('click', async (e) => {
        const g = e.target.closest('[data-g]'); if (g) { CONTACTS().filter((c) => c.group === g.dataset.g && c.email).forEach((c) => add(c.email, 'to')); return drawR(); }
        if (e.target.closest('[data-last]')) { (s.lastTo || []).forEach((a) => add(a, 'to')); return drawR(); }
        if (e.target.id === 'sd-ol') { const l = await pickFromOutlook(); l.forEach((c) => c.email && add(c.email, 'to')); return drawR(); }
        const sc = e.target.closest('.sc'); if (!sc) return;
        const c = CONTACTS().find((x) => x.id === sc.dataset.id); if (!c) return;
        if (e.target.closest('[data-cc]')) add(c.email, 'cc');
        else if (e.target.closest('[data-to]') || !R.to.concat(R.cc).some((a) => a.toLowerCase() === c.email.toLowerCase())) add(c.email, 'to');
        else { R.to = R.to.filter((a) => a.toLowerCase() !== c.email.toLowerCase()); R.cc = R.cc.filter((a) => a.toLowerCase() !== c.email.toLowerCase()); }
        drawR();
      });
      $('#sd-q', m).oninput = (e) => { cq = e.target.value; drawC(); };
      const addTyped = (k) => {
        const v = $('#sd-add', m).value; const l = parseAddresses(v);
        if (!l.length) { if (v.trim()) toast('Adresse e-mail non valide', 'err'); return; }
        l.forEach((c) => add(c.email, k));
        const unknown = l.filter((c) => !CONTACTS().some((x) => (x.email || '').toLowerCase() === c.email.toLowerCase()));
        if (unknown.length) { upsertContacts(unknown, 'manuel'); save(); toast(`${unknown.length} adresse(s) ajoutée(s) au carnet`, 'ok'); }
        $('#sd-add', m).value = ''; drawR();
      };
      $('#sd-add', m).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addTyped('to'); } });
      $('#sd-addcc', m).onclick = () => addTyped('cc');
      $('#sd-text', m).addEventListener('input', () => { dirty = true; });
      $('#sd-subj', m).addEventListener('input', () => { dirty = true; });
      $('.sd-opts', m).addEventListener('change', (e) => {
        const k = e.target.dataset.o; if (!k) return;
        opts[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
        if (k === 'method' && opts.method === 'mailto' && opts.attach) toast('La messagerie par défaut ne peut pas joindre de fichier : le dossier du document sera ouvert pour que vous le glissiez dans le mail');
        goLabel(); recompose();
      });
      $('#sd-go', m).onclick = async () => {
        if ($('#sd-add', m).value.trim()) addTyped('to');
        if (!R.to.length && !R.cc.length && !(opts.display && opts.method !== 'mailto')) return toast('Ajoutez au moins un destinataire', 'err');
        $('#sd-go', m).disabled = true; $('#sd-st', m).textContent = opts.method === 'mailto' ? '' : 'Préparation du mail dans Outlook…';
        const ok = await doSend(docs, { to: R.to, cc: R.cc, subject: $('#sd-subj', m).value, text: $('#sd-text', m).value, attach: opts.attach, insertLink: opts.insertLink, insertPath: opts.insertPath, display: opts.display, method: opts.method });
        if (ok) closeModal(); else { $('#sd-go', m).disabled = false; $('#sd-st', m).textContent = ''; }
      };
      goLabel(); drawR(); recompose();
      for (const d of docs) if (d.file) infos[d.id] = await api.docInfo(d.file);
      const total = docs.reduce((n, d) => n + ((infos[d.id] && infos[d.id].size) || 0), 0);
      $('#sd-docs', m).innerHTML = docs.map((d) => { const i = infos[d.id]; return `<div>${docIcon(d)} <b>${U.esc(d.name)}</b> ${d.file ? (i && i.exists ? (i.dir ? '<span class="warn-t">dossier : non joignable</span>' : '<span class="muted">' + fmtSize(i.size) + '</span>') : '<span class="warn-t">fichier introuvable</span>') : ''}${d.url ? ' <span class="muted">· lien</span>' : ''}</div>`; }).join('')
        + (total > 20 * 1048576 ? `<div class="warn-t">⚠ ${fmtSize(total)} : trop lourd pour la plupart des messageries. Préférez « Insérer le lien » ou « l'emplacement du fichier ».</div>` : '');
      recompose();
    }
  });
}

// ============================================================ Ma journée
function renderMyDay() {
  const today = TODAY();
  const now = new Date();
  $('#md-date').textContent = now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const nw = U.nonWorking(now, D.settings.calendar);
  const live = D.tasks.filter((t) => !t.archived);
  const mine = live.filter((t) => t.myDay === today);
  const open = sortTasks(mine.filter((t) => !t.done));
  const done = mine.filter((t) => t.done);
  $('#md-prog').innerHTML = mine.length ? `<b>${done.length}</b> / ${mine.length} terminée(s) <span class="mdbar"><i style="width:${Math.round(done.length / mine.length * 100)}%"></i></span>` : '';
  let html = nw && nw.type !== 'weekend' ? `<div class="md-banner" style="--c:${nw.color}">🌴 Aujourd'hui : ${U.esc(nw.label)}</div>` : '';
  html += `<div class="task-head"><span>⚑</span><span>Tâche</span><span>Thème</span><span>Avancement</span><span>Échéance</span><span></span></div>`;
  if (!mine.length) html += `<div class="empty"><div class="big">☀</div>Votre journée est vide.<br><small>Ajoutez des tâches depuis les suggestions à droite, avec le bouton ☀ d'une tâche, ou tapez ci-dessous.</small></div>`;
  html += open.map(taskRow).join('');
  if (done.length) html += `<div class="section-title">Terminées aujourd'hui (${done.length})</div>` + done.map(taskRow).join('');
  html += `<div class="quick inline"><span class="qi">＋</span><input type="text" id="md-quick" placeholder="Ajouter une tâche à ma journée… (ex. « Appeler Paul 14h !! »)"></div>`;
  const box = $('#myday-list'); const st = box.scrollTop; box.innerHTML = html; box.scrollTop = st;
  $('#md-quick').onkeydown = (e) => {
    if (e.key !== 'Enter' || !e.target.value.trim()) return;
    const r = U.parseQuick(e.target.value, D.settings);
    D.tasks.push({ id: U.uid(), title: r.title, description: '', theme: r.theme || '', priority: r.priority, tags: r.tags, start: today, deadline: r.deadline || today, progress: 0, done: false, archived: false, createdAt: new Date().toISOString(), source: 'manuel', myDay: today, ...(r.recur ? { recur: r.recur, recurIndex: 0 } : {}) });
    commit(); setTimeout(() => $('#md-quick') && $('#md-quick').focus(), 30);
  };
  // suggestions
  // si « Moi » est défini dans l'équipe : on ne suggère que mes tâches et celles non attribuées
  const forMe = (t) => isMineT(t);
  const notMine = live.filter((t) => !t.done && t.myDay !== today && forMe(t));
  const soon = D.settings.general.soonDays;
  const groups = [
    ['Restées d\'un jour précédent', notMine.filter((t) => t.myDay && t.myDay < today)],
    ['En retard', notMine.filter((t) => U.status(t, soon) === 'late')],
    ['Échéance aujourd\'hui', notMine.filter((t) => U.status(t, soon) === 'today')],
    ['Échéance demain', notMine.filter((t) => U.leftOf(t) === 1)],
    ['Priorité haute', notMine.filter((t) => (t.priority || 0) === 3 && (U.leftOf(t) ?? 99) > 1)]
  ];
  const seen = new Set();
  let side = '<div class="card"><div class="section-title">💡 Suggestions</div>';
  let any = false;
  for (const [label, list] of groups) {
    const l = list.filter((t) => !seen.has(t.id)); if (!l.length) continue; any = true;
    l.forEach((t) => seen.add(t.id));
    side += `<div class="day-sep">${label}</div>` + l.slice(0, 8).map((t) => `<div class="sugg" style="--c:${taskColor(t)}"><div class="x">${prioFlag(t.priority)}${U.esc(t.title)}<small>${U.leftLabel(U.leftOf(t))}</small></div><button class="icon-btn" data-add="${t.id}" title="Ajouter à ma journée">＋</button></div>`).join('');
  }
  if (!any) side += '<div class="empty" style="padding:16px">Aucune suggestion. 🎉</div>';
  side += `${any ? '<div class="btns" style="padding:6px 12px"><button class="btn small" id="md-addall">Tout ajouter</button></div>' : ''}</div>`;
  const absNow = absentsOn(today), ctrNow = absentsOn(today, true);
  const absChip = ({ m: mb, ab }) => `<span title="${U.esc(absType(ab.type).label + ' ' + absPeriod(ab) + (ab.comment ? ' — ' + ab.comment : ''))}">${U.avatar(mb, 20)} ${U.esc(mb.name)} <em>${U.esc(absType(ab.type).ico + ' ' + absType(ab.type).label)}${fullDays(ab) || ab.from !== ab.to ? '' : ' ' + SLOTS()[ab.fromSlot].s.replace(':', 'h') + '–' + SLOTS()[ab.toSlot].e.replace(':', 'h')}</em></span>`;
  if (absNow.length || ctrNow.length) side += `<div class="card">${absNow.length ? `<div class="section-title">🌴 Absents aujourd'hui</div><div class="abs-today">${absNow.map(absChip).join('')}</div>` : ''}${ctrNow.length ? `<div class="section-title">⛔ Contraintes du jour</div><div class="abs-today">${ctrNow.map(absChip).join('')}</div>` : ''}</div>`;
  const meets = (D.meetings || []).filter((m) => U.iso(new Date(m.start)) === today);
  if (meets.length) side += `<div class="card"><div class="section-title">📅 Réunions du jour</div>${meets.map((m) => `<div class="meet"><div class="time">${m.allDay ? 'Journée' : U.fmtTime(m.start)}</div><div class="s">${U.esc(m.subject || '')}${m.location ? `<div class="loc">📍 ${U.esc(m.location)}</div>` : ''}</div></div>`).join('')}</div>`;
  const sideEl = $('#myday-side'); sideEl.innerHTML = side;
  sideEl.onclick = (e) => {
    const b = e.target.closest('[data-add]');
    if (b) { const t = D.tasks.find((x) => x.id === b.dataset.add); if (t) { t.myDay = today; commit(); } }
    if (e.target.id === 'md-addall') { seen.forEach((id) => { const t = D.tasks.find((x) => x.id === id); if (t) t.myDay = today; }); commit(); }
  };
  renderBulkBar();
}
bindTaskList($('#myday-list'));

// ============================================================ Kanban
const KB = { group: 'statut', q: '', theme: '', person: '' };
const stageOf = (t) => (t.done ? 'done' : t.stage || ((t.progress || 0) > 0 ? 'doing' : 'todo'));
function renderKanban() {
  $$('#kb-group button').forEach((b) => b.classList.toggle('on', b.dataset.g === KB.group));
  $('#kb-theme').innerHTML = themeOptions(KB.theme, true, 'Tous les thèmes');
  $('#kb-person').innerHTML = personOptions(KB.person); $('#kb-person').hidden = !team().length && !hier().length;
  $('#kb-group [data-g="personne"]').hidden = !team().length && !hier().length;
  if (KB.group === 'personne' && !team().length && !hier().length) KB.group = 'statut';
  const q = U.norm(KB.q);
  const showDone = $('#kb-done').checked;
  const limit = Date.now() - 14 * 86400000;
  renderScopeSel('kanban');
  const list = D.tasks.filter((t) => !t.archived && inScope(t, VSCOPE('kanban')) && (!KB.theme || t.theme === KB.theme) && personMatch(t, KB.person) && (!q || U.norm(t.title + ' ' + (t.tags || []).join(' ')).includes(q)) && (!t.done || (showDone && new Date(t.doneAt || 0).getTime() > limit)));
  let cols;
  if (KB.group === 'priorite') cols = [3, 2, 1, 0].map((p) => ({ key: String(p), label: (p ? '⚑ ' : '') + 'Priorité ' + PRIO[p].l.toLowerCase(), color: p ? PRIO[p].c : '#64748b', items: list.filter((t) => !t.done && (t.priority || 0) === p) }));
  else if (KB.group === 'theme') cols = [...D.settings.themes.map((th) => ({ key: th.id, label: th.name, color: th.color })), { key: '', label: 'Sans thème', color: '#64748b' }].map((c) => ({ ...c, items: list.filter((t) => !t.done && (U.themeOf(D.settings, t.theme) ? t.theme : '') === c.key) })).filter((c) => c.items.length || c.key);
  else if (KB.group === 'personne') cols = [...activeTeam().map((mb) => ({ key: mb.id, label: mb.name, sub: mb.role, color: mb.color, av: U.avatar(mb, 24) })), ...(hier().length ? [{ key: '__hier', label: '🏛 Hiérarchie', sub: hier().map((h) => h.level || h.name).join(' · '), color: '#8b5cf6' }] : []), { key: '__none', label: 'Non attribuées', color: '#64748b' }].map((c) => ({ ...c, items: list.filter((t) => !t.done && (c.key === '__none' ? !(t.assignees || []).length : c.key === '__hier' ? isHierTask(t) : U.concerns(D.settings, t, c.key))) }));
  else cols = [['todo', 'À faire', '#64748b'], ['doing', 'En cours', '#3b82f6'], ['done', 'Terminé', '#22c55e']].map(([k, l, c]) => ({ key: k, label: l, color: c, items: list.filter((t) => stageOf(t) === k) }));
  if (KB.group !== 'statut' && showDone) cols.push({ key: '__done', label: 'Terminé', color: '#22c55e', items: list.filter((t) => t.done) });
  cols.forEach((c) => c.items.sort((a, b) => (b.priority || 0) - (a.priority || 0) || (a.deadline || '9').localeCompare(b.deadline || '9')));
  $('#kanban').innerHTML = cols.map((c) => `<div class="kcol" data-col="${c.key}" style="--c:${c.color}">
      <div class="kh">${c.av || '<i></i>'}<span class="khl">${U.esc(c.label)}${c.sub ? `<em>${U.esc(c.sub)}</em>` : ''}</span><small>${c.items.length}${KB.group === 'personne' && c.key !== '__none' ? ` · ${c.items.filter((t) => U.status(t) === 'late').length} en retard` : ''}</small>${c.key !== 'done' && c.key !== '__done' ? `<button class="icon-btn" data-kadd="${c.key}" title="Ajouter une tâche">＋</button>` : ''}</div>
      <div class="kbody">${c.items.map((t) => kCard(t, c.key)).join('') || '<div class="kempty">Déposez une carte ici</div>'}</div></div>`).join('');
}
function kCard(t, colKey) {
  const st = U.status(t, D.settings.general.soonDays);
  const n = (t.steps || []).length;
  const par = parentOf(t);
  const kids = kidsOf(t);
  return `<div class="kcard ${t.done ? 'done' : ''}" draggable="true" data-id="${t.id}" data-from="${colKey || ''}" style="--c:${taskColor(t)}">
    ${par ? `<div class="kpar">↳ ${U.esc(par.title)}</div>` : ''}
    <div class="kt">${prioFlag(t.priority)}${t.milestone ? '◆ ' : ''}${U.esc(t.title)}${t.recur && t.recur.enabled ? ' 🔁' : ''}</div>
    <div class="km">${t.deadline ? `<span class="due-chip ${st}">📅 ${t.done ? U.fmtDate(t.deadline, { day: 'numeric', month: 'short' }) : U.leftLabel(U.leftOf(t))}</span>` : ''}${n ? `<span class="ic">☑ ${stepsDone(t)}/${n}</span>` : ''}${kids.length ? `<span class="ic">🧩 ${kids.filter((k) => k.done).length}/${kids.length}</span>` : ''}${(t.attachments || []).length ? '<span class="ic">📎</span>' : ''}${t.myDay === TODAY() ? '<span class="ic">☀</span>' : ''}${tagChips(t)}<span class="kav">${avs(t, 20, 3)}</span></div>
    ${KB.group !== 'theme' && U.themeOf(D.settings, t.theme) ? `<div class="km">${themeChip(t.theme)}</div>` : ''}
    <div class="kp"><i style="width:${t.progress || 0}%"></i></div></div>`;
}
$('#kanban').addEventListener('click', (e) => {
  const add = e.target.closest('[data-kadd]');
  if (add) { const k = add.dataset.kadd; const pre = KB.group === 'priorite' ? { priority: +k } : KB.group === 'theme' ? { theme: k } : KB.group === 'personne' ? { assignees: k === '__none' ? [] : k === '__hier' ? [...hierIds()] : [k] } : k === 'doing' ? { stage: 'doing' } : {}; return editTask(null, pre); }
  const c = e.target.closest('.kcard'); if (!c) return;
  const t = D.tasks.find((x) => x.id === c.dataset.id); if (t) editTask(t);
});
$('#kanban').addEventListener('dragstart', (e) => { const c = e.target.closest('.kcard'); if (!c) return; e.dataTransfer.setData('text/x-task', c.dataset.id); e.dataTransfer.setData('text/x-from', c.dataset.from || ''); c.classList.add('dragging'); });
$('#kanban').addEventListener('dragend', () => { $$('.kcard.dragging').forEach((x) => x.classList.remove('dragging')); $$('.kcol.over').forEach((x) => x.classList.remove('over')); });
$('#kanban').addEventListener('dragover', (e) => { const col = e.target.closest('.kcol'); if (!col) return; e.preventDefault(); $$('.kcol.over').forEach((x) => x !== col && x.classList.remove('over')); col.classList.add('over'); });
$('#kanban').addEventListener('drop', (e) => {
  const col = e.target.closest('.kcol'); if (!col) return; e.preventDefault();
  const t = D.tasks.find((x) => x.id === e.dataTransfer.getData('text/x-task')); if (!t) return;
  const k = col.dataset.col;
  if (k === 'done' || k === '__done') { if (!t.done) return setDone(t, true); return; }
  if (t.done) { t.done = false; delete t.doneAt; t.progress = t.progressBefore != null && t.progressBefore < 100 ? t.progressBefore : 0; }
  if (KB.group === 'statut') { t.stage = k; if (k === 'todo' && !(t.steps || []).length) t.progress = 0; if (k === 'doing' && !(t.progress)) t.progress = 5; }
  else if (KB.group === 'priorite') t.priority = +k;
  else if (KB.group === 'theme') t.theme = k;
  else if (KB.group === 'personne') {
    if (!canAssign(t)) { toast('Seuls les responsables attribuent les tâches d\'équipe', 'err'); return renderKanban(); }
    const from = e.dataTransfer.getData('text/x-from');
    const a = new Set(t.assignees || []);
    if (from === '__hier') hierIds().forEach((h) => a.delete(h)); else if (from && from !== '__none') a.delete(from);
    if (k === '__none') a.clear(); else if (k === '__hier') hierIds().forEach((h) => a.add(h)); else a.add(k);
    t.assignees = [...a];
    toast(k === '__none' ? `« ${t.title} » n'est plus attribuée` : `« ${t.title} » → ${k === '__hier' ? 'la hiérarchie' : memberName(k)}`, 'ok');
  }
  commit();
});
$$('#kb-group button').forEach((b) => b.onclick = () => { KB.group = b.dataset.g; renderKanban(); });
$('#kb-search').oninput = (e) => { KB.q = e.target.value; renderKanban(); };
$('#kb-theme').onchange = (e) => { KB.theme = e.target.value; renderKanban(); };
$('#kb-person').onchange = (e) => { KB.person = e.target.value; renderKanban(); };
$('#kb-done').onchange = () => renderKanban();
$('#kb-new').onclick = () => editTask();

// ============================================================ Calendrier (vue mois)
const CAL = { month: null, person: '' };
function renderCalendar() {
  renderScopeSel('calendar');
  if (!CAL.month) { const n = new Date(); CAL.month = new Date(n.getFullYear(), n.getMonth(), 1); }
  const m0 = CAL.month;
  $('#cal-title').textContent = m0.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  $('#cal-person').innerHTML = personOptions(CAL.person); $('#cal-person').hidden = !team().length && !hier().length;
  const first = U.mondayOf(m0);
  const last = new Date(m0.getFullYear(), m0.getMonth() + 1, 0);
  const weeks = Math.ceil((U.days(first, last) + 1) / 7);
  const end = U.addDays(first, weeks * 7 - 1);
  const cal = D.settings.calendar;
  const showMeet = $('#cal-meet').checked, showDone = $('#cal-done').checked, showGhost = $('#cal-ghost').checked;
  const byDay = {};
  const put = (iso, html) => { (byDay[iso] = byDay[iso] || []).push(html); };
  TIPS.clear();
  for (const t of D.tasks) {
    if (t.archived || !t.deadline || (t.done && !showDone) || !personMatch(t, CAL.person) || !inScope(t, VSCOPE('calendar'))) continue;
    const iso = t.deadline.slice(0, 10);
    const st = U.status(t, D.settings.general.soonDays);
    put(iso, `<div class="cev ${t.done ? 'done' : ''} ${st}" draggable="true" data-id="${t.id}" style="--c:${taskColor(t)}" title="${U.esc(t.title)}">${U.hasTime(t.deadline) ? `<b>${t.deadline.slice(11, 16)}</b> ` : ''}${t.priority ? prioFlag(t.priority) : ''}${t.milestone ? '◆ ' : ''}${U.esc(t.title)}${(t.assignees || []).length ? ` <span class="cav">${t.assignees.map((id) => U.esc((U.memberOf(D.settings, id) || {}).initials || U.initials(memberName(id)))).join(' ')}</span>` : ''}</div>`);
    if (showGhost && t.recur && t.recur.enabled && !t.recurSpawned) {
      for (const o of U.recurBetween(t.recur, first, end, cal, (t.recurIndex || 0) + 1)) {
        if (U.iso(o.date) <= iso) continue;
        put(U.iso(o.date), `<div class="cev ghost" style="--c:${taskColor(t)}" title="Occurrence à venir">🔁 ${U.esc(t.title)}</div>`);
      }
    }
  }
  if (showMeet) for (const mt of D.meetings || []) { const d = new Date(mt.start); if (d < first || d > U.addDays(end, 1)) continue; put(U.iso(d), `<div class="cev meet" title="${U.esc(mt.subject || '')}${mt.location ? ' — ' + U.esc(mt.location) : ''}">${mt.allDay ? '' : `<b>${U.fmtTime(mt.start)}</b> `}${U.esc(mt.subject || '')}</div>`); }
  let html = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'].map((d) => `<div class="cdh">${d}</div>`).join('');
  const today = TODAY();
  for (let i = 0; i < weeks * 7; i++) {
    const d = U.addDays(first, i); const iso = U.iso(d);
    const nw = U.nonWorking(d, cal);
    const items = byDay[iso] || [];
    const max = weeks > 5 ? 4 : 5;
    html += `<div class="cday ${d.getMonth() !== m0.getMonth() ? 'out' : ''} ${iso === today ? 'today' : ''} ${nw ? 'nw' : ''}" data-day="${iso}" style="${nw && nw.type !== 'weekend' ? `--nw:${U.hexA(nw.color, 0.16)}` : ''}">
      <div class="cdn"><span>${d.getDate() === 1 ? d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : d.getDate()}</span>${nw && nw.type !== 'weekend' ? `<em style="color:${nw.color}">${U.esc(nw.label)}</em>` : ''}<button class="icon-btn cadd" data-new="${iso}" title="Nouvelle tâche ce jour">＋</button></div>
      ${items.slice(0, max).join('')}${items.length > max ? `<div class="cmore" data-more="${iso}">+ ${items.length - max} autre(s)</div>` : ''}</div>`;
  }
  const g = $('#cal'); g.style.gridTemplateRows = `28px repeat(${weeks}, 1fr)`; g.innerHTML = html;
  $('#cal-legend').innerHTML = ['ferie', 'vacances', 'repos', 'rtt'].map((k) => `<span><i style="--c:${U.NW_TYPES[k].color}"></i>${U.NW_TYPES[k].label}</span>`).join('') + '<span><i style="--c:var(--accent)"></i>Réunion</span>';
}
$('#cal').addEventListener('click', (e) => {
  const n = e.target.closest('[data-new]'); if (n) return editTask(null, { start: n.dataset.new, deadline: n.dataset.new });
  const more = e.target.closest('[data-more]'); if (more) { more.parentElement.classList.add('expanded'); more.remove(); return; }
  const ev = e.target.closest('.cev[data-id]'); if (ev) { const t = D.tasks.find((x) => x.id === ev.dataset.id); if (t) editTask(t); }
});
$('#cal').addEventListener('dblclick', (e) => { const d = e.target.closest('.cday'); if (d && !e.target.closest('.cev')) editTask(null, { start: d.dataset.day, deadline: d.dataset.day }); });
$('#cal').addEventListener('dragstart', (e) => { const ev = e.target.closest('.cev[data-id]'); if (ev) e.dataTransfer.setData('text/x-task', ev.dataset.id); });
$('#cal').addEventListener('dragover', (e) => { const d = e.target.closest('.cday'); if (!d) return; e.preventDefault(); $$('.cday.over').forEach((x) => x !== d && x.classList.remove('over')); d.classList.add('over'); });
$('#cal').addEventListener('drop', (e) => {
  const d = e.target.closest('.cday'); if (!d) return; e.preventDefault();
  $$('.cday.over').forEach((x) => x.classList.remove('over'));
  const t = D.tasks.find((x) => x.id === e.dataTransfer.getData('text/x-task')); if (!t) return;
  const delta = U.days(U.parse(t.deadline), U.parse(d.dataset.day)); if (!delta) return;
  if (t.start) t.start = shiftDate(t.start, delta);
  t.deadline = shiftDate(t.deadline, delta);
  const nw = U.nonWorking(d.dataset.day, D.settings.calendar);
  toast(`« ${t.title} » → ${U.fmtDate(t.deadline, { weekday: 'long', day: 'numeric', month: 'long' })}${nw ? ' ⚠ ' + nw.label : ''}`, nw ? '' : 'ok');
  commit();
});
$('#cal-prev').onclick = () => { CAL.month = new Date(CAL.month.getFullYear(), CAL.month.getMonth() - 1, 1); renderCalendar(); };
$('#cal-next').onclick = () => { CAL.month = new Date(CAL.month.getFullYear(), CAL.month.getMonth() + 1, 1); renderCalendar(); };
$('#cal-today').onclick = () => { CAL.month = null; renderCalendar(); };
$('#cal-person').onchange = (e) => { CAL.person = e.target.value; renderCalendar(); };
['#cal-meet', '#cal-done', '#cal-ghost'].forEach((s) => { $(s).onchange = () => renderCalendar(); });
$('#cal').addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) < 30 || $('#cal').scrollHeight > $('#cal').clientHeight + 5) return; (e.deltaY > 0 ? $('#cal-next') : $('#cal-prev')).click(); }, { passive: true });

// ============================================================ Statistiques
let stTheme = '';
function bars(data, opts = {}) {
  const max = Math.max(1, ...data.flatMap((d) => d.v));
  const h = opts.h || 160;
  const w = Math.max(28, Math.floor(620 / data.length));
  const series = opts.series || [{ c: 'var(--accent)' }];
  return `<div class="bars" style="height:${h + 34}px">${data.map((d) => `<div class="bcol" style="flex:1;min-width:18px" title="${U.esc(d.t || d.l)}">
      <div class="bstack" style="height:${h}px">${d.v.map((v, i) => `<div class="b" style="height:${(v / max) * h}px;background:${series[i].c}">${v ? `<span>${v}</span>` : ''}</div>`).join('')}</div>
      <div class="bl">${U.esc(d.l)}</div></div>`).join('')}</div>${opts.legend ? `<div class="legend" style="margin-top:6px">${series.map((s) => `<span><i style="--c:${s.c}"></i>${s.n}</span>`).join('')}</div>` : ''}`;
}
function hbars(rows) {
  const max = Math.max(1, ...rows.map((r) => r.v));
  return rows.map((r) => `<div class="hb"><span class="hl">${r.l}</span><div class="ht"><i style="width:${(r.v / max) * 100}%;background:${r.c}"></i></div><b>${r.v}</b></div>`).join('') || '<div class="status-line">Aucune donnée.</div>';
}
function renderStats() {
  $('#st-theme').innerHTML = themeOptions(stTheme, true, 'Tous les thèmes');
  renderScopeSel('stats');
  const all = D.tasks.filter((t) => inScope(t, VSCOPE('stats')) && (!stTheme || t.theme === stTheme));
  const now = new Date(); const t0 = U.today();
  const done = all.filter((t) => t.done && t.doneAt);
  const active = all.filter((t) => !t.done && !t.archived);
  const wk = U.mondayOf(now);
  const doneWeek = done.filter((t) => new Date(t.doneAt) >= wk).length;
  const doneMonth = done.filter((t) => new Date(t.doneAt) >= new Date(now.getFullYear(), now.getMonth(), 1)).length;
  const late = active.filter((t) => U.status(t) === 'late').length;
  const recent = done.filter((t) => t.deadline && new Date(t.doneAt) >= U.addDays(t0, -90));
  const onTime = recent.filter((t) => U.iso(new Date(t.doneAt)) <= t.deadline.slice(0, 10)).length;
  const rate = recent.length ? Math.round((onTime / recent.length) * 100) : null;
  const durs = done.filter((t) => t.createdAt && new Date(t.doneAt) >= U.addDays(t0, -90)).map((t) => (new Date(t.doneAt) - new Date(t.createdAt)) / 86400000);
  const avg = durs.length ? (durs.reduce((a, b) => a + b, 0) / durs.length) : null;
  // 12 dernières semaines : créées vs terminées
  const weeks = [];
  for (let i = 11; i >= 0; i--) {
    const a = U.addDays(wk, -7 * i), b = U.addDays(a, 7);
    weeks.push({ l: 'S' + U.weekNumber(a), t: 'Semaine du ' + a.toLocaleDateString('fr-FR'), v: [all.filter((t) => t.createdAt && new Date(t.createdAt) >= a && new Date(t.createdAt) < b).length, done.filter((t) => new Date(t.doneAt) >= a && new Date(t.doneAt) < b).length] });
  }
  // 8 prochaines semaines : échéances
  const ahead = [];
  for (let i = 0; i < 8; i++) {
    const a = U.addDays(wk, 7 * i), b = U.addDays(a, 7);
    const lst = active.filter((t) => t.deadline && U.parse(t.deadline) >= a && U.parse(t.deadline) < b);
    ahead.push({ l: 'S' + U.weekNumber(a), t: 'Semaine du ' + a.toLocaleDateString('fr-FR'), v: [lst.length] });
  }
  const byTheme = [...D.settings.themes.map((th) => ({ l: U.esc(th.name), c: th.color, v: active.filter((t) => t.theme === th.id).length })), { l: 'Sans thème', c: '#64748b', v: active.filter((t) => !U.themeOf(D.settings, t.theme)).length }].filter((r) => r.v);
  const byPrio = [3, 2, 1, 0].map((p) => ({ l: (p ? '⚑ ' : '') + PRIO[p].l, c: p ? PRIO[p].c : '#64748b', v: active.filter((t) => (t.priority || 0) === p).length }));
  const lateByTheme = [...D.settings.themes.map((th) => ({ l: U.esc(th.name), c: th.color, v: active.filter((t) => t.theme === th.id && U.status(t) === 'late').length }))].filter((r) => r.v);
  const kpi = (n, l, cls, sub) => `<div class="stat ${cls || ''}"><div class="n">${n}</div><div class="l">${l}</div>${sub ? `<div class="l" style="font-size:11px">${sub}</div>` : ''}</div>`;
  $('#stats-body').innerHTML = `
    <div class="stats" style="grid-template-columns:repeat(6,minmax(120px,1fr))">
      ${kpi(active.length, 'Tâches en cours')}
      ${kpi(doneWeek, 'Terminées cette semaine', 'done')}
      ${kpi(doneMonth, 'Terminées ce mois-ci', 'done')}
      ${kpi(late, 'En retard', 'late')}
      ${kpi(rate == null ? '—' : rate + ' %', 'Délais respectés', rate != null && rate < 70 ? 'late' : 'done', '90 derniers jours')}
      ${kpi(avg == null ? '—' : avg.toFixed(1).replace('.', ',') + ' j', 'Durée moyenne', '', 'de la création à la fin')}
    </div>
    ${team().length || hier().length ? teamStatsCard(all) : ''}
    <div class="st-grid">
      <div class="card st-card"><h3>Activité des 12 dernières semaines</h3>${bars(weeks, { series: [{ c: '#94a3b8', n: 'Créées' }, { c: '#22c55e', n: 'Terminées' }], legend: true })}</div>
      <div class="card st-card"><h3>Échéances des 8 prochaines semaines</h3>${bars(ahead, { series: [{ c: 'var(--accent)' }] })}</div>
      <div class="card st-card"><h3>Tâches en cours par thème</h3>${hbars(byTheme)}</div>
      <div class="card st-card"><h3>Tâches en cours par priorité</h3>${hbars(byPrio)}</div>
      <div class="card st-card"><h3>Retards par thème</h3>${hbars(lateByTheme)}</div>
      <div class="card st-card"><h3>Avancement moyen des tâches en cours</h3>${(() => { const avgP = active.length ? Math.round(active.reduce((a, t) => a + (t.progress || 0), 0) / active.length) : 0; return `<div class="gauge"><div class="gv" style="--p:${avgP}"><span>${avgP} %</span></div><div class="status-line">${active.filter((t) => (t.progress || 0) === 0).length} non commencée(s) · ${active.filter((t) => (t.progress || 0) > 0).length} entamée(s)</div></div>`; })()}</div>
    </div>`;
}
$('#st-theme').onchange = (e) => { stTheme = e.target.value; renderStats(); };
function teamStatsCard(all) {
  const t0 = U.today();
  const active = all.filter((t) => !t.done && !t.archived);
  const rows = [...activeTeam(), ...(hier().length ? [{ id: '__hier', name: '🏛 Hiérarchie', role: 'notes associées et tâches attribuées', color: '#8b5cf6' }] : []), { id: '__none', name: 'Non attribuées', color: '#64748b' }].map((mb) => {
    const mine = (lst) => lst.filter((t) => mb.id === '__none' ? !(t.assignees || []).length : mb.id === '__hier' ? isHierTask(t) : U.concerns(D.settings, t, mb.id));
    const a = mine(active);
    return { mb, open: a.length, late: a.filter((t) => U.status(t) === 'late').length, week: a.filter((t) => { const l = U.leftOf(t); return l !== null && l >= 0 && l <= 7; }).length,
      done30: mine(all.filter((t) => t.done && t.doneAt && new Date(t.doneAt) >= U.addDays(t0, -30))).length, avg: a.length ? Math.round(a.reduce((s, t) => s + (t.progress || 0), 0) / a.length) : null };
  }).filter((r) => (r.mb.id !== '__none' && r.mb.id !== '__hier') || r.open);
  const max = Math.max(1, ...rows.map((r) => r.open));
  return `<div class="card st-card"><h3>👥 Charge de l'équipe</h3><table class="team-tbl"><tr><th>Personne</th><th>Charge (tâches en cours)</th><th>En cours</th><th>En retard</th><th>≤ 7 jours</th><th>Terminées (30 j)</th><th>Avancement moyen</th></tr>
    ${rows.map((r) => `<tr data-person="${r.mb.id}"><td>${r.mb.id !== '__none' && r.mb.id !== '__hier' ? U.avatar(r.mb, 22) : ''} <b>${U.esc(r.mb.name)}</b>${r.mb.role ? `<small> · ${U.esc(r.mb.role)}</small>` : ''}</td>
      <td><div class="ht"><i style="width:${(r.open / max) * 100}%;background:${r.mb.color}"></i></div></td><td>${r.open}</td><td class="${r.late ? 'late' : ''}">${r.late}</td><td>${r.week}</td><td>${r.done30}</td><td>${r.avg == null ? '—' : r.avg + ' %'}</td></tr>`).join('')}</table>
    <div class="status-line">Cliquez sur une personne pour voir ses tâches.</div></div>`;
}
$('#stats-body').addEventListener('click', (e) => { const r = e.target.closest('[data-person]'); if (!r) return; TF.person = r.dataset.person; TF.status = 'all'; setView('tasks'); });

// ============================================================ Archives
let archQ = '';
function renderArchives() {
  const q = U.norm(archQ);
  let tb = $('#arch-trash');
  if (!tb) { tb = document.createElement('button'); tb.className = 'btn'; tb.id = 'arch-trash'; tb.textContent = '🗑 Corbeille de l\'équipe'; tb.onclick = showTrash; $('#view-archives .view-head h1').after(tb); }
  tb.hidden = !SHM() || !isMgr();
  let hb = $('#arch-hist');
  if (!hb) { hb = document.createElement('button'); hb.className = 'btn'; hb.id = 'arch-hist'; hb.textContent = '🕘 Historique'; hb.onclick = () => showHistory({}); tb.after(hb); }
  hb.hidden = !SHM();
  const list = D.tasks.filter((t) => t.archived && (!q || U.norm(t.title + ' ' + (t.description || '')).includes(q)))
    .sort((a, b) => (b.archivedAt || '').localeCompare(a.archivedAt || ''));
  let html = `<div class="task-head" style="grid-template-columns:minmax(220px,1fr) 140px 120px 130px 130px 80px"><span>Tâche</span><span>Thème</span><span>Échéance</span><span>Statut</span><span>Archivée le</span><span></span></div>`;
  if (!list.length) html += '<div class="empty"><div class="big">🗄</div>Aucune tâche archivée.</div>';
  html += list.map((t) => `<div class="task-row" data-id="${t.id}" style="grid-template-columns:minmax(220px,1fr) 140px 120px 130px 130px 80px;--c:${colorOf(t.theme)}">
      <div class="t-main"><div class="t-title" style="cursor:default">${U.esc(t.title)}</div>${t.description ? `<div class="t-desc">${U.esc(t.description)}</div>` : ''}</div>
      <div>${themeChip(t.theme)}</div>
      <div>${t.deadline ? U.fmtDate(t.deadline) : '—'}</div>
      <div class="due ${t.done ? 'done' : 'late'}"><small>${t.done ? '✔ Terminée' : 'Non terminée'} · ${t.progress || 0}%</small></div>
      <div>${t.archivedAt ? U.fmtDate(new Date(t.archivedAt)) : '—'}</div>
      <div class="row-actions" style="opacity:1">${canArchive(t) ? '<button class="icon-btn" data-a="restore" title="Restaurer">↩</button>' : ''}${canDelete(t, 'tasks') ? '<button class="icon-btn" data-a="del" title="Supprimer définitivement">🗑</button>' : ''}</div>
    </div>`).join('');
  $('#arch-list').innerHTML = html;
}
$('#arch-search').oninput = (e) => { archQ = e.target.value; renderArchives(); };
$('#arch-list').addEventListener('click', async (e) => {
  const a = e.target.closest('[data-a]'); if (!a) return;
  const t = D.tasks.find((x) => x.id === a.closest('.task-row').dataset.id); if (!t) return;
  if (a.dataset.a === 'restore') { t.archived = false; delete t.archivedAt; commit(); toast('Tâche restaurée', 'ok'); }
  else if (await confirmBox(`Supprimer définitivement « ${U.esc(t.title)} » ?`, 'Supprimer', true)) { D.tasks = D.tasks.filter((x) => x !== t); commit(); }
});
$('#btn-empty-archives').onclick = async () => {
  if (!isMgr()) return toast(NO_RIGHT, 'err');
  const n = D.tasks.filter((t) => t.archived).length;
  if (!n) return toast('Les archives sont déjà vides');
  if (await confirmBox(`Supprimer définitivement les ${n} tâche(s) archivée(s) ? Cette action est irréversible.`, 'Tout supprimer', true)) { D.tasks = D.tasks.filter((t) => !t.archived); commit(); }
};

// ============================================================ Approbations (version partagée)
/** Valeur lisible d'un champ de tâche (pour comparer avant / après). */
function fmtVal(k, v) {
  if (v === null || v === undefined || v === '') return '<i class="muted">vide</i>';
  if (k === 'deadline' || k === 'start') return U.esc(U.fmtDate(v, { day: 'numeric', month: 'short', year: 'numeric' }) + (U.hasTime(v) ? ' ' + v.slice(11, 16) : ''));
  if (k === 'progress') return v + ' %';
  if (k === 'done') return v ? 'terminée' : 'à faire';
  if (k === 'theme') return U.esc((U.themeOf(D.settings, v) || {}).name || '—');
  if (k === 'priority') return U.esc(PRIO[+v] ? PRIO[+v].l : v);
  if (k === 'assignees') return U.esc((v || []).map(memberName).join(', ') || '—');
  if (k === 'parentId') return U.esc((D.tasks.find((t) => t.id === v) || {}).title || '—');
  if (k === 'steps') return `${(v || []).filter((x) => x.done).length}/${(v || []).length} étape(s)`;
  if (k === 'notes' || k === 'attachments' || k === 'tags') return `${(v || []).length} élément(s)`;
  if (k === 'recur') return U.esc(v && v.enabled ? U.recurLabel(v) : 'aucune');
  if (typeof v === 'object') return '…';
  return U.esc(String(v).slice(0, 120));
}
function propDiff(p) {
  if (p.type === 'ajout') return 'nouvelle tâche';
  const ks = Object.keys(p.changes || {}).filter((k) => !FIELD_SKIP.includes(k));
  return ks.map((k) => `<span class="pd"><b>${U.esc(fieldLabel(k))}</b> : ${fmtVal(k, p.before[k])} → ${fmtVal(k, p.changes[k])}</span>`).join(' ') || '<i class="muted">aucun changement</i>';
}
/** Décision d'un responsable : applique (ou non) les propositions, puis les marque. */
function decide(list, status, comment) {
  if (!isMgr()) return toast(NO_RIGHT, 'err');
  const now = new Date().toISOString();
  let n = 0;
  for (const p of list) {
    if (p.status !== 'pending') continue;
    const t = D.tasks.find((x) => x.id === p.target);
    if (status === 'approved' && t) {
      if (p.type === 'ajout') delete t.pendingApproval;
      else for (const [k, v] of Object.entries(p.changes || {})) { if (v === null) delete t[k]; else t[k] = JSON.parse(JSON.stringify(v)); }
    }
    if (status === 'rejected' && p.type === 'ajout' && t) { D.tasks = D.tasks.filter((x) => x.id !== t.id && x.parentId !== t.id); }
    Object.assign(p, { status, decidedBy: SH().name || '', decidedAt: now });
    if (comment) p.decisionComment = comment;
    n++;
  }
  if (!n) return;
  commit();
  toast(`${status === 'approved' ? '✅' : '❌'} ${n} proposition(s) ${status === 'approved' ? 'approuvée(s)' : 'refusée(s)'}`, 'ok');
}
const APF = { show: 'pending' };
function renderApprovals() {
  const mgr = isMgr();
  const all = PROPS().filter((p) => mgr || p.user === SH().user).sort((a, b) => (b.at || '').localeCompare(a.at || ''));
  const list = APF.show === 'pending' ? all.filter((p) => p.status === 'pending') : all.filter((p) => p.status !== 'pending').slice(0, 150);
  $('#view-approvals h1').textContent = mgr ? 'Approbations' : 'Mes propositions';
  $$('#ap-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.s === APF.show));
  $('#ap-all').hidden = !mgr || APF.show !== 'pending' || !list.length;
  $('#ap-hint').innerHTML = mgr
    ? 'Les membres de l\'équipe peuvent ajouter et modifier les tâches d\'équipe : leurs changements arrivent ici et ne sont appliqués qu\'après votre approbation. Réglages : Configuration → Équipe → ✅ Approbation.'
    : 'Vos ajouts et modifications de tâches d\'équipe sont envoyés aux responsables ; ils sont appliqués dès qu\'un responsable les approuve.';
  const St = { pending: '⏳ En attente', approved: '✅ Approuvée', rejected: '❌ Refusée', withdrawn: '↩ Retirée' };
  $('#ap-list').innerHTML = list.map((p) => {
    const t = D.tasks.find((x) => x.id === p.target);
    const stale = p.status === 'pending' && p.type !== 'ajout' && t && Object.keys(p.before || {}).some((k) => JSON.stringify(t[k] ?? null) !== JSON.stringify(p.before[k]));
    return `<div class="ap-row ${p.status}" data-pid="${p.id}">
      <div class="ap-main"><div><b>${U.esc(p.by || p.user)}</b> ${p.type === 'ajout' ? 'propose une <b>nouvelle tâche</b>' : 'propose de modifier'} « <a href="#" data-open="${U.esc(p.target)}">${U.esc(t ? t.title : p.title)}</a> » <small class="muted">${fmtWhen(p.at)}</small></div>
        <div class="ap-diff">${propDiff(p)}</div>
        ${stale ? '<div class="warn-t">⚠ La tâche a changé depuis cette proposition : vérifiez avant d\'approuver.</div>' : ''}
        ${!t && p.status === 'pending' ? '<div class="warn-t">Cette tâche n\'existe plus.</div>' : ''}
        ${p.status !== 'pending' ? `<div class="muted" style="font-size:12px">${St[p.status]}${p.decidedBy ? ' par ' + U.esc(p.decidedBy) : ''}${p.decidedAt ? ' le ' + fmtWhen(p.decidedAt) : ''}${p.decisionComment ? ' — « ' + U.esc(p.decisionComment) + ' »' : ''}</div>` : ''}</div>
      <div class="ap-acts">${p.status === 'pending' ? (mgr ? `<button class="btn small primary" data-ap="ok">✅ Approuver</button><button class="btn small" data-ap="no">❌ Refuser…</button>` : p.user === SH().user ? '<button class="btn small" data-ap="withdraw">↩ Retirer</button>' : '') : `<span class="chip">${St[p.status]}</span>`}</div></div>`;
  }).join('') || `<div class="empty"><div class="big">${APF.show === 'pending' ? '✅' : '🗂'}</div>${APF.show === 'pending' ? (mgr ? 'Aucune proposition en attente.' : 'Aucune proposition en attente.') : 'Aucune décision récente.'}</div>`;
}
$('#ap-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-s]'); if (b) { APF.show = b.dataset.s; renderApprovals(); } });
$('#ap-all').onclick = async () => { const l = pendingProps(); if (l.length && await confirmBox(`Approuver les ${l.length} proposition(s) en attente ?`, 'Tout approuver')) decide(l, 'approved'); };
$('#ap-list').addEventListener('click', async (e) => {
  const o = e.target.closest('[data-open]');
  if (o) { e.preventDefault(); const t = D.tasks.find((x) => x.id === o.dataset.open); if (t) editTask(t); return; }
  const b = e.target.closest('[data-ap]'); if (!b) return;
  const p = PROPS().find((x) => x.id === b.closest('[data-pid]').dataset.pid); if (!p) return;
  if (b.dataset.ap === 'ok') return decide([p], 'approved');
  if (b.dataset.ap === 'no') { const c = await promptBox('Motif du refus (facultatif, visible par l\'auteur)', '', ''); if (c === null) return; return decide([p], 'rejected', c); }
  if (b.dataset.ap === 'withdraw') { p.status = 'withdrawn'; commit(); toast('Proposition retirée', 'ok'); }
});

// ============================================================ Mes rendez-vous (Outlook)
function renderMeetings() {
  const range = $('#mt-range').value;
  const q = U.norm($('#mt-search').value);
  const now = new Date();
  let from = U.today(), to = U.addDays(from, (+range || 14));
  if (range === 'past') { from = U.addDays(U.today(), -7); to = U.today(); }
  const list = (D.meetings || []).filter((m) => { const st = new Date(m.start); return st >= from && st < U.addDays(to, 1) && (!q || U.norm([m.subject, m.location, m.organizer].join(' ')).includes(q)); })
    .sort((a, b) => a.start.localeCompare(b.start));
  const o = D.settings.outlook || {};
  $('#mt-status').textContent = o.lastSync ? `Synchronisé le ${new Date(o.lastSync).toLocaleString('fr-FR')}` : '';
  const ptask = (m) => D.tasks.some((t) => t.meetingId === m.id && !t.archived);
  let html = '', day = '';
  for (const m of list) {
    const d = U.iso(new Date(m.start));
    if (d !== day) { day = d; html += `<div class="mt-day">${U.fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' })}${d === TODAY() ? ' — aujourd\'hui' : ''}</div>`; }
    const st = new Date(m.start), en = m.end ? new Date(m.end) : null;
    const cls = en && en < now ? 'past' : st <= now && (!en || en > now) ? 'now' : '';
    html += `<div class="mt-row ${cls}" data-mid="${U.esc(m.id || '')}">
      <div class="tm">${m.allDay ? 'Journée' : U.fmtTime(m.start)}${!m.allDay && en ? `<small>→ ${U.fmtTime(m.end)}</small>` : ''}</div>
      <div class="sj"><b>${U.esc(m.subject || '(sans objet)')}</b>${m.location ? `<small>📍 ${U.esc(m.location)}</small>` : ''}${m.organizer ? `<small> · ${U.esc(m.organizer)}</small>` : ''}</div>
      <div>${ptask(m) ? '<span class="chip" title="Une tâche de préparation existe">✔ tâche</span>' : `<button class="btn small" data-mprep title="Créer une tâche pour préparer ce rendez-vous">＋ Tâche de préparation</button>`}</div></div>`;
  }
  if (!list.length) html = `<div class="empty"><div class="big">🗓</div>${(D.meetings || []).length ? 'Aucun rendez-vous sur cette période.' : 'Aucun rendez-vous importé.<br><small>Activez le lien avec le calendrier Outlook dans Configuration → 📅 Outlook &amp; Excel, puis « Synchroniser ».</small>'}</div>`;
  $('#meetings-list').innerHTML = html;
}
$('#mt-range').onchange = () => renderMeetings();
$('#mt-search').oninput = () => renderMeetings();
$('#mt-sync').onclick = async () => { toast('⟳ Synchronisation Outlook…'); const r = await api.syncOutlook(); toast(r.ok ? `✔ ${r.count} rendez-vous${r.extra || ''}` : '⚠ ' + r.error, r.ok ? 'ok' : 'err'); };
$('#meetings-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-mprep]'); if (!b) return;
  const m = (D.meetings || []).find((x) => x.id === b.closest('.mt-row').dataset.mid); if (!m) return;
  const day = U.iso(new Date(m.start));
  editTask(null, { title: 'Préparer : ' + (m.subject || 'réunion'), deadline: day + (m.allDay ? '' : 'T' + U.fmtTime(m.start)), start: U.iso(U.addDays(U.parse(day), -2)) < TODAY() ? TODAY() : U.iso(U.addDays(U.parse(day), -2)), meetingId: m.id, private: SHM() ? true : undefined, description: m.location ? '📍 ' + m.location : '' });
});

// ============================================================ Absences et contraintes de l'équipe
const ABS_DEF_TYPES = [
  { id: 'conges', label: 'Congés', color: '#22c55e', ico: '🌴', cat: 'absence' },
  { id: 'rtt', label: 'RTT', color: '#06b6d4', ico: '🕒', cat: 'absence' },
  { id: 'formation', label: 'Formation', color: '#a855f7', ico: '🎓', cat: 'absence' },
  { id: 'mission', label: 'Déplacement', color: '#f59e0b', ico: '✈', cat: 'absence' },
  { id: 'maladie', label: 'Maladie', color: '#ef4444', ico: '🩹', cat: 'absence' },
  { id: 'autre', label: 'Autre absence', color: '#94a3b8', ico: '•', cat: 'absence' },
  { id: 'teletravail', label: 'Télétravail', color: '#64748b', ico: '🏠', cat: 'contrainte' },
  { id: 'reunion', label: 'Réunion fixe', color: '#3b82f6', ico: '👥', cat: 'contrainte' },
  { id: 'astreinte', label: 'Astreinte', color: '#e11d48', ico: '📟', cat: 'contrainte' },
  { id: 'rdv', label: 'Rendez-vous personnel', color: '#d946ef', ico: '📌', cat: 'contrainte' },
  { id: 'indispo', label: 'Indisponible (autre)', color: '#78716c', ico: '⛔', cat: 'contrainte' }
];
const ABS_TYPES_L = () => (Array.isArray(D.settings.absTypes) && D.settings.absTypes.length ? D.settings.absTypes : ABS_DEF_TYPES);
const ABS = () => (D.absences = Array.isArray(D.absences) ? D.absences : []);
const absType = (id) => ABS_TYPES_L().find((x) => x.id === id) || { id, label: 'Absence', color: '#94a3b8', ico: '•', cat: 'absence' };
const isAway = (a) => absType(a.type).cat !== 'contrainte';
// ---- créneaux de la journée (par défaut 5 créneaux de 8 h 30 à 17 h)
const ABSCFG = () => ({ start: '08:30', end: '17:00', slots: 5, ...(D.settings.absConfig || {}) });
const toMin = (hm) => { const [h, m] = String(hm || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
const toHM = (n) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(Math.round(n % 60)).padStart(2, '0')}`;
function SLOTS() {
  const c = ABSCFG(); const n = Math.max(1, Math.min(12, +c.slots || 5));
  const a = toMin(c.start), b = Math.max(a + n, toMin(c.end));
  return Array.from({ length: n }, (_, i) => ({ i, s: toHM(a + ((b - a) * i) / n), e: toHM(a + ((b - a) * (i + 1)) / n) }));
}
const slotLbl = (i) => { const s = SLOTS()[i]; return s ? `${s.s.replace(':', 'h')}–${s.e.replace(':', 'h')}` : ''; };
/** Normalise une absence (anciennes versions : demi-journée, note). Renvoie une copie : l'absence enregistrée n'est pas modifiée. */
function absNorm(a0) {
  const a = { ...a0 };
  const n = SLOTS().length;
  if (a.fromSlot === undefined || a.toSlot === undefined) {
    const mid = Math.floor(n / 2);
    a.fromSlot = a.half === 'pm' ? mid : 0; a.toSlot = a.half === 'am' ? mid - 1 : n - 1;
    delete a.half;
  }
  a.fromSlot = Math.max(0, Math.min(n - 1, +a.fromSlot || 0)); a.toSlot = Math.max(0, Math.min(n - 1, +a.toSlot || 0));
  if (a.from === a.to && a.toSlot < a.fromSlot) a.toSlot = a.fromSlot;
  if (a.note && !a.comment) { a.comment = a.note; } delete a.note;
  return a;
}
const fullDays = (a) => a.fromSlot === 0 && a.toSlot === SLOTS().length - 1;
/** Absences (hors contraintes) d'une personne qui chevauchent [from, to] (dates AAAA-MM-JJ). */
const absencesOf = (memberId, from, to) => ABS().filter((a) => a.member === memberId && a.from <= to.slice(0, 10) && a.to >= from.slice(0, 10) && isAway(a));
function absPeriod(a0) {
  const a = absNorm(a0);
  const d = (x, o) => U.fmtDate(x, o || { weekday: 'short', day: 'numeric', month: 'short' });
  const S = SLOTS();
  if (a.from === a.to) return `le ${d(a.from)}${fullDays(a) ? '' : ` de ${S[a.fromSlot].s.replace(':', 'h')} à ${S[a.toSlot].e.replace(':', 'h')}`}`;
  return `du ${d(a.from, { day: 'numeric', month: 'short' })}${a.fromSlot ? ' ' + S[a.fromSlot].s.replace(':', 'h') : ''} au ${d(a.to, { day: 'numeric', month: 'short' })}${a.toSlot < S.length - 1 ? ' ' + S[a.toSlot].e.replace(':', 'h') : ''}`;
}
/** Qui est absent / a une contrainte ce jour-là ? */
function absentsOn(day, contraintes) {
  return U.people(D.settings).filter((m) => m.active !== false && m.name)
    .flatMap((m) => ABS().filter((a) => a.member === m.id && a.from <= day && a.to >= day && (contraintes ? !isAway(a) : isAway(a))).map((ab) => ({ m, ab })));
}
const canEditAbs = (memberId) => !SHM() || isMgr() || (memberId && memberId === D.settings.me);
const AB = { start: null, weeks: 8, filter: '', cat: '' };
function absPeople() {
  let ppl = U.people(D.settings).filter((m) => m.active !== false && m.name);
  const f = AB.filter;
  if (f === '__me') ppl = ppl.filter((m) => m.id === D.settings.me);
  else if (f === '__hier') ppl = ppl.filter((m) => m.hier);
  else if (f === '__team') ppl = ppl.filter((m) => !m.hier);
  else if (U.isGroupId(f)) { const ids = (U.groupOf(D.settings, f) || {}).members || []; ppl = ppl.filter((m) => ids.includes(m.id)); }
  return ppl.sort((a, b) => (b.id === D.settings.me) - (a.id === D.settings.me));
}
const SLOT_W = () => Math.max(5, Math.round(40 / SLOTS().length));
function renderAbsences() {
  if (!AB.start) AB.start = U.mondayOf(U.addDays(new Date(), -7));
  $('#ab-weeks').value = String(AB.weeks);
  $('#ab-filter').innerHTML = `<option value="">👥 Toute l'équipe</option>${D.settings.me ? `<option value="__me" ${AB.filter === '__me' ? 'selected' : ''}>👤 Moi</option>` : ''}<option value="__team" ${AB.filter === '__team' ? 'selected' : ''}>Équipe (sans la hiérarchie)</option>${hier().length ? `<option value="__hier" ${AB.filter === '__hier' ? 'selected' : ''}>🏛 Hiérarchie</option>` : ''}${U.groups(D.settings).map((g) => `<option value="${g.id}" ${AB.filter === g.id ? 'selected' : ''}>👥 ${U.esc(g.name)}</option>`).join('')}`;
  $('#ab-cat').value = AB.cat;
  $('#ab-legend').innerHTML = ABS_TYPES_L().filter((t) => !AB.cat || t.cat === AB.cat).map((t) => `<span><i style="--c:${t.color}"></i>${U.esc(t.label)}</span>`).join('') + '<span>✔ = pris en compte</span>';
  const S = SLOTS(), ns = S.length, W = SLOT_W();
  const n = AB.weeks * 7;
  const days = Array.from({ length: n }, (_, i) => U.addDays(AB.start, i));
  const isoDays = days.map(U.iso);
  const ppl = absPeople();
  const today = TODAY();
  const cal = D.settings.calendar;
  const col = (dayIdx, slot) => 2 + dayIdx * ns + slot;
  let h = `<div class="ab-grid" style="grid-template-columns:210px repeat(${n * ns}, ${W}px)">`;
  h += `<div class="ab-p corner ab-h" style="grid-row:1;grid-column:1">${U.esc(days[0].toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }))}<br><small>${ns} créneaux · ${S[0].s.replace(':', 'h')}–${S[ns - 1].e.replace(':', 'h')}</small></div>`;
  days.forEach((d, i) => {
    const iso = isoDays[i];
    const first = d.getDate() === 1 || i === 0;
    h += `<div class="ab-h ${iso === today ? 'today' : ''} ${d.getDay() === 1 ? 'm' : ''}" style="grid-row:1;grid-column:${col(i, 0)} / span ${ns}" title="${d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}">${first ? d.toLocaleDateString('fr-FR', { month: 'short' }) : 'LMMJVSD'[(d.getDay() + 6) % 7]}<b>${d.getDate()}</b></div>`;
  });
  ppl.forEach((m, r) => {
    const row = r + 2;
    h += `<div class="ab-p" style="grid-row:${row};grid-column:1">${U.avatar(m, 22)} <span>${U.esc(m.name)}${m.id === D.settings.me ? ' <small>(moi)</small>' : ''}${m.hier ? ` <small>${U.esc(m.level || '')}</small>` : ''}</span></div>`;
    days.forEach((d, i) => {
      const nw = U.nonWorking(d, cal);
      const shade = nw && (nw.type === 'weekend' || nw.type === 'ferie');
      for (let k = 0; k < ns; k++) h += `<div class="ab-c ${shade ? 'nw' : ''} ${k === 0 ? (d.getDay() === 1 ? 'wk' : 'dy') : ''} ${isoDays[i] === today ? 'today' : ''}" data-m="${m.id}" data-d="${isoDays[i]}" data-s="${k}" style="grid-row:${row};grid-column:${col(i, k)}" title="${d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })} · ${slotLbl(k)}${nw && nw.type === 'ferie' ? ' · ' + U.esc(nw.label) : ''}"></div>`;
    });
    for (const a of ABS().filter((x) => x.member === m.id && x.to >= isoDays[0] && x.from <= isoDays[n - 1] && (!AB.cat || absType(x.type).cat === AB.cat)).map(absNorm)) {
      const c1 = a.from < isoDays[0] ? col(0, 0) : col(isoDays.indexOf(a.from), a.fromSlot);
      const c2 = a.to > isoDays[n - 1] ? col(n - 1, ns - 1) : col(isoDays.indexOf(a.to), a.toSlot);
      const ty = absType(a.type);
      h += `<div class="ab-bar ${ty.cat === 'contrainte' ? 'ctr' : ''} ${a.ack ? 'ack' : ''} ${canEditAbs(a.member) ? '' : 'ro'}" data-abid="${a.id}" style="grid-row:${row};grid-column:${c1} / ${c2 + 1};--c:${ty.color}" title="${U.esc(m.name)} — ${U.esc(ty.label)} ${U.esc(absPeriod(a))}${a.comment ? '\n💬 ' + U.esc(a.comment) : ''}${a.ack ? `\n✔ Pris en compte par ${U.esc(a.ack.by || '')}${a.ack.at ? ' le ' + fmtWhen(a.ack.at) : ''}` : '\n⏳ Pas encore pris en compte par un responsable'}">${a.ack ? '✔ ' : ''}${ty.ico} ${U.esc(ty.label)}${a.comment ? ' · ' + U.esc(a.comment) : ''}</div>`;
    }
  });
  if (!ppl.length) h += `<div style="grid-row:2;grid-column:1 / -1;padding:20px" class="empty">Aucune personne. Composez l'équipe dans Configuration → 👥 Équipe.</div>`;
  h += '</div>';
  $('#ab-grid').innerHTML = h;
  const toAck = ABS().filter((a) => !a.ack).length;
  const mineP = (cal.periods || []).filter((p) => p.from && p.to && !ABS().some((a) => a.member === D.settings.me && a.from === p.from && a.to === p.to));
  $('#ab-hint').innerHTML = `Cliquez dans la ligne d'une personne (ou glissez sur plusieurs créneaux / jours) pour saisir une absence ou une contrainte ; cliquez sur une barre pour la modifier.${SHM() && !isMgr() ? ' Vous saisissez vos propres absences et contraintes ; un responsable les coche « pris en compte ».' : ''}${isMgr() && toAck ? ` <b>${toAck} saisie(s) à prendre en compte</b> (barres en pointillés).` : ''}${D.settings.me && mineP.length ? ` <a href="#" id="ab-import">Importer mes ${mineP.length} période(s) de congés de la Configuration</a>` : ''}`;
}
function scrollAbsToToday() {
  const t = $('#ab-grid .ab-h.today'); const w = $('#ab-grid');
  if (t && w) w.scrollLeft = Math.max(0, t.offsetLeft - 260);
}
$('#ab-prev').onclick = () => { AB.start = U.addDays(AB.start, -7 * Math.max(1, Math.floor(AB.weeks / 2))); renderAbsences(); };
$('#ab-next').onclick = () => { AB.start = U.addDays(AB.start, 7 * Math.max(1, Math.floor(AB.weeks / 2))); renderAbsences(); };
$('#ab-today').onclick = () => { AB.start = U.mondayOf(U.addDays(new Date(), -7)); renderAbsences(); scrollAbsToToday(); };
$('#ab-weeks').onchange = (e) => { AB.weeks = +e.target.value; renderAbsences(); };
$('#ab-filter').onchange = (e) => { AB.filter = e.target.value; renderAbsences(); };
$('#ab-cat').onchange = (e) => { AB.cat = e.target.value; renderAbsences(); };
$('#ab-new').onclick = () => editAbsence(null, { member: D.settings.me || (absPeople()[0] || {}).id || '', from: TODAY(), to: TODAY() });
$('#ab-hint').addEventListener('click', (e) => {
  if (e.target.id !== 'ab-import') return;
  e.preventDefault();
  const map = { vacances: 'conges', rtt: 'rtt', repos: 'rtt', autre: 'autre' };
  let n = 0;
  for (const p of D.settings.calendar.periods || []) {
    if (!p.from || !p.to || ABS().some((a) => a.member === D.settings.me && a.from === p.from && a.to === p.to)) continue;
    ABS().push(absNew({ member: D.settings.me, from: p.from, to: p.to, type: map[p.type] || 'conges', comment: p.label || '' })); n++;
  }
  commit(); toast(`🌴 ${n} période(s) ajoutée(s) au planning de l'équipe`, 'ok');
});
function absNew(o) {
  const m = U.memberOf(D.settings, o.member);
  const ns = SLOTS().length;
  const ty = o.type || (ABS_TYPES_L()[0] || {}).id || 'conges';
  return { id: 'ab-' + U.uid(), member: o.member, from: o.from, fromSlot: o.fromSlot ?? 0, to: o.to < o.from ? o.from : o.to, toSlot: o.toSlot ?? ns - 1, type: ty, comment: o.comment || '', label: `${m ? m.name : '?'} — ${absType(ty).label}` };
}
// sélection à la souris dans une ligne (au créneau près)
let abSel = null;
const cellKey = (c) => c.dataset.d + '#' + c.dataset.s;
$('#ab-grid').addEventListener('mousedown', (e) => {
  const c = e.target.closest('.ab-c'); if (!c || e.button !== 0) return;
  if (!canEditAbs(c.dataset.m)) return toast('Vous pouvez saisir vos propres absences ; ' + NO_RIGHT.toLowerCase() + ' pour les autres', 'err');
  abSel = { m: c.dataset.m, a: { d: c.dataset.d, s: +c.dataset.s }, b: { d: c.dataset.d, s: +c.dataset.s } };
  c.classList.add('sel'); e.preventDefault();
});
const ordSel = () => { const k = (x) => x.d + '#' + x.s; return k(abSel.a) <= k(abSel.b) ? [abSel.a, abSel.b] : [abSel.b, abSel.a]; };
$('#ab-grid').addEventListener('mouseover', (e) => {
  if (!abSel) return;
  const c = e.target.closest('.ab-c'); if (!c || c.dataset.m !== abSel.m) return;
  abSel.b = { d: c.dataset.d, s: +c.dataset.s };
  const [x, y] = ordSel(); const kx = x.d + '#' + x.s, ky = y.d + '#' + y.s;
  $$('#ab-grid .ab-c').forEach((el) => { const k = cellKey(el); el.classList.toggle('sel', el.dataset.m === abSel.m && k >= kx && k <= ky); });
});
addEventListener('mouseup', () => {
  if (!abSel) return;
  const [x, y] = ordSel(); const m = abSel.m; const one = x.d === y.d && x.s === y.s; abSel = null;
  // un simple clic = la journée entière ; un glisser = les créneaux sélectionnés
  editAbsence(null, one ? { member: m, from: x.d, to: x.d } : { member: m, from: x.d, fromSlot: x.s, to: y.d, toSlot: y.s });
});
$('#ab-grid').addEventListener('click', (e) => {
  const b = e.target.closest('.ab-bar'); if (!b) return;
  const a = ABS().find((x) => x.id === b.dataset.abid); if (a) editAbsence(a);
});
function editAbsence(a0, preset) {
  const isNew = !a0;
  const x = absNorm(a0 ? { ...a0 } : absNew(preset || {}));
  const ro = !canEditAbs(x.member);
  const ppl = U.people(D.settings).filter((m) => m.name && (m.active !== false || m.id === x.member));
  const S = SLOTS();
  const slotOpts = (sel, end) => S.map((sl) => `<option value="${sl.i}" ${sl.i === sel ? 'selected' : ''}>${end ? 'jusqu\'à ' + sl.e.replace(':', 'h') : 'à partir de ' + sl.s.replace(':', 'h')} (créneau ${sl.i + 1})</option>`).join('');
  const typeOpts = (sel) => ['absence', 'contrainte'].map((cat) => `<optgroup label="${cat === 'absence' ? '🌴 Absences' : '⛔ Contraintes'}">${ABS_TYPES_L().filter((t) => t.cat === cat).map((t) => `<option value="${t.id}" ${t.id === sel ? 'selected' : ''}>${t.ico} ${U.esc(t.label)}</option>`).join('')}</optgroup>`).join('');
  openModal({
    title: isNew ? 'Nouvelle absence / contrainte' : ro ? 'Absence / contrainte' : 'Modifier l\'absence / la contrainte',
    body: `<label class="field"><span>Personne</span><select id="a-m" ${ro || (SHM() && !isMgr()) ? 'disabled' : ''}>${ppl.map((m) => `<option value="${m.id}" ${m.id === x.member ? 'selected' : ''}>${U.esc(m.name)}${m.id === D.settings.me ? ' (moi)' : ''}</option>`).join('')}</select></label>
      <label class="field"><span>Type</span><select id="a-type" ${ro ? 'disabled' : ''}>${typeOpts(x.type)}</select></label>
      <div class="grid2"><label class="field"><span>Du</span><input type="date" id="a-from" value="${x.from}" ${ro ? 'disabled' : ''}></label><label class="field"><span>Début</span><select id="a-fs" ${ro ? 'disabled' : ''}>${slotOpts(x.fromSlot)}</select></label></div>
      <div class="grid2"><label class="field"><span>Au (inclus)</span><input type="date" id="a-to" value="${x.to}" ${ro ? 'disabled' : ''}></label><label class="field"><span>Fin</span><select id="a-ts" ${ro ? 'disabled' : ''}>${slotOpts(x.toSlot, true)}</select></label></div>
      <div class="btns" style="margin:-4px 0 8px">${ro ? '' : '<button class="btn small" data-qs="day">Journée entière</button><button class="btn small" data-qs="am">Matin</button><button class="btn small" data-qs="pm">Après-midi</button>'}<span class="status-line" style="margin:0 0 0 6px">Journée : ${S.map((sl) => sl.s.replace(':', 'h')).join(' · ')} · fin ${S[S.length - 1].e.replace(':', 'h')}</span></div>
      <label class="field"><span>💬 Commentaire (visible par l'équipe)</span><textarea id="a-com" rows="2" maxlength="300" placeholder="ex. joignable par mail ; remplacé par Sophie" ${ro ? 'disabled' : ''}>${U.esc(x.comment || '')}</textarea></label>
      <label class="chk ack-chk ${x.ack ? 'on' : ''}"><input type="checkbox" id="a-ack" ${x.ack ? 'checked' : ''} ${isMgr() ? '' : 'disabled'}> ✔ Pris en compte par un responsable${x.ack ? ` <small class="muted">(${U.esc(x.ack.by || '')}${x.ack.at ? ', ' + fmtWhen(x.ack.at) : ''})</small>` : isMgr() ? '' : ' <small class="muted">(coché par un responsable)</small>'}</label>
      <div class="status-line" id="a-info"></div>
      ${!isNew && whoMeta(a0) ? `<div class="meta-line">${whoMeta(a0)}</div>` : ''}`,
    footer: `${!isNew && canDelete(a0, 'absences') && canEditAbs(x.member) ? '<button class="btn danger" id="a-del">Supprimer</button>' : ''}<button class="btn" id="a-sheet" title="Générer la feuille d'absence (PDF)">📄 Feuille d'absence</button><div class="spacer"></div><button class="btn" data-close>${ro ? 'Fermer' : 'Annuler'}</button>${ro ? '' : `<button class="btn primary" id="a-ok">${isNew ? 'Ajouter' : 'Enregistrer'}</button>`}`,
    onMount: (m) => {
      const read = () => {
        let f = $('#a-from', m).value, t = $('#a-to', m).value || f, fs = +$('#a-fs', m).value, ts = +$('#a-ts', m).value;
        if (t < f) [f, t] = [t, f];
        if (f === t && ts < fs) [fs, ts] = [ts, fs];
        return { ...x, member: $('#a-m', m).value, type: $('#a-type', m).value, from: f, to: t, fromSlot: fs, toSlot: ts, comment: $('#a-com', m).value.trim() };
      };
      const info = () => {
        const y = read(); if (!y.from) return;
        const wd = U.workingDaysBetween(U.parse(y.from), U.parse(y.to), D.settings.calendar);
        const slotsN = y.from === y.to ? y.toSlot - y.fromSlot + 1 : null;
        const other = ABS().filter((a) => a.id !== x.id && a.member === y.member && a.from <= y.to && a.to >= y.from);
        const tasks = isAway(y) ? D.tasks.filter((k) => !k.archived && !k.done && k.deadline && k.deadline.slice(0, 10) >= y.from && k.deadline.slice(0, 10) <= y.to && U.concerns(D.settings, k, y.member)) : [];
        $('#a-info', m).innerHTML = `${slotsN ? `${slotsN} créneau(x) sur ${S.length}` : `${wd} jour(s) ouvré(s)`} · ${absType(y.type).cat === 'contrainte' ? 'contrainte (la personne reste disponible en dehors)' : 'absence'}${other.length ? `<br>⚠ chevauche : ${other.map((a) => U.esc(absType(a.type).label.toLowerCase()) + ' ' + absPeriod(a)).join(', ')}` : ''}${tasks.length ? `<br>⚠ ${tasks.length} tâche(s) de cette personne arrivent à échéance pendant cette période : ${tasks.slice(0, 4).map((k) => '« ' + U.esc(k.title) + ' »').join(', ')}${tasks.length > 4 ? '…' : ''}` : ''}`;
      };
      ['#a-from', '#a-to', '#a-m', '#a-fs', '#a-ts', '#a-type'].forEach((s) => $(s, m).addEventListener('change', info)); info();
      m.addEventListener('click', (e) => {
        const q = e.target.closest('[data-qs]'); if (!q) return;
        const mid = Math.floor(S.length / 2);
        const [a, b] = q.dataset.qs === 'am' ? [0, mid - 1] : q.dataset.qs === 'pm' ? [mid, S.length - 1] : [0, S.length - 1];
        $('#a-fs', m).value = a; $('#a-ts', m).value = b; info();
      });
      const ok = $('#a-ok', m);
      if (ok) ok.onclick = () => {
        const y = read();
        if (!y.from) return toast('Indiquez la date de début', 'err');
        const mm = U.memberOf(D.settings, y.member); y.label = `${mm ? mm.name : '?'} — ${absType(y.type).label}`;
        if (!canEditAbs(y.member)) return toast(NO_RIGHT, 'err');
        const ackBox = $('#a-ack', m);
        if (isMgr()) { if (ackBox.checked && !x.ack) y.ack = { by: SH().name || (U.memberOf(D.settings, D.settings.me) || {}).name || '', at: new Date().toISOString() }; if (!ackBox.checked) delete y.ack; }
        else if (y.ack && ['type', 'from', 'to', 'fromSlot', 'toSlot', 'member'].some((k) => y[k] !== x[k])) { delete y.ack; toast('Saisie modifiée : elle devra de nouveau être prise en compte par un responsable'); }
        if (isNew) ABS().push(y); else { const live = ABS().find((z) => z.id === y.id); if (!live) { closeModal(); return toast('Cette saisie a été supprimée entre-temps', 'err'); } Object.keys(live).forEach((k) => { if (k[0] !== '_') delete live[k]; }); Object.assign(live, y); }
        closeModal(); commit();
      };
      const del = $('#a-del', m);
      if (del) del.onclick = async () => { if (!(await confirmBox('Supprimer cette saisie ?', 'Supprimer', true))) return; D.absences = ABS().filter((z) => z.id !== x.id); closeModal(); commit(); };
      $('#a-sheet', m).onclick = () => absenceSheet(read());
    }
  });
}

// ---- feuille d'absence (modèle provisoire, en attente du modèle de l'établissement)
function absenceSheetHTML(a0) {
  const a = absNorm(a0);
  const m = U.memberOf(D.settings, a.member) || { name: '?' };
  const ty = absType(a.type);
  const S = SLOTS();
  const mgrs = U.people(D.settings).filter((p) => p.manager).map((p) => p.name);
  const fd = (d) => U.fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const wd = U.workingDaysBetween(U.parse(a.from), U.parse(a.to), D.settings.calendar);
  const e = U.esc;
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Feuille d'absence</title><style>
  @page{size:A4;margin:16mm 16mm 14mm}*{box-sizing:border-box}html,body{width:auto}
  body{font-family:'Segoe UI',Arial,sans-serif;color:#111;font-size:11pt;margin:0}
  h1{font-size:18pt;margin:0 0 2mm}.sub{color:#555;font-size:9.5pt;margin-bottom:8mm}
  .prov{border:1px dashed #d97706;color:#92400e;background:#fffbeb;padding:2.5mm 4mm;font-size:9pt;margin-bottom:7mm;border-radius:2mm}
  table{width:100%;border-collapse:collapse;margin-bottom:7mm}th,td{border:1px solid #999;padding:2.5mm 3mm;text-align:left;vertical-align:top}th{background:#f1f5f9;width:38%;font-weight:600}
  .box{display:inline-block;width:3.5mm;height:3.5mm;border:1px solid #333;margin-right:2mm;vertical-align:-0.5mm}.box.x{background:#111}
  .sig{display:grid;grid-template-columns:1fr 1fr;gap:8mm}.sig div{border:1px solid #999;height:32mm;padding:2.5mm 3mm;font-size:9.5pt;color:#444}
  .foot{margin-top:8mm;font-size:8pt;color:#777}</style></head><body>
  <h1>Demande / déclaration d'absence</h1>
  <div class="sub">${e(SH().folder ? 'Équipe — Mes Tâches' : 'Mes Tâches')} · établie le ${fd(new Date())}</div>
  <div class="prov">Modèle provisoire : le modèle officiel de la feuille d'absence sera intégré ultérieurement.</div>
  <table>
    <tr><th>Nom et prénom</th><td>${e(m.name)}</td></tr>
    <tr><th>Fonction</th><td>${e(m.role || m.level || '')}</td></tr>
    <tr><th>Nature</th><td>${ABS_TYPES_L().filter((t) => t.cat === ty.cat).map((t) => `<span style="white-space:nowrap;margin-right:5mm"><span class="box ${t.id === a.type ? 'x' : ''}"></span>${e(t.label)}</span>`).join(' ')}</td></tr>
    <tr><th>Du</th><td>${fd(a.from)} — à partir de ${S[a.fromSlot].s.replace(':', 'h')}</td></tr>
    <tr><th>Au (inclus)</th><td>${fd(a.to)} — jusqu'à ${S[a.toSlot].e.replace(':', 'h')}</td></tr>
    <tr><th>Durée</th><td>${a.from === a.to ? `${a.toSlot - a.fromSlot + 1} créneau(x) sur ${S.length}` : `${wd} jour(s) ouvré(s)`}</td></tr>
    <tr><th>Commentaire</th><td>${e(a.comment || '') || '&nbsp;'}</td></tr>
    <tr><th>Pris en compte</th><td>${a.ack ? `Oui — par ${e(a.ack.by || '')}${a.ack.at ? ' le ' + fd(a.ack.at) : ''}` : '<span class="box"></span>Oui &nbsp; <span class="box"></span>Non'}</td></tr>
  </table>
  <div class="sig"><div>Signature de l'agent<br><br>Date :</div><div>Visa du responsable${mgrs.length ? ' (' + e(mgrs.join(', ')) + ')' : ''}<br><br>Date :</div></div>
  <div class="foot">Document généré par Mes Tâches.</div></body></html>`;
}
async function absenceSheet(a) {
  const m = U.memberOf(D.settings, a.member) || { name: 'absence' };
  const r = await api.savePDF({ html: absenceSheetHTML(a), name: `Feuille_absence_${m.name}_${a.from}`, title: 'Enregistrer la feuille d\'absence' });
  if (r.ok) toast('📄 Feuille d\'absence enregistrée', 'ok'); else if (!r.canceled) toast('Échec de la création du PDF', 'err');
}

// ============================================================ Configuration
const getP = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
const setP = (o, p, v) => { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => (a[k] = a[k] || {}), o)[last] = v; };

const TEAM_COLORS = ['#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#a855f7', '#ec4899', '#14b8a6', '#f97316', '#6366f1', '#84cc16', '#06b6d4', '#e11d48'];
function addMembers(lines) {
  D.settings.team = D.settings.team || [];
  for (const l of lines) {
    const [name, role] = l.split(';').map((x) => (x || '').trim());
    if (lines.length > 1 && !name) continue;
    if (name && U.findMember(D.settings.team, name) && U.norm(U.findMember(D.settings.team, name).name) === U.norm(name)) continue;
    D.settings.team.push({ id: 'm-' + U.uid(), name: name || 'Nouveau membre', initials: '', color: TEAM_COLORS[D.settings.team.length % TEAM_COLORS.length], role: role || '', email: '', active: true });
  }
  save(); renderConfig();
}
const nwTypeOpts = (sel) => ['vacances', 'repos', 'rtt', 'ferie', 'autre'].map((k) => `<option value="${k}" ${sel === k ? 'selected' : ''}>${U.NW_TYPES[k].label}</option>`).join('');
function nextNonWorking() {
  const out = [];
  for (let i = 0; i < 120 && out.length < 8; i++) { const d = U.addDays(U.today(), i); const nw = U.nonWorking(d, D.settings.calendar); if (nw && nw.type !== 'weekend') out.push(`<span class="chip" style="--c:${nw.color}"><i></i>${d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })} · ${U.esc(nw.label)}</span>`); }
  return out.length ? '<b>Prochains jours non travaillés :</b> ' + out.join(' ') : 'Aucun jour non travaillé dans les 4 prochains mois (hors week-ends).';
}
/** Champ « Matricule » (équipe / hiérarchie) : on peut ne taper que les 6 chiffres, les lettres sont ajoutées d'après le nom. */
function matInput(p, attr, s) {
  const v = U.matOf(p);
  const all = [...(s.team || []), ...(s.hierarchy || [])].filter((x) => x !== p && x.name && U.matOf(x));
  const dup = v && all.some((x) => U.matOf(x).toLowerCase() === v.toLowerCase());
  const bad = v && (!U.matValid(v) || dup);
  const pre = U.matPrefix(p.name).toUpperCase() || 'AB';
  const tip = dup ? 'Ce matricule est déjà utilisé par une autre personne'
    : v && !U.matValid(v) ? `Format attendu : ${pre} suivi de 6 chiffres (ex. ${pre}123456)`
    : `Tapez les 6 chiffres : les lettres ${pre} sont ajoutées automatiquement. Sert aussi à reconnaître la session Windows.`;
  return `<input type="text" class="mat-in ${bad ? 'bad' : ''}" data-${attr}="mat" value="${U.esc(v)}" placeholder="${U.esc(pre)}······" maxlength="12" spellcheck="false" title="${U.esc(tip)}">`;
}
function renderConfig() {
  const s = D.settings;
  ds();
  s.approval = APPR();
  s.absConfig = ABSCFG();
  s.team = s.team || [];
  s.subtasks = { autoProgress: true, autoComplete: true, ...(s.subtasks || {}) };
  const HDEF = ['#0ea5e9', '#8b5cf6', '#d946ef', '#f43f5e'];
  s.hierarchy = [0, 1, 2, 3].map((i) => ({ id: 'h-' + (i + 1), level: 'N+' + (i + 1), name: '', role: '', email: '', color: HDEF[i], inNote: true, ...((s.hierarchy || [])[i] || {}) }));
  s.noteAssoc = { title: 'Note associée : {tâche}', daysBefore: 2, priority: 2, ...(s.noteAssoc || {}) };
  s.calendar = { weekend: [0, 6], holidays: true, alsace: false, periods: [], fixed: [], ...(s.calendar || {}) };
  s.quickAdd = { enabled: true, shortcut: 'Control+Alt+T', ...(s.quickAdd || {}) };
  s.outlook.flagged = { enabled: false, theme: '', markDone: true, closeWhenUnflagged: true, ...(s.outlook.flagged || {}) };
  s.outlook.push = { enabled: false, onlyActive: true, ...(s.outlook.push || {}) };
  const cal = s.calendar;
  setTimeout(refreshShortcutStatus, 50);
  const o = s.outlook;
  const cb = (k, label) => `<label class="chk"><input type="checkbox" data-k="${k}" ${getP(s, k) ? 'checked' : ''}> ${label}</label>`;
  const num = (k, min, max) => `<input type="number" data-k="${k}" value="${getP(s, k) ?? ''}" min="${min}" max="${max}">`;
  const c = s.excel.columns;
  $('#cfg').innerHTML = `${displayCards()}
  <div class="card cfg-wide" id="cf-shared">
    <h2>🤝 Version partagée (équipe)</h2>
    <p class="hint">Partage avec vos collègues les tâches d'équipe, le planning, les absences, les documents utiles, les liens communs et le carnet d'adresses, grâce à un <b>dossier commun</b> où chacun peut lire et écrire (partage réseau, ou dossier SharePoint / OneDrive synchronisé). Il n'y a pas de serveur à installer. Votre espace personnel (tâches privées, mails à traiter, rendez-vous Outlook, mes liens) et tous vos réglages d'apparence et d'organisation restent sur votre poste.</p>
    ${SHM() ? `
      <div class="frow"><label>Dossier commun</label><code style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${U.esc(SH().folder)}</code><button class="btn small" id="cf-shopen">Ouvrir</button></div>
      <div class="frow"><label>État</label><span class="status-line ${SH().online ? 'ok' : 'err'}" style="margin:0">${SH().online ? '● Connecté' : '● Injoignable : vos modifications sont gardées et seront envoyées au retour du réseau'}${SH().pending ? ` · ${SH().pending} modification(s) en attente` : ''}${SH().lastSync ? ` · dernière lecture à ${new Date(SH().lastSync).toLocaleTimeString('fr-FR')}` : ''}${SH().counts ? ` · ${SH().counts.tasks} tâche(s), ${SH().counts.docs} document(s), ${SH().counts.links} lien(s), ${SH().counts.absences} absence(s)` : ''}</span></div>
      <div class="frow"><label>Vous êtes</label><select id="cf-shme"><option value="" ${s.me ? '' : 'selected'}>— choisir —</option>${U.people(s).filter((m) => m.name).map((m) => `<option value="${m.id}" ${s.me === m.id ? 'selected' : ''} ${canBeMe(m) ? '' : 'disabled'}>${U.esc(m.name)}${m.manager ? ' (responsable)' : ''}${canBeMe(m) ? '' : ' — autre session Windows'}</option>`).join('')}</select><span class="status-line" style="margin:0">Session Windows : <b>${U.esc(SH().user)}</b>${SH().computer ? ' sur ' + U.esc(SH().computer) : ''} · ${isMgr() ? (SH().managers ? 'responsable' : 'aucun responsable désigné : tous les droits') : 'membre'}</span></div>
      ${SH().blocked ? `<div class="ro-banner">⚠ ${SH().blocked} modification(s) n'arrivent pas à être écrites dans le dossier commun (${U.esc(SH().blockedError || '')}). Elles sont conservées et retentées automatiquement. <button class="btn small" id="cf-shdiscard">Abandonner ces modifications</button></div>` : ''}
      ${!s.me ? '<div class="ro-banner">👤 Indiquez qui vous êtes pour afficher « Mes tâches » et recevoir les rappels de vos tâches.</div>' : ''}
      <div class="frow">${cb('shared.privateDefault', 'Nouvelles tâches privées par défaut (sinon : partagées avec l\'équipe)')}</div>
      <div class="btns"><button class="btn small" id="cf-shsync">⟳ Synchroniser maintenant</button><button class="btn small" id="cf-shhist">🕘 Historique des modifications</button>${isMgr() ? '<button class="btn small" id="cf-shtrash">🗑 Corbeille de l\'équipe</button><button class="btn small" id="cf-shsnap">💾 Sauvegardes de l\'équipe</button>' : ''}<span class="spacer"></span><button class="btn small danger" id="cf-shoff">Quitter la version partagée…</button></div>
      <table class="sh-table"><tr><th>👤 Personnel (sur votre poste)</th><th>👥 Commun (dossier de l'équipe)</th></tr>
      <tr><td>Tâches privées 🔒, mails à traiter, rendez-vous Outlook, mes liens, « Ma journée », rappels, couleurs et apparence, organisation des pages, favoris, filtres, modèles, réglages Outlook et calendrier</td><td>Tâches d'équipe (ajout, modification, attribution), planning, absences, documents utiles, liens communs, carnet d'adresses, équipe, hiérarchie, groupes, thèmes</td></tr></table>`
    : `
      <div class="frow"><label>Dossier commun</label><input type="text" id="cf-shfolder" class="wide" placeholder="\\\\serveur\\partage\\MesTaches-Equipe" value="${U.esc((s.shared || {}).folder || '')}"><button class="btn small" id="cf-shpick">Parcourir…</button></div>
      <div class="btns"><button class="btn primary" id="cf-shon">🤝 Activer la version partagée…</button></div>
      <div class="status-line">La première personne qui active la version partagée crée l'espace d'équipe : son équipe, sa hiérarchie et ses thèmes deviennent communs. Les suivantes le rejoignent en choisissant le même dossier.</div>`}
  </div>


  <div class="card">
    <h2>⚙ Général</h2><p class="hint">Comportement de l'application en arrière-plan.</p>
    <div class="frow">${cb('general.startWithWindows', 'Lancer automatiquement au démarrage de Windows')}</div>
    <div class="frow">${cb('general.startHidden', 'Démarrer réduite dans la zone de notification')}</div>
    <div class="btns"><button class="btn small" id="cf-lnk-desk">🖥 Créer un raccourci sur le Bureau</button><button class="btn small" id="cf-lnk-menu">📌 Ajouter au menu Démarrer</button></div>
    <div class="frow">${cb('general.closeToTray', 'Fermer la fenêtre = continuer en arrière-plan (icône près de l\'horloge)')}</div>
    <div class="frow">${cb('general.widget', 'Afficher le widget flottant (échéances du jour)')}</div>
    <div class="frow" style="padding-left:24px">${cb('general.widgetOnTop', 'Widget toujours au premier plan')}</div>
    <div class="frow"><label>Archiver automatiquement</label>${num('general.autoArchiveDays', 0, 365)} <span style="color:var(--muted)">jours après la fin (0 = jamais)</span></div>
  </div>

  <div class="card">
    <h2>🔔 Échéances & rappels</h2><p class="hint">Quand et comment être prévenu à l'approche d'une échéance.</p>
    <div class="frow"><label>Rappels avant l'échéance</label><div class="chips" id="cf-days">${(s.reminders.daysBefore || []).slice().sort((a, b) => b - a).map((d) => `<span class="c">${d === 0 ? 'Le jour J' : 'J-' + d}<button data-rmday="${d}" title="Retirer">✕</button></span>`).join('')}<input type="number" id="cf-addday" min="0" max="365" placeholder="+ jours" style="width:90px"></div></div>
    <div class="frow"><label>Heure des rappels</label><input type="time" data-k="reminders.hour" value="${U.esc(s.reminders.hour)}"></div>
    <div class="frow">${cb('reminders.overdueDaily', 'Rappel quotidien des tâches en retard')}</div>
    <div class="frow"><label>« Bientôt » =</label>${num('general.soonDays', 1, 60)} <span style="color:var(--muted)">jours ou moins (couleur orange)</span></div>
    <div class="frow">${cb('reminders.meetingReminders', 'Rappeler les réunions Outlook')} ${num('reminders.meetingMinutesBefore', 1, 240)} <span style="color:var(--muted)">min avant</span></div>
    <div class="frow"><label>Type de rappel</label><select data-k="reminders.mode">
      <option value="popup" ${s.reminders.mode === 'popup' ? 'selected' : ''}>Fenêtre de rappel (recommandé)</option>
      <option value="native" ${s.reminders.mode === 'native' ? 'selected' : ''}>Notification Windows</option>
      <option value="both" ${s.reminders.mode === 'both' ? 'selected' : ''}>Les deux</option></select></div>
    <div class="frow">${cb('reminders.sound', 'Son à l\'affichage du rappel')}</div>
    <div class="btns"><button class="btn" id="cf-test">Tester un rappel</button><button class="btn" id="cf-check">Afficher les échéances proches</button></div>
  </div>

  <div class="card">
    <h2>📊 Import Excel</h2><p class="hint">Importez un calendrier de tâches (.xlsx, .xls, .csv). Les colonnes sont détectées automatiquement ; indiquez ici vos intitulés habituels.</p>
    <div class="map-grid">
      ${[['title', 'Tâche *'], ['start', 'Début'], ['deadline', 'Échéance'], ['progress', 'Avancement'], ['description', 'Description'], ['theme', 'Thème']].map(([k, l]) => `<label class="field"><span>${l}</span><input type="text" data-k="excel.columns.${k}" value="${U.esc(c[k] || '')}"></label>`).join('')}
    </div>
    <div class="frow"><label>Mode par défaut</label><select data-k="excel.mode">
      <option value="merge" ${s.excel.mode === 'merge' ? 'selected' : ''}>Fusionner (mettre à jour les tâches de même nom)</option>
      <option value="add" ${s.excel.mode === 'add' ? 'selected' : ''}>Toujours ajouter</option>
      <option value="replace" ${s.excel.mode === 'replace' ? 'selected' : ''}>Remplacer les tâches importées précédemment</option></select></div>
    <div class="btns"><button class="btn primary" id="cf-import">📥 Importer un fichier Excel…</button><button class="btn" id="cf-template">Télécharger un modèle</button><button class="btn" id="cf-export">📤 Exporter mes tâches en Excel</button></div>
  </div>

  <div class="card">
    <h2>📅 Calendrier Outlook</h2><p class="hint">Récupère vos réunions pour les afficher dans le planning et vous les rappeler.</p>
    <div class="frow">${cb('outlook.enabled', 'Activer la liaison avec Outlook')}</div>
    <div class="frow"><label>Méthode</label><select data-k="outlook.method">
      <option value="com" ${o.method !== 'ics' ? 'selected' : ''}>Outlook classique installé sur ce PC</option>
      <option value="ics" ${o.method === 'ics' ? 'selected' : ''}>Lien ICS (nouvel Outlook / Outlook web)</option></select></div>
    <div class="frow" ${o.method === 'ics' ? '' : 'hidden'}><label>Adresse ICS</label><input type="url" data-k="outlook.icsUrl" value="${U.esc(o.icsUrl)}" placeholder="https://outlook.office365.com/owa/calendar/…/calendar.ics"></div>
    <div class="frow"><label>Période</label>${num('outlook.daysPast', 0, 90)} <span style="color:var(--muted)">jours passés</span> ${num('outlook.daysAhead', 1, 365)} <span style="color:var(--muted)">jours à venir</span></div>
    <div class="frow"><label>Synchroniser toutes les</label>${num('outlook.autoSyncMinutes', 5, 1440)} <span style="color:var(--muted)">minutes</span></div>
    <div class="btns"><button class="btn primary" id="cf-sync" ${o.enabled ? '' : 'disabled'}>⟳ Synchroniser maintenant</button></div>
    <div class="status-line ${o.lastError ? 'err' : o.lastSync ? 'ok' : ''}">${o.lastError ? '⚠ ' + U.esc(o.lastError) : o.lastSync ? `Dernière synchronisation : ${new Date(o.lastSync).toLocaleString('fr-FR')} — ${D.meetings.length} rendez-vous` : 'Jamais synchronisé'}</div>
    <details style="margin-top:10px;color:var(--muted);font-size:12.5px"><summary style="cursor:pointer">Comment obtenir un lien ICS ?</summary>
      Outlook web (outlook.office.com) → ⚙ Paramètres → Calendrier → Calendriers partagés → « Publier un calendrier » → choisissez votre calendrier et « Peut afficher tous les détails » → Publier → copiez le lien <b>ICS</b>.</details>
    <h3 class="sub">📧 Mails signalés → tâches</h3>
    <div class="frow">${cb('outlook.flagged.enabled', 'Créer une tâche pour chaque mail marqué d\'un drapeau')}</div>
    <div class="frow"><label>Thème des tâches créées</label><select data-k="outlook.flagged.theme">${themeOptions(o.flagged.theme, true, '', true)}</select></div>
    <div class="frow">${cb('outlook.flagged.markDone', 'Tâche terminée ⇒ drapeau « terminé » dans Outlook')}</div>
    <div class="frow">${cb('outlook.flagged.closeWhenUnflagged', 'Drapeau retiré dans Outlook ⇒ tâche terminée')}</div>
    <h3 class="sub">📤 Échéances → calendrier Outlook</h3>
    <div class="frow">${cb('outlook.push.enabled', 'Ajouter mes échéances dans le calendrier Outlook (catégorie « Mes Tâches », sans rappel Outlook)')}</div>
    <div class="frow">${cb('outlook.push.onlyActive', 'Seulement les tâches non terminées')}</div>
    <div class="btns"><button class="btn" id="cf-push" ${o.enabled && o.push.enabled && o.method !== 'ics' ? '' : 'disabled'}>📤 Envoyer maintenant</button><button class="btn" id="cf-ics">📅 Exporter les échéances (.ics)</button></div>
    <div class="status-line ${o.push.lastError ? 'err' : ''}">${o.push.lastError ? '⚠ ' + U.esc(o.push.lastError) : o.push.lastPush ? 'Dernier envoi : ' + new Date(o.push.lastPush).toLocaleString('fr-FR') : ''}</div>
    <div class="status-line">Mails signalés et envoi des échéances nécessitent la méthode « Outlook classique ». Le fichier .ics s'importe dans n'importe quel agenda (nouvel Outlook, Google…).</div>
  </div>

  <div class="card cfg-wide">
    <h2>🌴 Jours non travaillés</h2><p class="hint">Affichés dans le planning et le calendrier ; les tâches récurrentes peuvent être reportées au jour ouvré suivant.</p>
    <div class="frow"><label>Jours de week-end</label><div class="wd">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<label class="wdb ${cal.weekend.includes(d) ? 'on' : ''}"><input type="checkbox" data-we="${d}" ${cal.weekend.includes(d) ? 'checked' : ''}>${U.DAY_NAMES[d].slice(0, 3)}</label>`).join('')}</div></div>
    <div class="frow">${cb('calendar.holidays', 'Jours fériés français')} &nbsp; ${cb('calendar.alsace', 'Alsace-Moselle (Vendredi saint, 26 décembre)')}</div>
    <h3 class="sub">Vacances, congés, repos ponctuels</h3>
    <div class="nw-table">${cal.periods.length ? `<div class="nw-row head"><span>Du</span><span>Au</span><span>Type</span><span>Libellé</span><span></span></div>` : ''}${cal.periods.map((pd, i) => `<div class="nw-row" data-pi="${i}"><input type="date" data-pf="from" value="${pd.from || ''}"><input type="date" data-pf="to" value="${pd.to || ''}"><select data-pf="type">${nwTypeOpts(pd.type)}</select><input type="text" data-pf="label" value="${U.esc(pd.label || '')}" placeholder="ex. Vacances d'été"><button class="icon-btn" data-prm title="Supprimer">🗑</button></div>`).join('') || '<div class="status-line">Aucune période.</div>'}</div>
    <div class="btns"><button class="btn small" id="cf-addperiod">＋ Ajouter une période (vacances, congé, repos…)</button></div>
    <h3 class="sub">Jours fixes (RTT, repos récurrent…)</h3>
    <div class="nw-table">${cal.fixed.map((f, i) => `<div class="nw-row fixed" data-fi="${i}">
        <select data-ff="type">${nwTypeOpts(f.type)}</select>
        <select data-ff="weekday">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<option value="${d}" ${+f.weekday === d ? 'selected' : ''}>chaque ${U.DAY_NAMES[d]}</option>`).join('')}</select>
        <select data-ff="mode"><option value="semaine" ${f.mode !== 'mois' ? 'selected' : ''}>toutes les N semaines</option><option value="mois" ${f.mode === 'mois' ? 'selected' : ''}>une fois par mois</option></select>
        ${f.mode === 'mois' ? `<select data-ff="nth">${[[1, '1er du mois'], [2, '2e du mois'], [3, '3e du mois'], [4, '4e du mois'], [-1, 'dernier du mois']].map(([v, l]) => `<option value="${v}" ${+f.nth === v ? 'selected' : ''}>${l}</option>`).join('')}</select>` : `<span class="inl">toutes les <input type="number" data-ff="every" min="1" max="12" value="${f.every || 1}"> sem. à partir du <input type="date" data-ff="start" value="${f.start || ''}"></span>`}
        <input type="text" data-ff="label" value="${U.esc(f.label || '')}" placeholder="Libellé">
        <span class="inl">jusqu'au <input type="date" data-ff="until" value="${f.until || ''}"></span>
        <button class="icon-btn" data-frm title="Supprimer">🗑</button></div>`).join('') || '<div class="status-line">Aucun jour fixe. Exemple : un RTT un vendredi sur deux.</div>'}</div>
    <div class="btns"><button class="btn small" id="cf-addfixed">＋ Ajouter un jour fixe (RTT, repos…)</button></div>
    <div class="status-line" id="cf-nwnext">${nextNonWorking()}</div>
  </div>

  <div class="card">
    <h2>⌨ Ajout rapide</h2><p class="hint">Un raccourci clavier ouvre une petite fenêtre d'ajout depuis n'importe quel programme, même si Mes Tâches est réduite.</p>
    <div class="frow">${cb('quickAdd.enabled', 'Activer le raccourci global')}</div>
    <div class="frow"><label>Raccourci</label><input type="text" id="cf-sc" readonly value="${U.esc((s.quickAdd.shortcut || '').replace('Control', 'Ctrl'))}" title="Cliquez puis appuyez sur la combinaison voulue" style="width:180px;cursor:pointer"><span class="status-line" id="cf-scst" style="margin:0"></span></div>
    <div class="status-line">Exemples de saisie : « Rapport vendredi 16h #Travail !! », « Payer loyer le 5 chaque mois », « Appeler Paul demain 9h30 @client ma journée ».</div>
  </div>

  <div class="card">
    <h2>🧩 Modèles et filtres enregistrés</h2><p class="hint">Modèles : bouton ▾ à côté de « Nouvelle tâche ». Filtres : liste « Filtres enregistrés » de l'écran Tâches.</p>
    <h3 class="sub">Modèles de tâches</h3>
    ${(s.templates || []).map((t) => `<div class="theme-row" data-tplid="${t.id}"><span>🧩</span><input type="text" value="${U.esc(t.name)}" data-tplname><small>${(t.data.steps || []).length} étape(s)</small><button class="icon-btn" data-tplrm title="Supprimer">🗑</button></div>`).join('') || '<div class="status-line">Aucun modèle. Dans une fiche tâche : « Enregistrer comme modèle ».</div>'}
    <h3 class="sub">Filtres enregistrés</h3>
    ${(s.savedFilters || []).map((f) => `<div class="theme-row" data-sfid="${f.id}"><span>🔍</span><input type="text" value="${U.esc(f.name)}" data-sfname><button class="icon-btn" data-sfrm title="Supprimer">🗑</button></div>`).join('') || '<div class="status-line">Aucun filtre enregistré.</div>'}
  </div>

  <div class="card cfg-wide ${isMgr() ? '' : 'ro'}" id="cf-team">
    <h2>👥 Équipe</h2><p class="hint">Les personnes à qui attribuer des tâches et des sous-tâches. Cochez « Moi » pour activer « Mes tâches ». <b>Matricule</b> : tapez les 6 chiffres, les lettres (prénom + nom) sont ajoutées automatiquement.${SHM() ? ' <b>Resp.</b> = responsable : peut supprimer, archiver et gérer l\'équipe. Le <b>matricule</b> (ex. MD123456) est aussi l\'identifiant de session Windows : il permet à chacun d\'être reconnu automatiquement à l\'ouverture.' : ''}</p>
    ${SHM() && !isMgr() ? `<div class="ro-banner">🔒 Seuls les responsables modifient l'équipe. Vous pouvez seulement indiquer qui vous êtes (« Moi »).</div>` : ''}
    ${SHM() && !SH().managersBound ? `<div class="ro-banner">⚠ ${SH().managers ? 'Aucun responsable n\'a de matricule renseigné' : 'Aucun responsable n\'est désigné'} : tout le monde a pour l'instant tous les droits. Cochez « Resp. » et renseignez le matricule d'au moins une personne : les droits de responsable ne sont accordés qu'à la session Windows ouverte avec ce matricule.</div>` : ''}
    ${SHM() && (s.team || []).some((m) => m.manager && !m.winUser) && SH().managersBound ? '<div class="ro-banner">⚠ Un responsable sans matricule n\'a pas les droits de responsable : renseignez son matricule.</div>' : ''}
    <div class="team-ed">
      ${(s.team || []).length ? `<div class="tm-row head"><span></span><span>Nom</span><span title="1re lettre du prénom + 1re lettre du nom + 6 chiffres. C'est aussi l'identifiant de session Windows.">Matricule</span><span>Couleur</span><span>Fonction / rôle</span><span>E-mail</span><span>Moi</span><span>${SHM() ? 'Resp.' : ''}</span><span>Actif</span><span>Tâches</span><span></span></div>` : ''}
      ${(s.team || []).map((mb, i) => `<div class="tm-row ${mb.active === false ? 'off' : ''}" data-ti="${i}">
        ${U.avatar(mb, 28)}
        <input type="text" data-tf="name" value="${U.esc(mb.name)}" placeholder="Prénom Nom">
        ${matInput(mb, 'tf', s)}
        <input type="color" data-tf="color" value="${mb.color}" class="color-in">
        <input type="text" data-tf="role" value="${U.esc(mb.role || '')}" placeholder="ex. Chef de projet">
        <input type="text" data-tf="email" value="${U.esc(mb.email || '')}" placeholder="prenom.nom@…">
        <input type="radio" name="tm-me" data-tf="me" ${s.me === mb.id ? 'checked' : ''} ${canBeMe(mb) ? '' : 'disabled'} title="${canBeMe(mb) ? 'C\'est moi' : 'Matricule d\'une autre personne'}">
        ${SHM() ? `<input type="checkbox" data-tf="manager" ${mb.manager ? 'checked' : ''} title="Responsable : peut supprimer, archiver et gérer l'équipe">` : '<span></span>'}
        <input type="checkbox" data-tf="active" ${mb.active !== false ? 'checked' : ''} title="Décochez pour un membre qui a quitté l'équipe (l'historique est conservé)">
        <small>${D.tasks.filter((t) => !t.archived && !t.done && (t.assignees || []).includes(mb.id)).length}</small>
        <span><button class="icon-btn" data-tmup title="Monter">↑</button><button class="icon-btn" data-tmrm title="Supprimer">🗑</button></span></div>`).join('') || '<div class="status-line">Aucun membre. Ajoutez les personnes de votre équipe.</div>'}
    </div>
    <div class="btns"><button class="btn small primary" id="cf-addmember">＋ Ajouter un membre</button><button class="btn small" id="cf-pastemembers" title="Collez une liste de noms (un par ligne)">📋 Ajouter plusieurs noms…</button></div>
    <h3 class="sub">Sous-tâches</h3>
    <div class="frow">${cb('subtasks.autoProgress', 'L\'avancement d\'une tâche = moyenne de ses sous-tâches')}</div>
    <div class="frow">${cb('subtasks.autoComplete', 'Terminer automatiquement une tâche quand toutes ses sous-tâches sont terminées')}</div>
  </div>

  <div class="card cfg-wide ${isMgr() ? '' : 'ro'}" id="cf-hier">
    <h2>🏛 Hiérarchie</h2><p class="hint">Les 4 niveaux de votre hiérarchie. Ils forment le groupe « 🏛 Hiérarchie », utilisable pour attribuer des tâches et destinataire des sous-tâches « Note associée ». Laissez un nom vide pour ne pas utiliser un niveau.</p>
    <div class="team-ed">
      <div class="hi-row head"><span></span><span>Niveau</span><span>Nom</span><span>Fonction</span><span>E-mail</span><span>Couleur</span><span title="Destinataire des notes associées">Notes</span><span>Tâches</span><span title="1re lettre du prénom + 1re lettre du nom + 6 chiffres. C'est aussi l'identifiant de session Windows.">Matricule</span><span>Moi</span><span>${SHM() ? 'Resp.' : ''}</span></div>
      ${s.hierarchy.map((h, i) => `<div class="hi-row ${h.name ? '' : 'off'}" data-hi="${i}">
        ${h.name ? U.avatar({ ...h }, 28) : '<span class="av" style="--c:var(--line2);--s:28px">?</span>'}
        <input type="text" data-hf="level" value="${U.esc(h.level || '')}" placeholder="N+${i + 1}">
        <input type="text" data-hf="name" value="${U.esc(h.name || '')}" placeholder="Prénom Nom">
        <input type="text" data-hf="role" value="${U.esc(h.role || '')}" placeholder="${['ex. Chef de service', 'ex. Directeur', 'ex. Directeur général', 'ex. Président'][i] || ''}">
        <input type="text" data-hf="email" value="${U.esc(h.email || '')}" placeholder="prenom.nom@…">
        <input type="color" data-hf="color" value="${h.color || '#8b5cf6'}" class="color-in">
        <input type="checkbox" data-hf="inNote" ${h.inNote !== false ? 'checked' : ''} title="Attribuer les sous-tâches « Note associée » à ce niveau">
        <small>${h.name ? D.tasks.filter((t) => !t.archived && !t.done && (t.assignees || []).includes(h.id)).length : '—'}</small>
        ${h.name ? matInput(h, 'hf', s) : '<span></span>'}
        <input type="radio" name="tm-me" data-hf="me" ${s.me === h.id ? 'checked' : ''} ${h.name && canBeMe(h) ? '' : 'disabled'} title="C'est moi">
        ${SHM() ? `<input type="checkbox" data-hf="manager" ${h.manager ? 'checked' : ''} title="Responsable">` : '<span></span>'}
      </div>`).join('')}
    </div>
    <h3 class="sub">📝 Note associée</h3>
    <p class="hint" style="margin-bottom:4px">Cocher « Note associée » sur une tâche crée une sous-tâche attribuée aux niveaux cochés ci-dessus.</p>
    <div class="frow"><label>Intitulé de la sous-tâche</label><input type="text" class="wide" data-k="noteAssoc.title" value="${U.esc(s.noteAssoc.title)}"><span class="status-line" style="margin:0">{tâche} = intitulé de la tâche</span></div>
    <div class="frow"><label>Échéance de la note</label><input type="number" data-k="noteAssoc.daysBefore" min="0" max="60" value="${s.noteAssoc.daysBefore}"> <span>jour(s) avant l'échéance de la tâche</span></div>
    <div class="frow"><label>Priorité de la note</label><select data-k="noteAssoc.priority" data-num>${PRIO.map((p) => `<option value="${p.v}" ${+s.noteAssoc.priority === p.v ? 'selected' : ''}>${p.l}</option>`).join('')}</select></div>
  </div>

  <div class="card cfg-wide ${isMgr() ? '' : 'ro'}" id="cf-abs">
    <h2>🌴 Absences et contraintes</h2><p class="hint">Réglages du planning des absences (menu 🌴 Absences). Chaque membre saisit ses absences et contraintes, avec un commentaire ; un responsable les coche « ✔ pris en compte ». Une <b>absence</b> rend la personne indisponible (alerte sur ses tâches) ; une <b>contrainte</b> la rend partiellement disponible (télétravail, réunion fixe, astreinte…).</p>
    ${SHM() && !isMgr() ? '<div class="ro-banner">🔒 Seuls les responsables modifient ces réglages communs.</div>' : ''}
    <h3 class="sub">Créneaux de la journée</h3>
    <div class="frow"><label>Début de journée</label><input type="time" data-k="absConfig.start" value="${U.esc(ABSCFG().start)}"> <label style="width:auto;margin-left:14px">Fin de journée</label><input type="time" data-k="absConfig.end" value="${U.esc(ABSCFG().end)}"> <label style="width:auto;margin-left:14px">Nombre de créneaux</label><input type="number" min="1" max="12" data-k="absConfig.slots" value="${ABSCFG().slots}" style="width:70px"></div>
    <div class="slot-tbl">${SLOTS().map((sl) => `<span>${sl.i + 1}. ${sl.s.replace(':', 'h')} – ${sl.e.replace(':', 'h')}</span>`).join('')}</div>
    <h3 class="sub">Liste des absences et des contraintes</h3>
    <div class="abs-types">${ABS_TYPES_L().map((t, i) => `<div class="at-row" data-ati="${i}"><input type="text" data-atf="ico" value="${U.esc(t.ico || '')}" maxlength="2" title="Icône (emoji)" style="text-align:center"><input type="text" data-atf="label" value="${U.esc(t.label)}"><select data-atf="cat"><option value="absence" ${t.cat !== 'contrainte' ? 'selected' : ''}>🌴 Absence</option><option value="contrainte" ${t.cat === 'contrainte' ? 'selected' : ''}>⛔ Contrainte</option></select><input type="color" data-atf="color" value="${t.color}" class="color-in"><button class="icon-btn" data-atrm title="Supprimer">🗑</button></div>`).join('')}</div>
    <div class="btns"><button class="btn small" id="cf-atadd-a">＋ Absence</button><button class="btn small" id="cf-atadd-c">＋ Contrainte</button><button class="btn small" id="cf-atreset">Liste par défaut</button></div>
    <h3 class="sub">📄 Feuille d'absence</h3>
    <p class="hint" style="margin-bottom:6px">Le bouton « 📄 Feuille d'absence » d'une saisie génère un PDF. <b>Modèle provisoire</b> : le modèle officiel sera intégré quand il sera disponible.</p>
    <div class="btns" style="margin-top:0"><button class="btn small" id="cf-sheetprev">Aperçu du modèle provisoire</button></div>
  </div>

  ${SHM() ? `<div class="card cfg-wide ${isMgr() ? '' : 'ro'}" id="cf-appr">
    <h2>✅ Approbation des modifications (équipe)</h2><p class="hint">Tout le monde peut ajouter et modifier les tâches d'équipe ; seuls les responsables les <b>attribuent</b>. Quand l'approbation est active, les changements d'un membre sont envoyés aux responsables (menu ✅ Approbations) et ne sont appliqués qu'une fois approuvés.</p>
    <div class="frow">${cb('approval.enabled', 'Soumettre les modifications des membres à l\'approbation d\'un responsable')}</div>
    <div class="frow">${cb('approval.newTasks', 'Les nouvelles tâches créées par un membre doivent aussi être approuvées')}</div>
    <div class="frow" style="flex-wrap:wrap;gap:6px 18px"><span style="color:var(--muted)">Sans approbation (appliqué directement) :</span>${[['progress', 'Avancement et étapes'], ['done', 'Marquer terminée'], ['notes', 'Notes et pièces jointes']].map(([k, l]) => `<label class="chk"><input type="checkbox" data-apex="${k}" ${APPR().exempt.includes(k) ? 'checked' : ''}> ${l}</label>`).join('')}</div>
  </div>` : ''}

  <div class="card cfg-wide ${isMgr() ? '' : 'ro'}" id="cf-groups">
    <h2>👥 Groupes de personnes</h2><p class="hint">Un groupe (ex. « Radioprotection », « Équipe de nuit ») s'attribue à une tâche comme une personne : la tâche apparaît alors dans « Mes tâches » de chacun de ses membres.</p>
    <div id="cf-grplist">${U.groups(s).length || (s.groups || []).length ? (s.groups || []).map((g, i) => `<div class="grp-row" data-gi="${i}" style="--c:${g.color || '#64748b'}"><input type="color" data-gf="color" value="${g.color || '#64748b'}"><input type="text" data-gf="name" value="${U.esc(g.name || '')}" placeholder="Nom du groupe"><div class="grp-mem">${U.people(s).filter((m) => m.active !== false && m.name).map((m) => `<button type="button" class="${(g.members || []).includes(m.id) ? 'on' : ''}" data-gm="${m.id}">${U.esc(m.name)}</button>`).join('') || '<span class="status-line" style="margin:0">Composez d\'abord l\'équipe.</span>'}</div><button class="icon-btn" data-grm title="Supprimer le groupe">🗑</button></div>`).join('') : '<div class="status-line">Aucun groupe.</div>'}</div>
    <div class="btns"><button class="btn small" id="cf-addgroup">＋ Ajouter un groupe</button></div>
  </div>

  <div class="card cfg-wide" id="cf-contacts">
    <h2>📇 Carnet d'adresses</h2><p class="hint">Les personnes à qui envoyer des documents (page 📑 Documents utiles). Ajoutez-les depuis l'<b>annuaire Outlook</b> de l'entreprise, à la main ou en collant une liste d'adresses. ★ = favori, proposé dans le <i>transfert rapide</i> ; le <b>groupe</b> permet d'envoyer à plusieurs personnes en un clic.</p>
    <div class="btns" style="margin-top:0"><button class="btn small primary" id="cf-ctol">📇 Choisir dans l'annuaire Outlook…</button>
      <input type="search" id="cf-ctq" placeholder="Nom ou adresse à chercher dans Outlook" style="width:250px"><button class="btn small" id="cf-ctsearch">🔍 Rechercher</button>
      <button class="btn small" id="cf-ctadd">＋ Ajouter à la main</button><button class="btn small" id="cf-ctpaste" title="Collez des adresses : Nom &lt;adresse&gt;; adresse; …">📋 Coller des adresses…</button><button class="btn small" id="cf-ctteam" title="Membres de l'équipe et de la hiérarchie qui ont une adresse e-mail">👥 Importer l'équipe et la hiérarchie</button></div>
    <div id="cf-ctres"></div>
    ${CONTACTS().length > 8 ? `<div class="frow" style="margin:8px 0 4px"><input type="search" id="cf-ctfilter" placeholder="Filtrer le carnet (${CONTACTS().length} personnes)…" value="${U.esc(CT_FILTER)}" style="width:300px"></div>` : ''}
    <div class="team-ed" id="cf-ctlist">${contactRowsHTML()}</div>
    <datalist id="ct-groups">${[...new Set(CONTACTS().map((c) => c.group).filter(Boolean))].map((g) => `<option value="${U.esc(g)}">`).join('')}</datalist>
  </div>

  <div class="card cfg-wide" id="cf-docmail">
    <h2>✉ Envoi de documents</h2><p class="hint">Réglages par défaut de l'envoi par mail depuis 📑 Documents utiles (modifiables à chaque envoi).</p>
    <div class="frow"><label>Messagerie</label><select data-k="docs.method"><option value="outlook" ${ds().method !== 'mailto' ? 'selected' : ''}>Outlook classique (pièces jointes, signature)</option><option value="mailto" ${ds().method === 'mailto' ? 'selected' : ''}>Messagerie par défaut — nouvel Outlook, Thunderbird… (sans pièce jointe)</option></select></div>
    <div class="frow">${cb('docs.display', 'Afficher le mail dans Outlook avant l\'envoi (décocher = envoi immédiat lors d\'un transfert rapide)')}</div>
    <div class="frow">${cb('docs.attach', 'Joindre le document')} ${cb('docs.insertLink', 'Insérer le lien')} ${cb('docs.insertPath', 'Insérer l\'emplacement du fichier')}</div>
    <div class="frow">${cb('docs.copyToData', 'Copier par défaut les nouveaux documents dans MesTaches-data\\Documents')}</div>
    <div class="frow"><label>Objet</label><input type="text" class="wide" data-k="docs.subject" value="${U.esc(ds().subject)}"></div>
    <div class="frow" style="align-items:flex-start"><label>Message</label><textarea data-k="docs.body" rows="6" class="wide">${U.esc(ds().body)}</textarea></div>
    <div class="status-line">Variables : <code>{nom}</code> nom(s) du document · <code>{intro}</code> phrase d'introduction (« Veuillez trouver ci-joint… ») · <code>{documents}</code> · <code>{liens}</code> · <code>{chemins}</code> emplacement des fichiers · <code>{date}</code>. Votre signature Outlook est ajoutée automatiquement. <button class="btn small" id="cf-docreset">Modèle par défaut</button></div>
  </div>

  <div class="card">
    <h2>🏷 Thèmes de classement</h2><p class="hint">Utilisés pour classer les liens utiles et les tâches.</p>
    <div id="cf-themes">${s.themes.map((t) => `<div class="theme-row" data-tid="${t.id}"><input type="color" value="${t.color}" data-tf="color"><input type="text" value="${U.esc(t.name)}" data-tf="name"><small>${D.links.filter((l) => l.theme === t.id).length} lien(s) · ${D.tasks.filter((x) => x.theme === t.id && !x.archived).length} tâche(s)</small><button class="icon-btn" data-tup title="Monter">↑</button><button class="icon-btn" data-tdel title="Supprimer">🗑</button></div>`).join('')}</div>
    <div class="btns"><button class="btn" id="cf-addtheme">＋ Ajouter un thème</button></div>
  </div>

  <div class="card">
    <h2>💾 Données</h2><p class="hint">Application portable : toutes les données sont enregistrées dans le dossier <b>MesTaches-data</b> à côté du programme (sauvegarde automatique quotidienne, 14 jours conservés).</p>
    <div class="status-line" style="word-break:break-all">${U.esc(INFO.dataDir || '')}</div>
    <div class="btns"><button class="btn" id="cf-opendir">Ouvrir le dossier</button><button class="btn" id="cf-bexp">Exporter une sauvegarde</button><button class="btn" id="cf-bimp">Restaurer une sauvegarde</button></div>
  </div>`;  applyCfgTab();
}


// ---- Configuration : version partagée et groupes
$('#cfg').addEventListener('change', (e) => {
  const el = e.target;
  if (el.id === 'cf-shme') { D.settings.me = el.value; save(); return renderAll(); }
  const atr = el.closest('[data-ati]');
  if (atr && el.dataset.atf) {
    D.settings.absTypes = ABS_TYPES_L().map((t) => ({ ...t }));
    const t = D.settings.absTypes[+atr.dataset.ati]; t[el.dataset.atf] = el.value.trim() || t[el.dataset.atf];
    save(); return renderConfig();
  }
  if (el.dataset.apex) { const a = APPR(); a.exempt = el.checked ? [...new Set([...a.exempt, el.dataset.apex])] : a.exempt.filter((x) => x !== el.dataset.apex); D.settings.approval = a; save(); return; }
  const gr = el.closest('[data-gi]');
  if (gr && el.dataset.gf) {
    const g = D.settings.groups[+gr.dataset.gi]; g[el.dataset.gf] = el.value.trim() || g[el.dataset.gf];
    save(); return renderConfig();
  }
});
$('#cfg').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const gr = b.closest('[data-gi]');
  if (gr && b.dataset.gm !== undefined) {
    const g = D.settings.groups[+gr.dataset.gi]; const set = new Set(g.members || []);
    if (set.has(b.dataset.gm)) set.delete(b.dataset.gm); else set.add(b.dataset.gm);
    g.members = [...set]; save(); return renderConfig();
  }
  if (gr && b.dataset.grm !== undefined) {
    const g = D.settings.groups[+gr.dataset.gi];
    const n = D.tasks.filter((t) => (t.assignees || []).includes(g.id)).length;
    if (!(await confirmBox(`Supprimer le groupe « ${U.esc(g.name)} » ?${n ? `<br><small>Il est attribué à ${n} tâche(s) : l'attribution sera retirée.</small>` : ''}`, 'Supprimer', true))) return;
    D.tasks.forEach((t) => { if (t.assignees) t.assignees = t.assignees.filter((id) => id !== g.id); });
    D.settings.groups.splice(+gr.dataset.gi, 1); commit(); return renderConfig();
  }
  const atr = b.closest('[data-ati]');
  if (atr && b.dataset.atrm !== undefined) {
    const t = ABS_TYPES_L()[+atr.dataset.ati];
    const n = ABS().filter((a) => a.type === t.id).length;
    if (!(await confirmBox(`Supprimer « ${U.esc(t.label)} » de la liste ?${n ? `<br><small>${n} saisie(s) utilisent ce type : elles resteront affichées comme « Absence ».</small>` : ''}`, 'Supprimer', true))) return;
    D.settings.absTypes = ABS_TYPES_L().filter((_, i) => i !== +atr.dataset.ati); save(); return renderConfig();
  }
  switch (b.id) {
    case 'cf-atadd-a': case 'cf-atadd-c': D.settings.absTypes = [...ABS_TYPES_L(), { id: 'at-' + U.uid(), label: b.id === 'cf-atadd-a' ? 'Nouvelle absence' : 'Nouvelle contrainte', color: TEAM_COLORS[ABS_TYPES_L().length % TEAM_COLORS.length], ico: b.id === 'cf-atadd-a' ? '•' : '⛔', cat: b.id === 'cf-atadd-a' ? 'absence' : 'contrainte' }]; save(); renderConfig(); return;
    case 'cf-atreset': if (await confirmBox('Rétablir la liste par défaut des absences et contraintes ?', 'Rétablir')) { D.settings.absTypes = ABS_DEF_TYPES.map((t) => ({ ...t })); save(); renderConfig(); } return;
    case 'cf-sheetprev': return absenceSheet(absNew({ member: D.settings.me || (U.people(D.settings)[0] || {}).id || '', from: TODAY(), to: U.iso(U.addDays(new Date(), 2)), comment: 'Exemple' }));
    case 'cf-addgroup': {
      D.settings.groups = D.settings.groups || [];
      D.settings.groups.push({ id: 'g-' + U.uid(), name: 'Nouveau groupe', color: TEAM_COLORS[D.settings.groups.length % TEAM_COLORS.length], members: [] });
      save(); renderConfig();
      setTimeout(() => { const ins = $$('#cf-grplist [data-gf="name"]'); if (ins.length) { ins[ins.length - 1].focus(); ins[ins.length - 1].select(); } }, 30);
      return;
    }
    case 'cf-shpick': { const f = await api.shared.pick(); if (f) $('#cf-shfolder').value = f; return; }
    case 'cf-shon': return sharedEnableDialog(($('#cf-shfolder').value || '').trim());
    case 'cf-shopen': return api.shared.openFolder();
    case 'cf-shsync': { const s = await api.shared.sync(); D.shared = s; renderConfig(); renderShStatus(); return toast(s.online ? '⟳ Synchronisé' : 'Dossier injoignable : ' + (s.error || ''), s.online ? 'ok' : 'err'); }
    case 'cf-shhist': return showHistory({});
    case 'cf-shtrash': return showTrash();
    case 'cf-shdiscard': {
      if (!(await confirmBox('Abandonner les modifications bloquées ? Les éléments concernés reprendront la version du dossier commun.', 'Abandonner', true))) return;
      const n = await api.shared.discardBlocked(); return toast(`${n} modification(s) abandonnée(s)`, 'ok');
    }
    case 'cf-shsnap': return showSnapshots();
    case 'cf-shoff': {
      const st = await api.shared.sync(); D.shared = st;
      if (st.pending && !(await confirmBox(`⚠ ${st.pending} modification(s) n'ont pas encore pu être envoyées au dossier commun${st.online ? '' : ' (dossier injoignable)'}. Si vous quittez maintenant, vos collègues ne les recevront jamais. Quitter quand même ?`, 'Quitter quand même', true))) return;
      const c = await choiceBox('Quitter la version partagée', 'Vous ne verrez plus les éléments de l\'équipe et vos modifications ne seront plus partagées. Le dossier commun n\'est pas modifié : vos collègues continuent à l\'utiliser.', [['keep', 'Garder une copie personnelle des éléments de l\'équipe'], ['drop', 'Ne garder que mes éléments personnels']]);
      if (!c) return;
      if (saveT) await save(true);
      await api.shared.disable(c === 'keep');
      return toast('Version partagée désactivée', 'ok');
    }
    default:
  }
});
/** Création ou rattachement à l'espace d'équipe. */
async function sharedEnableDialog(folder) {
  if (!folder) return toast('Choisissez d\'abord le dossier commun (bouton Parcourir…)', 'err');
  const pr = await api.shared.probe(folder);
  if (!pr.ok) return toast('Dossier commun : ' + pr.error, 'err');
  const join = pr.initialized;
  const nTasks = D.tasks.filter((t) => !t.archived && !t.mailId && t.source !== 'mail').length;
  openModal({
    title: join ? '🤝 Rejoindre l\'espace d\'équipe' : '🤝 Créer l\'espace d\'équipe',
    body: join
      ? `<p>Ce dossier contient déjà l'espace d'une équipe${pr.info.createdBy ? ` créé par <b>${U.esc(pr.info.createdBy)}</b>` : ''} : <b>${pr.info.team}</b> membre(s), <b>${pr.info.tasks}</b> tâche(s).</p>
         <p>L'équipe, la hiérarchie et les groupes viendront du dossier commun ; vos thèmes seront ajoutés à ceux de l'équipe. Vos documents utiles et votre carnet d'adresses y seront ajoutés (sans doublon).</p>`
      : `<p>L'espace d'équipe va être créé dans <code>${U.esc(folder)}</code>. Votre équipe, votre hiérarchie, vos groupes et vos thèmes deviennent communs, ainsi que vos documents utiles et votre carnet d'adresses.</p>`,
    footer: '',
    onMount: (m) => {
      $('.body', m).insertAdjacentHTML('beforeend', `
        <label class="chk" style="margin:8px 0"><input type="checkbox" id="sh-tasks" ${join ? '' : 'checked'}> Partager mes ${nTasks} tâche(s) actuelle(s) avec l'équipe <small class="muted">(sinon elles restent privées 🔒 ; les mails à traiter restent toujours privés)</small></label>
        <label class="chk" style="margin:8px 0"><input type="checkbox" id="sh-links"> Partager tous mes liens actuels <small class="muted">(sinon ils restent dans « Mes liens » ; vous pourrez en partager un par un)</small></label>
        <div class="status-line">Vos réglages d'apparence et d'organisation, vos rendez-vous Outlook et vos mails restent sur votre poste. Une sauvegarde de vos données est faite chaque jour dans MesTaches-data\\sauvegardes.</div>`);
      $('footer', m) || m.insertAdjacentHTML('beforeend', `<footer><div class="spacer"></div><button class="btn" data-close>Annuler</button><button class="btn primary" id="sh-go">${join ? 'Rejoindre' : 'Créer l\'espace d\'équipe'}</button></footer>`);
      $$('[data-close]', m).forEach((x) => x.addEventListener('click', closeModal));
      $('#sh-go', m).onclick = async () => {
        $('#sh-go', m).disabled = true; $('#sh-go', m).textContent = 'Connexion…';
        if (saveT) await save(true);
        const r = await api.shared.enable({ folder, shareTasks: $('#sh-tasks', m).checked, shareLinks: $('#sh-links', m).checked });
        if (!r.ok) { $('#sh-go', m).disabled = false; $('#sh-go', m).textContent = 'Réessayer'; return toast(r.error || 'Échec', 'err'); }
        closeModal();
        toast(join ? '🤝 Vous avez rejoint l\'espace d\'équipe' : '🤝 Espace d\'équipe créé : vos collègues peuvent le rejoindre avec le même dossier', 'ok');
        if (!r.info.meId) setTimeout(() => { setView('config'); CFG_TAB = 'partage'; renderConfig(); toast('👤 Indiquez qui vous êtes dans la liste « Vous êtes »', ''); }, 400);
      };
    }
  });
}

// ---- Configuration : carnet d'adresses
let CT_FILTER = '';
function contactRowsHTML() {
  const q = U.norm(CT_FILTER);
  const list = CONTACTS().filter((c) => !q || U.norm([c.name, c.email, c.title, c.dept, c.company, c.group].join(' ')).includes(q));
  if (!CONTACTS().length) return '<div class="status-line">Carnet vide. Utilisez « Choisir dans l\'annuaire Outlook… » pour ajouter vos collègues en quelques clics.</div>';
  return '<div class="ct-row head"><span>★</span><span>Nom</span><span>E-mail</span><span>Fonction</span><span>Service / société</span><span>Groupe</span><span>Source</span><span></span></div>'
    + list.map((c) => `<div class="ct-row" data-cid="${c.id}">
      <button class="icon-btn star-btn ${c.fav ? 'on' : ''}" data-ctfav title="Favori (transfert rapide)">${c.fav ? '★' : '☆'}</button>
      <input type="text" data-cf="name" value="${U.esc(c.name)}" placeholder="Prénom Nom">
      <input type="text" data-cf="email" value="${U.esc(c.email)}" placeholder="prenom.nom@…" class="${c.email && !validEmail(c.email) ? 'bad' : ''}">
      <input type="text" data-cf="title" value="${U.esc(c.title || '')}" placeholder="—">
      <input type="text" data-cf="dept" value="${U.esc([c.dept, c.company].filter(Boolean).join(' · '))}" placeholder="—">
      <input type="text" data-cf="group" value="${U.esc(c.group || '')}" placeholder="ex. Qualité" list="ct-groups">
      <small title="${c.source === 'outlook' ? 'Annuaire Outlook' : c.source === 'equipe' ? 'Équipe / hiérarchie' : 'Saisie manuelle'}">${c.list ? '👥 liste' : c.source === 'outlook' ? '📇 Outlook' : c.source === 'equipe' ? '👥 Équipe' : '✎ Manuel'}</small>
      <button class="icon-btn" data-ctrm title="Retirer du carnet">🗑</button></div>`).join('')
    + (q && !list.length ? '<div class="status-line">Aucune personne ne correspond.</div>' : '');
}
function refreshContacts() { const l = $('#cf-ctlist'); if (l) l.innerHTML = contactRowsHTML(); }
$('#cfg').addEventListener('input', (e) => { if (e.target.id === 'cf-ctfilter') { CT_FILTER = e.target.value; refreshContacts(); } });
$('#cfg').addEventListener('change', (e) => {
  const el = e.target; const row = el.closest('.ct-row[data-cid]'); if (!row || !el.dataset.cf) return;
  const c = CONTACTS().find((x) => x.id === row.dataset.cid); if (!c) return;
  const v = el.value.trim();
  if (el.dataset.cf === 'dept') { c.dept = v; c.company = ''; } else c[el.dataset.cf] = v;
  if (el.dataset.cf === 'email') el.classList.toggle('bad', !!v && !validEmail(v));
  save();
  if (el.dataset.cf === 'group') { const dl = $('#ct-groups'); if (dl) dl.innerHTML = [...new Set(CONTACTS().map((x) => x.group).filter(Boolean))].map((g) => `<option value="${U.esc(g)}">`).join(''); }
});
$('#cfg').addEventListener('keydown', (e) => { if (e.target.id === 'cf-ctq' && e.key === 'Enter') { e.preventDefault(); $('#cf-ctsearch').click(); } });
$('#cfg').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const row = b.closest('.ct-row[data-cid]');
  const c = row && CONTACTS().find((x) => x.id === row.dataset.cid);
  if (b.dataset.ctfav !== undefined && c) { c.fav = !c.fav; save(); return refreshContacts(); }
  if (b.dataset.ctrm !== undefined && c) { if (!canDelete(c, 'contacts')) return toast(NO_RIGHT, 'err'); D.contacts = CONTACTS().filter((x) => x !== c); save(); return refreshContacts(); }
  if (b.dataset.ctres !== undefined) {
    const r = CT_RES[+b.dataset.ctres]; if (!r) return;
    const res = upsertContacts([r], 'outlook'); save(); b.disabled = true; b.textContent = res.added ? '✓ Ajouté' : '✓ Déjà présent'; return refreshContacts();
  }
  if (b.id === 'cf-ctol') { const l = await pickFromOutlook(); if (l.length) renderConfig(); return; }
  if (b.id === 'cf-ctsearch') {
    const q = ($('#cf-ctq').value || '').trim(); if (!q) return toast('Tapez un nom ou une adresse', 'err');
    $('#cf-ctres').innerHTML = '<div class="status-line">Recherche dans Outlook…</div>';
    const r = await api.searchContacts(q);
    if (!r.ok) { $('#cf-ctres').innerHTML = ''; return toast('Recherche Outlook impossible : ' + r.error, 'err'); }
    CT_RES = r.items.filter((x) => x.email);
    $('#cf-ctres').innerHTML = CT_RES.length ? '<div class="ct-res">' + CT_RES.map((x, i) => `<div><b>${U.esc(x.name)}</b> <span class="muted">${U.esc([x.email, x.title, x.dept].filter(Boolean).join(' · '))}</span><button class="btn small" data-ctres="${i}" ${CONTACTS().some((y) => (y.email || '').toLowerCase() === x.email.toLowerCase()) ? 'disabled>✓ Déjà présent' : '>＋ Ajouter'}</button></div>`).join('') + '</div>'
      : `<div class="status-line">Aucun résultat unique pour « ${U.esc(q)} ». Essayez le nom complet, l'adresse e-mail, ou « Choisir dans l'annuaire Outlook… » pour parcourir tout l'annuaire.</div>`;
    return;
  }
  if (b.id === 'cf-ctadd') { CONTACTS().push({ id: 'ct-' + U.uid(), name: '', email: '', title: '', dept: '', company: '', phone: '', group: '', fav: false, source: 'manuel' }); save(); CT_FILTER = ''; renderConfig(); setTimeout(() => { const ins = $$('#cf-ctlist [data-cf="name"]'); if (ins.length) ins[ins.length - 1].focus(); }, 30); return; }
  if (b.id === 'cf-ctpaste') {
    const txt = await promptBox('Coller des adresses (séparées par ; , ou retour à la ligne)', 'Marie Dupont <marie.dupont@exemple.fr>; paul.martin@exemple.fr', '');
    if (!txt) return;
    const l = parseAddresses(txt); if (!l.length) return toast('Aucune adresse e-mail reconnue', 'err');
    const r = upsertContacts(l, 'manuel'); save(); renderConfig(); return toast(`${r.added} personne(s) ajoutée(s)${r.updated ? `, ${r.updated} déjà présente(s)` : ''}`, 'ok');
  }
  if (b.id === 'cf-ctteam') {
    const ppl = [...(D.settings.team || []).filter((m) => m.active !== false), ...(D.settings.hierarchy || []).filter((h) => h.name)].filter((m) => validEmail(m.email));
    if (!ppl.length) return toast('Aucun membre de l\'équipe ou de la hiérarchie n\'a d\'adresse e-mail renseignée', 'err');
    const r = upsertContacts(ppl.map((m) => ({ name: m.name, email: m.email, title: m.role || '', group: m.level ? 'Hiérarchie' : 'Équipe' })), 'equipe'); save(); renderConfig();
    return toast(`${r.added} personne(s) ajoutée(s)${r.updated ? `, ${r.updated} déjà présente(s)` : ''}`, 'ok');
  }
  if (b.id === 'cf-docreset') { const d = ds(); d.subject = DOC_DEF.subject; d.body = DOC_DEF.body; save(); renderConfig(); }
});
let CT_RES = [];
// ---- Configuration : onglets
// ---------------------------------------------------------------- Configuration « 🎨 Mon affichage »
const DSP_VIEWS_FR = { myday: 'Ma journée', mytasks: 'Mes tâches', mails: 'Mails à traiter', meetings: 'Mes rendez-vous', mylinks: 'Mes liens', tasks: 'Tâches', approvals: 'Approbations', kanban: 'Kanban', calendar: 'Calendrier', gantt: 'Planning (Gantt)', absences: 'Absences', docs: 'Documents utiles', links: 'Liens utiles', stats: 'Statistiques', archives: 'Archives' };
const navName = (v) => { const n = $(`#sidebar .nav[data-view="${v}"]`); return (n && navLabel(n)) || DSP_VIEWS_FR[v] || v; };
const navIco = (v) => { const n = $(`#sidebar .nav[data-view="${v}"] .ico`); return n ? n.textContent : '•'; };
/** Petites vignettes de disposition (menu / panneau). */
function layoutSvg(kind, pos) {
  const m = 'fill="currentColor" opacity=".55"', c = 'fill="currentColor" opacity=".18"', a = 'fill="var(--accent)"';
  if (kind === 'menu') {
    const R = { gauche: `<rect x="2" y="2" width="20" height="56" rx="3" ${m}/><rect x="25" y="2" width="69" height="56" rx="3" ${c}/>`, droite: `<rect x="74" y="2" width="20" height="56" rx="3" ${m}/><rect x="2" y="2" width="69" height="56" rx="3" ${c}/>`,
      haut: `<rect x="2" y="2" width="92" height="11" rx="3" ${m}/><rect x="2" y="16" width="92" height="42" rx="3" ${c}/>`, bas: `<rect x="2" y="47" width="92" height="11" rx="3" ${m}/><rect x="2" y="2" width="92" height="42" rx="3" ${c}/>` };
    return `<svg viewBox="0 0 96 60">${R[pos]}</svg>`;
  }
  const R = { droite: `<rect x="2" y="2" width="62" height="56" rx="3" ${c}/><rect x="67" y="2" width="27" height="56" rx="3" ${a} opacity=".6"/>`, gauche: `<rect x="32" y="2" width="62" height="56" rx="3" ${c}/><rect x="2" y="2" width="27" height="56" rx="3" ${a} opacity=".6"/>`,
    dessous: `<rect x="2" y="2" width="92" height="36" rx="3" ${c}/><rect x="2" y="41" width="92" height="17" rx="3" ${a} opacity=".6"/>`, masque: `<rect x="2" y="2" width="92" height="56" rx="3" ${c}/>` };
  return `<svg viewBox="0 0 96 60">${R[pos]}</svg>`;
}
function displayCards() {
  const s = D.settings; const d = DSP();
  const dsel = (k, opts, num) => `<select data-k="display.${k}" ${num ? 'data-num' : ''}>${opts.map(([v, l]) => `<option value="${v}" ${String(d[k]) === String(v) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  const dcb = (k, label) => `<label class="chk"><input type="checkbox" data-k="display.${k}" ${d[k] ? 'checked' : ''}> ${label}</label>`;
  const pick = (k, v, inner, cls, title) => `<button type="button" class="${cls}${String(d[k]) === String(v) ? ' on' : ''}" data-dset="${k}" data-val="${U.esc(String(v))}" ${title ? `title="${U.esc(title)}"` : ''}>${inner}</button>`;
  const ACC = ['#4f8cff', '#2563eb', '#0ea5e9', '#14b8a6', '#16a34a', '#84cc16', '#eab308', '#f97316', '#ef4444', '#db2777', '#a855f7', '#6366f1', '#64748b'];
  const BGS = { dark: ['#0b1220', '#000000', '#111111', '#1a1d23', '#0f172a', '#1b1430', '#0c1f1a', '#221510'], light: ['#f3f5f9', '#ffffff', '#f5f5f4', '#eef2ff', '#ecfdf5', '#fff7ed', '#fdf2f8', '#f1f5f9'] };
  const base = U.THEMES[U.themeKey(d)].base;
  const themeCard = ([k, t]) => {
    const sw = t.sw || (k === 'auto' ? ['#0b1220', '#ffffff', '#4f8cff'] : ['#888', '#aaa', '#4f8cff']);
    const txt = (t.v && t.v.text) || (t.base === 'light' ? '#172033' : '#e6ecf7');
    const prev = k === 'auto' ? `<i style="background:#111a2e"></i><i style="background:linear-gradient(90deg,#0b1220 50%,#f3f5f9 50%)"><b style="width:70%;background:#4f8cff"></b><b style="width:45%;background:#8b9bbb"></b></i>`
      : `<i style="background:${sw[1]}"></i><i style="background:${sw[0]}"><b style="width:70%;background:${sw[2]}"></b><b style="width:45%;background:${txt};opacity:.5"></b></i>`;
    return pick('theme', k, `<div class="th-prev">${prev}</div><span>${U.esc(t.label)}</span>`, 'th-card');
  };
  const navs = NAV_DEFAULT.slice().sort((a, b) => { const r = (v) => { const i = d.nav.order.indexOf(v); return i < 0 ? 1000 + NAV_DEFAULT.indexOf(v) : i; }; return r(a) - r(b); });
  const avail = (v) => { const n = $(`#sidebar .nav[data-view="${v}"]`); return n && !n.hidden; };
  const navRows = (list) => list.map((v, i) => `<div class="nr ${d.nav.hidden.includes(v) ? 'hid' : ''}" data-nv="${v}">
      <input type="checkbox" data-navvis ${d.nav.hidden.includes(v) ? '' : 'checked'} title="Afficher cette page dans le menu"><span class="ico">${navIco(v)}</span><span class="n">${U.esc(navName(v))}</span>
      <button class="icon-btn" data-navmv="-1" ${i ? '' : 'disabled'} title="Monter">▲</button><button class="icon-btn" data-navmv="1" ${i < list.length - 1 ? '' : 'disabled'} title="Descendre">▼</button></div>`).join('');
  const mineL = navs.filter((v) => NAV_MINE.includes(v) && avail(v)), restL = navs.filter((v) => !NAV_MINE.includes(v) && avail(v));
  const startOpts = [['', 'La dernière page consultée'], ...navs.filter(avail).map((v) => [v, navName(v)])];
  // liens : une colonne par page de liens
  const linkScopes = SHM() ? [['perso', 'Mes liens'], ['commun', 'Liens communs']] : [['all', 'Liens utiles']];
  const linkCol = ([sc, label]) => {
    const v = lv(sc); const key = LV_KEY(sc);
    const ls = (k, opts) => `<select data-k="${key}.${k}" ${k === 'cols' ? 'data-num' : ''}>${opts.map(([val, l]) => `<option value="${val}" ${String(v[k]) === String(val) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    const lc = (k, l) => `<label class="chk"><input type="checkbox" data-k="${key}.${k}" ${v[k] ? 'checked' : ''}> ${l}</label>`;
    return `<div><h3>${label}</h3>
      <div class="frow"><label>Disposition</label>${ls('layout', [['colonnes', 'Colonnes libres (encarts empilés)'], ['grille', 'Grille alignée']])}</div>
      <div class="frow"><label>Taille des encarts</label>${ls('size', LV_SIZES)}</div>
      <div class="frow"><label>Colonnes</label>${ls('cols', [['0', 'Automatique'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5'], ['6', '6']])}</div>
      <div class="frow"><label>Ordre des liens</label>${ls('sort', [['manuel', 'Manuel (glisser-déposer)'], ['nom', 'Alphabétique']])}</div>
      <div class="frow">${lc('showIcons', 'Icônes')}</div>
      <div class="frow">${lc('showTarget', 'Chemin / adresse sous le nom')}</div>
      <div class="frow">${lc('showCount', 'Nombre de liens par encart')}</div>
      <div class="frow">${lc('showEmpty', 'Afficher les thèmes sans lien')}</div>
      <div class="frow">${lc('showHidden', 'Liens et encarts masqués')}</div>
      <div class="frow"><label>Thèmes affichés</label><span class="hint" style="margin:0">Décochez un thème pour masquer son encart.</span></div>
      <div class="nav-ed">${linkGroups(sc).map((g) => { const n = D.links.filter((l) => linkInScope(l, sc) && (U.themeOf(s, l.theme) ? l.theme : '') === g.id).length; const off = v.hidden.includes(g.id);
        return `<label class="nr ${off ? 'hid' : ''}" style="cursor:pointer"><input type="checkbox" data-lvvis="${sc}" data-gid="${U.esc(g.id)}" ${off ? '' : 'checked'}><span class="ico" style="color:${U.safeColor(g.color)}">●</span><span class="n">${U.esc(g.name)}</span><small style="color:var(--muted)">${n ? n + ' lien' + (n > 1 ? 's' : '') : 'aucun lien'}</small></label>`; }).join('')}</div>
      <div class="btns"><button class="btn small" data-lvempty="${sc}">Masquer les thèmes sans lien</button><button class="btn small" data-lvall="${sc}">Tout afficher</button><button class="btn small" data-lvgo="${sc}">Ordre et intitulés des encarts…</button></div></div>`;
  };
  const g = gs();
  const gsel = (k, opts) => `<select data-k="gantt.${k}">${opts.map(([v, l]) => `<option value="${v}" ${String(g[k]) === String(v) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  return `
  <div class="card" id="cf-look">
    <h2>🎨 Thème et couleurs</h2><p class="hint">Réglages personnels, propres à ce poste${SHM() ? ' (vos collègues gardent les leurs)' : ''}. Ils s'appliquent tout de suite.</p>
    <div class="th-grid">${Object.entries(U.THEMES).map(themeCard).join('')}</div>
    <div class="frow" style="margin-top:12px"><label>Couleur d'accentuation</label><div class="sw-row">${pick('accent', '', '', 'sw none', 'Couleur du thème')}${ACC.map((c) => pick('accent', c, '', 'sw', c).replace('class="sw', `style="background:${c}" class="sw`)).join('')}<input type="color" class="color-in" data-dcolor="accent" value="${/^#[0-9a-f]{6}$/i.test(d.accent) ? d.accent : '#4f8cff'}" title="Autre couleur…"></div></div>
    <div class="frow"><label>Couleur de fond</label><div class="sw-row">${pick('bgColor', '', '', 'sw none', 'Couleur du thème')}${BGS[base].map((c) => pick('bgColor', c, '', 'sw', c).replace('class="sw', `style="background:${c}" class="sw`)).join('')}<input type="color" class="color-in" data-dcolor="bgColor" value="${/^#[0-9a-f]{6}$/i.test(d.bgColor) ? d.bgColor : (base === 'light' ? '#f3f5f9' : '#0b1220')}" title="Autre couleur…"></div></div>
    <div class="frow"><label>Motif du fond</label>${dsel('bg', [['uni', 'Uni'], ['degrade', 'Dégradé léger'], ['teinte', 'Teinté (couleur d\'accentuation)'], ['points', 'Points'], ['grille', 'Quadrillage'], ['lignes', 'Rayures fines']])}</div>
    <div class="frow"><label>Coins</label>${dsel('radius', [['carre', 'Carrés'], ['normal', 'Arrondis'], ['rond', 'Très arrondis']])}</div>
    <div class="frow">${dcb('anim', 'Animations et transitions')}</div>
  </div>

  <div class="card">
    <h2>🔤 Police et taille</h2><p class="hint">Polices installées avec Windows. La taille s'ajuste aussi avec <b>Ctrl + molette</b> ou <b>Ctrl + / Ctrl −</b> (Ctrl 0 = 100 %).</p>
    <div class="font-grid">${Object.entries(U.FONTS).map(([k, [l, ff]]) => pick('font', k, `<b style="font-family:${U.esc(ff)}">Aa Bb 123</b><small style="font-family:${U.esc(ff)}">${U.esc(l)}</small>`, 'font-card')).join('')}</div>
    <div class="frow" style="margin-top:10px"><label>Taille de l'interface</label>${dsel('zoom', [['0.8', '80 % (petite)'], ['0.9', '90 %'], ['1', '100 % (normale)'], ['1.1', '110 %'], ['1.25', '125 % (grande)'], ['1.4', '140 %'], ['1.5', '150 % (très grande)']], true)}</div>
    <div class="frow"><label>Densité</label>${dsel('density', [['compacte', 'Compacte (plus de lignes à l\'écran)'], ['normale', 'Normale'], ['aeree', 'Aérée']])}</div>
  </div>

  <div class="card">
    <h2>🧭 Disposition</h2><p class="hint">Place du menu et des panneaux dans la fenêtre.</p>
    <div class="frow"><label>Menu</label><div class="lay-grid" style="flex:1">${['gauche', 'droite', 'haut', 'bas'].map((p) => pick('menuPos', p, layoutSvg('menu', p) + { gauche: 'À gauche', droite: 'À droite', haut: 'En haut', bas: 'En bas' }[p], 'lay-card')).join('')}</div></div>
    <div class="frow"><label>Libellés du menu</label>${dsel('menuLabels', [['texte', 'Icônes et texte'], ['icones', 'Icônes seules (menu réduit)']])}</div>
    <div class="frow"><label>Panneau de « Ma journée »</label><div class="lay-grid" style="flex:1">${['droite', 'gauche', 'dessous', 'masque'].map((p) => pick('mydaySide', p, layoutSvg('side', p) + { droite: 'À droite', gauche: 'À gauche', dessous: 'En dessous', masque: 'Masqué' }[p], 'lay-card')).join('')}</div></div>
    <div class="frow"><label>Panneau des « Tâches »</label><div class="lay-grid" style="flex:1">${['droite', 'gauche', 'dessous', 'masque'].map((p) => pick('tasksSide', p, layoutSvg('side', p) + { droite: 'À droite', gauche: 'À gauche', dessous: 'En dessous', masque: 'Masqué' }[p], 'lay-card')).join('')}</div></div>
    <div class="frow">${dcb('tasksStats', 'Tâches : afficher les compteurs (en retard, aujourd\'hui…)')}</div>
    <div class="frow">${dcb('tasksQuick', 'Tâches : afficher la barre d\'ajout rapide')}</div>
    <div class="frow"><label>Largeur du contenu</label>${dsel('width', [['pleine', 'Toute la largeur de la fenêtre'], ['centree', 'Centrée (grands écrans)']])}</div>
  </div>

  <div class="card">
    <h2>☰ Menu et pages</h2><p class="hint">Cochez les pages à afficher dans le menu et choisissez leur ordre. Une page décochée reste accessible par les liens de l'application.</p>
    <div class="frow"><label>Page d'accueil</label>${dsel('start', startOpts)}</div>
    <div class="nav-ed">${SHM() ? '<div class="nr sec">👤 Mon espace</div>' : ''}${navRows(mineL)}${SHM() ? '<div class="nr sec">👥 Équipe</div>' : ''}${navRows(restL)}</div>
    <div class="btns"><button class="btn small" id="dsp-navreset">Ordre et pages par défaut</button></div>
  </div>

  <div class="card">
    <h2>📅 Plannings et représentations</h2><p class="hint">Présentation proposée à l'ouverture de chaque page (vous pouvez toujours la changer sur la page).</p>
    <div class="dsp-2col">
      <div><h3>✔ Tâches</h3>
        <div class="frow"><label>Trier par</label>${dsel('taskSort', [['deadline', 'Échéance'], ['priority', 'Priorité'], ['title', 'Intitulé'], ['theme', 'Thème'], ['progress', 'Avancement']])}</div>
        <h3>▥ Kanban</h3>
        <div class="frow"><label>Colonnes</label>${dsel('kanbanGroup', [['statut', 'Par statut (à faire, en cours, terminé)'], ['personne', 'Par personne'], ['priorite', 'Par priorité'], ['theme', 'Par thème']])}</div>
        <div class="frow">${dcb('kanbanDone', 'Afficher les tâches terminées')}</div>
        <h3>📅 Calendrier</h3>
        <div class="frow">${dcb('calMeet', 'Réunions Outlook')} ${dcb('calDone', 'Tâches terminées')}</div>
        <div class="frow">${dcb('calGhost', 'Prochaines occurrences des tâches récurrentes')}</div>
        <h3>🌴 Absences</h3>
        <div class="frow"><label>Période affichée</label>${dsel('absWeeks', [['4', '4 semaines'], ['8', '8 semaines'], ['13', '3 mois'], ['26', '6 mois']], true)}</div>
        <div class="frow"><label>Afficher</label>${dsel('absCat', [['', 'Absences et contraintes'], ['absence', 'Absences seulement'], ['contrainte', 'Contraintes seulement']])}</div>
      </div>
      <div><h3>▤ Planning (Gantt)</h3>
        <div class="frow"><label>Durée affichée</label><select data-k="general.ganttWeeks" data-num>${[2, 4, 6, 8, 12].map((w) => `<option value="${w}" ${s.general.ganttWeeks === w ? 'selected' : ''}>${w} semaines</option>`).join('')}</select></div>
        <div class="frow"><label>Regroupement</label>${dsel('ganttGroup', [['none', 'Sans regroupement'], ['theme', 'Par thème'], ['person', 'Par personne']])}</div>
        <div class="frow">${dcb('ganttMeet', 'Réunions Outlook')} ${dcb('ganttDone', 'Tâches terminées')}</div>
        <div class="frow"><label>Style des barres</label>${gsel('style', BAR_STYLES)}</div>
        <div class="frow"><label>Épaisseur</label>${gsel('height', [['fine', 'Fine'], ['normale', 'Normale'], ['epaisse', 'Épaisse']])}</div>
        <div class="frow"><label>Couleur selon</label>${gsel('colorBy', [['theme', 'Le thème'], ['etat', 'L\'état (retard, bientôt…)']])}</div>
        <div class="frow"><label>Texte des barres</label>${gsel('label', [['titre-pct', 'Titre + %'], ['titre', 'Titre'], ['titre-dates', 'Titre + dates'], ['dates', 'Dates'], ['pct', 'Pourcentage'], ['aucun', 'Aucun']])}</div>
        <div class="frow"><label>Position du texte</label>${gsel('labelPos', [['dedans', 'Dans la barre'], ['apres', 'À droite de la barre']])}</div>
        <div class="frow"><label class="chk"><input type="checkbox" data-k="gantt.showProgress" ${g.showProgress ? 'checked' : ''}> Avancement dans la barre</label> <label class="chk"><input type="checkbox" data-k="gantt.shadow" ${g.shadow ? 'checked' : ''}> Ombre</label></div>
      </div>
    </div>
  </div>

  <div class="card">
    <h2>🔗 Affichage des liens</h2><p class="hint">Éléments affichés sur ${SHM() ? 'les pages de liens' : 'la page des liens'}. L'ordre, l'intitulé et la largeur des encarts se règlent sur la page (glisser-déposer).</p>
    <div class="dsp-2col">${linkScopes.map(linkCol).join('')}</div>
  </div>

  <div class="card">
    <h2>↺ Réinitialiser l'affichage</h2><p class="hint">Revenir au thème, à la police et à la disposition d'origine (vos données ne sont pas touchées).</p>
    <div class="btns"><button class="btn small" id="dsp-reset">Rétablir l'affichage par défaut</button></div>
  </div>`;
}
/** Réglage d'affichage modifié depuis la configuration : appliqué partout tout de suite. */
function displayChanged(rerender = true) {
  U.applyAppearance(D.settings); applyLayout();
  save(false, true); renderAll();
  if (rerender && currentView === 'config') renderConfig();
}
$('#cfg').addEventListener('click', (e) => {
  const b = e.target.closest('[data-dset]');
  if (b) { const d = DSP(); const k = b.dataset.dset; d[k] = b.dataset.val; if (k === 'theme') { D.settings.general.appearance = U.THEMES[U.themeKey(d)].base === 'light' ? 'clair' : 'sombre'; d.bgColor = ''; } return displayChanged(); }
  const mv = e.target.closest('[data-navmv]');
  if (mv) {
    const d = DSP(); const v = mv.closest('[data-nv]').dataset.nv;
    const grp = NAV_MINE.includes(v) ? NAV_MINE : NAV_DEFAULT.filter((x) => !NAV_MINE.includes(x));
    const r = (x) => { const i = d.nav.order.indexOf(x); return i < 0 ? 1000 + NAV_DEFAULT.indexOf(x) : i; };
    const all = NAV_DEFAULT.slice().sort((a, c) => r(a) - r(c));
    const list = all.filter((x) => grp.includes(x)); const i = list.indexOf(v); const j = i + +mv.dataset.navmv;
    if (j < 0 || j >= list.length) return;
    const ia = all.indexOf(v), ib = all.indexOf(list[j]); [all[ia], all[ib]] = [all[ib], all[ia]];
    d.nav.order = all;
    return displayChanged();
  }
  if (e.target.id === 'dsp-navreset') { DSP().nav = { order: [], hidden: [] }; return displayChanged(); }
  if (e.target.id === 'dsp-reset') {
    const keep = { nav: DSP().nav, lastView: DSP().lastView };
    D.settings.display = { ...JSON.parse(JSON.stringify(U.DISPLAY_DEF)), ...keep, theme: 'nuit' }; D.settings.general.appearance = 'sombre';
    applyViewDefaults(); toast('Affichage par défaut rétabli', 'ok'); return displayChanged();
  }
  const le = e.target.closest('[data-lvempty]');
  if (le) {
    const sc = le.dataset.lvempty; const v = lv(sc); let n = 0;
    for (const g of linkGroups(sc)) {
      const has = D.links.some((l) => linkInScope(l, sc) && (U.themeOf(D.settings, l.theme) ? l.theme : '') === g.id);
      if (!has && !v.hidden.includes(g.id)) { v.hidden.push(g.id); n++; }
    }
    toast(n ? `${n} thème(s) sans lien masqué(s)` : 'Aucun thème sans lien à masquer', 'ok'); return displayChanged();
  }
  const la = e.target.closest('[data-lvall]');
  if (la) { lv(la.dataset.lvall).hidden = []; return displayChanged(); }
  const lg = e.target.closest('[data-lvgo]');
  if (lg) { setView(lg.dataset.lvgo === 'perso' ? 'mylinks' : 'links'); setTimeout(() => openLinksLook(), 120); }
});
$('#cfg').addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.navvis !== undefined) { const d = DSP(); toggleIn(d.nav.hidden, t.closest('[data-nv]').dataset.nv, !t.checked); return displayChanged(); }
  if (t.dataset.dcolor) { DSP()[t.dataset.dcolor] = t.value; return displayChanged(); }
  if (t.dataset.lvvis) { toggleIn(lv(t.dataset.lvvis).hidden, t.dataset.gid, !t.checked); return displayChanged(); }
});

const CFG_TABS = [['tout', 'Tout'], ['affichage', '🎨 Mon affichage'], ['partage', '🤝 Partage'], ['general', '⚙ Général'], ['rappels', '🔔 Rappels & calendrier'], ['outlook', '📅 Outlook & Excel'], ['equipe', '👥 Équipe'], ['absences', '🌴 Absences'], ['carnet', '📇 Carnet d\'adresses'], ['donnees', '🏷 Thèmes & données']];
const CFG_TAB_OF = [[/Thème et couleurs|Police et taille|Disposition|Menu et pages|Plannings et représentations|Affichage des liens|Réinitialiser l'affichage/, 'affichage'], [/Version partagée/, 'partage'], [/Absences et contraintes/, 'absences'], [/Général|Ajout rapide|Modèles/, 'general'], [/Échéances|non travaillés/, 'rappels'], [/Excel|Outlook/, 'outlook'], [/Équipe|Hiérarchie|Groupes|Approbation/, 'equipe'], [/Carnet|Envoi de documents/, 'carnet'], [/Thèmes|Données/, 'donnees']];
let CFG_TAB = 'tout';
function applyCfgTab() {
  let bar = $('#cfg-tabs');
  if (!bar) { bar = document.createElement('div'); bar.id = 'cfg-tabs'; bar.className = 'cfg-tabs'; $('#cfg').before(bar); bar.addEventListener('click', (e) => { const t = e.target.closest('[data-ct]'); if (t) { CFG_TAB = t.dataset.ct; applyCfgTab(); $('#view-config').scrollTop = 0; } }); }
  bar.innerHTML = CFG_TABS.map(([k, l]) => `<button class="${CFG_TAB === k ? 'on' : ''}" data-ct="${k}">${l}</button>`).join('');
  $$('#cfg > .card').forEach((c) => {
    if (!c.dataset.tab) { const h = ($('h2', c) || {}).textContent || ''; c.dataset.tab = (CFG_TAB_OF.find(([re]) => re.test(h)) || [0, 'general'])[1]; }
    c.hidden = CFG_TAB !== 'tout' && c.dataset.tab !== CFG_TAB;
  });
}
/** Ouvre la Configuration sur la carte demandée (et son onglet). */
function cfgGoto(id) {
  setView('config');
  setTimeout(() => { const c = $('#' + id); if (!c) return; if (c.hidden) { CFG_TAB = c.dataset.tab; applyCfgTab(); } c.scrollIntoView(); }, 80);
}

$('#cfg').addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset.k) {
    let v = el.type === 'checkbox' ? el.checked : el.value;
    if (el.type === 'number' || el.dataset.num !== undefined) v = Number(v);
    setP(D.settings, el.dataset.k, v);
    if (el.dataset.k === 'general.ganttWeeks') { G.weeks = v; G.from = null; }
    if (/^(display|gantt|linksView|linksViewCommon)\./.test(el.dataset.k) || el.dataset.k === 'general.ganttWeeks') {
      if (/^display\.(taskSort|kanban|cal|gantt|abs)/.test(el.dataset.k)) applyViewDefaults();
      return displayChanged();
    }
    save();
    if (/^(absConfig|approval)\./.test(el.dataset.k)) { renderConfig(); renderAll(); return; }
    if (['outlook.enabled', 'outlook.method', 'general.appearance', 'outlook.push.enabled', 'calendar.holidays', 'calendar.alsace', 'quickAdd.enabled'].includes(el.dataset.k)) { save(true); renderAll(); }
    U.applyAppearance(D.settings);
    return;
  }
  if (el.id === 'cf-addday') {
    const n = parseInt(el.value, 10);
    if (!isNaN(n) && n >= 0 && !D.settings.reminders.daysBefore.includes(n)) { D.settings.reminders.daysBefore.push(n); save(); renderConfig(); }
    return;
  }
  const hr = el.closest('[data-hi]');
  if (hr && el.dataset.hf) {
    const h = D.settings.hierarchy[+hr.dataset.hi]; const f = el.dataset.hf;
    if (f === 'me') { D.settings.me = h.id; if (SHM() && isMgr() && !U.matOf(h)) setMat(h, SH().user); save(); return renderConfig(); }
    if (f === 'mat') { setMat(h, U.matNorm(el.value, h.name)); save(); return renderConfig(); }
    h[f] = f === 'inNote' || f === 'manager' ? el.checked : el.value.trim();
    save(); return renderConfig();
  }
  const tr = el.closest('[data-ti]');
  if (tr && el.dataset.tf) {
    const mb = D.settings.team[+tr.dataset.ti]; const f = el.dataset.tf;
    if (f === 'me') { D.settings.me = mb.id; if (SHM() && isMgr() && !U.matOf(mb)) setMat(mb, SH().user); }
    else if (f === 'mat') setMat(mb, U.matNorm(el.value, mb.name));
    else if (f === 'manager') mb.manager = el.checked;
    else if (f === 'active') mb.active = el.checked;
    else if (f === 'name') mb.name = el.value.trim() || mb.name;
    else mb[f] = el.value.trim();
    save(); return renderConfig();
  }
  if (el.dataset.we !== undefined) {
    const d = +el.dataset.we; const we = D.settings.calendar.weekend;
    D.settings.calendar.weekend = el.checked ? [...new Set([...we, d])] : we.filter((x) => x !== d);
    save(); return renderConfig();
  }
  const pr = el.closest('[data-pi]');
  if (pr && el.dataset.pf) {
    const pd = D.settings.calendar.periods[+pr.dataset.pi]; pd[el.dataset.pf] = el.value;
    if (el.dataset.pf === 'from' && (!pd.to || pd.to < pd.from)) pd.to = pd.from;
    save(); return renderConfig();
  }
  const fr = el.closest('[data-fi]');
  if (fr && el.dataset.ff) {
    const f = D.settings.calendar.fixed[+fr.dataset.fi];
    f[el.dataset.ff] = ['weekday', 'every', 'nth'].includes(el.dataset.ff) ? +el.value : el.value;
    save(); return renderConfig();
  }
  if (el.dataset.tplname !== undefined) { const t = D.settings.templates.find((x) => x.id === el.closest('[data-tplid]').dataset.tplid); if (t) { t.name = el.value.trim() || t.name; save(); } return; }
  if (el.dataset.sfname !== undefined) { const f = D.settings.savedFilters.find((x) => x.id === el.closest('[data-sfid]').dataset.sfid); if (f) { f.name = el.value.trim() || f.name; save(); } return; }
  const row = el.closest('.theme-row');
  if (row) {
    const t = D.settings.themes.find((x) => x.id === row.dataset.tid);
    if (t) { t[el.dataset.tf] = el.dataset.tf === 'name' ? (el.value.trim() || t.name) : el.value; save(); }
  }
});
$('#cfg').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'cf-addday') e.target.dispatchEvent(new Event('change', { bubbles: true }));
  if (e.target.id === 'cf-sc') {
    e.preventDefault();
    if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return;
    const parts = [];
    if (e.ctrlKey) parts.push('Control'); if (e.altKey) parts.push('Alt'); if (e.shiftKey) parts.push('Shift'); if (e.metaKey) parts.push('Super');
    let k = e.key.length === 1 ? e.key.toUpperCase() : e.key;
    if (k === ' ') k = 'Space';
    if (/^Key[A-Z]$/.test(e.code)) k = e.code.slice(3); else if (/^Digit\d$/.test(e.code)) k = e.code.slice(5);
    if (parts.length < 1 || !/^([A-Z0-9]|F\d{1,2}|Space)$/.test(k)) { $('#cf-scst').textContent = 'Utilisez au moins Ctrl ou Alt + une lettre, un chiffre ou F1…F12'; return; }
    D.settings.quickAdd.shortcut = [...parts, k].join('+');
    e.target.value = D.settings.quickAdd.shortcut.replace('Control', 'Ctrl');
    save(true).then(() => setTimeout(refreshShortcutStatus, 300));
  }
});
async function refreshShortcutStatus() {
  const el = $('#cf-scst'); if (!el) return;
  const st = await api.shortcutStatus();
  el.className = 'status-line ' + (st.ok ? 'ok' : D.settings.quickAdd.enabled ? 'err' : '');
  el.textContent = !D.settings.quickAdd.enabled ? 'Désactivé' : st.ok ? '✓ Actif' : '⚠ ' + (st.error || 'Inactif');
}
$('#cfg').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.rmday !== undefined) { D.settings.reminders.daysBefore = D.settings.reminders.daysBefore.filter((d) => d !== +b.dataset.rmday); save(); return renderConfig(); }
  if (b.dataset.tdel !== undefined) {
    const id = b.closest('.theme-row').dataset.tid;
    const t = D.settings.themes.find((x) => x.id === id);
    const used = D.links.filter((l) => l.theme === id).length + D.tasks.filter((x) => x.theme === id).length;
    if (!(await confirmBox(`Supprimer le thème « ${U.esc(t.name)} » ?${used ? `<br><br>${used} élément(s) passeront « sans thème ».` : ''}`, 'Supprimer', true))) return;
    D.settings.themes = D.settings.themes.filter((x) => x.id !== id);
    D.links.forEach((l) => { if (l.theme === id) l.theme = ''; });
    (D.docs || []).forEach((d) => { if (d.theme === id) d.theme = ''; });
    D.tasks.forEach((x) => { if (x.theme === id) x.theme = ''; });
    return commit();
  }
  if (b.dataset.tup !== undefined) {
    const i = D.settings.themes.findIndex((x) => x.id === b.closest('.theme-row').dataset.tid);
    if (i > 0) { const th = D.settings.themes; [th[i - 1], th[i]] = [th[i], th[i - 1]]; commit(); }
    return;
  }
  if (b.dataset.tmup !== undefined) { const i = +b.closest('[data-ti]').dataset.ti; const T = D.settings.team; if (i > 0) { [T[i - 1], T[i]] = [T[i], T[i - 1]]; save(); renderConfig(); } return; }
  if (b.dataset.tmrm !== undefined) {
    const mb = D.settings.team[+b.closest('[data-ti]').dataset.ti];
    const n = D.tasks.filter((t) => (t.assignees || []).includes(mb.id)).length;
    if (!(await confirmBox(`Supprimer « ${U.esc(mb.name)} » de l'équipe ?${n ? `<br><br>Ses ${n} attribution(s) seront retirées. Pour garder l'historique, décochez plutôt « Actif ».` : ''}`, 'Supprimer', true))) return;
    D.settings.team = D.settings.team.filter((x) => x !== mb);
    D.tasks.forEach((t) => { if (t.assignees) t.assignees = t.assignees.filter((id) => id !== mb.id); });
    if (D.settings.me === mb.id) D.settings.me = '';
    return commit();
  }
  if (b.id === 'cf-addmember') { addMembers(['']); setTimeout(() => { const ins = $$('#cf-team [data-tf="name"]'); if (ins.length) { ins[ins.length - 1].focus(); } }, 30); return; }
  if (b.id === 'cf-pastemembers') {
    openModal({ title: 'Ajouter plusieurs membres', body: '<div class="status-line" style="margin:0 0 6px">Un nom par ligne. Vous pouvez ajouter la fonction après un point-virgule : <code>Marie Dupont; Cheffe de projet</code></div><textarea id="pm-txt" rows="8" style="width:100%"></textarea>',
      footer: '<button class="btn" data-close>Annuler</button><button class="btn primary" id="pm-ok">Ajouter</button>',
      onMount: (m) => { $('#pm-ok', m).onclick = () => { const lines = $('#pm-txt', m).value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean); closeModal(); addMembers(lines); toast(lines.length + ' membre(s) ajouté(s)', 'ok'); }; } });
    return;
  }
  if (b.dataset.prm !== undefined) { D.settings.calendar.periods.splice(+b.closest('[data-pi]').dataset.pi, 1); save(); return renderConfig(); }
  if (b.dataset.frm !== undefined) { D.settings.calendar.fixed.splice(+b.closest('[data-fi]').dataset.fi, 1); save(); return renderConfig(); }
  if (b.dataset.tplrm !== undefined) { D.settings.templates = D.settings.templates.filter((x) => x.id !== b.closest('[data-tplid]').dataset.tplid); save(); return renderConfig(); }
  if (b.dataset.sfrm !== undefined) { D.settings.savedFilters = D.settings.savedFilters.filter((x) => x.id !== b.closest('[data-sfid]').dataset.sfid); save(); return renderConfig(); }
  switch (b.id) {
    case 'cf-addperiod': D.settings.calendar.periods.push({ id: U.uid(), from: TODAY(), to: TODAY(), type: 'vacances', label: '' }); save(); renderConfig(); break;
    case 'cf-addfixed': D.settings.calendar.fixed.push({ id: U.uid(), type: 'rtt', weekday: 5, mode: 'semaine', every: 2, start: U.iso(U.addDays(U.mondayOf(new Date()), 4)), label: 'RTT' }); save(); renderConfig(); break;
    case 'cf-push': { await save(true); toast('Envoi des échéances vers Outlook…'); const r = await api.pushOutlook(); toast(r.ok ? `${r.changed} échéance(s) mise(s) à jour dans Outlook` : 'Outlook : ' + r.error, r.ok ? 'ok' : 'err'); renderConfig(); break; }
    case 'cf-ics': await save(true); api.exportICS(); break;
    case 'cf-addtheme': D.settings.themes.push({ id: 'th-' + U.uid(), name: 'Nouveau thème', color: PALETTE[D.settings.themes.length % PALETTE.length] }); commit(); setTimeout(() => { const ins = $$('#cf-themes input[type="text"]'); ins[ins.length - 1].select(); }, 20); break;
    case 'cf-test': await api.save({ tasks: D.tasks, links: D.links, docs: D.docs, contacts: D.contacts, settings: D.settings }); api.testReminder(); break;
    case 'cf-check': api.checkReminders(); break;
    case 'cf-import': importExcel(); break;
    case 'cf-template': api.saveTemplate(); break;
    case 'cf-export': api.exportExcel(); break;
    case 'cf-sync': await save(true); await doSync(); renderConfig(); break;
    case 'cf-opendir': api.openDataDir(); break;
    case 'cf-lnk-desk': case 'cf-lnk-menu': { const r = await api.createShortcut(b.id === 'cf-lnk-menu' ? 'menu' : 'desktop'); toast(r.ok ? (b.id === 'cf-lnk-menu' ? 'Mes Tâches ajouté au menu Démarrer' : 'Raccourci « Mes Tâches » créé sur le Bureau') : 'Impossible : ' + r.error, r.ok ? 'ok' : 'err'); break; }
    case 'cf-bexp': await save(true); if (await api.exportBackup()) toast('Sauvegarde exportée', 'ok'); break;
    case 'cf-bimp': {
      if (!(await confirmBox('Restaurer une sauvegarde remplacera toutes les données actuelles (une copie de sécurité est conservée). Continuer ?', 'Choisir le fichier…'))) return;
      const r = await api.importBackup();
      if (r.ok) { D = await api.getData(); renderAll(); toast('Sauvegarde restaurée', 'ok'); } else if (r.error) toast(r.error, 'err');
      break;
    }
  }
});

// ============================================================ Import Excel
const FIELD_SYN = {
  title: ['tache', 'taches', 'titre', 'intitule', 'libelle', 'task', 'nom', 'activite', 'action', 'objet', 'sujet', 'designation'],
  start: ['debut', 'date debut', 'date de debut', 'start', 'start date', 'commencement', 'du', 'demarrage'],
  deadline: ['echeance', 'date echeance', 'date d echeance', 'deadline', 'date limite', 'fin', 'date fin', 'date de fin', 'due', 'due date', 'end', 'au', 'limite', 'pour le'],
  progress: ['avancement', 'progression', '%', 'progress', 'realise', 'etat d avancement', '% avancement', 'pourcentage', 'complete'],
  description: ['description', 'detail', 'details', 'commentaire', 'commentaires', 'notes', 'note', 'remarque', 'remarques', 'observations'],
  theme: ['theme', 'categorie', 'category', 'projet', 'domaine', 'type', 'rubrique', 'service'],
  done: ['statut', 'etat', 'status', 'termine', 'fait', 'done', 'cloture'],
  assignees: ['responsable', 'responsables', 'attribue a', 'attribuee a', 'assigne a', 'assigne', 'pilote', 'personne', 'personnes', 'qui', 'acteur', 'acteurs', 'porteur', 'owner', 'assignee', 'ressource', 'ressources', 'intervenant', 'intervenants', 'equipe'],
  parent: ['tache parente', 'tache principale', 'parent', 'tache mere', 'sous tache de', 'lot', 'phase', 'etape projet']
};
const FIELD_LABELS = { title: 'Tâche *', start: 'Début', deadline: 'Échéance', progress: 'Avancement', description: 'Description', theme: 'Thème', done: 'Statut (terminé ?)', assignees: 'Responsable(s)', parent: 'Tâche parente' };

function detectColumns(headers) {
  const map = {}; const used = new Set();
  const nh = headers.map((h) => U.norm(h));
  for (const f of Object.keys(FIELD_SYN)) {
    const conf = U.norm(D.settings.excel.columns[f] || '');
    let i = conf ? nh.indexOf(conf) : -1;
    if (i < 0) i = nh.findIndex((h, j) => !used.has(j) && FIELD_SYN[f].includes(h));
    if (i < 0) i = nh.findIndex((h, j) => !used.has(j) && h && FIELD_SYN[f].some((s) => s.length > 3 && (h.startsWith(s) || h.includes(' ' + s) || h.endsWith(s))));
    if (i >= 0) { map[f] = headers[i]; used.add(i); } else map[f] = '';
  }
  return map;
}
function parseDateCell(v) {
  if (v === '' || v == null) return { v: '' };
  if (typeof v === 'number') {
    if (v > 20000 && v < 90000) { const d = new Date(Math.round((v - 25569) * 86400000)); const iso = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`; const mins = Math.round((v % 1) * 1440); return { v: mins ? iso + 'T' + String(Math.floor(mins / 60)).padStart(2, '0') + ':' + String(mins % 60).padStart(2, '0') : iso }; }
    return { v: '', bad: true };
  }
  const s = String(v).trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2}))?/.exec(s);
  if (m) return { v: `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` + (m[4] ? `T${m[4].padStart(2, '0')}:${m[5]}` : '') };
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?:\s+(\d{1,2})[:h](\d{2}))?/.exec(s);
  if (m) { let y = +m[3]; if (y < 100) y += 2000; const mo = +m[2], d = +m[1]; if (mo < 1 || mo > 12 || d < 1 || d > 31) return { v: '', bad: true }; return { v: `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}` + (m[4] ? `T${m[4].padStart(2, '0')}:${m[5]}` : '') }; }
  const MOIS = ['janv', 'fevr', 'mars', 'avr', 'mai', 'juin', 'juil', 'aout', 'sept', 'oct', 'nov', 'dec'];
  m = /^(\d{1,2})\s+([a-z]+)\.?\s+(\d{4})/.exec(U.norm(s));
  if (m) { const mi = MOIS.findIndex((x) => m[2].startsWith(x.slice(0, 3))); if (mi >= 0) return { v: `${m[3]}-${String(mi + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}` }; }
  return { v: '', bad: true };
}
function parseProgress(v, fractional) {
  if (v === '' || v == null) return null;
  if (typeof v === 'number') return Math.max(0, Math.min(100, Math.round(fractional ? v * 100 : v)));
  const s = U.norm(v);
  if (['termine', 'terminee', 'fait', 'done', 'ok', 'clos', 'cloture', 'realise', 'fini'].includes(s)) return 100;
  const n = parseFloat(String(v).replace(',', '.').replace('%', ''));
  if (isNaN(n)) return null;
  return Math.max(0, Math.min(100, Math.round(/%/.test(String(v)) ? n : (n <= 1 && /[.,]/.test(String(v)) ? n * 100 : n))));
}
const isDoneVal = (v) => ['oui', 'x', 'termine', 'terminee', 'fait', 'done', 'ok', '1', 'vrai', 'true', 'clos', 'cloture', 'realise', 'fini', 'yes', 'complete'].includes(U.norm(v));

function buildImport(sheet, map) {
  const progVals = map.progress ? sheet.rows.map((r) => r[map.progress]).filter((v) => typeof v === 'number') : [];
  const fractional = progVals.length > 0 && progVals.every((v) => v >= 0 && v <= 1);
  return sheet.rows.map((r) => {
    const title = map.title ? String(r[map.title] ?? '').trim() : '';
    const st = map.start ? parseDateCell(r[map.start]) : { v: '' };
    const dl = map.deadline ? parseDateCell(r[map.deadline]) : { v: '' };
    const pr = map.progress ? parseProgress(r[map.progress], fractional) : null;
    const done = (map.done && isDoneVal(r[map.done])) || pr === 100;
    return {
      title, start: st.v, deadline: dl.v, badStart: st.bad, badDl: dl.bad,
      progress: pr, done,
      description: map.description ? String(r[map.description] ?? '').trim() : '',
      themeName: map.theme ? String(r[map.theme] ?? '').trim() : '',
      people: map.assignees ? String(r[map.assignees] ?? '').split(/\s*(?:[,;/&+]|\s+et\s+)\s*/i).map((x) => x.trim()).filter(Boolean) : [],
      parentTitle: map.parent ? String(r[map.parent] ?? '').trim() : '',
      skip: !title
    };
  });
}

async function importExcel() {
  const wb = await api.pickExcel();
  if (!wb) return;
  if (wb.error) return toast(wb.error, 'err');
  if (!wb.sheets.length) return toast('Le fichier ne contient aucune feuille', 'err');
  let si = Math.max(0, wb.sheets.findIndex((s) => s.name === D.settings.excel.sheet));
  if (!wb.sheets[si].rows.length) si = Math.max(0, wb.sheets.findIndex((s) => s.rows.length));
  let map = detectColumns(wb.sheets[si].headers);
  let mode = D.settings.excel.mode || 'merge';

  const m = openModal({
    title: `Importer « ${wb.file} »`, wide: true,
    body: `<div class="grid3">
        <label class="field"><span>Feuille</span><select id="x-sheet">${wb.sheets.map((s, i) => `<option value="${i}" ${i === si ? 'selected' : ''}>${U.esc(s.name)} (${s.rows.length} lignes)</option>`).join('')}</select></label>
        <label class="field"><span>Mode d'import</span><select id="x-mode">
          <option value="merge">Fusionner (met à jour les tâches de même nom)</option>
          <option value="add">Ajouter toutes les lignes</option>
          <option value="replace">Remplacer les tâches importées précédemment</option></select></label>
        <label class="field"><span>Thème par défaut</span><select id="x-theme">${themeOptions('', true, '', true)}</select></label>
      </div>
      <div><div style="color:var(--muted);font-size:12.5px;margin-bottom:6px">Correspondance des colonnes (détectée automatiquement — modifiable)</div><div class="map-grid" id="x-map"></div></div>
      <div id="x-sum" class="status-line"></div>
      <div class="preview" id="x-prev"></div>`,
    footer: `<label class="chk" style="margin-right:auto"><input type="checkbox" id="x-remember" checked> Mémoriser cette correspondance</label><button class="btn" data-close>Annuler</button><button class="btn primary" id="x-ok">Importer</button>`
  });
  $('#x-mode', m).value = mode;
  const drawMap = () => {
    const hs = wb.sheets[si].headers;
    $('#x-map', m).innerHTML = Object.keys(FIELD_LABELS).map((f) => `<label class="field"><span>${FIELD_LABELS[f]}</span><select data-f="${f}"><option value="">— ignorer —</option>${hs.map((h) => `<option ${map[f] === h ? 'selected' : ''}>${U.esc(h)}</option>`).join('')}</select></label>`).join('');
  };
  const draw = () => {
    const rows = buildImport(wb.sheets[si], map);
    const ok = rows.filter((r) => !r.skip);
    const bad = ok.filter((r) => r.badStart || r.badDl).length;
    $('#x-sum', m).innerHTML = map.title
      ? `<b style="color:var(--text)">${ok.length}</b> tâche(s) à importer · ${rows.length - ok.length} ligne(s) ignorée(s) (sans intitulé)${bad ? ` · <span style="color:var(--late)">${bad} date(s) non reconnue(s)</span>` : ''}`
      : '<span style="color:var(--late)">Choisissez la colonne contenant l\'intitulé des tâches.</span>';
    $('#x-prev', m).innerHTML = `<table><thead><tr><th>Tâche</th><th>Début</th><th>Échéance</th><th>Avanc.</th><th>Thème</th><th>Responsable(s)</th><th>Tâche parente</th><th>Description</th></tr></thead><tbody>${rows.slice(0, 200).map((r) => `<tr class="${r.skip ? 'skip' : ''}"><td>${U.esc(r.title || '(vide)')}</td><td class="${r.badStart ? 'bad' : ''}">${r.start ? U.fmtDate(r.start) : r.badStart ? '?' : '—'}</td><td class="${r.badDl ? 'bad' : ''}">${r.deadline ? U.fmtDate(r.deadline) : r.badDl ? '?' : '—'}</td><td>${r.done ? '✔ ' : ''}${r.progress ?? '—'}${r.progress != null ? '%' : ''}</td><td>${U.esc(r.themeName)}</td><td>${U.esc(r.people.join(', '))}</td><td>${U.esc(r.parentTitle)}</td><td>${U.esc(r.description)}</td></tr>`).join('')}</tbody></table>`;
  };
  drawMap(); draw();
  $('#x-sheet', m).onchange = (e) => { si = +e.target.value; map = detectColumns(wb.sheets[si].headers); drawMap(); draw(); };
  $('#x-map', m).onchange = (e) => { map[e.target.dataset.f] = e.target.value; draw(); };
  $('#x-ok', m).onclick = () => {
    if (!map.title) return toast('Choisissez la colonne « Tâche »', 'err');
    mode = $('#x-mode', m).value;
    const defTheme = $('#x-theme', m).value;
    const rows = buildImport(wb.sheets[si], map).filter((r) => !r.skip);
    if ($('#x-remember', m).checked) {
      for (const f of Object.keys(D.settings.excel.columns)) if (map[f]) D.settings.excel.columns[f] = map[f];
      D.settings.excel.sheet = wb.sheets[si].name; D.settings.excel.mode = mode;
    }
    const themeId = (name) => {
      if (!name) return defTheme;
      let t = D.settings.themes.find((x) => U.norm(x.name) === U.norm(name));
      if (!t) { t = { id: 'th-' + U.uid(), name, color: PALETTE[D.settings.themes.length % PALETTE.length] }; D.settings.themes.push(t); }
      return t.id;
    };
    if (mode === 'replace') D.tasks = D.tasks.filter((t) => t.source !== 'excel' || t.archived);
    let added = 0, updated = 0;
    const now = new Date().toISOString();
    const newPeople = [];
    const memberIds = (names) => names.map((n) => {
      let mb = U.findMember(D.settings.team, n);
      if (!mb) { D.settings.team = D.settings.team || []; mb = { id: 'm-' + U.uid(), name: n, initials: '', color: TEAM_COLORS[D.settings.team.length % TEAM_COLORS.length], role: '', email: '', active: true }; D.settings.team.push(mb); newPeople.push(n); }
      return mb.id;
    });
    const byRow = new Map();
    for (const r of rows) {
      const existing = mode === 'merge' ? D.tasks.find((t) => !t.archived && U.norm(t.title) === U.norm(r.title) && (!r.parentTitle || U.norm((parentOf(t) || {}).title || '') === U.norm(r.parentTitle))) : null;
      if (existing) {
        byRow.set(r, existing);
        if (r.people.length) existing.assignees = memberIds(r.people);
        if (r.start) existing.start = r.start;
        if (r.deadline) existing.deadline = r.deadline;
        if (r.progress != null) existing.progress = r.progress;
        if (r.description) existing.description = r.description;
        if (r.themeName) existing.theme = themeId(r.themeName);
        if (r.done && !existing.done) { existing.done = true; existing.progress = 100; existing.doneAt = now; }
        updated++;
      } else {
        const nt = { id: U.uid(), title: r.title, description: r.description, theme: themeId(r.themeName), start: r.start, deadline: r.deadline, progress: r.done ? 100 : (r.progress ?? 0), done: r.done, doneAt: r.done ? now : undefined, archived: false, createdAt: now, source: 'excel', assignees: memberIds(r.people) };
        D.tasks.push(nt); byRow.set(r, nt);
        added++;
      }
    }
    // rattachement des sous-tâches (colonne « Tâche parente »)
    let linked = 0;
    for (const r of rows) {
      if (!r.parentTitle) continue;
      const t = byRow.get(r); if (!t) continue;
      const imported = [...byRow.values()].find((x) => x !== t && !x.parentId && U.norm(x.title) === U.norm(r.parentTitle));
      let p = imported || D.tasks.find((x) => x !== t && !x.archived && !x.parentId && U.norm(x.title) === U.norm(r.parentTitle));
      if (!p) { p = { id: U.uid(), title: r.parentTitle, description: '', theme: t.theme, start: t.start, deadline: t.deadline, progress: 0, done: false, archived: false, createdAt: now, source: 'excel', assignees: [] }; D.tasks.push(p); byRow.set({ parentTitle: '' }, p); added++; }
      if (p.id !== t.id && !kidsOf(t).length) { t.parentId = p.id; linked++; }
    }
    closeModal(); commit();
    toast(`Import terminé : ${added} ajoutée(s), ${updated} mise(s) à jour${linked ? `, ${linked} sous-tâche(s) rattachée(s)` : ''}${newPeople.length ? ` — ${newPeople.length} personne(s) ajoutée(s) à l'équipe : ${[...new Set(newPeople)].join(', ')}` : ''}`, 'ok');
    setView('tasks');
  };
}

// ============================================================ Démarrage
(async function init() {
  [D, INFO] = await Promise.all([api.getData(), api.info()]);
  D.absences = Array.isArray(D.absences) ? D.absences : [];
  { const before = JSON.stringify(D.tasks); syncParents(); if (JSON.stringify(D.tasks) !== before) save(true, true); }
  // liens et pièces jointes enregistrés vers un raccourci (.lnk / .url) → remplacés par leur cible
  {
    let n = 0;
    const fix = async (o) => { if (!o || !isShortcutPath(o.target)) return; const r = await api.resolveShortcut(o.target); if (!r) return; Object.assign(o, { target: r.target, type: r.type }); if (r.args) o.args = r.args; if (r.cwd) o.cwd = r.cwd; if (!o.name || /\.(lnk|url)$/i.test(o.name)) o.name = r.name; n++; };
    for (const l of D.links) await fix(l);
    for (const t of D.tasks) for (const a of t.attachments || []) await fix(a);
    if (n) { save(true, true); setTimeout(() => toast(`🔗 ${n} lien(s) vers des raccourcis remplacé(s) par leur cible réelle`, 'ok'), 800); }
  }
  lastSnap = snapNow();
  setTimeout(notifyDecisions, 1500);
  $('#foot').innerHTML = `v${INFO.version}${INFO.portable ? ' · portable' : ''}<br>Ctrl+N : nouvelle tâche · Ctrl+Z : annuler<br><a href="#" id="foot-look">🎨 Mon affichage</a>`;
  $('#foot-look').onclick = (e) => { e.preventDefault(); CFG_TAB = 'affichage'; setView('config'); };
  applyViewDefaults();
  renderAll();
  { const sv = startView(); if (sv !== currentView) setView(sv); }
  api.onData(receiveData);
  api.onNavigate((v) => { if (v === 'new-task') { setView('tasks'); editTask(); } else setView(v); });
  api.onFocusTask((id) => {
    setView('tasks'); TF.status = 'all'; renderTasks();
    const row = $(`.task-row[data-id="${CSS.escape(id)}"]`);
    if (row) { row.scrollIntoView({ block: 'center' }); row.classList.add('flash'); }
  });
  // rafraîchit les libellés « J-n » chaque minute
  setInterval(() => { if (!$('#modal-bg').classList.contains('open') && !drag && currentView !== 'config') renderView(); }, 60000);
})();
