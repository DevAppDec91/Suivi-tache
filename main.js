'use strict';
/*
 * Mes Tâches — application de bureau Windows (portable)
 * Processus principal : fenêtre, icône de la zone de notification, stockage,
 * rappels, import Excel, synchronisation Outlook, liens.
 */
const { app, BrowserWindow, Tray, Menu, ipcMain, dialog, shell, Notification, nativeImage, screen, net, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');
const os = require('os');
const { SharedSpace, SHARED_SETTINGS, PERSONAL_FIELDS, isShared } = require('./shared.js');
const XLSX = require('xlsx');
const U = require('./renderer/common.js');

const APP_NAME = 'Mes Tâches';
const APP_ID = 'fr.mestaches.app';

// ---------------------------------------------------------------- Portabilité
// En mode portable, les données sont stockées à côté du .exe (dossier "MesTaches-data").
const PORTABLE_DIR = process.env.PORTABLE_EXECUTABLE_DIR;
const PORTABLE_FILE = process.env.PORTABLE_EXECUTABLE_FILE;
// Données à côté du programme (même si l'exécutable Electron officiel n'est pas renommé)
const IN_ASAR = /\.asar([\\/]|$)/.test(__dirname);
const APP_DIR = PORTABLE_DIR || ((app.isPackaged || IN_ASAR) ? path.dirname(process.execPath) : __dirname);
// Les variables MT_* (tests automatiques) ne sont prises en compte qu'en développement, jamais dans l'exe distribué.
const DEV = !(app.isPackaged || IN_ASAR);
const TEST_ENV = (k) => (DEV ? process.env[k] : undefined);
const BASE_DIR = TEST_ENV('MT_DATA_DIR') || path.join(APP_DIR, 'MesTaches-data');
try { fs.mkdirSync(BASE_DIR, { recursive: true }); } catch (e) { /* ignore */ }
// %MTDATA% = dossier de données (documents copiés dans MesTaches-data\Documents, chemins portables)
process.env.MTDATA = BASE_DIR;
app.setPath('userData', path.join(BASE_DIR, 'cache'));
const DATA_FILE = path.join(BASE_DIR, 'data.json');
const BACKUP_DIR = path.join(BASE_DIR, 'sauvegardes');

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
app.setAppUserModelId(APP_ID);

// ---------------------------------------------------------------- Données
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const WIN_USER = (() => { if (TEST_ENV('MT_USER')) return TEST_ENV('MT_USER'); try { return os.userInfo().username || process.env.USERNAME || 'utilisateur'; } catch (_) { return process.env.USERNAME || 'utilisateur'; } })();
const COMPUTER = (() => { try { return os.hostname(); } catch (_) { return ''; } })();

function defaultData() {
  const t = new Date();
  const iso = (d) => localISODate(d);
  const add = (n) => { const d = new Date(t); d.setDate(d.getDate() + n); return iso(d); };
  return {
    version: 1,
    tasks: [
      { id: uid(), title: 'Bienvenue ! Cochez-moi quand c\'est fait', description: 'Exemple de tâche. Vous pouvez la modifier ou la supprimer.', theme: 'th-work', start: add(-2), deadline: add(3), progress: 30, done: false, archived: false, createdAt: new Date().toISOString(), source: 'manuel' },
      { id: uid(), title: 'Importer mon planning Excel', description: 'Configuration → Import Excel', theme: 'th-admin', start: add(0), deadline: add(7), progress: 0, done: false, archived: false, createdAt: new Date().toISOString(), source: 'manuel' }
    ],
    links: [
      { id: uid(), name: 'Documents', type: 'dossier', target: '%USERPROFILE%\\Documents', theme: 'th-work' },
      { id: uid(), name: 'Calculatrice', type: 'appli', target: 'calc.exe', theme: 'th-tools' },
      { id: uid(), name: 'Outlook Web', type: 'web', target: 'https://outlook.office.com/calendar', theme: 'th-tools' }
    ],
    docs: [],
    contacts: [],
    absences: [],
    proposals: [],
    personal: { tasks: {} },
    meetings: [],
    reminderLog: {},
    settings: {
      themes: [
        { id: 'th-work', name: 'Travail', color: '#3b82f6' },
        { id: 'th-admin', name: 'Administratif', color: '#f59e0b' },
        { id: 'th-tools', name: 'Outils', color: '#10b981' },
        { id: 'th-perso', name: 'Personnel', color: '#a855f7' }
      ],
      reminders: { daysBefore: [7, 3, 1, 0], hour: '09:00', overdueDaily: true, meetingMinutesBefore: 15, meetingReminders: true, mode: 'popup', sound: true },
      outlook: { enabled: false, method: 'com', icsUrl: '', daysPast: 7, daysAhead: 60, autoSyncMinutes: 30, lastSync: null, lastError: null,
        flagged: { enabled: false, theme: '', markDone: true, closeWhenUnflagged: true, lastCount: 0 },
        push: { enabled: false, onlyActive: true, lastPush: null, lastError: null } },
      calendar: { weekend: [0, 6], holidays: true, alsace: false, periods: [], fixed: [] },
      quickAdd: { enabled: true, shortcut: 'Control+Alt+T' },
      templates: [],
      savedFilters: [],
      team: [],
      groups: [],
      shared: { enabled: false, folder: '', privateDefault: false },
      approval: { enabled: true, newTasks: true, exempt: [] },
      absConfig: { start: '08:30', end: '17:00', slots: 5 },
      absTypes: [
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
      ],
      hierarchy: [
        { id: 'h-1', level: 'N+1', name: '', role: '', email: '', color: '#0ea5e9', inNote: true },
        { id: 'h-2', level: 'N+2', name: '', role: '', email: '', color: '#8b5cf6', inNote: true },
        { id: 'h-3', level: 'N+3', name: '', role: '', email: '', color: '#d946ef', inNote: true },
        { id: 'h-4', level: 'N+4', name: '', role: '', email: '', color: '#f43f5e', inNote: true }
      ],
      noteAssoc: { title: 'Note associée : {tâche}', daysBefore: 2, priority: 2 },
      me: '',
      subtasks: { autoProgress: true, autoComplete: true },
      excel: {
        sheet: '',
        mode: 'merge',
        columns: { title: 'Tâche', start: 'Début', deadline: 'Échéance', progress: 'Avancement', description: 'Description', theme: 'Thème' }
      },
      docs: { copyToData: false, method: 'outlook', display: true, attach: true, insertLink: true, insertPath: false,
        subject: 'Document : {nom}', body: 'Bonjour,\n\n{intro}\n\n{liens}{chemins}Cordialement,', lastTo: [] },
      gantt: { height: 'normale', radius: 6, style: 'plein', label: 'titre-pct', labelPos: 'dedans', colorBy: 'theme', showProgress: true, shadow: false },
      general: { startWithWindows: false, startHidden: false, closeToTray: true, ganttWeeks: 4, widget: false, widgetOnTop: true, soonDays: 3, autoArchiveDays: 0, appearance: 'sombre' }
    }
  };
}

function deepMerge(base, extra) {
  if (Array.isArray(base) || typeof base !== 'object' || base === null) return extra === undefined ? base : extra;
  const out = { ...base };
  for (const k of Object.keys(extra || {})) {
    out[k] = (k in base && typeof base[k] === 'object' && base[k] !== null && !Array.isArray(base[k]))
      ? deepMerge(base[k], extra[k]) : extra[k];
  }
  return out;
}

let db;
let startupNotice = null; // message à afficher au démarrage (données restaurées…)
function normalizeData(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tasks)) throw new Error('contenu inattendu');
  const def = defaultData();
  const d = { ...def, ...raw, settings: deepMerge(def.settings, raw.settings || {}) };
  d.reminderLog = d.reminderLog || {};
  d.meetings = Array.isArray(d.meetings) ? d.meetings : [];
  d.links = Array.isArray(d.links) ? d.links : [];
  d.docs = Array.isArray(d.docs) ? d.docs : [];
  d.contacts = Array.isArray(d.contacts) ? d.contacts : [];
  d.absences = Array.isArray(d.absences) ? d.absences : [];
  d.proposals = Array.isArray(d.proposals) ? d.proposals : [];
  d.personal = d.personal && typeof d.personal === 'object' ? d.personal : { tasks: {} };
  d.personal.tasks = d.personal.tasks || {};
  return d;
}
function loadData() {
  if (!fs.existsSync(DATA_FILE)) { db = defaultData(); saveData(); return; }
  try { db = normalizeData(JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'))); return; } catch (e) {
    const keep = DATA_FILE + '.corrompu-' + Date.now();
    try { fs.copyFileSync(DATA_FILE, keep); } catch (_) { /* ignore */ }
    // fichier illisible : on repart de la sauvegarde quotidienne valide la plus récente
    let files = [];
    try { files = fs.readdirSync(BACKUP_DIR).filter((n) => /^data-.*\.json$/.test(n)).sort().reverse(); } catch (_) { /* pas de sauvegarde */ }
    for (const f of files) {
      try {
        db = normalizeData(JSON.parse(fs.readFileSync(path.join(BACKUP_DIR, f), 'utf8')));
        startupNotice = { type: 'erreur', text: `Le fichier de données était illisible : la sauvegarde du ${f.slice(5, 15).split('-').reverse().join('/')} a été restaurée. Le fichier abîmé est conservé (${path.basename(keep)}).` };
        writeNow();
        return;
      } catch (_) { /* sauvegarde suivante */ }
    }
    startupNotice = { type: 'erreur', text: `Le fichier de données était illisible et aucune sauvegarde n'a pu être relue : l'application repart de zéro. Le fichier abîmé est conservé (${path.basename(keep)}).` };
  }
  db = defaultData();
  saveData();
}

let saveTimer = null;
function saveData() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(writeNow, 200);
}
function writeNow() {
  clearTimeout(saveTimer); saveTimer = null;
  try {
    const out = SH_ON() ? stageShared() : db;
    const tmp = DATA_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(out, null, 2), 'utf8');
    fs.renameSync(tmp, DATA_FILE);
    if (saveFailed) { saveFailed = false; sendNotice([{ type: 'info', text: 'Enregistrement rétabli.' }]); }
  } catch (e) {
    console.error('Sauvegarde impossible', e);
    if (!saveFailed) sendNotice([{ type: 'erreur', text: 'Impossible d\'enregistrer vos données (' + e.message + '). Nouvel essai à la prochaine modification : ne fermez pas l\'application avant le retour à la normale.' }]);
    saveFailed = true;
    clearTimeout(saveRetry); saveRetry = setTimeout(() => { if (saveFailed) writeNow(); }, 30000);
  }
}
let saveFailed = false, saveRetry = null;
function dailyBackup() {
  try {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const f = path.join(BACKUP_DIR, 'data-' + localISODate(new Date()) + '.json');
    if (!fs.existsSync(f) && fs.existsSync(DATA_FILE)) fs.copyFileSync(DATA_FILE, f);
    const files = fs.readdirSync(BACKUP_DIR).filter((n) => n.startsWith('data-')).sort();
    while (files.length > 14) fs.unlinkSync(path.join(BACKUP_DIR, files.shift()));
  } catch (e) { /* ignore */ }
}

function publicData() {
  const { reminderLog, outlookMap, outlookHash, mailMap, personal, ...rest } = db;
  rest.shared = sharedInfo();
  return rest;
}

// ---------------------------------------------------------------- Version partagée (dossier commun)
let space = null;
let pollTimer = null, watcher = null, watchT = null;
const SH_ON = () => !!(space && space.enabled);
/** Qui est l'utilisateur ? (membre choisi, sinon reconnu par son matricule = identifiant de session Windows) */
const sameUser = (m) => !!(m && m.winUser && String(m.winUser).trim().toLowerCase() === WIN_USER.toLowerCase());
/**
 * Qui est l'utilisateur ? Version partagée : on ne peut pas se déclarer à la place d'une personne
 * dont l'identifiant Windows est renseigné et différent ; les droits de responsable ne sont accordés
 * qu'à la session Windows d'un responsable (identifiant renseigné dans l'équipe).
 */
function identity() {
  const s = db.settings;
  const ppl = U.people(s);
  let me = ppl.find((m) => m.id === s.me);
  if (SH_ON() && me && me.winUser && !sameUser(me)) me = null;
  if (!me) me = ppl.find(sameUser) || null;
  const managers = ppl.filter((m) => m.manager);
  const bound = managers.filter((m) => m.winUser);
  const isManager = !SH_ON() || !bound.length || managers.some(sameUser);
  return { user: WIN_USER, meId: me ? me.id : '', name: me ? me.name : WIN_USER, isManager, managers: managers.length, managersBound: bound.length,
    approval: s.approval || { enabled: true, newTasks: true, exempt: [] }, hierIds: U.hierIds(s) };
}
function sharedInfo() {
  const id = identity();
  const st = space ? space.status : {};
  return { enabled: SH_ON(), folder: SH_ON() ? space.folder : (db.settings.shared || {}).folder || '', online: !!st.online, pending: st.pending || 0, blocked: st.blocked || 0, blockedError: st.blockedError || null, lastSync: st.lastSync || null, error: st.error || null,
    user: WIN_USER, computer: COMPUTER, meId: id.meId, name: id.name, isManager: id.isManager, managers: id.managers, managersBound: id.managersBound, counts: SH_ON() ? space.counts() : null };
}
/** Sépare personnel / commun avant l'écriture ; renvoie le contenu du fichier personnel. */
function stageShared() {
  // réglages personnels des éléments communs (apparence, « Ma journée », favoris…)
  for (const kind of Object.keys(PERSONAL_FIELDS)) {
    const pt = db.personal[kind] = db.personal[kind] || {};
    const ids = new Set();
    for (const t of db[kind] || []) {
      if (!isShared(kind, t)) continue;
      ids.add(t.id);
      const p = {};
      for (const k of PERSONAL_FIELDS[kind]) if (t[k] !== undefined && t[k] !== null && !(Array.isArray(t[k]) && !t[k].length) && !(t[k] === false && k !== 'showTarget')) p[k] = t[k];
      if (Object.keys(p).length) pt[t.id] = p; else delete pt[t.id];
    }
    for (const k of Object.keys(pt)) if (!ids.has(k)) delete pt[k];
  }
  // ordre personnel des liens communs
  db.personal.linkOrder = db.links.filter((l) => l.common).map((l) => l.id);
  const r = space.stage(db, identity());
  if (r.rejected.length) {
    const why = { delete: 'Seuls les responsables peuvent supprimer', gone_soft: 'Supprimé ou rendu privé entre-temps par un collègue', archive: 'Seuls les responsables peuvent archiver', unshare: 'Seuls l\'auteur ou un responsable peuvent rendre privé', settings: 'Seuls les responsables peuvent modifier ces réglages de l\'équipe', gone: 'Élément supprimé entre-temps par un responsable', assign: 'Seuls les responsables peuvent attribuer les tâches', ack: 'Seul un responsable peut cocher « pris en compte »', approval: 'Seuls les responsables approuvent les propositions' };
    const msgs = [...new Set(r.rejected.map((x) => (why[x.reason + (x.soft && x.reason === 'gone' ? '_soft' : '')] || why[x.reason]) + (x.kind === 'settings' ? '' : ` : « ${x.title} »`)))];
    sendNotice(msgs.slice(0, 3).map((text) => ({ type: 'refus', text })));
  }
  if (r.proposed && r.proposed.length) {
    const t = [...new Set(r.proposed)];
    sendNotice([{ type: 'info', text: `📨 Envoyé aux responsables pour approbation : ${t.slice(0, 3).map((x) => '« ' + x + ' »').join(', ')}${t.length > 3 ? '…' : ''}` }]);
  }
  if (r.rejected.length || (r.proposed && r.proposed.length)) setImmediate(() => { rebuildShared(); broadcast(); });
  const shKeys = Object.keys(SHARED_SETTINGS);
  return { ...db, tasks: r.local.tasks, links: r.local.links, docs: [], contacts: [], absences: [], proposals: [],
    // copie des réglages communs : utile hors connexion ou si le partage est désactivé
    settings: { ...db.settings, ...Object.fromEntries(shKeys.map((k) => [k, db.settings[k]])) } };
}
/** Recompose la vue : éléments personnels + éléments communs (avec les réglages personnels par tâche). */
/** Les couleurs venant du dossier commun sont injectées dans des styles : seules les couleurs #hex sont acceptées. */
const HEX_COLOR = /^#[0-9a-f]{3,8}$/i;
function cleanColors(v, depth = 0) {
  if (depth > 6 || !v || typeof v !== 'object') return v;
  if (Array.isArray(v)) { v.forEach((x) => cleanColors(x, depth + 1)); return v; }
  for (const k of Object.keys(v)) {
    if (/colou?r$/i.test(k) && typeof v[k] !== 'object') { if (!HEX_COLOR.test(String(v[k]))) delete v[k]; }
    else cleanColors(v[k], depth + 1);
  }
  return v;
}
function rebuildShared() {
  if (!SH_ON()) return;
  const v = space.view();
  const P = db.personal || {};
  const ov = (kind) => (o) => ({ ...o, ...((P[kind] || {})[o.id] || {}) });
  const tIds = new Set(v.tasks.map((t) => t.id)), lIds = new Set(v.links.map((l) => l.id));
  const ord = new Map((P.linkOrder || []).map((id, i) => [id, i]));
  const links = v.links.map(ov('links')).sort((a, b) => (ord.has(a.id) ? ord.get(a.id) : 1e6) - (ord.has(b.id) ? ord.get(b.id) : 1e6));
  db.tasks = [...db.tasks.filter((t) => t.private && !tIds.has(t.id)), ...v.tasks.map(ov('tasks'))];
  db.links = [...db.links.filter((l) => !l.common && !lIds.has(l.id)), ...links];
  db.docs = v.docs.map(ov('docs')); db.contacts = v.contacts.map(ov('contacts')); db.absences = v.absences; db.proposals = v.proposals || [];
  for (const k of Object.keys(SHARED_SETTINGS)) if (v.settings[k] !== undefined) db.settings[k] = cleanColors(JSON.parse(JSON.stringify(v.settings[k])));
  for (const list of [db.tasks, db.links, db.docs, db.contacts, db.absences]) cleanColors(list);
  // « moi » ne peut pas désigner quelqu'un d'autre que la session Windows
  const id = identity();
  if (id.meId !== db.settings.me && (id.meId || db.settings.me)) db.settings.me = id.meId;
}
function sendNotice(list) { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('shared-notice', list); }
function onRemoteChange() {
  if (saveTimer) writeNow(); // d'abord nos modifications en attente
  rebuildShared();
  broadcast();
}
function ensureSpace() {
  if (!space) {
    space = new SharedSpace({
      localDir: BASE_DIR,
      onChange: () => onRemoteChange(),
      onStatus: () => { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('shared-status', sharedInfo()); updateTray(); },
      onNotice: (n) => sendNotice(n)
    });
  }
  return space;
}
/** Ouvre l'espace d'équipe configuré (au démarrage ou après activation). */
function openShared(skipRebuild) {
  const cfg = db.settings.shared || {};
  if (!cfg.enabled || !cfg.folder) return false;
  ensureSpace();
  space.close();
  space.folder = cfg.folder; space.enabled = true;
  process.env.MTSHARED = cfg.folder;
  space.loadCache();
  if (!skipRebuild) rebuildShared();
  startSharedWatch();
  return true;
}
function startSharedWatch() {
  clearInterval(pollTimer);
  pollTimer = setInterval(() => { if (SH_ON()) space.poll().then(watchIfOnline); }, 15000);
  try { if (watcher) watcher.close(); } catch (_) { /* ignore */ }
  watcher = null;
  space.poll().then(watchIfOnline);
}
/** Surveillance du dossier (changements quasi immédiats) ; posée seulement une fois le dossier joignable,
 *  pour ne jamais bloquer l'application sur un partage réseau injoignable. Sinon : lecture toutes les 15 s. */
