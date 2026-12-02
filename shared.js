'use strict';
/*
 * Mes Tâches — espace d'équipe partagé.
 *
 * Les données communes sont rangées dans un dossier commun (partage réseau
 * \\serveur\partage\…, ou dossier SharePoint / OneDrive synchronisé), sans serveur :
 *
 *   equipe.json            réglages communs (équipe, hiérarchie, groupes, thèmes…)
 *   taches/<id>.json       une tâche par fichier
 *   liens/  documents/  contacts/  absences/
 *   corbeille/             éléments supprimés (restaurables par un responsable)
 *   journal/               historique des modifications (un fichier par personne et par mois)
 *   fichiers/              documents copiés pour l'équipe (%MTSHARED%\fichiers\…)
 *
 * Un fichier par élément limite les conflits : deux personnes qui modifient deux tâches
 * différentes n'écrivent jamais le même fichier. Si elles modifient la même tâche, la
 * fusion se fait champ par champ (seuls les champs réellement modifiés sont écrits).
 * Hors connexion, les modifications sont mises en attente et envoyées au retour du réseau.
 */
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

const KINDS = { tasks: 'taches', links: 'liens', docs: 'documents', contacts: 'contacts', absences: 'absences', proposals: 'propositions' };
const KIND_LABEL = { tasks: 'tâche', links: 'lien', docs: 'document', contacts: 'contact', absences: 'absence', proposals: 'proposition' };
const SETTINGS_FILE = 'equipe.json';
/** Réglages communs : 'mgr' = modifiables seulement par un responsable, 'all' = par tous. */
const SHARED_SETTINGS = { team: 'mgr', hierarchy: 'mgr', groups: 'mgr', noteAssoc: 'mgr', subtasks: 'mgr', themes: 'all', approval: 'mgr', absConfig: 'mgr', absTypes: 'mgr' };
/** Champs qu'un membre peut modifier sans approbation, selon les réglages « exempt » des responsables. */
const EXEMPT = { progress: ['progress', 'steps', 'stage', 'progressBefore'], done: ['done', 'doneAt', 'autoDone'], notes: ['notes', 'attachments'] };
const exemptKey = (k, ex) => (ex || []).some((g) => (EXEMPT[g] || []).includes(k));
/** Champs propres à chaque personne (apparence, organisation, « Ma journée », rappels) : jamais partagés. */
const PERSONAL_FIELDS = {
  tasks: ['myDay', 'reminders', 'color', 'barStyle'],
  links: ['hidden', 'showTarget', 'icon'],
  docs: ['fav'],
  contacts: ['fav']
};
const PERSONAL_TASK_FIELDS = PERSONAL_FIELDS.tasks;
/** Délai pendant lequel l'auteur d'un élément peut le supprimer lui-même (erreur, Ctrl+Z). */
const OWN_DELETE_MS = 10 * 60000;
const IO_TIMEOUT = 20000;
const SUBDIRS = [...Object.values(KINDS), 'corbeille', 'journal', 'fichiers', 'sauvegardes'];
const DAY = 86400000;
/** Durées de conservation (nettoyage fait par un responsable). */
const KEEP = { proposals: 90 * DAY, trash: 180 * DAY, snapshots: 8, snapshotEvery: 7 * DAY, goneRemote: 2 * DAY };

const J = JSON.stringify;
const same = (a, b) => J(a) === J(b);
const clone = (o) => (o === undefined ? undefined : JSON.parse(J(o)));
/** Contenu « métier » d'un élément : sans méta-données (_rev, _by…) ni champs personnels, clés triées. */
function clean(o, kind) {
  const r = {};
  for (const k of Object.keys(o || {}).sort()) {
    if (k[0] === '_' || o[k] === undefined) continue;
    if (PERSONAL_FIELDS[kind] && PERSONAL_FIELDS[kind].includes(k)) continue;
    r[k] = o[k];
  }
  return r;
}
const meta = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => k[0] === '_'));
function isShared(kind, it) {
  if (kind === 'tasks') return !it.private;
  if (kind === 'links') return !!it.common;
  return true;
}
const titleOf = (it) => (it && (it.title || it.name || it.label || it.email || it.id)) || '';
function withTimeout(p, what) {
  let t;
  return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(Object.assign(new Error('Dossier commun injoignable (' + what + ')'), { code: 'ETIMEOUT' })), IO_TIMEOUT); })])
    .finally(() => clearTimeout(t));
}
async function writeAtomic(file, obj) {
  const tmp = file + '.' + process.pid + '-' + Math.random().toString(36).slice(2, 7) + '.tmp';
  await withTimeout(fsp.writeFile(tmp, J(obj, null, 1), 'utf8'), 'écriture');
  try { await withTimeout(fsp.rename(tmp, file), 'écriture'); } catch (e) { try { await fsp.unlink(tmp); } catch (_) { /* ignore */ } throw e; }
}
async function readJSON(file) { return JSON.parse(await withTimeout(fsp.readFile(file, 'utf8'), 'lecture')); }
const monthKey = (d) => d.toISOString().slice(0, 7);
const safeUser = (u) => String(u || 'inconnu').replace(/[^a-z0-9._-]+/gi, '_').slice(0, 40);

class SharedSpace {
  /**
   * @param {object} o
   * @param {string} o.localDir  dossier des données personnelles (cache hors ligne)
   * @param {function} [o.onChange]  appelé quand des données distantes ont changé
   * @param {function} [o.onStatus]  appelé quand l'état de connexion change
   * @param {function} [o.onNotice]  messages à afficher (conflits, refus…)
   */
  constructor(o) {
    this.localDir = o.localDir;
    this.onChange = o.onChange || (() => {});
    this.onStatus = o.onStatus || (() => {});
    this.onNotice = o.onNotice || (() => {});
    this.folder = '';
    this.enabled = false;
    this.chain = Promise.resolve();
    this.reset();
  }
  reset() {
    this.settings = {};
    this.settingsMtime = 0;
    this.settingsHist = [];
    this.items = {}; this.files = {};
    for (const k in KINDS) { this.items[k] = new Map(); this.files[k] = new Map(); }
    this.revs = new Map();
    this.gone = new Set();
    this.goneRemote = new Map(); // éléments supprimés (ou rendus privés) par quelqu'un d'autre : ne jamais les recréer depuis une vue périmée
    this.outbox = [];
    this.status = { online: false, lastSync: null, error: null, pending: 0 };
  }
  get cacheFile() { return path.join(this.localDir, 'partage-cache.json'); }
  dir(kind) { return path.join(this.folder, KINDS[kind] || kind); }

  // ------------------------------------------------------------ ouverture / création
  /** Vérifie un dossier avant de l'activer. */
  static async probe(folder) {
    try {
      const st = await withTimeout(fsp.stat(folder), 'accès');
      if (!st.isDirectory()) return { ok: false, error: 'Ce chemin n\'est pas un dossier.' };
      const probeFile = path.join(folder, '.mestaches-test-' + process.pid);
      await withTimeout(fsp.writeFile(probeFile, 'ok'), 'écriture'); await fsp.unlink(probeFile);
      let info = null;
      try {
        const s = await readJSON(path.join(folder, SETTINGS_FILE));
        let tasks = 0; try { tasks = (await fsp.readdir(path.join(folder, KINDS.tasks))).filter((n) => n.endsWith('.json')).length; } catch (_) { /* ignore */ }
        info = { team: ((s.settings || {}).team || []).length, tasks, createdBy: s.createdBy || '', createdAt: s.createdAt || '' };
      } catch (e) { if (e.code !== 'ENOENT') return { ok: false, error: 'Fichier equipe.json illisible : ' + e.message }; }
      return { ok: true, initialized: !!info, info };
    } catch (e) {
      return { ok: false, error: e.code === 'ENOENT' ? 'Dossier introuvable.' : e.code === 'EACCES' || e.code === 'EPERM' ? 'Accès refusé : vous devez pouvoir lire et écrire dans ce dossier.' : e.message };
    }
  }
  /** Crée l'espace d'équipe dans un dossier vide (ou sans equipe.json). */
  static async create(folder, settings, who) {
    for (const d of SUBDIRS) await withTimeout(fsp.mkdir(path.join(folder, d), { recursive: true }), 'création');
    const s = {};
    for (const k in SHARED_SETTINGS) if (settings[k] !== undefined) s[k] = clone(settings[k]);
    // création exclusive : si quelqu'un vient de créer l'espace au même moment, on le rejoint au lieu de l'écraser
    try {
      await withTimeout(fsp.writeFile(path.join(folder, SETTINGS_FILE), J({ format: 'mestaches-equipe', version: 1, createdAt: new Date().toISOString(), createdBy: who || '', settings: s }, null, 1), { encoding: 'utf8', flag: 'wx' }), 'création');
    } catch (e) {
      if (e.code === 'EEXIST') throw Object.assign(new Error('L\'espace d\'équipe existe déjà dans ce dossier'), { code: 'EEXIST' });
      throw e;
    }
    try {
      await fsp.writeFile(path.join(folder, 'LISEZMOI.txt'), 'Dossier commun de l\'application « Mes Tâches » (version partagée).\r\nNe modifiez pas ces fichiers à la main : ils sont gérés par l\'application.\r\nLes éléments supprimés sont dans « corbeille », l\'historique dans « journal ».\r\n', 'utf8');
    } catch (_) { /* ignore */ }
  }
  async open(folder) {
    this.close();
    this.folder = folder;
    this.enabled = true;
    this.loadCache();
    await this.poll();
    return this.status;
  }
  close() {
    this.enabled = false;
    clearTimeout(this.cacheTimer);
    if (this.folder) this.writeCache();
    this.folder = '';
    this.reset();
  }