function watchIfOnline() {
  if (watcher || !SH_ON() || !space.status.online) return;
  try {
    watcher = fs.watch(space.folder, { recursive: true }, (_ev, name) => {
      if (!name || /\.tmp$|journal|sauvegardes|corbeille/i.test(name)) return;
      clearTimeout(watchT); watchT = setTimeout(() => space.poll(), 700);
    });
    watcher.on('error', () => { try { watcher.close(); } catch (_) { /* ignore */ } watcher = null; });
  } catch (_) { watcher = null; }
}
function stopShared() {
  clearInterval(pollTimer); pollTimer = null;
  try { if (watcher) watcher.close(); } catch (_) { /* ignore */ }
  watcher = null;
  if (space) space.close();
  delete process.env.MTSHARED;
}
const mineInfo = () => ({ enabled: SH_ON(), user: WIN_USER });
const isMine = (t) => U.isMine(t, db.settings, mineInfo());
function broadcast() {
  const payload = publicData();
  for (const w of [mainWin, widgetWin]) if (w && !w.isDestroyed()) w.webContents.send('data-changed', payload);
  updateTray();
}

// ---------------------------------------------------------------- Dates
function localISODate(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function parseLocalDate(s) {
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(s);
  if (!m) return null;
  return new Date(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0);
}
function daysBetween(a, b) { // jours calendaires de a vers b
  const da = new Date(a.getFullYear(), a.getMonth(), a.getDate());
  const dbb = new Date(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((dbb - da) / 86400000);
}

// ---------------------------------------------------------------- Fenêtres
let mainWin = null, widgetWin = null, popupWin = null, tray = null;
let isQuitting = false;
const ICON = path.join(__dirname, 'assets', 'icon.png');
const TRAY_ICON = path.join(__dirname, 'assets', 'tray.png');
const TRAY_ICON_ALERT = path.join(__dirname, 'assets', 'tray-alert.png');

function webPrefs() {
  return { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false };
}

function createMainWindow(show) {
  mainWin = new BrowserWindow({
    width: 1280, height: 820, minWidth: 900, minHeight: 600,
    title: APP_NAME, icon: ICON, show: false, backgroundColor: '#0f172a',
    autoHideMenuBar: true, webPreferences: webPrefs()
  });
  mainWin.removeMenu();
  mainWin.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWin.once('ready-to-show', () => {
    if (show) mainWin.show();
    if (startupNotice) { const n = startupNotice; startupNotice = null; dialog.showMessageBox({ type: 'warning', title: 'Mes Tâches', message: 'Données restaurées', detail: n.text }); }
  });
  mainWin.on('close', (e) => {
    if (!isQuitting && db.settings.general.closeToTray) { e.preventDefault(); mainWin.hide(); }
  });
  mainWin.on('closed', () => { mainWin = null; if (!isQuitting && !db.settings.general.closeToTray) quitApp(); });
  mainWin.webContents.setWindowOpenHandler(({ url }) => { openExternalSafe(url); return { action: 'deny' }; });
}
// Navigation : les fenêtres de l'application ne peuvent afficher que ses propres pages. Un lien vers une page
// locale ou réseau (file://…) ne doit jamais s'ouvrir dans une fenêtre qui a accès aux fonctions de l'application.
const APP_URL = require('url').pathToFileURL(path.join(__dirname, 'renderer')).href + '/';
app.on('web-contents-created', (_e, wc) => {
  wc.on('will-navigate', (e, url) => {
    if (url.startsWith(APP_URL)) return;
    e.preventDefault();
    if (!/^file:/i.test(url)) openExternalSafe(url);
  });
  wc.on('will-attach-webview', (e) => e.preventDefault());
  wc.setWindowOpenHandler(({ url }) => { openExternalSafe(url); return { action: 'deny' }; });
});

function showMain(view) {
  if (!mainWin) createMainWindow(true);
  if (mainWin.isMinimized()) mainWin.restore();
  mainWin.show(); mainWin.focus();
  if (view) mainWin.webContents.send('navigate', view);
}

function createWidget() {
  if (widgetWin && !widgetWin.isDestroyed()) return;
  const wa = screen.getPrimaryDisplay().workArea;
  const pos = db.settings.general.widgetBounds || { width: 320, height: 420, x: wa.x + wa.width - 340, y: wa.y + 20 };
  widgetWin = new BrowserWindow({
    ...pos, minWidth: 260, minHeight: 200, frame: false, transparent: false, resizable: true,
    skipTaskbar: true, alwaysOnTop: !!db.settings.general.widgetOnTop, show: false,
    backgroundColor: '#0f172a', icon: ICON, webPreferences: webPrefs()
  });
  widgetWin.loadFile(path.join(__dirname, 'renderer', 'widget.html'));
  widgetWin.once('ready-to-show', () => widgetWin.showInactive());
  const saveBounds = () => { if (widgetWin && !widgetWin.isDestroyed()) { db.settings.general.widgetBounds = widgetWin.getBounds(); saveData(); } };
  widgetWin.on('moved', saveBounds); widgetWin.on('resized', saveBounds);
  widgetWin.on('closed', () => { widgetWin = null; });
}
function destroyWidget() { if (widgetWin && !widgetWin.isDestroyed()) widgetWin.destroy(); widgetWin = null; }
function applyWidgetSetting() {
  if (db.settings.general.widget) { createWidget(); if (widgetWin) widgetWin.setAlwaysOnTop(!!db.settings.general.widgetOnTop); }
  else destroyWidget();
}

// ---------------------------------------------------------------- Tray
function autoArchive() {
  const n = Number(db.settings.general.autoArchiveDays) || 0;
  if (n <= 0) return false;
  const limit = Date.now() - n * 86400000;
  let changed = false;
  for (const t of db.tasks) {
    if (SH_ON() && !t.private && !identity().isManager) continue;
    if (t.done && !t.archived && t.doneAt && new Date(t.doneAt).getTime() < limit) { t.archived = true; t.archivedAt = new Date().toISOString(); changed = true; }
  }
  if (changed) saveData();
  return changed;
}

function trayCounts() {
  const today = new Date();
  let late = 0, todayN = 0, soon = 0;
  for (const t of db.tasks) {
    if (t.done || t.archived || !t.deadline || !isMine(t)) continue;
    const d = daysBetween(today, parseLocalDate(t.deadline));
    if (d < 0) late++; else if (d === 0) todayN++; else if (d <= (db.settings.general.soonDays || 3)) soon++;
  }
  return { late, todayN, soon };
}
function updateTray() {
  if (!tray) return;
  const c = trayCounts();
  const active = db.tasks.filter((t) => !t.done && !t.archived && isMine(t)).length;
  tray.setToolTip(`${APP_NAME}\n${active} tâche(s) en cours\n${c.late} en retard · ${c.todayN} aujourd'hui · ${c.soon} bientôt`);
  try { tray.setImage(nativeImage.createFromPath((c.late + c.todayN) > 0 ? TRAY_ICON_ALERT : TRAY_ICON)); } catch (e) { /* ignore */ }
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: `Ouvrir ${APP_NAME}`, click: () => showMain() },
    { label: 'Tâches', click: () => showMain('tasks') },
    { label: 'Planning (Gantt)', click: () => showMain('gantt') },
    { label: 'Liens utiles', click: () => showMain('links') },
    { label: 'Documents utiles', click: () => showMain('docs') },
    { type: 'separator' },
    { label: 'Widget flottant', type: 'checkbox', checked: !!db.settings.general.widget, click: (mi) => { db.settings.general.widget = mi.checked; saveData(); applyWidgetSetting(); broadcast(); } },
    { label: 'Ajout rapide…' + (db.settings.quickAdd && db.settings.quickAdd.enabled ? '  (' + db.settings.quickAdd.shortcut.replace('Control', 'Ctrl') + ')' : ''), click: showQuickAdd },
    { label: 'Synchroniser Outlook', enabled: !!db.settings.outlook.enabled, click: () => syncOutlook().then(broadcast) },
    { label: 'Vérifier les rappels', click: () => checkReminders(true) },
    { label: 'Aide (F1)', click: () => openHelp() },
    { type: 'separator' },
    { label: 'Quitter', click: quitApp }
  ]));
}
function createTray() {
  tray = new Tray(nativeImage.createFromPath(TRAY_ICON));
  tray.on('click', () => { if (mainWin && mainWin.isVisible() && mainWin.isFocused()) mainWin.hide(); else showMain(); });
  updateTray();
}

function quitApp() { isQuitting = true; writeNow(); app.quit(); }

// ---------------------------------------------------------------- Rappels
let pendingPopupItems = [];

function hourReached(now) {
  const [h, m] = String(db.settings.reminders.hour || '09:00').split(':').map(Number);
  return now.getHours() * 60 + now.getMinutes() >= (h || 0) * 60 + (m || 0);
}

function checkReminders(manual) {
  const now = new Date();
  const r = db.settings.reminders;
  const thresholds = [...new Set((r.daysBefore || []).map(Number).filter((n) => !isNaN(n) && n >= 0))].sort((a, b) => a - b);
  const items = [];
  const log = db.reminderLog;

  for (const t of db.tasks) {
    if (t.done || t.archived || !t.deadline || !isMine(t)) continue;
    const L = (log[t.id] = log[t.id] || {});
    const dl = parseLocalDate(t.deadline);
    const left = daysBetween(now, dl);

    // Rappel reporté (« Rappeler plus tard »)
    if (L.snoozeUntil) {
      if (now >= new Date(L.snoozeUntil)) { delete L.snoozeUntil; items.push(taskItem(t, left)); }
      continue;
    }
    if (manual) { if (left <= (thresholds[thresholds.length - 1] ?? 0)) items.push(taskItem(t, left)); continue; }
    if (!hourReached(now) && left > 0) continue;

    if (left < 0) {
      const key = 'retard-' + localISODate(now);
      if (r.overdueDaily && !L[key] && hourReached(now)) { L[key] = true; items.push(taskItem(t, left)); }
      continue;
    }
    // Seuils « J-n » : on n'envoie qu'un rappel, même si plusieurs seuils ont été manqués
    const applicable = thresholds.filter((d) => left <= d);
    if (!applicable.length) continue;
    const unsent = applicable.filter((d) => !L['j' + d + '-' + t.deadline]);
    if (unsent.length) {
      applicable.forEach((d) => { L['j' + d + '-' + t.deadline] = true; });
      items.push(taskItem(t, left));
    }
  }

  // Rappels personnalisés de chaque tâche (date + heure précises)
  for (const t of db.tasks) {
    if (t.archived || t.done || !Array.isArray(t.reminders)) continue;
    const L = (log[t.id] = log[t.id] || {});
    for (const rm of t.reminders) {
      const at = U.parse(rm.at); if (!at) continue;
      const key = 'perso-' + rm.at;
      if (at <= now && !L[key]) {
        L[key] = true;
        if (now - at < 7 * 86400000) items.push({ ...taskItem(t, daysBetween(now, parseLocalDate(t.deadline) || now)), custom: rm.at, note: rm.note || '' });
      }
    }
  }
  if (r.meetingReminders) {
    const before = (Number(r.meetingMinutesBefore) || 15) * 60000;
    for (const m of db.meetings) {
      if (m.allDay) continue;
      const st = new Date(m.start);
      const diff = st - now;
      const key = 'reunion-' + m.id;
      if (diff <= before && diff > -5 * 60000 && !log[key]) {
        log[key] = true;
        items.push({ kind: 'meeting', id: m.id, title: m.subject || '(sans objet)', when: st.toISOString(), location: m.location || '', minutes: Math.max(0, Math.round(diff / 60000)) });
      }
    }
  }
  // Nettoyage du journal (tâches supprimées / réunions passées)
  const ids = new Set(db.tasks.map((t) => t.id));
  for (const k of Object.keys(log)) {
    if (k.startsWith('reunion-')) { if (!db.meetings.some((m) => 'reunion-' + m.id === k)) delete log[k]; }
    else if (!ids.has(k)) delete log[k];
  }
  saveData();
  updateTray();
  if (items.length) fireReminders(items);
  else if (manual) fireReminders([{ kind: 'info', id: 'info', title: 'Aucune échéance proche 🎉' }]);
}

function taskItem(t, left) {
  const theme = db.settings.themes.find((x) => x.id === t.theme);
  return { kind: 'task', id: t.id, title: t.title, deadline: t.deadline, left, progress: t.progress || 0, color: theme ? theme.color : '#64748b' };
}

function fireReminders(items) {
  const mode = db.settings.reminders.mode || 'popup';
  if (mode === 'native' || mode === 'both') {
    if (Notification.isSupported()) {
      const real = items.filter((i) => i.kind !== 'info');
      const body = (real.length ? real : items).slice(0, 4).map((i) => '• ' + i.title + (i.kind === 'task' ? ' — ' + leftLabel(i.left) : i.kind === 'meeting' ? ' — dans ' + i.minutes + ' min' : '')).join('\n');
      const n = new Notification({ title: `${APP_NAME} — ${real.length || ''} rappel(s)`, body, icon: ICON, silent: !db.settings.reminders.sound });
      n.on('click', () => showMain('tasks'));
      n.show();
    }
    if (mode === 'native') return;
  }
  showPopup(items);
}
function leftLabel(left) {
  if (left < 0) return `en retard de ${-left} j`;
  if (left === 0) return 'échéance aujourd\'hui';
  if (left === 1) return 'échéance demain';
  return `échéance dans ${left} j`;
}

function showPopup(items) {
  // fusionne avec ce qui est déjà affiché
  for (const it of items) {
    const i = pendingPopupItems.findIndex((p) => p.kind === it.kind && p.id === it.id);
    if (i >= 0) pendingPopupItems[i] = it; else pendingPopupItems.push(it);
  }
  pendingPopupItems = pendingPopupItems.filter((p) => p.kind !== 'info' || pendingPopupItems.length === 1);
  const wa = screen.getPrimaryDisplay().workArea;
  const h = Math.min(120 + pendingPopupItems.length * 78, 560);
  const w = 400;
  if (popupWin && !popupWin.isDestroyed()) {
    popupWin.setBounds({ x: wa.x + wa.width - w - 16, y: wa.y + wa.height - h - 16, width: w, height: h });
    popupWin.webContents.send('reminder-items', pendingPopupItems, !!db.settings.reminders.sound);
    popupWin.showInactive();
    return;
  }
  popupWin = new BrowserWindow({
    x: wa.x + wa.width - w - 16, y: wa.y + wa.height - h - 16, width: w, height: h,
    frame: false, resizable: false, alwaysOnTop: true, skipTaskbar: true, show: false,
    backgroundColor: '#0f172a', icon: ICON, webPreferences: webPrefs()
  });
  popupWin.setAlwaysOnTop(true, 'screen-saver');
  popupWin.loadFile(path.join(__dirname, 'renderer', 'reminder.html'));
  popupWin.webContents.once('did-finish-load', () => {
    popupWin.webContents.send('reminder-items', pendingPopupItems, !!db.settings.reminders.sound);
    popupWin.showInactive();
  });
  popupWin.on('closed', () => { popupWin = null; pendingPopupItems = []; });
}