  // ------------------------------------------------------------ cache local (hors ligne)
  loadCache() {
    try {
      const c = JSON.parse(fs.readFileSync(this.cacheFile, 'utf8'));
      if (c.folder !== this.folder) return;
      this.settings = c.settings || {};
      this.settingsMtime = c.settingsMtime || 0;
      for (const k in KINDS) {
        this.items[k] = new Map(Object.entries((c.items || {})[k] || {}));
        this.files[k] = new Map(Object.entries((c.files || {})[k] || {}));
      }
      this.gone = new Set(c.gone || []);
      this.goneRemote = new Map(Object.entries(c.goneRemote || {}));
      this.outbox = c.outbox || [];
      this.status.lastSync = c.lastSync || null;
      this.status.pending = this.outbox.length;
    } catch (_) { /* pas de cache */ }
  }
  saveCache() { clearTimeout(this.cacheTimer); this.cacheTimer = setTimeout(() => this.writeCache(), 300); }
  writeCache() {
    if (!this.folder) return;
    try {
      const o = { folder: this.folder, settings: this.settings, settingsMtime: this.settingsMtime, items: {}, files: {}, gone: [...this.gone].slice(-2000), goneRemote: Object.fromEntries([...this.goneRemote].filter(([, t]) => Date.now() - t < KEEP.goneRemote)), outbox: this.outbox, lastSync: this.status.lastSync };
      for (const k in KINDS) { o.items[k] = Object.fromEntries(this.items[k]); o.files[k] = Object.fromEntries(this.files[k]); }
      const tmp = this.cacheFile + '.tmp';
      fs.writeFileSync(tmp, J(o), 'utf8'); fs.renameSync(tmp, this.cacheFile);
    } catch (_) { /* ignore */ }
  }

  // ------------------------------------------------------------ état
  setOnline(ok, err) {
    const before = J(this.status);
    this.status.online = ok;
    this.status.error = ok ? null : (err && err.message) || String(err || '');
    if (ok) this.status.lastSync = new Date().toISOString();
    this.status.pending = this.outbox.length;
    this.status.blocked = this.outbox.filter((o) => o.tries).length;
    if (J(this.status) !== before) this.onStatus(this.status);
  }
  serial(fn) { const p = this.chain.then(fn, fn); this.chain = p.catch(() => {}); return p; }
  remember(kind, it) {
    if (!it || !it.id) return;
    const key = kind + ':' + it.id;
    let m = this.revs.get(key);
    if (!m) { m = new Map(); this.revs.set(key, m); }
    m.set(it._rev || 0, clone(it));
    while (m.size > 8) m.delete(m.keys().next().value);
  }
  /** Version à partir de laquelle le poste a modifié l'élément (pour ne réécrire que ses changements). */
  baseFor(kind, it) {
    const m = this.revs.get(kind + ':' + it.id);
    return m && it._rev !== undefined ? m.get(it._rev) : null;
  }
  view() {
    const v = { settings: clone(this.settings) };
    for (const k in KINDS) v[k] = [...this.items[k].values()].map(clone);
    return v;
  }
  counts() { const c = {}; for (const k in KINDS) c[k] = this.items[k].size; return c; }

  // ------------------------------------------------------------ lecture du dossier commun
  async poll() {
    if (!this.enabled) return false;
    return this.serial(async () => {
      let changed = false;
      try {
        await withTimeout(fsp.stat(this.folder), 'accès');
        await this.flushNow();
        const sp = path.join(this.folder, SETTINGS_FILE);
        const st = await withTimeout(fsp.stat(sp), 'lecture');
        if (st.mtimeMs !== this.settingsMtime) {
          const s = (await readJSON(sp)).settings || {};
          if (!same(s, this.settings)) { this.pushSettingsHist(); this.settings = s; changed = true; }
          this.settingsMtime = st.mtimeMs;
        }
        for (const kind in KINDS) if (await this.scanKind(kind)) changed = true;
        this.setOnline(true);
      } catch (e) {
        this.setOnline(false, e);
      }
      if (changed) { this.saveCache(); this.onChange(); }
      return changed;
    });
  }
  pushSettingsHist() { this.settingsHist.push(clone(this.settings)); if (this.settingsHist.length > 6) this.settingsHist.shift(); }
  async scanKind(kind) {
    const dir = this.dir(kind);
    let names;
    try { names = await withTimeout(fsp.readdir(dir), 'lecture'); } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      await fsp.mkdir(dir, { recursive: true }); names = [];
    }
    let changed = false;
    const present = new Set();
    const pending = new Set(this.outbox.filter((o) => o.kind === kind).map((o) => o.id));
    const list = names.filter((n) => n.endsWith('.json'));
    for (let i = 0; i < list.length; i += 16) {
      await Promise.all(list.slice(i, i + 16).map(async (n) => {
        const id = n.slice(0, -5);
        present.add(id);
        if (pending.has(id)) return; // notre version locale attend d'être envoyée
        let st;
        try { st = await withTimeout(fsp.stat(path.join(dir, n)), 'lecture'); } catch (_) { return; }
        const f = this.files[kind].get(id);
        if (f && f.mtime === st.mtimeMs && f.size === st.size) return;
        let it;
        try { it = await readJSON(path.join(dir, n)); } catch (_) { return; } // fichier en cours d'écriture : on réessaiera
        if (!it || it.id !== id) return; // copie de conflit d'un outil de synchronisation, etc.
        this.files[kind].set(id, { mtime: st.mtimeMs, size: st.size });
        const old = this.items[kind].get(id);
        if (!old || !same(old, it)) { this.remember(kind, it); this.items[kind].set(id, it); this.gone.delete(kind + ':' + id); this.goneRemote.delete(kind + ':' + id); changed = true; }
      }));
    }
    for (const id of [...this.items[kind].keys()]) {
      if (present.has(id) || pending.has(id)) continue;
      this.items[kind].delete(id); this.files[kind].delete(id); this.gone.add(kind + ':' + id); this.goneRemote.set(kind + ':' + id, Date.now()); changed = true;
    }
    return changed;
  }

  // ------------------------------------------------------------ enregistrement
  /**
   * Compare les données du poste avec l'espace commun et prépare les écritures.
   * Synchrone : le cache est mis à jour tout de suite, l'écriture sur le dossier suit.
   * @returns {{local: object, rejected: Array, changed: boolean}} local = éléments personnels
   */
  stage(db, ctx) {
    const now = new Date().toISOString();
    this.ctx = ctx;
    const rejected = [];
    const local = {};
    let changed = false;
    const who = { _u: ctx.user, _by: ctx.name, _at: now };
    const member = !ctx.isManager; // membre (non responsable) d'une équipe qui a des responsables
    const appr = member && ctx.approval && ctx.approval.enabled ? ctx.approval : null;
    const proposed = [];
    const fresh = new Set(); // propositions créées pendant cet enregistrement
    const canAssignNote = (t) => t.noteFor && (t.assignees || []).every((id) => (ctx.hierIds || []).includes(id));
    for (const kind in KINDS) {
      const P = Array.isArray(db[kind]) ? db[kind] : [];
      local[kind] = [];
      const seen = new Set();
      for (const it of P) {
        if (!it || !it.id) continue;
        const cur = this.items[kind].get(it.id);
        if (!isShared(kind, it)) {
          if (cur) { // élément commun rendu privé / personnel
            if (ctx.isManager || cur._cu === ctx.user) {
              this.items[kind].delete(it.id);
              this.queue({ op: 'unshare', kind, id: it.id, title: titleOf(it) });
              changed = true;
            } else { rejected.push({ kind, id: it.id, title: titleOf(it), reason: 'unshare' }); seen.add(it.id); continue; }
          }
          local[kind].push(Object.fromEntries(Object.entries(it).filter(([k]) => k[0] !== '_')));
          continue;
        }
        seen.add(it.id);
        const b = clean(it, kind);
        if (!cur) {
          const gk = kind + ':' + it.id;
          // supprimé par un autre poste : la vue de ce poste est simplement en retard (restauration = corbeille)
          if (this.goneRemote.has(gk) && Date.now() - this.goneRemote.get(gk) < KEEP.goneRemote) { rejected.push({ kind, id: it.id, title: titleOf(it), reason: 'gone', soft: true }); continue; }
          if (this.gone.has(gk) && !ctx.isManager) { rejected.push({ kind, id: it.id, title: titleOf(it), reason: 'gone' }); continue; }
          if (kind === 'tasks' && member) {
            // seuls les responsables attribuent (sauf la note associée automatique pour la hiérarchie)
            if ((b.assignees || []).length && !canAssignNote(b)) { b.assignees = []; rejected.push({ kind, id: it.id, title: titleOf(it), reason: 'assign', soft: true }); }
            delete b.pendingApproval;
            if (appr && appr.newTasks !== false) {
              b.pendingApproval = true;
              this.newProposal({ type: 'ajout', target: it.id, title: titleOf(it), changes: {}, before: {} }, ctx, now, fresh);
              proposed.push(titleOf(it));
            }
          }
          if (kind === 'absences' && member && b.ack) delete b.ack;
          const n = { ...b, _rev: 0, _cu: ctx.user, _cby: ctx.name, _cat: it._cat || now, ...who };
          if (it._cu) { n._cu = it._cu; n._cby = it._cby; }
          this.items[kind].set(it.id, n);
          this.queue({ op: 'put', kind, id: it.id, item: n, base: null, keys: Object.keys(b), action: this.gone.has(kind + ':' + it.id) ? 'restauration' : 'ajout', title: titleOf(it) });
          this.gone.delete(kind + ':' + it.id);
          changed = true;
          continue;
        }
        const a = clean(cur, kind);
        if (same(a, b)) continue;
        const base = this.baseFor(kind, it);
        const baseC = base ? clean(base, kind) : a;
        let keys = [...new Set([...Object.keys(baseC), ...Object.keys(b)])].filter((k) => !same(baseC[k], b[k]));
        if (!keys.length) continue; // simple retard sur une modification venue d'un autre poste
        if (kind === 'tasks' && keys.includes('archived') && !ctx.isManager) {
          keys = keys.filter((k) => k !== 'archived' && k !== 'archivedAt');
          rejected.push({ kind, id: it.id, title: titleOf(it), reason: 'archive' });
          if (!keys.length) continue;
        }
        if (kind === 'tasks' && member) {
          if (keys.includes('assignees')) { keys = keys.filter((k) => k !== 'assignees'); rejected.push({ kind, id: it.id, title: titleOf(it), reason: 'assign' }); }
          keys = keys.filter((k) => k !== 'pendingApproval');
          const draft = cur.pendingApproval && cur._cu === ctx.user; // sa propre tâche pas encore approuvée : modifiable librement
          if (appr && !draft) {
            const direct = keys.filter((k) => exemptKey(k, appr.exempt));
            const prop = keys.filter((k) => !direct.includes(k));
            if (prop.length && this.propose(it, cur, baseC, b, prop, ctx, now, fresh)) proposed.push(titleOf(cur));
            keys = direct;
          }
          if (!keys.length) continue;
        }
        if (kind === 'absences' && member && keys.includes('ack') && b.ack !== undefined) { keys = keys.filter((k) => k !== 'ack'); rejected.push({ kind, id: it.id, title: titleOf(it), reason: 'ack' }); if (!keys.length) continue; }
        if (kind === 'proposals' && member && (cur.user !== ctx.user || (keys.includes('status') && !['pending', 'withdrawn'].includes(b.status)))) { rejected.push({ kind, id: it.id, title: titleOf(it), reason: 'approval' }); continue; }
        const merged = { ...cur };
        for (const k of keys) { if (b[k] === undefined) delete merged[k]; else merged[k] = clone(b[k]); }
        Object.assign(merged, who);
        this.items[kind].set(it.id, merged);
        const action = keys.includes('archived') ? (b.archived ? 'archivage' : 'désarchivage') : keys.includes('done') ? (b.done ? 'terminée' : 'rouverte') : 'modification';
        this.queue({ op: 'put', kind, id: it.id, item: merged, base: baseC, keys, action, title: titleOf(it) });
        changed = true;
      }
      for (const [id, cur] of [...this.items[kind]]) {
        if (seen.has(id) || fresh.has(id)) continue;
        if (this.canDelete(kind, cur, ctx)) {
          this.items[kind].delete(id); this.gone.add(kind + ':' + id);
          this.queue({ op: 'del', kind, id, item: cur, title: titleOf(cur) });
          changed = true;
        } else rejected.push({ kind, id, title: titleOf(cur), reason: 'delete' });
      }
    }
    // réglages communs
    if (db.settings) {
      const ch = {};
      for (const k in SHARED_SETTINGS) {
        const v = db.settings[k];
        if (v === undefined || same(v, this.settings[k])) continue;
        if (this.settings[k] === undefined && member) continue; // valeur par défaut du poste : seul un responsable l'initialise
        if (this.settingsHist.some((h) => same(h[k], v))) continue; // ancienne valeur : le poste n'avait pas encore reçu la nouvelle
        if (SHARED_SETTINGS[k] === 'mgr' && !ctx.isManager) { rejected.push({ kind: 'settings', id: k, title: k, reason: 'settings' }); continue; }
        ch[k] = clone(v);
      }
      if (Object.keys(ch).length) {
        this.pushSettingsHist();
        Object.assign(this.settings, ch);
        this.queue({ op: 'settings', changed: ch, title: Object.keys(ch).join(', ') });
        changed = true;
      }
    }
    this.ctx = ctx;
    if (fresh.size || proposed.length) changed = true;
    if (changed) { this.saveCache(); this.kick(); }
    return { local, rejected, changed, proposed };
  }
  // ------------------------------------------------------------ propositions (approbation par un responsable)
  newProposal(o, ctx, now, fresh) {
    const id = 'pr-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const p = { id, status: 'pending', user: ctx.user, by: ctx.name, at: now, ...o, _rev: 0, _cu: ctx.user, _cby: ctx.name, _cat: now, _u: ctx.user, _by: ctx.name, _at: now };
    this.items.proposals.set(id, p);
    fresh.add(id);
    this.queue({ op: 'put', kind: 'proposals', id, item: p, base: null, keys: Object.keys(clean(p)), action: o.type === 'ajout' ? 'proposition d\'ajout' : 'proposition', title: o.title });
    return p;
  }
  /** Enregistre (ou complète) la proposition de modification d'un membre au lieu de modifier la tâche. */
  propose(it, cur, baseC, b, keys, ctx, now, fresh) {
    const changes = {}, before = {};
    for (const k of keys) { changes[k] = b[k] === undefined ? null : clone(b[k]); before[k] = baseC[k] === undefined ? null : clone(baseC[k]); }
    const old = [...this.items.proposals.values()].find((x) => x.status === 'pending' && x.type !== 'ajout' && x.target === it.id && x.user === ctx.user);
    if (!old) { this.newProposal({ type: 'modification', target: it.id, title: titleOf(cur), changes, before }, ctx, now, fresh); return true; }
    const nc = { ...old.changes, ...changes }, nb = { ...before, ...old.before };
    for (const k of Object.keys(nc)) if (same(nc[k], nb[k])) { delete nc[k]; delete nb[k]; }
    if (same(nc, old.changes)) return false;
    const np = { ...old, changes: nc, before: nb, at: now, _u: ctx.user, _by: ctx.name, _at: now };
    if (!Object.keys(nc).length) np.status = 'withdrawn';
    this.items.proposals.set(old.id, np);
    fresh.add(old.id);
    this.queue({ op: 'put', kind: 'proposals', id: old.id, item: np, base: clean(old), keys: ['changes', 'before', 'at', 'status'], action: 'proposition', title: old.title });
    return true;
  }
  canDelete(kind, cur, ctx) {
    if (ctx.isManager) return true;
    if (kind === 'absences' && cur.member && cur.member === ctx.meId) return true;
    return cur._cu === ctx.user && Date.now() - Date.parse(cur._cat || 0) < OWN_DELETE_MS;
  }
  queue(op) { op.at = new Date().toISOString(); op.user = (this.ctx || {}).user; op.name = (this.ctx || {}).name; this.outbox.push(op); this.status.pending = this.outbox.length; }
  kick() { return this.serial(() => this.flushNow().then(() => this.setOnline(true), (e) => this.setOnline(false, e))); }
  /**
   * Envoie les modifications en attente. Une écriture qui échoue (fichier verrouillé par un antivirus,
   * une synchronisation OneDrive…) n'est jamais abandonnée : elle reste en attente et sera retentée ;
   * les autres éléments continuent d'être envoyés (l'ordre est conservé pour un même élément).
   */
  async flushNow() {
    if (!this.outbox.length) { this.status.blocked = 0; return; }
    await withTimeout(fsp.stat(this.folder), 'accès'); // dossier injoignable → on garde tout
    const stuck = new Set();
    let i = 0;
    while (i < this.outbox.length) {
      const op = this.outbox[i];
      const key = op.kind + ':' + (op.id || op.op);
      if (stuck.has(key)) { i++; continue; }
      try { await this.apply(op); } catch (e) {
        if (e.code === 'ETIMEOUT') throw e;
        op.tries = (op.tries || 0) + 1; op.error = e.message; op.lastTry = new Date().toISOString();
        if (op.tries === 3) this.onNotice([{ type: 'erreur', text: `Écriture bloquée dans le dossier commun (${KIND_LABEL[op.kind] || op.op} « ${op.title || op.id} ») : ${e.message}. Nouvel essai automatique.` }]);
        stuck.add(key); i++;
        continue;
      }
      this.outbox.splice(i, 1);
      this.status.pending = this.outbox.length;
      this.saveCache();
    }
    this.status.blocked = this.outbox.filter((o) => o.tries).length;
    this.status.blockedError = (this.outbox.find((o) => o.tries) || {}).error || null;
  }
  /** Abandonne les écritures bloquées et reprend la version du dossier commun pour ces éléments. */
  discardBlocked() {
    return this.serial(async () => {
      const drop = this.outbox.filter((o) => o.tries);
      this.outbox = this.outbox.filter((o) => !o.tries);
      for (const o of drop) if (o.kind && this.files[o.kind]) { this.files[o.kind].delete(o.id); this.items[o.kind].delete(o.id); }
      if (drop.some((o) => o.op === 'settings')) this.settingsMtime = 0;
      this.status.pending = this.outbox.length; this.status.blocked = 0; this.status.blockedError = null;
      this.saveCache();
      return drop.length;
    }).then(async (n) => { await this.poll(); return n; });
  }
  async apply(op) {
    const ctx = { user: op.user, name: op.name };
    if (op.op === 'settings') {
      const sp = path.join(this.folder, SETTINGS_FILE);
      let disk;
      try { disk = await readJSON(sp); } catch (e) { if (e.code !== 'ENOENT') throw e; disk = { format: 'mestaches-equipe', version: 1, createdAt: op.at, createdBy: op.name, settings: {} }; }
      disk.settings = { ...(disk.settings || {}), ...op.changed };
      disk.updatedAt = op.at; disk.updatedBy = op.name;
      await writeAtomic(sp, disk);
      this.settingsMtime = (await fsp.stat(sp)).mtimeMs;
      this.settings = disk.settings;
      await this.journal({ kind: 'settings', id: '', title: op.title, action: 'réglages', fields: Object.keys(op.changed) }, ctx);
      return;
    }
    const dir = this.dir(op.kind);
    await fsp.mkdir(dir, { recursive: true });
    const file = path.join(dir, op.id + '.json');
    let disk = null;
    try { disk = await readJSON(file); } catch (e) { if (e.code !== 'ENOENT' && !(e instanceof SyntaxError)) throw e; }
    if (op.op === 'del') {
      const trash = path.join(this.folder, 'corbeille', op.kind + '__' + op.id + '.json');
      await fsp.mkdir(path.dirname(trash), { recursive: true });
      await writeAtomic(trash, { kind: op.kind, deletedAt: op.at, deletedBy: op.name, deletedByUser: op.user, item: disk || op.item });
      try { await fsp.unlink(file); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      this.files[op.kind].delete(op.id);
      await this.journal({ kind: op.kind, id: op.id, title: op.title, action: 'suppression' }, ctx);
      return;
    }
    if (op.op === 'unshare') {
      try { await fsp.unlink(file); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      this.files[op.kind].delete(op.id);
      await this.journal({ kind: op.kind, id: op.id, title: op.title, action: 'retiré du partage' }, ctx);
      return;
    }
    // op 'put'
    let out = clone(op.item);
    const notices = [];
    if (disk && op.base) {
      // fusion champ par champ : nos champs modifiés sont appliqués sur la version la plus récente
      const mine = clean(op.item, op.kind), dc = clean(disk, op.kind);
      out = { ...disk };
      for (const k of op.keys) { if (mine[k] === undefined) delete out[k]; else out[k] = clone(mine[k]); }
      Object.assign(out, { _u: op.item._u, _by: op.item._by, _at: op.item._at });
      const clash = op.keys.filter((k) => !same(dc[k], op.base[k]) && !same(dc[k], mine[k]));
      if (clash.length) notices.push({ type: 'conflit', text: `« ${op.title} » a aussi été modifié par ${disk._by || 'un collègue'} (${clash.join(', ')}) : votre version a été retenue pour ces champs.` });
      out._rev = (disk._rev || 0) + 1;
    } else if (!disk && op.base) {
      // supprimé entre-temps par quelqu'un d'autre ?
      try {
        const tr = await readJSON(path.join(this.folder, 'corbeille', op.kind + '__' + op.id + '.json'));
        this.items[op.kind].delete(op.id); this.gone.add(op.kind + ':' + op.id);
        this.onNotice([{ type: 'conflit', text: `« ${op.title} » a été supprimé par ${tr.deletedBy || 'un responsable'} : votre modification n'a pas été enregistrée.` }]);
        this.onChange();
        return;
      } catch (_) { out._rev = (op.item._rev || 0) + 1; }
    } else {
      out._rev = disk ? (disk._rev || 0) + 1 : 1;
      if (op.action === 'restauration') { try { await fsp.unlink(path.join(this.folder, 'corbeille', op.kind + '__' + op.id + '.json')); } catch (_) { /* ignore */ } }
    }
    await writeAtomic(file, out);
    const st = await fsp.stat(file);
    this.files[op.kind].set(op.id, { mtime: st.mtimeMs, size: st.size });
    const before = this.items[op.kind].get(op.id);
    this.items[op.kind].set(op.id, out);
    this.remember(op.kind, out);
    // le poste doit connaître le nouveau numéro de version (et la fusion éventuelle)
    if (!before || !same(clean(before, op.kind), clean(out, op.kind)) || before._rev !== out._rev) this.onChange(true);
    await this.journal({ kind: op.kind, id: op.id, title: op.title, action: op.action, fields: op.base ? op.keys : undefined }, ctx);
    if (notices.length) this.onNotice(notices);
  }
  async journal(e, ctx) {
    try {
      const d = new Date();
      const f = path.join(this.folder, 'journal', monthKey(d) + '_' + safeUser(ctx.user) + '.jsonl');
      await fsp.mkdir(path.dirname(f), { recursive: true });
      await withTimeout(fsp.appendFile(f, J({ at: d.toISOString(), user: ctx.user, name: ctx.name, ...e }) + '\n', 'utf8'), 'journal');
    } catch (_) { /* l'historique ne doit jamais bloquer l'enregistrement */ }
  }

  // ------------------------------------------------------------ historique et corbeille
  async history(filter) {
    filter = filter || {};
    const dir = path.join(this.folder, 'journal');
    let names = [];
    try { names = await withTimeout(fsp.readdir(dir), 'lecture'); } catch (_) { return []; }
    const months = new Set([...names.map((n) => n.slice(0, 7))].sort().reverse().slice(0, filter.months || 3));
    const out = [];
    for (const n of names.filter((x) => months.has(x.slice(0, 7)) && x.endsWith('.jsonl'))) {
      try {
        for (const line of (await withTimeout(fsp.readFile(path.join(dir, n), 'utf8'), 'lecture')).split('\n')) {
          if (!line.trim()) continue;
          try { const e = JSON.parse(line); if (!filter.id || e.id === filter.id) out.push(e); } catch (_) { /* ligne incomplète */ }
        }
      } catch (_) { /* ignore */ }
    }
    return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, filter.limit || 400);
  }
  async trash() {
    const dir = path.join(this.folder, 'corbeille');
    let names = [];
    try { names = await withTimeout(fsp.readdir(dir), 'lecture'); } catch (_) { return []; }
    const out = [];
    for (const n of names.filter((x) => x.endsWith('.json'))) {
      try { const t = await readJSON(path.join(dir, n)); out.push({ file: n, kind: t.kind, deletedAt: t.deletedAt, deletedBy: t.deletedBy, title: titleOf(t.item), id: t.item && t.item.id }); } catch (_) { /* ignore */ }
    }
    return out.sort((a, b) => (b.deletedAt || '').localeCompare(a.deletedAt || ''));
  }
  async restore(file, ctx) {
    return this.serial(async () => {
      const p = path.join(this.folder, 'corbeille', path.basename(file));
      const t = await readJSON(p);
      const it = { ...t.item, _u: ctx.user, _by: ctx.name, _at: new Date().toISOString(), _rev: (t.item._rev || 0) + 1 };
      const dest = path.join(this.dir(t.kind), it.id + '.json');
      await writeAtomic(dest, it);
      await fsp.unlink(p);
      const st = await fsp.stat(dest);
      this.files[t.kind].set(it.id, { mtime: st.mtimeMs, size: st.size });
      this.items[t.kind].set(it.id, it); this.remember(t.kind, it); this.gone.delete(t.kind + ':' + it.id); this.goneRemote.delete(t.kind + ':' + it.id);
      await this.journal({ kind: t.kind, id: it.id, title: titleOf(it), action: 'restauration' }, ctx);
      this.saveCache(); this.onChange();
      return { ok: true, kind: t.kind, id: it.id };
    });
  }
  async purge(file, ctx) {
    return this.serial(async () => {
      const p = path.join(this.folder, 'corbeille', path.basename(file));
      let t = null; try { t = await readJSON(p); } catch (_) { /* ignore */ }
      await fsp.unlink(p);
      if (t) await this.journal({ kind: t.kind, id: t.item && t.item.id, title: titleOf(t.item), action: 'suppression définitive' }, ctx);
      return { ok: true };
    });
  }
}