// ---------------------------------------------------------------- Outlook
const OUTLOOK_PS = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
try { $ol = New-Object -ComObject Outlook.Application } catch { Write-Output '{"error":"OUTLOOK_INDISPONIBLE"}'; exit 0 }
try {
  $ns = $ol.GetNamespace('MAPI')
  $cal = $ns.GetDefaultFolder(9)
  $items = $cal.Items
  $items.Sort('[Start]')
  $items.IncludeRecurrences = $true
  $s = (Get-Date).Date.AddDays(-__PAST__)
  $e = (Get-Date).Date.AddDays(__AHEAD__)
  $filter = "[Start] >= '" + $s.ToString('g') + "' AND [Start] <= '" + $e.ToString('g') + "'"
  $res = $items.Restrict($filter)
  $out = New-Object System.Collections.ArrayList
  foreach ($a in $res) {
    if ($a.Start -gt $e) { break }
    try { if ([string]$a.Categories -like '*Mes T*ches*') { continue } } catch {}
    $gid = ''
    try { $gid = [string]$a.GlobalAppointmentID } catch { $gid = [string]$a.EntryID }
    [void]$out.Add([pscustomobject]@{
      id = $gid.Substring([Math]::Max(0, $gid.Length - 24)) + '_' + $a.Start.ToString('yyyyMMddHHmm')
      subject = [string]$a.Subject
      start = $a.Start.ToString('yyyy-MM-ddTHH:mm:ss')
      end = $a.End.ToString('yyyy-MM-ddTHH:mm:ss')
      location = [string]$a.Location
      allDay = [bool]$a.AllDayEvent
      busy = [int]$a.BusyStatus
    })
    if ($out.Count -ge 1500) { break }
  }
  Write-Output (ConvertTo-Json -InputObject @($out) -Depth 3 -Compress)
} catch { Write-Output ('{"error":' + (ConvertTo-Json ([string]$_.Exception.Message)) + '}') }
`;

function runPowerShell(script, timeoutMs) {
  return new Promise((resolve, reject) => {
    if (process.platform !== 'win32') return reject(new Error('La synchronisation Outlook (COM) ne fonctionne que sous Windows.'));
    const enc = Buffer.from(script, 'utf16le').toString('base64');
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', enc],
      { windowsHide: true, timeout: timeoutMs || 90000, maxBuffer: 50 * 1024 * 1024, encoding: 'utf8' },
      (err, stdout, stderr) => {
        if (err) return reject(new Error(stderr || err.message));
        resolve(stdout);
      });
  });
}

function localISO(d) { return localISODate(d) + 'T' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ':00'; }

function parseICSDate(v, params) {
  if (!v) return null;
  const allDay = /VALUE=DATE(?!-)/.test(params || '') || /^\d{8}$/.test(v);
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/.exec(v);
  if (!m) return null;
  let d;
  if (m[7]) d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)));
  else d = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
  return { date: d, allDay };
}

function parseICS(text, from, to) {
  const lines = text.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
  const events = [];
  let cur = null;
  const unesc = (s) => String(s || '').replace(/\\n/gi, ' ').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\');
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { cur = {}; continue; }
    if (line === 'END:VEVENT') { if (cur) events.push(cur); cur = null; continue; }
    if (!cur) continue;
    const i = line.indexOf(':'); if (i < 0) continue;
    const left = line.slice(0, i); const value = line.slice(i + 1);
    const [name, ...params] = left.split(';');
    cur[name.toUpperCase()] = { value, params: params.join(';') };
  }
  const out = [];
  const DAY = 86400000;
  for (const e of events) {
    const s = parseICSDate(e.DTSTART && e.DTSTART.value, e.DTSTART && e.DTSTART.params);
    if (!s) continue;
    let en = parseICSDate(e.DTEND && e.DTEND.value, e.DTEND && e.DTEND.params);
    const dur = en ? en.date - s.date : (s.allDay ? DAY : 3600000);
    const base = { subject: unesc(e.SUMMARY && e.SUMMARY.value), location: unesc(e.LOCATION && e.LOCATION.value), allDay: s.allDay, busy: 2 };
    const uidv = (e.UID && e.UID.value) || uid();
    const push = (start) => {
      if (start < from || start > to) return;
      const end = new Date(+start + dur);
      out.push({ ...base, id: uidv.slice(-24) + '_' + localISO(start).replace(/\D/g, '').slice(0, 12), start: localISO(start), end: localISO(end) });
    };
    // Récurrences simples (DAILY / WEEKLY / MONTHLY avec INTERVAL, COUNT, UNTIL, BYDAY hebdo)
    const rr = e.RRULE && e.RRULE.value;
    if (!rr) { push(s.date); continue; }
    const R = Object.fromEntries(rr.split(';').map((p) => p.split('=')));
    const interval = +(R.INTERVAL || 1);
    const count = R.COUNT ? +R.COUNT : Infinity;
    const until = R.UNTIL ? (parseICSDate(R.UNTIL) || {}).date : null;
    const ex = new Set();
    if (e.EXDATE) e.EXDATE.value.split(',').forEach((v) => { const d = parseICSDate(v); if (d) ex.add(localISO(d.date)); });
    const days = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
    let n = 0; let cursor = new Date(s.date); let guard = 0;
    while (n < count && guard++ < 3000) {
      if (until && cursor > until) break;
      if (cursor > to) break;
      if (R.FREQ === 'WEEKLY' && R.BYDAY) {
        const weekStart = new Date(cursor); weekStart.setDate(weekStart.getDate() - weekStart.getDay());
        for (let k = 0; k < 7; k++) {
          const d = new Date(weekStart); d.setDate(d.getDate() + k);
          d.setHours(s.date.getHours(), s.date.getMinutes(), 0, 0);
          if (d < s.date || !R.BYDAY.split(',').some((b) => b.slice(-2) === days[d.getDay()])) continue;
          if (until && d > until) break;
          if (n >= count) break;
          n++; if (!ex.has(localISO(d))) push(d);
        }
        cursor.setDate(cursor.getDate() + 7 * interval);
        continue;
      }
      n++; if (!ex.has(localISO(cursor))) push(new Date(cursor));
      if (R.FREQ === 'DAILY') cursor.setDate(cursor.getDate() + interval);
      else if (R.FREQ === 'WEEKLY') cursor.setDate(cursor.getDate() + 7 * interval);
      else if (R.FREQ === 'MONTHLY') cursor.setMonth(cursor.getMonth() + interval);
      else if (R.FREQ === 'YEARLY') cursor.setFullYear(cursor.getFullYear() + interval);
      else break;
    }
  }
  return out;
}

let syncing = false;
async function syncOutlook() {
  const o = db.settings.outlook;
  if (!o.enabled) return { ok: false, error: 'Synchronisation Outlook désactivée (voir Configuration).' };
  if (syncing) return { ok: false, error: 'Synchronisation déjà en cours…' };
  syncing = true;
  try {
    const past = Math.max(0, Number(o.daysPast) || 7), ahead = Math.max(1, Number(o.daysAhead) || 60);
    const from = new Date(); from.setHours(0, 0, 0, 0); from.setDate(from.getDate() - past);
    const to = new Date(); to.setHours(23, 59, 59, 0); to.setDate(to.getDate() + ahead);
    let list;
    if (o.method === 'ics') {
      if (!o.icsUrl) throw new Error('Aucune adresse ICS renseignée.');
      const url = o.icsUrl.trim().replace(/^webcal:\/\//i, 'https://');
      const res = await net.fetch(url);
      if (!res.ok) throw new Error('Téléchargement ICS impossible (HTTP ' + res.status + ')');
      list = parseICS(await res.text(), from, to);
    } else {
      const out = await runPowerShell(OUTLOOK_PS.replace('__PAST__', String(past)).replace('__AHEAD__', String(ahead)));
      const txt = out.trim().split(/\r?\n/).filter(Boolean).pop() || '[]';
      const parsed = JSON.parse(txt);
      if (parsed && parsed.error) {
        throw new Error(parsed.error === 'OUTLOOK_INDISPONIBLE'
          ? 'Outlook classique introuvable. Le « nouvel Outlook » ne permet pas l\'accès direct : utilisez la méthode « Lien ICS » dans la configuration.'
          : parsed.error);
      }
      list = Array.isArray(parsed) ? parsed : [parsed];
    }
    list = list.filter((m) => m && m.start).sort((a, b) => a.start.localeCompare(b.start));
    db.meetings = list;
    o.lastSync = new Date().toISOString();
    o.lastError = null;
    let extra = '';
    if (o.method !== 'ics' && o.flagged && o.flagged.enabled) {
      const fr = await syncFlaggedMails();
      extra += fr.ok ? ` · ${fr.added} mail(s) signalé(s) ajouté(s)` : ' · Mails : ' + fr.error;
    }
    if (o.method !== 'ics' && o.push && o.push.enabled) {
      const pr = await pushToOutlook();
      extra += pr.ok ? ` · ${pr.changed} échéance(s) envoyée(s)` : ' · Envoi : ' + pr.error;
    }
    saveData();
    return { ok: true, count: list.length, extra };
  } catch (e) {
    o.lastError = String(e.message || e);
    saveData();
    return { ok: false, error: o.lastError };
  } finally { syncing = false; }
}

// ---- Mails signalés (drapeau) → tâches
const FLAGGED_PS = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
try { $ol = New-Object -ComObject Outlook.Application } catch { Write-Output '{"error":"OUTLOOK_INDISPONIBLE"}'; exit 0 }
try {
  $ns = $ol.GetNamespace('MAPI')
  $todo = $ns.GetDefaultFolder(28)
  $out = New-Object System.Collections.ArrayList
  foreach ($it in $todo.Items) {
    try {
      if ($it.Class -ne 43) { continue }
      if ($it.FlagStatus -eq 1) { continue }
      if (-not ($it.IsMarkedAsTask -or $it.FlagStatus -eq 2)) { continue }
      $due = ''
      try { if ($it.TaskDueDate.Year -lt 4000) { $due = $it.TaskDueDate.ToString('yyyy-MM-dd') } } catch {}
      $sender = ''
      try { $sender = [string]$it.SenderName } catch {}
      [void]$out.Add([pscustomobject]@{ id = [string]$it.EntryID; subject = [string]$it.Subject; received = $it.ReceivedTime.ToString('yyyy-MM-ddTHH:mm'); due = $due; sender = $sender })
      if ($out.Count -ge 500) { break }
    } catch {}
  }
  Write-Output (ConvertTo-Json -InputObject @($out) -Depth 3 -Compress)
} catch { Write-Output ('{"error":' + (ConvertTo-Json ([string]$_.Exception.Message)) + '}') }
`;
function parsePsJson(out) {
  const txt = out.trim().split(/\r?\n/).filter(Boolean).pop() || '[]';
  const parsed = JSON.parse(txt);
  if (parsed && parsed.error) throw new Error(parsed.error === 'OUTLOOK_INDISPONIBLE' ? 'Outlook classique introuvable sur ce PC.' : parsed.error);
  return parsed;
}
async function syncFlaggedMails() {
  const f = db.settings.outlook.flagged;
  try {
    let list = parsePsJson(await runPowerShell(FLAGGED_PS));
    list = Array.isArray(list) ? list : [list];
    db.mailMap = db.mailMap || {};
    const seen = new Set();
    let added = 0;
    for (const m of list) {
      seen.add(m.id);
      if (db.mailMap[m.id] && db.tasks.some((t) => t.id === db.mailMap[m.id])) continue;
      const t = {
        id: U.uid(), title: m.subject || '(mail sans objet)', description: `📧 Mail${m.sender ? ' de ' + m.sender : ''} reçu le ${m.received.replace('T', ' à ')}`,
        theme: f.theme || '', start: m.received.slice(0, 10), deadline: m.due || '', progress: 0, done: false, archived: false, priority: 0, tags: ['mail'],
        createdAt: new Date().toISOString(), source: 'mail', mailId: m.id, private: true
      };
      db.tasks.push(t); db.mailMap[m.id] = t.id; added++;
    }
    // drapeau retiré / terminé dans Outlook → tâche terminée
    if (f.closeWhenUnflagged) {
      for (const [mid, tid] of Object.entries(db.mailMap)) {
        if (seen.has(mid)) continue;
        const t = db.tasks.find((x) => x.id === tid);
        if (t && !t.done) { t.done = true; t.progress = 100; t.doneAt = new Date().toISOString(); }
        delete db.mailMap[mid];
      }
    }
    f.lastCount = list.length;
    return { ok: true, added };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
}
const psStr = (v) => "'" + String(v ?? '').replace(/'/g, "''") + "'";
function outlookItemScript(id, action) {
  return `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
try {
  $ol = New-Object -ComObject Outlook.Application
  $it = $ol.GetNamespace('MAPI').GetItemFromID(${psStr(id)})
  ${action}
  Write-Output '{"ok":true}'
} catch { Write-Output ('{"error":' + (ConvertTo-Json ([string]$_.Exception.Message)) + '}') }`;
}
async function openMail(id) {
  try { parsePsJson(await runPowerShell(outlookItemScript(id, '$it.Display()'))); return { ok: true }; } catch (e) { return { ok: false, error: e.message }; }
}
// Une tâche issue d'un mail est terminée → drapeau « terminé » dans Outlook
function onTasksCompleted(tasks) {
  const f = db.settings.outlook.flagged;
  if (!f || !f.enabled || !f.markDone || process.platform !== 'win32') return;
  for (const t of tasks) {
    if (!t.mailId) continue;
    runPowerShell(outlookItemScript(t.mailId, 'try { $it.FlagStatus = 1; $it.Save() } catch { $it.ClearTaskFlag(); $it.Save() }')).catch(() => {});
    if (db.mailMap) delete db.mailMap[t.mailId];
  }
}

// ---- Envoi des échéances dans le calendrier Outlook (catégorie « Mes Tâches »)
async function pushToOutlook() {
  const p = db.settings.outlook.push;
  db.outlookMap = db.outlookMap || {}; db.outlookHash = db.outlookHash || {};
  const want = db.tasks.filter((t) => !t.archived && t.deadline && (!p.onlyActive || !t.done) && isMine(t));
  const upserts = [];
  for (const t of want) {
    const allDay = !/T\d{2}:\d{2}/.test(t.deadline);
    const it = { id: t.id, entry: db.outlookMap[t.id] || '', subject: (t.milestone ? '◆ ' : '📌 ') + t.title + (t.done ? ' ✔' : ''), date: t.deadline.slice(0, 10), time: allDay ? '' : t.deadline.slice(11, 16), body: (t.description || '') + ((t.assignees || []).length ? '\nResponsable(s) : ' + t.assignees.map((id) => ((db.settings.team || []).find((m) => m.id === id) || {}).name).filter(Boolean).join(', ') : '') + '\n\nAvancement : ' + (t.progress || 0) + ' %\n(Créé par Mes Tâches)' };
    const h = JSON.stringify(it);
    if (db.outlookHash[t.id] !== h) upserts.push({ ...it, hash: h });
  }
  const wantIds = new Set(want.map((t) => t.id));
  const deletes = Object.entries(db.outlookMap).filter(([tid]) => !wantIds.has(tid)).map(([tid, entry]) => ({ id: tid, entry }));
  if (!upserts.length && !deletes.length) { p.lastPush = new Date().toISOString(); p.lastError = null; return { ok: true, changed: 0 }; }
  const tmp = path.join(BASE_DIR, 'cache', 'outlook-push.json');
  fs.mkdirSync(path.dirname(tmp), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify({ upserts, deletes }), 'utf8');
  const script = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
try { $ol = New-Object -ComObject Outlook.Application } catch { Write-Output '{"error":"OUTLOOK_INDISPONIBLE"}'; exit 0 }
try {
  $ns = $ol.GetNamespace('MAPI')
  $job = Get-Content -Raw -Encoding UTF8 ${psStr(tmp)} | ConvertFrom-Json
  $res = @{}
  foreach ($d in @($job.deletes)) { if ($d -and $d.entry) { try { $ns.GetItemFromID($d.entry).Delete() } catch {} } }
  foreach ($u in @($job.upserts)) {
    if (-not $u) { continue }
    $a = $null
    if ($u.entry) { try { $a = $ns.GetItemFromID($u.entry) } catch { $a = $null } }
    if (-not $a) { $a = $ol.CreateItem(1) }
    $a.Subject = $u.subject
    $a.Body = $u.body
    if ($u.time) { $a.AllDayEvent = $false; $a.Start = [datetime]::ParseExact($u.date + ' ' + $u.time, 'yyyy-MM-dd HH:mm', $null); $a.Duration = 30 }
    else { $a.Start = [datetime]::ParseExact($u.date, 'yyyy-MM-dd', $null); $a.AllDayEvent = $true }
    $a.BusyStatus = 0
    $a.ReminderSet = $false
    $a.Categories = 'Mes Tâches'
    $a.Save()
    $res[$u.id] = [string]$a.EntryID
  }
  Write-Output (ConvertTo-Json -InputObject $res -Compress)
} catch { Write-Output ('{"error":' + (ConvertTo-Json ([string]$_.Exception.Message)) + '}') }
`;
  try {
    const res = parsePsJson(await runPowerShell(script, 180000)) || {};
    for (const d of deletes) { delete db.outlookMap[d.id]; delete db.outlookHash[d.id]; }
    for (const u of upserts) if (res[u.id]) { db.outlookMap[u.id] = res[u.id]; db.outlookHash[u.id] = u.hash; }
    p.lastPush = new Date().toISOString(); p.lastError = null; saveData();
    return { ok: true, changed: upserts.length + deletes.length };
  } catch (e) { p.lastError = String(e.message || e); saveData(); return { ok: false, error: p.lastError }; }
  finally { try { fs.unlinkSync(tmp); } catch (_) { /* ignore */ } }
}
let pushTimer = null;
function schedulePush() {
  const o = db.settings.outlook;
  if (!o.enabled || o.method === 'ics' || !o.push || !o.push.enabled || process.platform !== 'win32') return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => pushToOutlook().then(broadcast), 15000);
}

// ---- Export ICS des échéances (importable dans n'importe quel agenda)
function buildICS() {
  const esc = (v) => String(v || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mes Taches//FR', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Mes Tâches'];
  for (const t of db.tasks) {
    if (t.archived || !t.deadline || !isMine(t)) continue;
    const d = t.deadline.slice(0, 10).replace(/-/g, '');
    lines.push('BEGIN:VEVENT', 'UID:' + t.id + '@mestaches', 'DTSTAMP:' + stamp);
    if (/T\d{2}:\d{2}/.test(t.deadline)) {
      const tm = t.deadline.slice(11, 16).replace(':', '') + '00';
      lines.push('DTSTART:' + d + 'T' + tm, 'DURATION:PT30M');
    } else {
      const nx = U.iso(U.addDays(U.parse(t.deadline), 1)).replace(/-/g, '');
      lines.push('DTSTART;VALUE=DATE:' + d, 'DTEND;VALUE=DATE:' + nx);
    }
    lines.push('SUMMARY:' + esc((t.milestone ? '◆ ' : '📌 ') + t.title + (t.done ? ' ✔' : '')), 'DESCRIPTION:' + esc((t.description || '') + '\nAvancement : ' + (t.progress || 0) + ' %'), 'CATEGORIES:Mes Tâches', 'TRANSP:TRANSPARENT', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

let outlookTimer = null;
function scheduleOutlook() {
  clearInterval(outlookTimer);
  const o = db.settings.outlook;
  if (!o.enabled) return;
  const min = Math.max(5, Number(o.autoSyncMinutes) || 30);
  outlookTimer = setInterval(() => syncOutlook().then(broadcast), min * 60000);
}

// ---------------------------------------------------------------- Excel
/** Lecture isolée du classeur (voir excel-worker.js), interrompue au bout de 30 s. */
function readWorkbook(file) {
  const { utilityProcess } = require('electron');
  return new Promise((resolve, reject) => {
    const child = utilityProcess.fork(path.join(__dirname, 'excel-worker.js'), [], { serviceName: 'Lecture Excel', stdio: 'ignore' });
    let done = false;
    const end = (fn, v) => { if (done) return; done = true; clearTimeout(t); try { child.kill(); } catch (_) { /* ignore */ } fn(v); };
    const t = setTimeout(() => end(reject, new Error('Lecture du fichier Excel trop longue : fichier trop gros ou invalide')), 30000);
    child.on('message', (m) => (m && m.ok ? end(resolve, m.data) : end(reject, new Error((m && m.error) || 'Fichier Excel illisible'))));
    child.on('exit', (code) => end(reject, new Error('Lecture du fichier Excel interrompue (' + code + ')')));
    child.postMessage({ file });
  });
}

function writeTemplate(file) {
  const c = db.settings.excel.columns;
  const today = new Date();
  const d = (n) => { const x = new Date(today); x.setDate(x.getDate() + n); return x; };
  const rows = [
    [c.title, c.start, c.deadline, c.progress, c.description, c.theme, 'Responsable', 'Tâche parente'],
    ['Préparer le rapport mensuel', d(0), d(5), 0.25, 'Chiffres + synthèse', 'Travail', 'Marie Dupont', ''],
    ['Collecter les chiffres', d(0), d(2), 0.5, '', 'Travail', 'Paul Martin', 'Préparer le rapport mensuel'],
    ['Rédiger la synthèse', d(2), d(5), 0, '', 'Travail', 'Marie Dupont', 'Préparer le rapport mensuel'],
    ['Renouveler le contrat', d(2), d(14), 0, '', 'Administratif', 'Paul Martin', ''],
    ['Réunion bilan équipe', d(7), d(7), 0, 'Salle B', 'Travail', 'Marie Dupont, Paul Martin', '']
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows, { cellDates: true });
  for (let r = 1; r < rows.length; r++) {
    for (const col of [1, 2]) { const ref = XLSX.utils.encode_cell({ r, c: col }); if (ws[ref]) ws[ref].z = 'dd/mm/yyyy'; }
    const pr = XLSX.utils.encode_cell({ r, c: 3 }); if (ws[pr]) ws[pr].z = '0%';
  }
  ws['!cols'] = [{ wch: 34 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 30 }, { wch: 16 }, { wch: 26 }, { wch: 30 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Tâches');
  XLSX.writeFile(wb, file);
}

function exportTasksXlsx(file) {
  const themes = Object.fromEntries(db.settings.themes.map((t) => [t.id, t.name]));
  const people = Object.fromEntries((db.settings.team || []).map((m) => [m.id, m.name]));
  const titles = Object.fromEntries(db.tasks.map((t) => [t.id, t.title]));
  const rows = [['Tâche', 'Tâche parente', 'Responsable(s)', 'Début', 'Échéance', 'Avancement', 'Statut', 'Thème', 'Priorité', 'Description', 'Archivée']];
  // ordre : chaque tâche principale suivie de ses sous-tâches
  const ordered = [];
  for (const t of db.tasks.filter((x) => !x.parentId || !titles[x.parentId])) { ordered.push(t); ordered.push(...db.tasks.filter((k) => k.parentId === t.id)); }
  for (const t of ordered) {
    rows.push([t.title, t.parentId ? titles[t.parentId] || '' : '', (t.assignees || []).map((id) => people[id]).filter(Boolean).join(', '), t.start ? parseLocalDate(t.start) : '', t.deadline ? parseLocalDate(t.deadline) : '', (t.progress || 0) / 100,
      t.done ? 'Terminée' : 'En cours', themes[t.theme] || '', ['', 'Basse', 'Moyenne', 'Haute'][t.priority || 0], t.description || '', t.archived ? 'Oui' : 'Non']);
  }
  const ws = XLSX.utils.aoa_to_sheet(rows, { cellDates: true });
  for (let r = 1; r < rows.length; r++) {
    for (const col of [3, 4]) { const ref = XLSX.utils.encode_cell({ r, c: col }); if (ws[ref] && ws[ref].t === 'd') ws[ref].z = 'dd/mm/yyyy'; }
    const pr = XLSX.utils.encode_cell({ r, c: 5 }); if (ws[pr]) ws[pr].z = '0%';
  }
  ws['!cols'] = [{ wch: 40 }, { wch: 30 }, { wch: 24 }, { wch: 12 }, { wch: 12 }, { wch: 11 }, { wch: 10 }, { wch: 16 }, { wch: 9 }, { wch: 40 }, { wch: 9 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Tâches');
  XLSX.writeFile(wb, file);
}

// ---------------------------------------------------------------- Liens
function expandEnv(p) {
  return String(p || '').replace(/%([^%]+)%/g, (m, n) => process.env[n] ?? process.env[n.toUpperCase()] ?? m);
}
function openExternalSafe(url) {
  try {
    const u = new URL(url);
    if (['http:', 'https:', 'mailto:', 'tel:', 'msteams:', 'ms-outlook:', 'onenote:'].includes(u.protocol)) return shell.openExternal(url);
  } catch (e) { /* ignore */ }
  return Promise.resolve();
}
// ---------------------------------------------------------------- Raccourcis Windows (.lnk) et Internet (.url)
/** Lecture d'un fichier .lnk (format MS-SHLLINK), utilisée si l'API Windows n'est pas disponible. */
function parseLnk(buf, lnkPath) {
  if (buf.length < 0x4c || buf.readUInt32LE(0) !== 0x4c) throw new Error('Raccourci invalide');
  const flags = buf.readUInt32LE(0x14);
  const isUnicode = !!(flags & 0x80);
  let off = 0x4c;
  let idTarget = '';
  if (flags & 0x01) { // LinkTargetIDList
    const len = buf.readUInt16LE(off);
    try { idTarget = idListPath(buf.subarray(off + 2, off + 2 + len)); } catch (e) { /* ignore */ }
    off += 2 + len;
  }
  const cstr = (o, uni) => {
    if (uni) { let e = o; while (e + 1 < buf.length && (buf[e] || buf[e + 1])) e += 2; return buf.toString('utf16le', o, e); }
    let e = o; while (e < buf.length && buf[e]) e++; return buf.toString('latin1', o, e);
  };
  let target = '';
  if (flags & 0x02) { // LinkInfo
    const li = off;
    const liSize = buf.readUInt32LE(li), liHead = buf.readUInt32LE(li + 4), liFlags = buf.readUInt32LE(li + 8);
    const uniOk = liHead >= 0x24;
    let suffix = '';
    if (uniOk && buf.readUInt32LE(li + 32)) suffix = cstr(li + buf.readUInt32LE(li + 32), true); else if (buf.readUInt32LE(li + 24)) suffix = cstr(li + buf.readUInt32LE(li + 24), false);
    if (liFlags & 0x01) {
      const base = uniOk && buf.readUInt32LE(li + 28) ? cstr(li + buf.readUInt32LE(li + 28), true) : cstr(li + buf.readUInt32LE(li + 16), false);
      target = base + suffix;
    } else if (liFlags & 0x02) {
      const cn = li + buf.readUInt32LE(li + 20);
      const netName = cstr(cn + buf.readUInt32LE(cn + 8), false);
      target = netName + (suffix ? '\\' + suffix : '');
    }
    off += liSize;
  }
  const strings = {};
  for (const [bit, key] of [[0x04, 'name'], [0x08, 'relative'], [0x10, 'cwd'], [0x20, 'args'], [0x40, 'icon']]) {
    if (!(flags & bit)) continue;
    const n = buf.readUInt16LE(off); off += 2;
    strings[key] = isUnicode ? buf.toString('utf16le', off, off + n * 2) : buf.toString('latin1', off, off + n);
    off += isUnicode ? n * 2 : n;
  }
  if (!target && idTarget) target = idTarget;
  if (!target && strings.relative && lnkPath) target = path.win32.resolve(path.win32.dirname(lnkPath), strings.relative);
  return { target, args: strings.args || '', cwd: strings.cwd || '', description: strings.name || '' };
}
/** Reconstitue le chemin à partir de la liste d'éléments (IDList) d'un raccourci. */
function idListPath(list) {
  const ansi = (b, o) => { let e = o; while (e < b.length && b[e]) e++; return b.toString('latin1', o, e); };
  const uni = (b, o) => { let e = o; while (e + 1 < b.length && (b[e] || b[e + 1])) e += 2; return b.toString('utf16le', o, e); };
  let root = '', parts = [], p = 0;
  while (p + 2 <= list.length) {
    const size = list.readUInt16LE(p); if (size < 3) break;
    const it = list.subarray(p + 2, p + size); const t = it[0];
    if ((t & 0x70) === 0x20) { root = ansi(it, 1); parts = []; } // lecteur « C:\ »
    else if ((t & 0x70) === 0x40) { root = ansi(it, 3); parts = []; } // emplacement réseau « \\serveur\partage »
    else if ((t & 0x70) === 0x30) { // dossier / fichier
      let name;
      if (t & 0x04) name = uni(it, 12);
      else {
        name = ansi(it, 12);
        // bloc d'extension 0xBEEF0004 (nom long en Unicode), repéré par sa signature
        const sig = it.indexOf(Buffer.from([0x04, 0x00, 0xef, 0xbe]), 12);
        const q = sig - 4;
        if (sig > 0 && q >= 12 && q + 8 <= it.length) {
          const ver = it.readUInt16LE(q + 2);
          const lo = q + (ver >= 9 ? 46 : ver >= 8 ? 42 : ver >= 7 ? 38 : ver >= 3 ? 20 : 18);
          const long = lo < it.length ? uni(it, lo) : '';
          if (long) name = long;
        }
      }
      if (name) parts.push(name);
    }
    p += size;
  }
  if (!root) return '';
  return (root.endsWith('\\') ? root : root + '\\') + parts.join('\\');
}
const APP_EXT = ['.exe', '.bat', '.cmd', '.com', '.msc', '.cpl', '.ps1', '.vbs', '.appref-ms'];
function describeTarget(target, name, extra) {
  let isDir = false;
  try { isDir = fs.statSync(expandEnv(target)).isDirectory(); } catch (e) { isDir = !path.extname(target) && !/^[a-z]+:\/\//i.test(target); }
  const ext = path.extname(target).toLowerCase();
  return { type: isDir ? 'dossier' : APP_EXT.includes(ext) ? 'appli' : 'fichier', target, args: (extra && extra.args) || '', cwd: (extra && extra.cwd) || '', name };
}
/** Raccourci → { type, target, args, cwd, name } ; null si ce n'est pas un raccourci ou s'il ne peut pas être lu. */
function resolveShortcut(p) {
  if (!p) return null;
  const ext = path.extname(p).toLowerCase();
  const name = path.basename(p, path.extname(p));
  try {
    if (ext === '.url' || ext === '.website') {
      const m = /^\s*URL\s*=\s*(.+?)\s*$/mi.exec(fs.readFileSync(p, 'latin1'));
      if (!m) return null;
      const url = m[1];
      if (/^file:/i.test(url)) { try { return describeTarget(require('url').fileURLToPath(url), name); } catch (e) { return null; } }
      return { type: 'web', target: url, args: '', cwd: '', name };
    }
    if (ext !== '.lnk') return null;
    let info = null;
    if (process.platform === 'win32') { try { const r = shell.readShortcutLink(p); info = { target: r.target, args: r.args || '', cwd: r.cwd || '' }; } catch (e) { /* format non standard */ } }
    if (!info || !info.target) { try { info = parseLnk(fs.readFileSync(p), p); } catch (e) { /* ignore */ } }
    if (!info || !info.target) return null; // ex. raccourci d'une application du Microsoft Store
    return describeTarget(info.target, name, info);
  } catch (e) { return null; }
}

/** Extensions qui lancent un programme ou un script. */
const EXEC_EXT = /\.(exe|com|bat|cmd|ps1|psm1|vbs|vbe|js|jse|wsf|wsh|msi|msp|scr|hta|cpl|msc|jar|lnk|appref-ms|reg|pif|application|url)$/i;
/** Caractères interprétés par l'interpréteur de commandes Windows (enchaînement, redirection, variables). */
const CMD_META = /[&|<>^%!\r\n]/;
/** Découpe une ligne d'arguments à la manière de Windows (guillemets). */
function splitArgs(str) {
  const out = []; let cur = '', quoted = false, has = false;
  for (const c of String(str || '')) {
    if (c === '"') { quoted = !quoted; has = true; continue; }
    if (!quoted && /\s/.test(c)) { if (has || cur) { out.push(cur); cur = ''; has = false; } continue; }
    cur += c;
  }
  if (has || cur) out.push(cur);
  return out;
}
/** L'élément vient-il de l'équipe (lien commun, document, pièce jointe d'une tâche d'équipe) ? Renvoie son auteur. */
function sharedOrigin(link, target) {
  if (!SH_ON()) return null;
  const tgt = String(target || '').toLowerCase();
  const same = (x) => (link.id && x.id === link.id) || expandEnv(x.target || x.file || '').trim().toLowerCase() === tgt;
  const l = db.links.find((x) => x.common && same(x)); if (l) return l._cby || l._by || 'un collègue';
  const d = (db.docs || []).find((x) => same(x)); if (d) return d._cby || d._by || 'un collègue';
  for (const t of db.tasks) { if (t.private) continue; const a = (t.attachments || []).find(same); if (a) return t._by || t._cby || 'un collègue'; }
  return null;
}
/**
 * Ouvre un lien. Les programmes sont lancés directement (jamais via l'interpréteur de commandes,
 * pour qu'un argument ne puisse pas enchaîner une autre commande) ; un programme ou un script
 * venant de l'équipe demande une confirmation.
 */
async function openLink(link) {
  link = link || {};
  const target = expandEnv(link.target).trim();
  if (!target) return { ok: false, error: 'Cible vide' };
  if (link.type === 'web' || /^[a-z][a-z0-9+.-]*:\/\//i.test(target) || /^mailto:/i.test(target)) {
    const url = /^[a-z][a-z0-9+.-]*:/i.test(target) ? target : 'https://' + target;
    if (/^file:/i.test(url)) return { ok: false, error: 'Adresse non autorisée' };
    await openExternalSafe(url);
    return { ok: true };
  }
  const args = link.type === 'appli' ? expandEnv(link.args || '').trim() : '';
  const exec = link.type === 'appli' || EXEC_EXT.test(target);
  if (exec) {
    const by = sharedOrigin(link, target);
    if (by) {
      db.personal = db.personal || {};
      const trusted = (db.personal.trusted = db.personal.trusted || {});
      const key = (target + '|' + args).toLowerCase();
      if (!trusted[key]) {
        const r = await dialog.showMessageBox(mainWin && !mainWin.isDestroyed() ? mainWin : undefined, {
          type: 'warning', buttons: ['Lancer', 'Annuler'], defaultId: 1, cancelId: 1, noLink: true,
          title: 'Mes Tâches — lancer un programme',
          message: 'Cet élément partagé par l\'équipe lance un programme ou un script.',
          detail: `${target}${args ? ' ' + args : ''}\n\nAjouté ou modifié par : ${by}.\nNe lancez que des programmes que vous connaissez.`,
          checkboxLabel: 'Ne plus demander pour ce programme sur ce poste'
        });
        if (r.response !== 0) return { ok: false, canceled: true, error: 'Annulé' };
        if (r.checkboxChecked) { trusted[key] = new Date().toISOString(); saveData(); }
      }
    }
  }
  if (process.platform === 'win32' && link.type === 'appli' && (args || !/[\\/]/.test(target))) {
    const ext = path.extname(target).toLowerCase();
    const script = ext === '.bat' || ext === '.cmd';
    if (script && (CMD_META.test(target) || CMD_META.test(args))) return { ok: false, error: 'Caractères non autorisés (& | < > ^ % !) dans le chemin ou les arguments du script' };
    if (!script && !/[\\/]/.test(target) && CMD_META.test(target)) return { ok: false, error: 'Nom de programme non valide' };
    const cwd0 = expandEnv(link.cwd || '') || (/[\\/]/.test(target) ? path.dirname(target) : '');
    const cwd = cwd0 && fs.existsSync(cwd0) ? cwd0 : undefined;
    return new Promise((resolve) => {
      try {
        const cp = require('child_process');
        // .bat / .cmd : cmd.exe est obligatoire, mais les caractères spéciaux ont été refusés ci-dessus
        const child = script
          ? cp.spawn('cmd.exe', ['/d', '/c', target, ...splitArgs(args)], { cwd, detached: true, stdio: 'ignore' })
          : cp.spawn(target, splitArgs(args), { cwd, detached: true, stdio: 'ignore', shell: false });
        child.on('error', async (e) => {
          if (e.code === 'ENOENT' && !args) { const err = await shell.openPath(target); return resolve(err ? { ok: false, error: err } : { ok: true }); }
          resolve({ ok: false, error: e.message });
        });
        child.unref();
        setTimeout(() => resolve({ ok: true }), 400);
      } catch (e) { resolve({ ok: false, error: e.message }); }
    });
  }
  const err = await shell.openPath(target);
  return err ? { ok: false, error: err } : { ok: true };
}

// ---------------------------------------------------------------- Carnet d'adresses (annuaire Outlook) et envoi de documents
const PS_ENTRY_INFO = `
function Get-MtInfo($ae, $fallbackName) {
  $o = [ordered]@{ name = [string]$fallbackName; email = ''; title = ''; dept = ''; company = ''; phone = ''; list = $false }
  if ($ae -eq $null) { return $o }
  try { if ($ae.Name) { $o.name = [string]$ae.Name } } catch {}
  $t = -1; try { $t = [int]$ae.AddressEntryUserType } catch {}
  try {
    if ($t -eq 0 -or $t -eq 5) { $u = $ae.GetExchangeUser(); if ($u) { $o.email = [string]$u.PrimarySmtpAddress; $o.title = [string]$u.JobTitle; $o.dept = [string]$u.Department; $o.company = [string]$u.CompanyName; $o.phone = [string]$u.BusinessTelephoneNumber } }
    elseif ($t -eq 1) { $dl = $ae.GetExchangeDistributionList(); if ($dl) { $o.email = [string]$dl.PrimarySmtpAddress; $o.list = $true } }
    elseif ($t -eq 10) { $c = $ae.GetContact(); if ($c) { $o.email = [string]$c.Email1Address; $o.title = [string]$c.JobTitle; $o.dept = [string]$c.Department; $o.company = [string]$c.CompanyName; $o.phone = [string]$c.BusinessTelephoneNumber } }
  } catch {}
  if (-not $o.email -or $o.email -notmatch '@') { try { $o.email = [string]$ae.PropertyAccessor.GetProperty('http://schemas.microsoft.com/mapi/proptag/0x39FE001E') } catch {} }
  if (-not $o.email -or $o.email -notmatch '@') { try { if ($ae.Type -eq 'SMTP') { $o.email = [string]$ae.Address } } catch {} }
  return (New-Object psobject -Property $o)
}`;
const PS_HEAD = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
try { $ol = New-Object -ComObject Outlook.Application } catch { Write-Output '{"error":"OUTLOOK_INDISPONIBLE"}'; exit 0 }`;
const PICK_CAPTION = 'Mes Tâches — Ajouter au carnet d\'adresses';
function cleanContacts(items) {
  return (items || []).map((c) => ({
    name: String(c.name || '').trim(), email: String(c.email || '').trim(), title: String(c.title || '').trim(),
    dept: String(c.dept || '').trim(), company: String(c.company || '').trim(), phone: String(c.phone || '').trim(), list: !!c.list
  })).filter((c) => c.name || c.email);
}
/** Fenêtre « Sélectionner des noms » d'Outlook (annuaire de l'entreprise, contacts…). */
async function pickOutlookContacts() {
  const script = `${PS_HEAD}
${PS_ENTRY_INFO}
try {
  $d = $ol.Session.GetSelectNamesDialog()
  $d.Caption = ${psStr(PICK_CAPTION)}
  $d.AllowMultipleSelection = $true
  $d.NumberOfRecipientSelectors = 1
  $d.ToLabel = 'Ajouter ->'
  try { $d.InitialAddressList = $ol.Session.GetGlobalAddressList() } catch {}
  if (-not $d.Display()) { Write-Output '{"canceled":true}'; exit 0 }
  $out = @()
  foreach ($r in $d.Recipients) { try { [void]$r.Resolve() } catch {}; $out += (Get-MtInfo $r.AddressEntry $r.Name) }
  Write-Output (ConvertTo-Json -InputObject @{ items = @($out) } -Depth 3 -Compress)
} catch { Write-Output ('{"error":' + (ConvertTo-Json ([string]$_.Exception.Message)) + '}') }`;
  try {
    // la fenêtre d'Outlook peut s'ouvrir derrière Mes Tâches : on la ramène au premier plan
    const front = `$w = New-Object -ComObject WScript.Shell; for ($i = 0; $i -lt 12; $i++) { Start-Sleep -Milliseconds 500; if ($w.AppActivate(${psStr(PICK_CAPTION)})) { break } }`;
    setTimeout(() => runPowerShell(front, 15000).catch(() => {}), 800);
    const r = parsePsJson(await runPowerShell(script, 15 * 60000));
    if (r.canceled) return { ok: true, items: [], canceled: true };
    return { ok: true, items: cleanContacts(r.items) };
  } catch (e) { return { ok: false, error: e.message }; }
}
/** Recherche par nom ou adresse : résolution Outlook (annuaire) + dossier Contacts. */
async function searchOutlookContacts(q) {
  q = String(q || '').trim(); if (!q) return { ok: true, items: [] };
  // apostrophe doublée pour DASL puis encore pour la chaîne PowerShell entre apostrophes (O'Brien → O''''Brien)
  const like = q.replace(/[\r\n"%]/g, '').replace(/'/g, "''''");
  const script = `${PS_HEAD}
${PS_ENTRY_INFO}
try {
  $out = @()
  $r = $ol.Session.CreateRecipient(${psStr(q)})
  if ($r.Resolve()) { $out += (Get-MtInfo $r.AddressEntry $r.Name) }
  try {
    $f = $ol.Session.GetDefaultFolder(10)
    $flt = '@SQL=("urn:schemas:contacts:cn" LIKE ''%${like}%'' OR "urn:schemas:contacts:email1" LIKE ''%${like}%'' OR "urn:schemas:contacts:o" LIKE ''%${like}%'')'
    $n = 0
    foreach ($c in $f.Items.Restrict($flt)) {
      if ($c.Class -ne 40) { continue }
      $out += (New-Object psobject -Property ([ordered]@{ name = [string]$c.FullName; email = [string]$c.Email1Address; title = [string]$c.JobTitle; dept = [string]$c.Department; company = [string]$c.CompanyName; phone = [string]$c.BusinessTelephoneNumber; list = $false }))
      $n++; if ($n -ge 40) { break }
    }
  } catch {}
  Write-Output (ConvertTo-Json -InputObject @{ items = @($out) } -Depth 3 -Compress)
} catch { Write-Output ('{"error":' + (ConvertTo-Json ([string]$_.Exception.Message)) + '}') }`;
  try { const r = parsePsJson(await runPowerShell(script, 60000)); return { ok: true, items: cleanContacts(r.items) }; } catch (e) { return { ok: false, error: e.message }; }
}

const escHtml = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** Texte du message → HTML : adresses web et chemins (C:\…, \\serveur\…) deviennent cliquables. */
function mailTextToHtml(text) {
  const lines = String(text || '').split(/\r?\n/).map((line) => {
    let h = escHtml(line);
    h = h.replace(/\bhttps?:\/\/[^\s<]+/g, (u) => `<a href="${u}">${u}</a>`);
    h = h.replace(/((?:[A-Za-z]:\\|\\\\)[^<\n]+?)\s*$/, (p) => `<a href="${/^\\\\/.test(p) ? 'file:' + encodeURI(p.replace(/\\/g, '/')) : 'file:///' + encodeURI(p.replace(/\\/g, '/'))}">${p}</a>`);
    return h;
  });
  return `<div style="font-family:Calibri,Segoe UI,Arial,sans-serif;font-size:11pt">${lines.join('<br>')}</div><br>`;
}
/**
 * Envoi d'un mail : Outlook classique (pièces jointes, signature, affichage avant envoi)
 * ou messagerie par défaut (mailto:, sans pièce jointe : le dossier du document est ouvert).
 */
async function sendDocMail(job) {
  const to = (job.to || []).filter(Boolean), cc = (job.cc || []).filter(Boolean);
  if (!to.length && !cc.length && !job.display) return { ok: false, error: 'Aucun destinataire' };
  const attachments = (job.attachments || []).map((p) => expandEnv(p));
  const missing = attachments.filter((p) => !fs.existsSync(p));
  if (missing.length) return { ok: false, error: 'Document introuvable : ' + missing.join(', ') };
  const mailto = () => {
    const q = [];
    if (cc.length) q.push('cc=' + encodeURIComponent(cc.join(',')));
    q.push('subject=' + encodeURIComponent(job.subject || ''));
    let body = job.text || '';
    if (attachments.length) body += '\n\n(Pièce(s) jointe(s) à ajouter : ' + attachments.map((p) => path.basename(p)).join(', ') + ')';
    q.push('body=' + encodeURIComponent(body));
    shell.openExternal('mailto:' + to.map((a) => encodeURIComponent(a).replace(/%40/g, '@')).join(',') + '?' + q.join('&'));
    if (attachments.length) shell.showItemInFolder(attachments[0]);
    return { ok: true, method: 'mailto', manualAttach: attachments.length };
  };
  if (job.method === 'mailto' || process.platform !== 'win32') return mailto();
  const tmp = path.join(BASE_DIR, 'cache', 'mail-' + uid() + '.json');
  fs.mkdirSync(path.dirname(tmp), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify({ to, cc, subject: job.subject || '', html: mailTextToHtml(job.text), attachments, display: job.display !== false }), 'utf8');
  const script = `${PS_HEAD}
try {
  $job = Get-Content -Raw -Encoding UTF8 ${psStr(tmp)} | ConvertFrom-Json
  $m = $ol.CreateItem(0)
  foreach ($a in @($job.to)) { if ($a) { $r = $m.Recipients.Add([string]$a); $r.Type = 1 } }
  foreach ($a in @($job.cc)) { if ($a) { $r = $m.Recipients.Add([string]$a); $r.Type = 2 } }
  [void]$m.Recipients.ResolveAll()
  $m.Subject = [string]$job.subject
  $insp = $m.GetInspector
  $sig = [string]$m.HTMLBody
  $b = $sig.IndexOf('<body', [StringComparison]::OrdinalIgnoreCase)
  if ($b -ge 0) { $e = $sig.IndexOf('>', $b); $m.HTMLBody = $sig.Substring(0, $e + 1) + [string]$job.html + $sig.Substring($e + 1) } else { $m.HTMLBody = [string]$job.html + $sig }
  foreach ($p in @($job.attachments)) { if ($p) { [void]$m.Attachments.Add([string]$p) } }
  if ($job.display) { $m.Display() } else { $m.Send() }
  Write-Output '{"ok":true}'
} catch { Write-Output ('{"error":' + (ConvertTo-Json ([string]$_.Exception.Message)) + '}') }`;
  try {
    parsePsJson(await runPowerShell(script, 120000));
    return { ok: true, method: 'outlook', sent: job.display === false };
  } catch (e) {
    if (/introuvable/.test(e.message)) { const r = mailto(); r.fallback = true; return r; } // pas d'Outlook classique (ex. nouvel Outlook)
    return { ok: false, error: e.message };
  } finally { try { fs.unlinkSync(tmp); } catch (_) { /* ignore */ } }
}
/** Copie un document dans MesTaches-data\Documents (chemin portable %MTDATA%\Documents\…). */
function storeDocument(p) {
  const src = expandEnv(p);
  // version partagée : copie dans le dossier commun, accessible à toute l'équipe
  const shared = SH_ON();
  const dir = shared ? path.join(space.folder, 'fichiers') : path.join(BASE_DIR, 'Documents');
  fs.mkdirSync(dir, { recursive: true });
  const ext = path.extname(src), base = path.basename(src, ext);
  let name = base + ext, i = 2;
  while (fs.existsSync(path.join(dir, name))) name = `${base} (${i++})${ext}`;
  fs.copyFileSync(src, path.join(dir, name));
  return shared ? ['%MTSHARED%', 'fichiers', name].join(path.sep) : ['%MTDATA%', 'Documents', name].join(path.sep);
}
function docInfo(p) {
  try { const st = fs.statSync(expandEnv(p)); return { exists: true, size: st.size, dir: st.isDirectory(), mtime: st.mtime.toISOString() }; } catch (e) { return { exists: false }; }
}

// ---------------------------------------------------------------- Démarrage auto
function applyAutoStart() {
  if (process.platform !== 'win32') return;
  const exe = PORTABLE_FILE || process.execPath;
  try {
    app.setLoginItemSettings({ openAtLogin: !!db.settings.general.startWithWindows, path: exe, args: ['--hidden'] });
  } catch (e) { /* ignore */ }
}

// ---------------------------------------------------------------- Ajout rapide (raccourci global)
let quickWin = null;
let shortcutStatus = { ok: false, shortcut: '', error: '' };
function showQuickAdd() {
  const wa = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  if (!quickWin || quickWin.isDestroyed()) {
    quickWin = new BrowserWindow({
      width: 620, height: 210, x: Math.round(wa.x + (wa.width - 620) / 2), y: wa.y + Math.round(wa.height * 0.18),
      frame: false, resizable: false, alwaysOnTop: true, skipTaskbar: true, show: false, transparent: false,
      backgroundColor: '#0f172a', icon: ICON, webPreferences: webPrefs()
    });
    quickWin.loadFile(path.join(__dirname, 'renderer', 'quickadd.html'));
    quickWin.on('blur', () => { if (quickWin && !quickWin.isDestroyed()) quickWin.hide(); });
    quickWin.once('ready-to-show', () => { quickWin.show(); quickWin.focus(); });
  } else {
    quickWin.setPosition(Math.round(wa.x + (wa.width - 620) / 2), wa.y + Math.round(wa.height * 0.18));
    quickWin.webContents.send('quick:reset', publicData().settings);
    quickWin.show(); quickWin.focus();
  }
}
function registerShortcut() {
  const q = db.settings.quickAdd || {};
  globalShortcut.unregisterAll();
  shortcutStatus = { ok: false, shortcut: q.shortcut || '', error: '' };
  if (!q.enabled || !q.shortcut) return;
  try {
    const ok = globalShortcut.register(q.shortcut, showQuickAdd);
    shortcutStatus.ok = ok;
    if (!ok) shortcutStatus.error = 'Raccourci déjà utilisé par un autre programme';
  } catch (e) { shortcutStatus.error = 'Raccourci invalide'; }
}

// ---------------------------------------------------------------- Export du Gantt (PDF / PNG / impression)
async function exportGantt({ html, width, height, kind, title }) {
  const css = fs.readFileSync(path.join(__dirname, 'renderer', 'styles.css'), 'utf8');
  const doc = `<!DOCTYPE html><html lang="fr" data-theme="light"><head><meta charset="utf-8"><title>${String(title || 'Planning').replace(/</g, '')}</title><style>${css}</style>
<style>html,body{height:auto;overflow:visible;background:#fff}body{display:block;padding:0;margin:0}.export-head{padding:14px 18px 8px;font:600 18px 'Segoe UI',sans-serif;color:#172033;display:flex;justify-content:space-between}.export-head small{font-weight:400;color:#66748f;font-size:12px}.gantt{overflow:visible!important}.g-corner,.g-label,.g-weeks,.g-days{position:static!important}</style></head>
<body>${html}</body></html>`;
  const file = path.join(BASE_DIR, 'cache', 'export-gantt.html');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, doc, 'utf8');
  const w = Math.min(16000, Math.max(400, Math.ceil(width))), h = Math.min(16000, Math.max(300, Math.ceil(height)));
  const win = new BrowserWindow({ width: w, height: h, show: false, useContentSize: true, webPreferences: { offscreen: true, sandbox: true, contextIsolation: true } });
  try {
    await win.loadFile(file);
    await new Promise((r) => setTimeout(r, 400));
    const name = 'Planning_' + localISODate(new Date());
    if (TEST_ENV('MT_SHOT') && kind !== 'print') {
      const f = path.join(process.env.MT_SHOT, 'export-gantt.' + kind);
      if (kind === 'png') fs.writeFileSync(f, (await win.webContents.capturePage({ x: 0, y: 0, width: w, height: h })).toPNG());
      else fs.writeFileSync(f, await win.webContents.printToPDF({ printBackground: true, pageSize: { width: w / 96, height: h / 96 }, margins: { marginType: 'none' } }));
      console.log('TEST export', kind, w, h, fs.statSync(f).size);
      return true;
    }
    if (kind === 'png') {
      const img = await win.webContents.capturePage({ x: 0, y: 0, width: w, height: h });
      const r = await dialog.showSaveDialog(mainWin, { title: 'Enregistrer l\'image du planning', defaultPath: name + '.png', filters: [{ name: 'Image PNG', extensions: ['png'] }] });
      if (r.canceled || !r.filePath) return false;
      fs.writeFileSync(r.filePath, img.toPNG()); shell.showItemInFolder(r.filePath); return true;
    }
    const pdf = await win.webContents.printToPDF({ printBackground: true, pageSize: { width: w / 96, height: h / 96 }, margins: { marginType: 'none' }, preferCSSPageSize: false });
    if (kind === 'print') {
      const tmp = path.join(app.getPath('temp'), name + '-' + Date.now() + '.pdf');
      fs.writeFileSync(tmp, pdf); shell.openPath(tmp); return true;
    }
    const r = await dialog.showSaveDialog(mainWin, { title: 'Enregistrer le planning en PDF', defaultPath: name + '.pdf', filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (r.canceled || !r.filePath) return false;
    fs.writeFileSync(r.filePath, pdf); shell.showItemInFolder(r.filePath); return true;
  } finally { win.destroy(); }
}

// ---------------------------------------------------------------- Aide (fenêtre type .chm + guide PDF)
let helpWin = null;
function openHelp(page) {
  if (helpWin && !helpWin.isDestroyed()) {
    helpWin.webContents.send('help:page', page || 'accueil');
    if (helpWin.isMinimized()) helpWin.restore();
    helpWin.show(); helpWin.focus(); return;
  }
  const wa = screen.getPrimaryDisplay().workArea;
  helpWin = new BrowserWindow({
    width: Math.min(1180, wa.width - 60), height: Math.min(820, wa.height - 60), minWidth: 720, minHeight: 480,
    title: 'Aide — Mes Tâches', icon: ICON, show: false, autoHideMenuBar: true, backgroundColor: '#f3f5f9', webPreferences: webPrefs()
  });
  helpWin.removeMenu();
  helpWin.loadFile(path.join(__dirname, 'renderer', 'help', 'help.html'), { hash: 'page=' + (page || 'accueil') });
  helpWin.once('ready-to-show', () => helpWin.show());
  helpWin.on('closed', () => { helpWin = null; });
  helpWin.webContents.setWindowOpenHandler(({ url }) => { openExternalSafe(url); return { action: 'deny' }; });
}
function buildGuideHTML() {
  const HELP = require('./renderer/help/content.js');
  const imgBase = require('url').pathToFileURL(path.join(__dirname, 'renderer', 'help', 'img')).href;
  const css = fs.readFileSync(path.join(__dirname, 'renderer', 'styles.css'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'renderer', 'help', 'help.css'), 'utf8');
  const depth = (p) => { let d = 0; let x = p; while (x && x.parent) { d++; x = HELP.byId[x.parent]; } return d; };
  const toc = HELP.order.map((id) => { const p = HELP.byId[id]; return `<div class="gtoc d${depth(p)}"><a href="#${id}">${p.title}</a></div>`; }).join('');
  const body = HELP.order.map((id) => {
    const p = HELP.byId[id];
    const lvl = depth(p) === 0 ? 'part' : 'chap';
    return `<section class="gsec ${lvl}" id="${id}"><h1>${p.title}</h1>${HELP.render(p.html, 'pdf', imgBase)}</section>`;
  }).join('');
  const date = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  return `<!DOCTYPE html><html lang="fr" data-theme="light"><head><meta charset="utf-8"><title>Guide utilisateur — Mes Tâches</title><style>${css}</style><style>
  html,body{height:auto;overflow:visible;background:#fff;display:block}
  body{font-size:11pt}
  .cover{height:250mm;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;padding:0 18mm;page-break-after:always;background:linear-gradient(160deg,#eef3ff,#fff 60%)}
  .cover img{width:90px;height:90px;margin-bottom:24px}
  .cover h1{font-size:40pt;margin:0;color:#172033}.cover h2{font-size:18pt;font-weight:400;color:#475569;margin:10px 0 40px;border:0}
  .cover p{color:#66748f}
  .gtocw{page-break-after:always;padding:0 4mm}.gtocw h1{font-size:22pt}
  .gtoc{padding:3px 0;border-bottom:1px dotted #cbd5e1}.gtoc a{color:#172033;text-decoration:none;border:0}
  .gtoc.d0{font-weight:700;margin-top:10px;font-size:12pt}.gtoc.d1{padding-left:16px}.gtoc.d2{padding-left:32px;font-size:10pt}
  .gsec{padding:0 4mm}.gsec.part{page-break-before:always}.gsec.part h1{font-size:24pt;color:#2563eb;border-bottom:3px solid #2563eb;padding-bottom:6px}
  .gsec.chap{page-break-before:always}.gsec.chap h1{font-size:18pt}
  .doc figure img,.gsec figure img{max-width:100%;max-height:120mm;border:1px solid #d3dbe8;border-radius:6px}
  .gsec figure.small img{max-width:70mm}
  .gsec table,.gsec figure,.gsec details,.gsec .tip,.gsec .warn{page-break-inside:avoid}
  .gsec details>*{display:block}
  </style></head><body>
  <div class="cover"><img src="${require('url').pathToFileURL(path.join(__dirname, 'assets', 'icon.png')).href}"><h1>Mes Tâches</h1><h2>Guide utilisateur</h2><p>Version ${app.getVersion()} — ${date}</p></div>
  <div class="gtocw"><h1>Sommaire</h1>${toc}</div>
  <div class="doc">${body}</div></body></html>`;
}
async function makeGuidePDF() {
  const file = path.join(BASE_DIR, 'cache', 'guide.html');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buildGuideHTML().replace(/<details>/g, '<details open>'), 'utf8');
  const win = new BrowserWindow({ show: false, width: 1000, height: 1400, webPreferences: { sandbox: true, contextIsolation: true } });
  try {
    await win.loadFile(file);
    await new Promise((r) => setTimeout(r, 500));
    return await win.webContents.printToPDF({
      printBackground: true, pageSize: 'A4', margins: { top: 0.6, bottom: 0.7, left: 0.6, right: 0.6 },
      displayHeaderFooter: true, headerTemplate: '<div></div>',
      footerTemplate: '<div style="width:100%;font-size:8px;color:#94a3b8;padding:0 14mm;display:flex;justify-content:space-between;font-family:Segoe UI,sans-serif"><span>Mes Tâches — Guide utilisateur</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>'
    });
  } finally { win.destroy(); }
}
/** Document PDF à partir d'un HTML fourni par la fenêtre (feuille d'absence…). */
async function htmlToPDF(html) {
  const file = path.join(BASE_DIR, 'cache', 'doc-' + uid() + '.html');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html, 'utf8');
  const win = new BrowserWindow({ show: false, width: 900, height: 1270, webPreferences: { sandbox: true, contextIsolation: true, javascript: false } });
  try {
    await win.loadFile(file);
    await new Promise((r) => setTimeout(r, 300));
    return await win.webContents.printToPDF({ printBackground: true, pageSize: 'A4', preferCSSPageSize: true, margins: { marginType: 'none' } });
  } finally { win.destroy(); try { fs.unlinkSync(file); } catch (_) { /* ignore */ } }
}
ipcMain.handle('pdf:save', async (_e, job) => {
  job = job || {};
  const pdf = await htmlToPDF(String(job.html || ''));
  if (TEST_ENV('MT_OUT')) { const f = path.join(TEST_ENV('MT_OUT'), (job.name || 'document') + '.pdf'); fs.writeFileSync(f, pdf); return { ok: true, file: f, size: pdf.length }; }
  const r = await dialog.showSaveDialog(mainWin, { title: job.title || 'Enregistrer le document', defaultPath: (job.name || 'document').replace(/[\\/:*?"<>|]+/g, '_') + '.pdf', filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (r.canceled || !r.filePath) return { ok: false, canceled: true };
  fs.writeFileSync(r.filePath, pdf); shell.openPath(r.filePath);
  return { ok: true, file: r.filePath };
});
ipcMain.on('help:open', (_e, page) => openHelp(page));
ipcMain.on('help:close', () => { if (helpWin && !helpWin.isDestroyed()) helpWin.close(); });
ipcMain.handle('help:pdf', async () => {
  const r = await dialog.showSaveDialog(helpWin || mainWin, { title: 'Enregistrer le guide utilisateur', defaultPath: 'Guide_utilisateur_Mes_Taches.pdf', filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, await makeGuidePDF()); shell.openPath(r.filePath); return true;
});

// ---------------------------------------------------------------- IPC
ipcMain.handle('data:get', () => publicData());
ipcMain.handle('data:save', (_e, payload) => {
  if (!payload || typeof payload !== 'object') return false;
  const prevSettings = JSON.stringify(db.settings);
  const wasDone = new Set(db.tasks.filter((t) => t.done).map((t) => t.id));
  if (Array.isArray(payload.tasks)) {
    db.tasks = payload.tasks;
    onTasksCompleted(db.tasks.filter((t) => t.done && !wasDone.has(t.id)));
    schedulePush();
  }
  if (Array.isArray(payload.links)) db.links = payload.links;
  if (Array.isArray(payload.docs)) db.docs = payload.docs;
  if (Array.isArray(payload.contacts)) db.contacts = payload.contacts;
  if (Array.isArray(payload.absences)) db.absences = payload.absences;
  if (Array.isArray(payload.proposals)) db.proposals = payload.proposals;
  if (payload.settings && typeof payload.settings === 'object') {
    const sh = db.settings.shared || {};
    db.settings = deepMerge(defaultData().settings, payload.settings);
    // l'activation du partage est gérée ici, jamais par la fenêtre
    db.settings.shared = { ...db.settings.shared, enabled: !!sh.enabled, folder: sh.folder || '' };
  }
  saveData();
  if (prevSettings !== JSON.stringify(db.settings)) { applyAutoStart(); scheduleOutlook(); applyWidgetSetting(); registerShortcut(); }
  // informe l'autre fenêtre (principale <-> widget)
  const sender = _e.sender;
  for (const w of [mainWin, widgetWin]) if (w && !w.isDestroyed() && w.webContents !== sender) w.webContents.send('data-changed', publicData());
  updateTray();
  return true;
});
ipcMain.handle('outlook:openmail', (_e, id) => openMail(id));
ipcMain.handle('outlook:push', async () => { const r = await pushToOutlook(); broadcast(); return r; });
ipcMain.handle('ics:export', async () => {
  const r = await dialog.showSaveDialog(mainWin, { title: 'Exporter les échéances (.ics)', defaultPath: 'Mes_taches_echeances.ics', filters: [{ name: 'Calendrier iCalendar', extensions: ['ics'] }] });
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, buildICS(), 'utf8'); shell.showItemInFolder(r.filePath); return true;
});
ipcMain.handle('quick:add', (_e, task) => {
  if (!task || !task.title) return false;
  if (task.newThemeName) {
    const pal = ['#3b82f6', '#f59e0b', '#10b981', '#a855f7', '#ef4444', '#14b8a6', '#ec4899', '#84cc16', '#f97316', '#6366f1', '#06b6d4', '#eab308'];
    const th = { id: 'th-' + U.uid(), name: task.newThemeName, color: pal[db.settings.themes.length % pal.length] };
    db.settings.themes.push(th); task.theme = th.id; delete task.newThemeName;
  }
  const priv = SH_ON() && !!(db.settings.shared || {}).privateDefault;
  db.tasks.push({ id: U.uid(), description: '', theme: '', start: localISODate(new Date()), progress: 0, done: false, archived: false, priority: 0, tags: [], createdAt: new Date().toISOString(), source: 'manuel', ...(priv ? { private: true } : {}), ...task });
  saveData(); broadcast();
  if (quickWin && !quickWin.isDestroyed()) quickWin.hide();
  return true;
});
ipcMain.on('quick:hide', () => { if (quickWin && !quickWin.isDestroyed()) quickWin.hide(); });
ipcMain.handle('shortcut:status', () => shortcutStatus);
ipcMain.handle('gantt:export', (_e, job) => exportGantt(job));
ipcMain.handle('file:pick', async (_e, folder) => {
  const r = await dialog.showOpenDialog(mainWin, { properties: folder ? ['openDirectory'] : ['openFile', 'multiSelections'] });
  return r.canceled ? [] : r.filePaths;
});
ipcMain.handle('info', () => ({ dataDir: BASE_DIR, portable: !!PORTABLE_DIR, version: app.getVersion(), platform: process.platform, user: WIN_USER, computer: COMPUTER }));

ipcMain.handle('excel:pick', async () => {
  const r = await dialog.showOpenDialog(mainWin, { title: 'Importer un fichier Excel', properties: ['openFile'], filters: [{ name: 'Excel / CSV', extensions: ['xlsx', 'xlsm', 'xls', 'csv', 'ods'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  try { return await readWorkbook(r.filePaths[0]); } catch (e) { return { error: 'Lecture impossible : ' + e.message }; }
});
ipcMain.handle('excel:template', async () => {
  const r = await dialog.showSaveDialog(mainWin, { title: 'Enregistrer le modèle Excel', defaultPath: 'Modele_taches.xlsx', filters: [{ name: 'Excel', extensions: ['xlsx'] }] });
  if (r.canceled || !r.filePath) return false;
  writeTemplate(r.filePath); shell.showItemInFolder(r.filePath); return true;
});
ipcMain.handle('excel:export', async () => {
  const r = await dialog.showSaveDialog(mainWin, { title: 'Exporter les tâches', defaultPath: 'Mes_taches_' + localISODate(new Date()) + '.xlsx', filters: [{ name: 'Excel', extensions: ['xlsx'] }] });
  if (r.canceled || !r.filePath) return false;
  exportTasksXlsx(r.filePath); shell.showItemInFolder(r.filePath); return true;
});
ipcMain.handle('backup:export', async () => {
  const r = await dialog.showSaveDialog(mainWin, { title: 'Exporter une sauvegarde', defaultPath: 'MesTaches_sauvegarde_' + localISODate(new Date()) + '.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, JSON.stringify(publicData(), null, 2), 'utf8'); return true;
});
ipcMain.handle('backup:import', async () => {
  const r = await dialog.showOpenDialog(mainWin, { title: 'Restaurer une sauvegarde', properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (r.canceled || !r.filePaths[0]) return { ok: false };
  try {
    const raw = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8'));
    if (!Array.isArray(raw.tasks)) throw new Error('Fichier non reconnu');
    writeNow();
    fs.copyFileSync(DATA_FILE, DATA_FILE + '.avant-restauration');
    if (SH_ON()) {
      // version partagée : seules les données personnelles sont restaurées (l'équipe n'est pas modifiée)
      const keep = { ...db.settings };
      const ids = new Set(db.tasks.map((t) => t.id));
      db.tasks = [...db.tasks.filter((t) => !t.private), ...raw.tasks.filter((t) => t.private || !ids.has(t.id)).map((t) => ({ ...t, private: true }))];
      db.links = [...db.links.filter((l) => l.common), ...(raw.links || []).filter((l) => !l.common)];
      db.meetings = raw.meetings || [];
      db.settings = deepMerge(defaultData().settings, raw.settings || {});
      for (const k of [...Object.keys(SHARED_SETTINGS), 'shared', 'me']) db.settings[k] = keep[k];
    } else {
      db.tasks = raw.tasks; db.links = raw.links || []; db.meetings = raw.meetings || []; db.docs = raw.docs || []; db.contacts = raw.contacts || []; db.absences = raw.absences || [];
      db.settings = deepMerge(defaultData().settings, raw.settings || {});
    }
    db.reminderLog = {};
    saveData(); broadcast(); applyWidgetSetting(); scheduleOutlook();
    return { ok: true };
  } catch (e) { return { ok: false, error: e.message }; }
});

// ---- version partagée : activation, historique, corbeille
const stripMeta = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => k[0] !== '_'));
ipcMain.handle('shared:info', () => sharedInfo());
ipcMain.handle('shared:probe', (_e, folder) => SharedSpace.probe(String(folder || '')));
ipcMain.handle('shared:pick', async () => {
  const r = await dialog.showOpenDialog(mainWin, { title: 'Dossier commun de l\'équipe', properties: ['openDirectory', 'createDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});
/**
 * Active la version partagée.
 * opts : { folder, shareTasks, shareLinks } — les documents utiles et le carnet d'adresses sont toujours communs.
 */
ipcMain.handle('shared:enable', async (_e, opts) => {
  opts = opts || {};
  const folder = String(opts.folder || '').trim();
  const pr = await SharedSpace.probe(folder);
  if (!pr.ok) return pr;
  writeNow();
  const me = identity();
  if (!pr.initialized) {
    try { await SharedSpace.create(folder, db.settings, me.name); } catch (e) {
      if (e.code !== 'EEXIST') return { ok: false, error: e.message };
      pr.initialized = true; // créé au même moment par un collègue : on le rejoint
    }
  }
  // tâches : privées sauf si l'utilisateur choisit de les partager ; les mails restent toujours privés
  for (const t of db.tasks) {
    if (t.mailId || t.source === 'mail' || !opts.shareTasks) t.private = true; // une tâche déjà privée le reste
  }
  for (const l of db.links) { if (opts.shareLinks) l.common = true; }
  const mine = { tasks: db.tasks, links: db.links, docs: db.docs, contacts: db.contacts, absences: db.absences || [] };
  const localThemes = db.settings.themes || [];
  db.settings.shared = { ...(db.settings.shared || {}), enabled: true, folder };
  openShared(true);
  await space.poll();
  const v = space.view();
  if (pr.initialized) {
    // rejoindre : l'équipe, la hiérarchie et les groupes viennent du dossier commun ;
    // les thèmes sont fusionnés (même nom → même thème)
    const shared = v.settings.themes || [];
    const remap = {};
    const themes = [...shared];
    for (const th of localThemes) {
      if (themes.some((x) => x.id === th.id)) continue;
      const same = themes.find((x) => U.norm(x.name) === U.norm(th.name));
      if (same) remap[th.id] = same.id; else themes.push(th);
    }
    const fix = (o) => { if (o && remap[o.theme]) o.theme = remap[o.theme]; };
    mine.tasks.forEach(fix); mine.links.forEach(fix); mine.docs.forEach(fix);
    for (const k of Object.keys(SHARED_SETTINGS)) if (v.settings[k] !== undefined) db.settings[k] = v.settings[k];
    db.settings.themes = themes;
    // carnet : pas de doublon (même adresse e-mail)
    const known = new Set(v.contacts.map((c) => String(c.email || '').toLowerCase()).filter(Boolean));
    mine.contacts = mine.contacts.filter((c) => !c.email || !known.has(String(c.email).toLowerCase()));
    db.settings.me = '';
  }
  const ids = (l) => new Set(l.map((x) => x.id));
  const tI = ids(mine.tasks), lI = ids(mine.links), dI = ids(mine.docs), cI = ids(mine.contacts), aI = ids(mine.absences);
  db.tasks = [...mine.tasks, ...v.tasks.filter((x) => !tI.has(x.id))];
  db.links = [...mine.links, ...v.links.filter((x) => !lI.has(x.id))];
  db.docs = [...mine.docs, ...v.docs.filter((x) => !dI.has(x.id))];
  db.contacts = [...mine.contacts, ...v.contacts.filter((x) => !cI.has(x.id))];
  db.absences = [...mine.absences, ...v.absences.filter((x) => !aI.has(x.id))];
  const id2 = identity(); if (id2.meId) db.settings.me = id2.meId;
  writeNow();
  rebuildShared();
  broadcast(); updateTray();
  return { ok: true, joined: pr.initialized, info: sharedInfo() };
});
/** Quitte la version partagée ; keepCopy : garder une copie personnelle des éléments communs. */
ipcMain.handle('shared:disable', (_e, keepCopy) => {
  if (!SH_ON()) return { ok: true };
  writeNow();
  const v = space.view();
  const pt = (db.personal || {}).tasks || {};
  const tIds = new Set(v.tasks.map((t) => t.id)), lIds = new Set(v.links.map((l) => l.id));
  const myTasks = db.tasks.filter((t) => t.private && !tIds.has(t.id));
  const myLinks = db.links.filter((l) => !l.common && !lIds.has(l.id));
  if (keepCopy) { // la vue actuelle contient déjà les réglages personnels de chaque élément
    db.tasks = db.tasks.map((t) => (t.private ? t : { ...stripMeta(t), private: true }));
    db.links = db.links.map((l) => { const x = stripMeta(l); delete x.common; return x; });
    db.docs = db.docs.map(stripMeta); db.contacts = db.contacts.map(stripMeta); db.absences = (db.absences || []).map(stripMeta);
  } else {
    db.tasks = myTasks; db.links = myLinks; db.docs = []; db.contacts = []; db.absences = [];
  }
  db.settings.shared = { ...(db.settings.shared || {}), enabled: false };
  db.proposals = [];
  db.personal = { tasks: {} };
  stopShared();
  writeNow(); broadcast(); updateTray();
  return { ok: true };
});
ipcMain.handle('shared:sync', async () => { if (SH_ON()) { if (saveTimer) writeNow(); await space.poll(); } return sharedInfo(); });
ipcMain.handle('shared:history', (_e, filter) => (SH_ON() ? space.history(filter || {}) : []));
ipcMain.handle('shared:trash', () => (SH_ON() ? space.trash() : []));
ipcMain.handle('shared:restore', async (_e, file) => {
  const id = identity();
  if (!SH_ON() || !id.isManager) return { ok: false, error: 'Réservé aux responsables' };
  try { return await space.restore(file, id); } catch (e) { return { ok: false, error: e.message }; }
});
ipcMain.handle('shared:purge', async (_e, file) => {
  const id = identity();
  if (!SH_ON() || !id.isManager) return { ok: false, error: 'Réservé aux responsables' };
  try { return await space.purge(file, id); } catch (e) { return { ok: false, error: e.message }; }
});
ipcMain.handle('shared:discardBlocked', async () => { if (!SH_ON()) return 0; const n = await space.discardBlocked(); rebuildShared(); broadcast(); return n; });
ipcMain.handle('shared:snapshots', () => (SH_ON() ? space.snapshots() : []));
ipcMain.handle('shared:restoreSnapshot', async (_e, file) => {
  const id = identity();
  if (!SH_ON() || !id.isManager) return { ok: false, error: 'Réservé aux responsables' };
  try { const n = await space.restoreMissing(file, id); rebuildShared(); broadcast(); return { ok: true, count: n }; } catch (e) { return { ok: false, error: e.message }; }
});
/** Entretien quotidien du dossier commun (par un responsable reconnu) et du fichier personnel. */
async function dailyMaintenance() {
  const live = new Set(db.tasks.map((t) => t.id));
  for (const id of Object.keys(db.reminderLog || {})) if (!live.has(id)) delete db.reminderLog[id];
  if (!SH_ON()) return;
  const id = identity();
  if (!id.isManager || !id.managersBound) return; // pas pendant la mise en place
  try { const r = await space.housekeeping(id); if (r && (r.snapshot || r.proposals || r.trash)) { rebuildShared(); broadcast(); } } catch (e) { console.error('Entretien du dossier commun', e); }
}
ipcMain.handle('shared:openfolder', () => { if (SH_ON()) shell.openPath(space.folder); return SH_ON(); });
ipcMain.handle('outlook:sync', async () => { const r = await syncOutlook(); broadcast(); return r; });
ipcMain.handle('link:open', (_e, link) => openLink(link));
ipcMain.handle('path:resolve', (_e, p) => resolveShortcut(p));
ipcMain.handle('contacts:pick', () => pickOutlookContacts());
ipcMain.handle('contacts:search', (_e, q) => searchOutlookContacts(q));
ipcMain.handle('mail:send', (_e, job) => sendDocMail(job || {}));
ipcMain.handle('doc:store', (_e, p) => { try { return { ok: true, path: storeDocument(p) }; } catch (e) { return { ok: false, error: e.message }; } });
ipcMain.handle('doc:info', (_e, p) => docInfo(p));
ipcMain.handle('doc:show', (_e, p) => { const f = expandEnv(p); if (!fs.existsSync(f)) return false; shell.showItemInFolder(f); return true; });
ipcMain.handle('link:pick', async (_e, type) => {
  const props = type === 'dossier' ? ['openDirectory'] : ['openFile'];
  const filters = type === 'appli' ? [{ name: 'Applications', extensions: ['exe', 'lnk', 'bat', 'cmd', 'url', 'appref-ms'] }, { name: 'Tous', extensions: ['*'] }] : [{ name: 'Tous', extensions: ['*'] }];
  const r = await dialog.showOpenDialog(mainWin, { properties: props, filters });
  return r.canceled ? null : r.filePaths[0];
});
// Raccourcis Bureau / menu Démarrer (avec la bonne icône et l'identifiant d'application pour les notifications)
ipcMain.handle('shortcut:create', (_e, where) => {
  if (process.platform !== 'win32') return { ok: false, error: 'Disponible uniquement sous Windows' };
  try {
    let icon = path.join(APP_DIR, 'MesTaches.ico');
    if (!fs.existsSync(icon)) { icon = path.join(BASE_DIR, 'MesTaches.ico'); try { fs.copyFileSync(path.join(__dirname, 'build', 'icon.ico'), icon); } catch (e) { /* ignore */ } }
    const exe = PORTABLE_FILE || process.execPath;
    const dirs = where === 'menu' ? [path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs')] : [app.getPath('desktop')];
    for (const d of dirs) shell.writeShortcutLink(path.join(d, 'Mes Tâches.lnk'), 'create', { target: exe, cwd: path.dirname(exe), icon, iconIndex: 0, appUserModelId: APP_ID, description: 'Mes Tâches — gestionnaire de tâches' });
    return { ok: true };
  } catch (e) { return { ok: false, error: e.message }; }
});
ipcMain.handle('path:isdir', (_e, p) => { try { return fs.statSync(p).isDirectory(); } catch (e) { return false; } });
ipcMain.handle('open:datadir',() => shell.openPath(BASE_DIR));
ipcMain.handle('reminders:test', () => { fireReminders([{ kind: 'task', id: 'test', title: 'Exemple de rappel', deadline: localISODate(new Date()), left: 0, progress: 50, color: '#3b82f6' }]); return true; });
ipcMain.handle('reminders:check', () => { checkReminders(true); return true; });

// Actions depuis la fenêtre de rappel
ipcMain.on('popup:action', (_e, { action, kind, id, minutes }) => {
  if (action === 'close') { if (popupWin) popupWin.close(); return; }
  if (action === 'open') { showMain(kind === 'meeting' ? 'gantt' : 'tasks'); if (kind === 'task' && mainWin) mainWin.webContents.send('focus-task', id); }
  const t = db.tasks.find((x) => x.id === id);
  if (action === 'done' && t) { U.completeTask(db, t); onTasksCompleted([t]); saveData(); broadcast(); }
  if (action === 'snooze' && t) { (db.reminderLog[id] = db.reminderLog[id] || {}).snoozeUntil = new Date(Date.now() + (minutes || 60) * 60000).toISOString(); saveData(); }
  pendingPopupItems = pendingPopupItems.filter((p) => !(p.id === id && p.kind === kind));
  if (!pendingPopupItems.length && popupWin) popupWin.close();
  else if (popupWin) popupWin.webContents.send('reminder-items', pendingPopupItems, false);
});
ipcMain.on('widget:open', (_e, view) => showMain(view));
ipcMain.on('widget:close', () => { db.settings.general.widget = false; saveData(); destroyWidget(); broadcast(); });

// ---------------------------------------------------------------- Cycle de vie
app.on('second-instance', () => showMain());
app.on('before-quit', () => { isQuitting = true; writeNow(); if (SH_ON()) space.writeCache(); });
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', (e) => { /* reste dans la zone de notification */ });

app.whenReady().then(() => {
  if (TEST_ENV('MT_GUIDE')) return;
  loadData();
  openShared();
  dailyBackup();
  createTray();
  const hidden = process.argv.includes('--hidden') || db.settings.general.startHidden;
  createMainWindow(!hidden);
  applyWidgetSetting();
  applyAutoStart();
  scheduleOutlook();
  registerShortcut();
  if (db.settings.outlook.enabled) setTimeout(() => syncOutlook().then(broadcast), 4000);
  setTimeout(() => checkReminders(false), 6000);
  setInterval(() => checkReminders(false), 60000);
  // changement de jour → rafraîchir l'affichage
  let lastDay = localISODate(new Date());
  autoArchive();
  setInterval(() => { const d = localISODate(new Date()); if (d !== lastDay) { lastDay = d; dailyBackup(); autoArchive(); dailyMaintenance(); broadcast(); } }, 60000);
  setTimeout(dailyMaintenance, 60000);
});

// ---------------------------------------------------------------- Génération du guide PDF (outil de compilation)
if (TEST_ENV('MT_GUIDE')) {
  app.whenReady().then(async () => {
    try { fs.writeFileSync(process.env.MT_GUIDE, await makeGuidePDF()); console.log('GUIDE OK', process.env.MT_GUIDE); } catch (e) { console.error('GUIDE ERREUR', e); }
    isQuitting = true; app.exit(0);
  });
}

// ---------------------------------------------------------------- Auto-test (développement uniquement)
// Scénario de test externe (développement) : MT_SCRIPT=chemin/vers/script.js
if (TEST_ENV('MT_SCRIPT')) {
  app.whenReady().then(() => setTimeout(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    mainWin.show();
    mainWin.webContents.on('console-message', (e, lvl, msg) => { const m = e.message ?? msg; const bad = e.level ? /warn|error/.test(e.level) : lvl >= 2; if (bad || /TEST/.test(m)) console.log('[renderer]', m); });
    const ctx = { app, wait, mainWin, db: () => db, space: () => space, sharedInfo,
      js: (c) => mainWin.webContents.executeJavaScript(c),
      shot: async (name) => fs.writeFileSync(path.join(process.env.MT_OUT || '.', name + '.png'), (await mainWin.webContents.capturePage()).toPNG()) };
    try { await require(process.env.MT_SCRIPT)(ctx); } catch (e) { console.log('[SCRIPT ERROR]', e && e.stack || e); }
    writeNow(); if (SH_ON()) space.writeCache();
    await wait(300); app.exit(0);
  }, 2500));
}
if (TEST_ENV('MT_SHOT')) {
  app.whenReady().then(() => setTimeout(async () => {
    const out = process.env.MT_SHOT;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const shot = async (w, name) => fs.writeFileSync(path.join(out, name + '.png'), (await w.webContents.capturePage()).toPNG());
    mainWin.show();
    mainWin.webContents.on('console-message', (e, lvl, msg) => { const m = e.message ?? msg; const bad = e.level ? /warn|error/.test(e.level) : lvl >= 2; if (bad || /TEST/.test(m)) console.log('[renderer]', m); });
    const js = (c) => mainWin.webContents.executeJavaScript(c);
    for (const v of ['tasks', 'myday', 'kanban', 'calendar', 'gantt', 'stats', 'config']) {
      mainWin.webContents.send('navigate', v);
      await wait(700);
      await js(`tip.hidden = true`);
      await shot(mainWin, v);
    }
    // ---- liens : affichage personnalisable
    mainWin.webContents.send('navigate', 'links'); await wait(500); await shot(mainWin, 'links');
    const lt = await js(`(() => {
      const out = {}; const v = lv();
      const first = linkGroups()[0].id, last = linkGroups().slice(-1)[0].id;
      moveGroup(last, 'start'); out.moved = linkGroups()[0].id === last;
      moveGroup(last, linkGroups()[1].id); out.swap = linkGroups()[1].id === last;
      v.alias[first] = 'Mes dossiers'; v.title = 'Mes accès'; v.size = 'compact'; v.showTarget = false; v.collapsed = [last];
      D.links[0].hidden = true; D.links[1].showTarget = true; D.links[1].icon = '⭐'; save(); renderLinks();
      out.h1 = document.querySelector('#view-links h1').textContent;
      out.nav = document.querySelector('.nav[data-view="links"]').textContent.trim();
      out.alias = document.querySelector('.lgroup .gname').textContent;
      out.hiddenGone = !document.querySelector('.link[data-id="' + D.links[0].id + '"]');
      out.smalls = document.querySelectorAll('.link .ln small').length;
      out.collapsed = !!document.querySelector('.lgroup.coll');
      return out; })()`);
    console.log('[TEST links]', JSON.stringify(lt));
    await wait(300); await shot(mainWin, 'links-custom');
    await js(`openLinksLook()`); await wait(300); await shot(mainWin, 'links-look'); await js(`lvPop.hidden = true`);
    await js(`(() => { const h = document.querySelectorAll('.lgroup h3')[1]; const r = h.getBoundingClientRect(); openGroupMenu(h.parentElement.dataset.theme, r.left + 40, r.bottom); })()`); await wait(300); await shot(mainWin, 'links-gmenu'); await js(`hideCtx()`);
    await js(`(() => { const v = lv(); v.size = 'mini'; v.cols = 4; v.showHidden = true; save(); renderLinks(); })()`); await wait(300); await shot(mainWin, 'links-mini');
    await js(`(() => { D.settings.linksView = JSON.parse(JSON.stringify(LV_DEF)); delete D.links[0].hidden; delete D.links[1].showTarget; delete D.links[1].icon; save(); renderLinks(); })()`);
    // ---- colonnes libres : glisser un encart sous un autre / en bas d'une autre colonne
    mainWin.setSize(1100, 900); await wait(300);
    const mz = await js(`(async () => {
      const out = {};
      const th = (id, name, color) => { if (!D.settings.themes.find(t => t.id === id)) D.settings.themes.push({ id, name, color }); };
      th('th-cssct', 'CSSCT', '#ef4444'); th('th-log', 'Logiciel', '#14b8a6');
      const mk = (theme, n, type) => { for (let i = 0; i < n; i++) D.links.push({ id: 'mz-' + theme + i, name: theme.slice(3) + ' ' + (i + 1), type: type || 'web', target: 'https://exemple.fr/' + theme + i, theme }); };
      mk('th-work', 7); mk('th-admin', 2, 'appli'); mk('th-tools', 2); mk('th-perso', 1, 'dossier'); mk('th-cssct', 3, 'dossier'); mk('th-log', 10, 'appli');
      D.settings.linksView = { width: 400 }; save(); renderLinks();
      const cols = () => [...document.querySelectorAll('#links-grid .lcol')].map(c => [...c.querySelectorAll(':scope > .lgroup .gname')].map(x => x.textContent));
      out.ncol = LINK_NCOL; out.before = cols(); out.showTarget = lv().showTarget; out.smalls = document.querySelectorAll('.link .ln small').length;
      const drag = (fromId, toEl, below) => {
        const h = document.querySelector('.lgroup[data-theme="' + fromId + '"] h3');
        const dt = new DataTransfer();
        h.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
        toEl.scrollIntoView({ block: 'center' }); const r = toEl.getBoundingClientRect(); const x = r.left + r.width / 2, y = below ? r.bottom - 3 : r.top + 3;
        const t = document.elementFromPoint(x, y);
        t.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
        t.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
        h.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
      };
      // Personnel sous Administratif (en haut de l'encart Outils/CSSCT de la colonne de droite)
      const adm = document.querySelector('.lgroup[data-theme="th-admin"]');
      const nextOfAdm = adm.nextElementSibling;
      drag('th-perso', nextOfAdm.classList.contains('lgroup') ? nextOfAdm : adm.parentElement.querySelector('.lcol-end'), false);
      out.step1 = cols();
      const adm2 = document.querySelector('.lgroup[data-theme="th-perso"]'); const nx = adm2.nextElementSibling;
      drag('th-cssct', nx.classList.contains('lgroup') ? nx : adm2.parentElement.querySelector('.lcol-end'), false);
      out.step2 = cols();
      // Logiciel en bas de la colonne de droite
      drag('th-log', document.querySelectorAll('#links-grid .lcol-end')[1], true);
      out.step3 = cols();
      out.colOf = lv().colOf;
      return out; })()`);
    console.log('[TEST masonry]', JSON.stringify(mz));
    await js(`document.querySelector('#links-grid').scrollIntoView({ block: 'start' })`); await wait(300); await shot(mainWin, 'links-masonry');
    await js(`(() => { const r = document.querySelector('.lgroup[data-theme="th-log"] h3'); const dt = new DataTransfer(); r.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt })); const c = document.querySelector('.lcol'); document.querySelector('#view-links').scrollTop = 0; c.scrollIntoView({ block: 'start' }); const b = c.getBoundingClientRect(); const t = document.elementFromPoint(b.left + 30, b.top + 5); t.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: b.left + 30, clientY: b.top + 5 })); })()`);
    await wait(200); await shot(mainWin, 'links-masonry-drag');
    await js(`document.querySelector('#links-grid').dispatchEvent(new DragEvent('dragend', { bubbles: true }))`);
    await js(`(() => { D.links = D.links.filter(l => !l.id.startsWith('mz-')); D.settings.themes = D.settings.themes.filter(t => !['th-cssct', 'th-log'].includes(t.id)); D.settings.linksView = {}; save(); renderLinks(); })()`);
    mainWin.setSize(1500, 950);
    await js(`editLink(D.links[1])`); await wait(500); await shot(mainWin, 'links-edit'); await js(`closeModal()`);
    // ---- documents utiles + carnet d'adresses
    fs.writeFileSync(path.join(out, 'Procédure qualité.pdf'), 'x'.repeat(250000));
    const dt = await js(`(() => {
      const out = {};
      D.contacts = []; D.docs = [];
      out.parsed = parseAddresses('Marie Dupont <marie.dupont@exemple.fr>; paul.martin@exemple.fr, n\\'importe quoi\\nJean Lefèvre jean.lefevre@exemple.fr');
      const r1 = upsertContacts(out.parsed, 'manuel'); const r2 = upsertContacts([{ name: 'Marie D.', email: 'MARIE.DUPONT@exemple.fr', title: 'Qualité' }], 'outlook');
      out.upsert = [r1.added, r2.added, r2.updated, D.contacts.length, D.contacts[0].title];
      Object.assign(D.contacts[0], { fav: true, group: 'Qualité', dept: 'Direction qualité' }); D.contacts[1].group = 'Qualité'; D.contacts[2].title = 'Responsable achats';
      upsertContacts([{ name: 'Sophie Bernard', email: 'sophie.bernard@exemple.fr', title: 'Acheteuse', dept: 'Achats', company: 'Exemple SA' }, { name: 'Direction', email: 'direction@exemple.fr', list: true }], 'outlook');
      D.docs.push({ id: 'doc-1', name: 'Procédure qualité', file: ${JSON.stringify(path.join(out, 'Procédure qualité.pdf'))}, url: 'https://intranet.exemple.fr/qualite/procedure', theme: 'th-work', description: 'Version 4 — validée', fav: true, createdAt: new Date().toISOString(), sent: [{ at: new Date().toISOString(), to: ['Marie Dupont'] }] });
      D.docs.push({ id: 'doc-2', name: 'Note de frais', file: 'C:\\\\Modeles\\\\Note de frais.xlsx', url: '', theme: 'th-admin', description: '', createdAt: new Date().toISOString(), sent: [] });
      D.docs.push({ id: 'doc-3', name: 'Portail RH', file: '', url: 'https://rh.exemple.fr', theme: 'th-admin', description: 'Congés, fiches de paie', createdAt: new Date().toISOString(), sent: [] });
      commit();
      const c1 = composeMail([D.docs[0]], { attach: true, insertLink: true, insertPath: false }, {});
      const c2 = composeMail([D.docs[2]], { attach: false, insertLink: true, insertPath: false }, {});
      const c3 = composeMail([D.docs[0], D.docs[1]], { attach: true, insertLink: false, insertPath: true }, { 'doc-2': { path: 'C:\\\\Modeles\\\\Note de frais.xlsx' } });
      out.c1 = c1; out.c2 = c2.text; out.c3 = c3.text;
      return out; })()`);
    console.log('[TEST docs]', JSON.stringify(dt));
    const st = await js(`(async () => { const r = await api.docStore(D.docs[0].file); const i = await api.docInfo(r.path); return { r, exists: i.exists, size: i.size }; })()`);
    console.log('[TEST docstore]', JSON.stringify(st));
    console.log('[TEST mailhtml]', mailTextToHtml('Lien : https://a.fr/x?y=1\nEmplacement : \\\\srv\\partage\\doc.pdf\n<b>'));
    mainWin.webContents.send('navigate', 'docs'); await wait(500); await js(`DSEL.add('doc-1'); renderDocs()`); await wait(200); await shot(mainWin, 'docs');
    await js(`(() => { const b = document.querySelector('.doc-row[data-id="doc-1"] [data-da="quick"]'); const r = b.getBoundingClientRect(); openQuickSend([D.docs[0]], r.left, r.bottom + 4); })()`); await wait(300); await shot(mainWin, 'docs-quick'); await js(`hideCtx()`);
    await js(`openSendDocs([D.docs[0]])`); await wait(900);
    await js(`(() => { const m = document.querySelector('#modal'); m.querySelector('.sc [data-to]').click(); m.querySelectorAll('.sc [data-cc]')[2].click(); })()`); await wait(300); await shot(mainWin, 'docs-send');
    await js(`closeModal(); editDoc(D.docs[0])`); await wait(600); await shot(mainWin, 'docs-edit'); await js(`closeModal()`);
    mainWin.webContents.send('navigate', 'config'); await wait(400); await js(`CFG_TAB = 'carnet'; renderConfig()`); await wait(400); await shot(mainWin, 'config-carnet');
    const ct = await js(`(() => ({ tabs: document.querySelectorAll('#cfg-tabs button').length, visible: [...document.querySelectorAll('#cfg > .card')].filter(c => !c.hidden).map(c => c.querySelector('h2').textContent) }))()`);
    console.log('[TEST cfgtabs]', JSON.stringify(ct));
    await js(`CFG_TAB = 'tout'; renderConfig()`);
    if (process.env.MT_SHOT_LINKS) { app.exit(0); return; }
    // ---- équipe
    mainWin.webContents.send('navigate', 'tasks'); await wait(400);
    await js(`(() => { const p = D.tasks.find(t => t.id === 'proj'); editTask(p); })()`); await wait(700); await shot(mainWin, 'modal-subs'); await js(`closeModal()`);
    await js(`TF.person = 'm2'; renderTasks()`); await wait(300); await shot(mainWin, 'tasks-person'); await js(`TF.person = ''; renderTasks(); tip.hidden = true`);
    mainWin.webContents.send('navigate', 'kanban'); await wait(300); await js(`KB.group = 'personne'; renderKanban()`); await wait(400); await shot(mainWin, 'kanban-team'); await js(`KB.group = 'statut'`);
    mainWin.webContents.send('navigate', 'gantt'); await wait(300); await js(`G.group = 'person'; renderGantt(); tip.hidden = true`); await wait(400); await shot(mainWin, 'gantt-team'); await js(`G.group = 'none'; renderGantt()`);
    mainWin.webContents.send('navigate', 'config'); await wait(400); await js(`document.querySelector('#cf-team').scrollIntoView()`); await wait(300); await shot(mainWin, 'config-team');
    const tt = await js(`(async () => {
      const out = {};
      const p = D.tasks.find(t => t.id === 'proj'); const kids = D.tasks.filter(t => t.parentId === 'proj');
      out.parentProgressBefore = p.progress;
      kids[0].progress = 100; kids[0].done = true; commit(); out.afterOneDone = p.progress;
      kids.forEach(k => { k.done = true; k.progress = 100; }); commit(); out.parentAutoDone = p.done;
      kids[1].done = false; kids[1].progress = 40; commit(); out.parentReopened = !p.done; out.progressNow = p.progress;
      const r = U.parseQuick('Relancer fournisseur demain +Paul +SB !!', D.settings); out.quick = r.assignees.map(id => memberName(id));
      const sh = { headers: ['Tâche', 'Responsable', 'Tâche parente', 'Échéance'], rows: [{ 'Tâche': 'Lot A', 'Responsable': 'Marie Dupont', 'Tâche parente': '', 'Échéance': '2026-12-20' }, { 'Tâche': 'A1', 'Responsable': 'Paul et Nouvelle Personne', 'Tâche parente': 'Lot A', 'Échéance': '2026-12-10' }] };
      const map = detectColumns(sh.headers); out.map = map; out.build = buildImport(sh, map).map(x => [x.title, x.people, x.parentTitle]);
      undo(); undo(); undo();
      return JSON.stringify(out);
    })()`);
    console.log('TEST team', tt);
    // ---- hiérarchie, note associée, thèmes
    const th = await js(`(async () => {
      const out = {};
      const t = D.tasks.find(x => x.title === 'Audit fournisseurs');
      await applyNote(t, true); commit();
      const n = noteTaskOf(t);
      out.note = n && { title: n.title, parent: n.parentId === t.id, assignees: n.assignees.map(memberName), deadline: n.deadline, taskDeadline: t.deadline, prio: n.priority };
      out.avatarsHtml = U.avatars(D.settings, n.assignees, 18).includes('Hiérarchie');
      const sub = D.tasks.find(x => x.id === 's3'); await applyNote(sub, true); commit();
      const n2 = noteTaskOf(sub); out.subNoteParent = n2 && n2.parentId; out.personHier = D.tasks.filter(x => personMatch(x, '__hier')).length;
      out.quickHier = U.parseQuick('Valider budget +Jean', D.settings).assignees.map(memberName);
      const before = D.settings.themes.length;
      quick.value = 'Contrôle qualité demain #Qualité'; quickPreview(); quick.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      out.themeCreated = D.settings.themes.length - before; out.themeName = D.settings.themes[D.settings.themes.length - 1].name;
      return JSON.stringify(out);
    })()`);
    console.log('TEST hier', th);
    mainWin.webContents.send('navigate', 'tasks'); await wait(400); await js(`TF.person=''; renderTasks(); document.querySelector('#task-list').scrollTop = 99999; tip.hidden = true`); await wait(300); await shot(mainWin, 'tasks-note');
    await js(`editTask(D.tasks.find(x => x.title === 'Audit fournisseurs'))`); await wait(600); await shot(mainWin, 'modal-hier');
    await js(`(() => { const s = document.querySelector('#f-theme'); s.value = '__newtheme'; s.dispatchEvent(new Event('change', { bubbles: true })); setTimeout(() => { document.querySelector('#nt-name').value = 'Sécurité'; }, 100); })()`); await wait(500); await shot(mainWin, 'theme-dialog');
    await js(`document.querySelector('.modal-bg[style*="70"] [data-k="ok"]').click()`); await wait(400);
    console.log('TEST themeDialog', await js(`JSON.stringify({ sel: document.querySelector('#f-theme').selectedOptions[0].textContent, n: D.settings.themes.length })`));
    await js(`closeModal()`);
    mainWin.webContents.send('navigate', 'config'); await wait(400); await js(`document.querySelector('#cf-hier').scrollIntoView()`); await wait(300); await shot(mainWin, 'config-hier');
    mainWin.webContents.send('navigate', 'kanban'); await wait(300); await js(`KB.group = 'personne'; renderKanban()`); await wait(400); await shot(mainWin, 'kanban-hier'); await js(`KB.group = 'statut'`);
    await js(`document.querySelector('#view-config').scrollTop = 99999`); await wait(300); await shot(mainWin, 'config2');
    await js(`document.querySelector('#view-config').scrollTop = 1500`); await wait(300); await shot(mainWin, 'config3');
    // fiche tâche récurrente, onglet récurrence
    mainWin.webContents.send('navigate', 'tasks'); await wait(400);
    await js(`(() => { const t = D.tasks.find(t => t.recur && t.recur.enabled); editTask(t); setTimeout(() => document.querySelector('[data-tab="recur"]').click(), 100); })()`);
    await wait(600); await shot(mainWin, 'modal-recur');
    await js(`document.querySelector('[data-tab="steps"]').click()`); await wait(300); await shot(mainWin, 'modal-steps');
    await js(`closeModal()`);
    // sélection multiple
    await js(`(() => { [...document.querySelectorAll('#task-list .task-row')].slice(1, 4).forEach(r => SEL.add(r.dataset.id)); EXPANDED.add([...document.querySelectorAll('#task-list .task-row')][0].dataset.id); renderTasks(); document.querySelector('#quick-in').value = 'Relancer devis vendredi 10h #Travail @fournisseur !!! chaque mois'; quickPreview(); })()`);
    await wait(400); await shot(mainWin, 'tasks-bulk');
    // tests logiques : récurrence + annuler
    const res = await js(`(() => {
      const t = D.tasks.find(t => t.recur && t.recur.enabled && !t.done);
      const n0 = D.tasks.length; const dl0 = t.deadline;
      setDone(t, true);
      const nt = D.tasks.find(x => x.id === t.recurSpawned);
      const r1 = { before: n0, after: D.tasks.length, prevDeadline: dl0, nextDeadline: nt && nt.deadline, nextStart: nt && nt.start, steps: nt && nt.steps.map(s => s.done) };
      return JSON.stringify(r1);
    })()`);
    console.log('TEST recurrence', res);
    await wait(500);
    const res2 = await js(`(() => { const n = D.tasks.length; undo(); return JSON.stringify({ before: n, afterUndo: D.tasks.length }); })()`);
    console.log('TEST undo', res2);
    // export du Gantt (PNG + PDF) sans boîte de dialogue
    mainWin.webContents.send('navigate', 'gantt'); await wait(600);
    await js(`exportGanttView('png')`); await wait(1500);
    await js(`exportGanttView('pdf')`); await wait(1500);
    // ajout rapide
    showQuickAdd(); await wait(1200);
    await quickWin.webContents.executeJavaScript(`q.value = 'Payer loyer le 5 chaque mois #Administratif !'; preview();`);
    await wait(300); await shot(quickWin, 'quickadd');
    await quickWin.webContents.executeJavaScript(`q.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))`);
    await wait(800);
    console.log('TEST quickadd', JSON.stringify(db.tasks.filter((t) => /loyer/.test(t.title)).map((t) => [t.title, t.deadline, t.priority, t.theme, U.recurLabel(t.recur)])));
    if (widgetWin) await shot(widgetWin, 'widget');
    // fenêtre d'aide : F1 sur le Gantt, puis recherche
    mainWin.webContents.send('navigate', 'gantt'); await wait(400);
    await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F1' }))`); await wait(1800);
    if (helpWin) {
      helpWin.setSize(1180, 820); await wait(400);
      await shot(helpWin, 'help-gantt');
      await helpWin.webContents.executeJavaScript(`document.querySelector('[data-tab="search"]').click(); document.querySelector('#s-q').value = 'RTT vendredi'; search(); document.querySelector('.s-r').click();`);
      await wait(600); await shot(helpWin, 'help-search');
      await helpWin.webContents.executeJavaScript(`document.querySelector('[data-tab="index"]').click(); document.querySelector('#idx-q').value = 'réc'; drawIndex(); go('recurrence');`);
      await wait(600); await shot(helpWin, 'help-index');
      const errs = await helpWin.webContents.executeJavaScript(`JSON.stringify({ pages: HELP.pages.length, imgsBroken: [...document.images].filter(i => !i.naturalWidth).map(i => i.src) })`);
      console.log('TEST help', errs);
    }
    quitApp();
  }, 3000));
}