Object.assign(SharedSpace.prototype, {
  /**
   * Entretien du dossier commun (fait par un responsable, au plus une fois par jour) :
   * sauvegarde hebdomadaire complète, propositions traitées depuis plus de 90 jours,
   * corbeille de plus de 180 jours.
   */
  async housekeeping(ctx) {
    if (!this.enabled || !this.status.online) return null;
    return this.serial(async () => {
      const out = { snapshot: null, proposals: 0, trash: 0 };
      const now = Date.now();
      // 1. propositions traitées anciennes
      for (const [id, p] of [...this.items.proposals]) {
        if (p.status === 'pending' || this.outbox.some((o) => o.id === id)) continue;
        const at = Date.parse(p.decidedAt || p.at || 0);
        if (at && now - at > KEEP.proposals) {
          try { await fsp.unlink(path.join(this.dir('proposals'), id + '.json')); } catch (e) { if (e.code !== 'ENOENT') continue; }
          this.items.proposals.delete(id); this.files.proposals.delete(id); out.proposals++;
        }
      }
      // 2. corbeille ancienne
      const tdir = path.join(this.folder, 'corbeille');
      for (const n of (await fsp.readdir(tdir).catch(() => [])).filter((x) => x.endsWith('.json'))) {
        try { const t = await readJSON(path.join(tdir, n)); if (now - Date.parse(t.deletedAt || 0) > KEEP.trash) { await fsp.unlink(path.join(tdir, n)); out.trash++; } } catch (_) { /* ignore */ }
      }
      // 3. sauvegarde complète de l'équipe
      const sdir = path.join(this.folder, 'sauvegardes');
      await fsp.mkdir(sdir, { recursive: true });
      const snaps = (await fsp.readdir(sdir)).filter((n) => /^equipe-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort();
      const last = snaps.length ? Date.parse(snaps[snaps.length - 1].slice(7, 17)) : 0;
      if (!last || now - last >= KEEP.snapshotEvery) {
        const name = 'equipe-' + new Date().toISOString().slice(0, 10) + '.json';
        const data = { format: 'mestaches-sauvegarde', version: 1, at: new Date().toISOString(), by: ctx.name, settings: this.settings, items: {} };
        for (const k in KINDS) data.items[k] = [...this.items[k].values()];
        await writeAtomic(path.join(sdir, name), data);
        snaps.push(name);
        out.snapshot = name;
        while (snaps.length > KEEP.snapshots) { try { await fsp.unlink(path.join(sdir, snaps.shift())); } catch (_) { /* ignore */ } }
      }
      if (out.snapshot || out.proposals || out.trash) await this.journal({ kind: 'settings', id: '', title: 'entretien du dossier commun', action: 'nettoyage', fields: [out.snapshot ? 'sauvegarde ' + out.snapshot : '', out.proposals ? out.proposals + ' proposition(s)' : '', out.trash ? out.trash + ' élément(s) de corbeille' : ''].filter(Boolean) }, ctx);
      this.saveCache();
      return out;
    });
  },
  async snapshots() {
    const sdir = path.join(this.folder, 'sauvegardes');
    const names = (await fsp.readdir(sdir).catch(() => [])).filter((n) => /^equipe-.*\.json$/.test(n)).sort().reverse();
    const out = [];
    for (const n of names) { try { const st = await fsp.stat(path.join(sdir, n)); out.push({ file: n, date: n.slice(7, 17), size: st.size }); } catch (_) { /* ignore */ } }
    return out;
  },
  /** Réintègre les éléments d'une sauvegarde qui ont disparu du dossier commun (sans toucher aux autres). */
  async restoreMissing(file, ctx) {
    const snap = await readJSON(path.join(this.folder, 'sauvegardes', path.basename(file)));
    const now = new Date().toISOString();
    let n = 0;
    this.ctx = ctx;
    for (const k in KINDS) {
      for (const it of (snap.items || {})[k] || []) {
        if (!it || !it.id || this.items[k].has(it.id)) continue;
        const item = { ...it, _u: ctx.user, _by: ctx.name, _at: now };
        this.items[k].set(it.id, item); this.gone.delete(k + ':' + it.id); this.goneRemote.delete(k + ':' + it.id);
        this.queue({ op: 'put', kind: k, id: it.id, item, base: null, keys: Object.keys(clean(item, k)), action: 'restauration', title: titleOf(it) });
        n++;
      }
    }
    if (!Object.keys(this.settings || {}).length && snap.settings) { this.settings = clone(snap.settings); this.queue({ op: 'settings', changed: clone(snap.settings), title: 'réglages (sauvegarde)' }); n++; }
    this.saveCache(); await this.kick(); this.onChange();
    return n;
  }
});

module.exports = { SharedSpace, KINDS, SHARED_SETTINGS, PERSONAL_FIELDS, PERSONAL_TASK_FIELDS, isShared, clean };
