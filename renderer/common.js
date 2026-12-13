'use strict';
/* Utilitaires partagés (fenêtre principale, widget, rappels) */
(function () {
  const p2 = (n) => String(n).padStart(2, '0');
  const U = {
    uid: () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    iso: (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`,
    parse: (s) => {
      if (!s) return null;
      const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(s);
      return m ? new Date(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0) : null;
    },
    today: () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; },
    addDays: (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; },
    days: (a, b) => Math.round((new Date(b.getFullYear(), b.getMonth(), b.getDate()) - new Date(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000),
    mondayOf: (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); const wd = (x.getDay() + 6) % 7; x.setDate(x.getDate() - wd); return x; },
    weekNumber: (d) => {
      const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
      const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day);
      const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
      return Math.ceil(((t - y) / 86400000 + 1) / 7);
    },
    fmtDate: (s, opts) => { const d = typeof s === 'string' ? U.parse(s) : s; return d ? d.toLocaleDateString('fr-FR', opts || { day: '2-digit', month: 'short', year: 'numeric' }) : '—'; },
    fmtTime: (s) => { const d = new Date(s); return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); },
    hasTime: (s) => /T\d{2}:\d{2}/.test(s || ''),
    leftOf: (t) => (t && t.deadline ? U.days(new Date(), U.parse(t.deadline)) : null),
    leftLabel: (left) => {
      if (left === null || left === undefined) return 'Sans échéance';
      if (left < -1) return `En retard de ${-left} j`;
      if (left === -1) return 'En retard (hier)';
      if (left === 0) return 'Aujourd\'hui';
      if (left === 1) return 'Demain';
      return `J-${left}`;
    },
    status: (t, soon) => {
      if (t.done) return 'done';
      const l = U.leftOf(t);
      if (l === null) return 'none';
      if (l < 0) return 'late';
      if (l === 0) return 'today';
      if (l <= (soon ?? 3)) return 'soon';
      return 'ok';
    },
    norm: (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9%]+/g, ' ').trim(),
    themeOf: (settings, id) => (settings.themes || []).find((t) => t.id === id),
    hexA: (hex, a) => {
      const h = String(hex || '#64748b').replace('#', '');
      const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
      return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
    },
    applyAppearance: (settings) => U.applyDisplay(settings),
    chime: () => {
      try {
        const ctx = new AudioContext();
        [[880, 0], [1175, 0.16]].forEach(([f, t]) => {
          const o = ctx.createOscillator(); const g = ctx.createGain();
          o.type = 'sine'; o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
          g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
          g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + t + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.5);
          o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.55);
        });
        setTimeout(() => ctx.close(), 1200);
      } catch (e) { /* ignore */ }
    }
  };

  // ================================================================ Jours non travaillés
  const NW_TYPES = {
    weekend: { label: 'Week-end', color: '#64748b' },
    ferie: { label: 'Jour férié', color: '#ef4444' },
    vacances: { label: 'Vacances', color: '#22c55e' },
    repos: { label: 'Repos', color: '#06b6d4' },
    rtt: { label: 'RTT', color: '#a855f7' },
    autre: { label: 'Absence', color: '#f59e0b' }
  };
  U.NW_TYPES = NW_TYPES;
  function easter(y) { // algorithme de Meeus
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(y, month - 1, day);
  }
  const holCache = {};
  U.holidaysFR = (y, alsace) => {
    const key = y + (alsace ? 'A' : '');
    if (holCache[key]) return holCache[key];
    const e = easter(y);
    const list = {
      [`${y}-01-01`]: 'Jour de l\'An', [`${y}-05-01`]: 'Fête du Travail', [`${y}-05-08`]: 'Victoire 1945', [`${y}-07-14`]: 'Fête nationale',
      [`${y}-08-15`]: 'Assomption', [`${y}-11-01`]: 'Toussaint', [`${y}-11-11`]: 'Armistice', [`${y}-12-25`]: 'Noël',
      [U.iso(U.addDays(e, 1))]: 'Lundi de Pâques', [U.iso(U.addDays(e, 39))]: 'Ascension', [U.iso(U.addDays(e, 50))]: 'Lundi de Pentecôte'
    };
    if (alsace) { list[U.iso(U.addDays(e, -2))] = 'Vendredi saint'; list[`${y}-12-26`] = 'Saint-Étienne'; }
    return (holCache[key] = list);
  };
  // Règle fixe : chaque N semaines un jour donné, ou le n-ième jour X du mois
  function fixedMatch(f, d) {
    if (+f.weekday !== d.getDay()) return false;
    const st = U.parse(f.start); if (st && d < st) return false;
    const un = U.parse(f.until); if (un && d > un) return false;
    if (f.mode === 'mois') {
      const nth = +f.nth || 1;
      if (nth === -1) return U.addDays(d, 7).getMonth() !== d.getMonth();
      return Math.ceil(d.getDate() / 7) === nth;
    }
    const every = Math.max(1, +f.every || 1);
    if (every === 1 || !st) return true;
    const weeks = Math.round((U.mondayOf(d) - U.mondayOf(st)) / (7 * 86400000));
    return weeks % every === 0;
  }
  /** Renvoie {type,label,color} si la date n'est pas travaillée, sinon null. */
  U.nonWorking = (date, cal) => {
    cal = cal || {};
    const d = typeof date === 'string' ? U.parse(date) : date;
    if (!d) return null;
    const iso = U.iso(d);
    for (const p of cal.periods || []) {
      if (p.from && iso >= p.from && iso <= (p.to || p.from)) return { type: p.type, label: p.label || (NW_TYPES[p.type] || NW_TYPES.autre).label, color: (NW_TYPES[p.type] || NW_TYPES.autre).color };
    }
    if (cal.holidays !== false) {
      const h = U.holidaysFR(d.getFullYear(), cal.alsace)[iso];
      if (h) return { type: 'ferie', label: h, color: NW_TYPES.ferie.color };
    }
    for (const f of cal.fixed || []) {
      if (fixedMatch(f, d)) return { type: f.type, label: f.label || (NW_TYPES[f.type] || NW_TYPES.autre).label, color: (NW_TYPES[f.type] || NW_TYPES.autre).color, fixed: true };
    }
    const we = cal.weekend || [0, 6];
    if (we.includes(d.getDay())) return { type: 'weekend', label: 'Week-end', color: NW_TYPES.weekend.color };
    return null;
  };
  U.nextWorkingDay = (d, cal) => { let x = new Date(d); for (let i = 0; i < 60 && U.nonWorking(x, cal); i++) x = U.addDays(x, 1); return x; };
  U.workingDaysBetween = (a, b, cal) => { let n = 0; for (let x = new Date(a); x <= b; x = U.addDays(x, 1)) if (!U.nonWorking(x, cal)) n++; return n; };

  // ================================================================ Récurrence
  // rule = { enabled, start:'YYYY-MM-DD', freq:'day'|'week'|'month'|'year', interval, weekdays:[0..6], monthMode:'date'|'nth'|'last'|'lastday',
  //          end:{ type:'never'|'date'|'count', date, count }, workdaysOnly }
  U.FREQ_PRESETS = [
    ['jour', 'Chaque jour', { freq: 'day', interval: 1 }], ['ouvre', 'Chaque jour ouvré', { freq: 'day', interval: 1, workdaysOnly: true, skipNonWorking: true }],
    ['semaine', 'Chaque semaine', { freq: 'week', interval: 1 }], ['2semaines', 'Toutes les 2 semaines', { freq: 'week', interval: 2 }],
    ['mois', 'Chaque mois', { freq: 'month', interval: 1 }], ['trimestre', 'Chaque trimestre', { freq: 'month', interval: 3 }],
    ['semestre', 'Chaque semestre', { freq: 'month', interval: 6 }], ['annee', 'Chaque année', { freq: 'year', interval: 1 }],
    ['perso', 'Personnalisée…', null]
  ];
  const DAY_NAMES = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  U.DAY_NAMES = DAY_NAMES;
  function addMonthsClamp(d, n, day) {
    const x = new Date(d.getFullYear(), d.getMonth() + n, 1);
    const last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate();
    x.setDate(Math.min(day, last));
    return x;
  }
  function nthWeekdayOfMonth(y, m, wd, nth) {
    if (nth === -1) { const last = new Date(y, m + 1, 0); return U.addDays(last, -((last.getDay() - wd + 7) % 7)); }
    const first = new Date(y, m, 1);
    const d = U.addDays(first, (wd - first.getDay() + 7) % 7 + (nth - 1) * 7);
    return d.getMonth() === m ? d : null;
  }
  /** Génère les dates brutes de la règle (index k = 0, 1, 2…). */
  U.recurRaw = function* (rule, maxCount) {
    const st = U.parse(rule.start); if (!st) return;
    const iv = Math.max(1, +rule.interval || 1);
    const endDate = rule.end && rule.end.type === 'date' ? U.parse(rule.end.date) : null;
    const count = rule.end && rule.end.type === 'count' ? Math.max(1, +rule.end.count || 1) : Infinity;
    let k = 0; let guard = 0;
    const emit = function* (d) { if (endDate && d > endDate) return false; if (k >= count) return false; yield { k: k++, date: d }; return true; };
    const limit = Math.min(count, maxCount || 5000);
    if (rule.freq === 'week') {
      const wds = (rule.weekdays && rule.weekdays.length ? rule.weekdays : [st.getDay()]).map(Number).sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
      for (let w = U.mondayOf(st); guard++ < 5000 && k < limit; w = U.addDays(w, 7 * iv)) {
        for (const wd of wds) {
          const d = U.addDays(w, (wd + 6) % 7);
          if (d < st) continue;
          if (endDate && d > endDate) return;
          if (k >= limit) return;
          yield { k: k++, date: d };
        }
      }
      return;
    }
    const mode = rule.monthMode || 'date';
    const nth = Math.ceil(st.getDate() / 7) > 4 ? -1 : Math.ceil(st.getDate() / 7);
    for (let i = 0; guard++ < 5000 && k < limit; i++) {
      let d;
      if (rule.freq === 'day') d = U.addDays(st, i * iv);
      else if (rule.freq === 'year') d = addMonthsClamp(st, 12 * i * iv, st.getDate());
      else if (mode === 'lastday') d = new Date(st.getFullYear(), st.getMonth() + i * iv + 1, 0);
      else if (mode === 'nth' || mode === 'last') { const base = new Date(st.getFullYear(), st.getMonth() + i * iv, 1); d = nthWeekdayOfMonth(base.getFullYear(), base.getMonth(), st.getDay(), mode === 'last' ? -1 : nth); if (!d) continue; }
      else d = addMonthsClamp(st, i * iv, st.getDate());
      if (d < st) continue;
      if (endDate && d > endDate) return;
      yield { k: k++, date: d };
    }
  };
  /** Date réelle d'une occurrence (décalée au prochain jour ouvré si demandé, ou ignorée si skipNonWorking). */
  U.recurAdjust = (rule, d, cal) => {
    if (rule.skipNonWorking) return U.nonWorking(d, cal) ? null : d;
    return rule.workdaysOnly ? U.nextWorkingDay(d, cal) : d;
  };
  U.recurOccurrence = (rule, index, cal, after) => {
    for (const o of U.recurRaw(rule, index + 400)) {
      if (o.k < index) continue;
      const d = U.recurAdjust(rule, o.date, cal);
      if (d && (!after || U.iso(d) > U.iso(after))) return { k: o.k, date: d };
    }
    return null;
  };
  U.recurBetween = (rule, from, to, cal, minIndex) => {
    const out = [];
    for (const o of U.recurRaw(rule)) {
      if (o.date > U.addDays(to, 10)) break;
      if (o.k < (minIndex || 0)) continue;
      const d = U.recurAdjust(rule, o.date, cal);
      if (d && d >= from && d <= to && !(out.length && U.iso(out[out.length - 1].date) === U.iso(d))) out.push({ k: o.k, date: d });
    }
    return out;
  };
  U.recurLabel = (rule) => {
    if (!rule || !rule.enabled) return '';
    const iv = +rule.interval || 1;
    let s;
    if (rule.freq === 'day') s = rule.skipNonWorking ? 'chaque jour ouvré' : iv === 1 ? 'chaque jour' : `tous les ${iv} jours`;
    else if (rule.freq === 'week') {
      const days = (rule.weekdays || []).map((w) => DAY_NAMES[w]).join(', ');
      s = (iv === 1 ? 'chaque semaine' : `toutes les ${iv} semaines`) + (days ? ` (${days})` : '');
    } else if (rule.freq === 'month') s = iv === 1 ? 'chaque mois' : iv === 3 ? 'chaque trimestre' : iv === 6 ? 'chaque semestre' : `tous les ${iv} mois`;
    else s = iv === 1 ? 'chaque année' : `tous les ${iv} ans`;
    if (rule.end && rule.end.type === 'date' && rule.end.date) s += ` jusqu'au ${U.fmtDate(rule.end.date, { day: 'numeric', month: 'short', year: 'numeric' })}`;
    if (rule.end && rule.end.type === 'count') s += `, ${rule.end.count} fois`;
    return s;
  };

  /**
   * Termine une tâche ; si elle est récurrente, crée l'occurrence suivante (à partir du modèle de la série).
   * Retourne la nouvelle tâche créée ou null.
   */
  U.completeTask = (D, t) => {
    t.done = true;
    if (t.progress !== 100) t.progressBefore = t.progress;
    t.progress = 100;
    t.doneAt = new Date().toISOString();
    (t.steps || []).forEach((s) => { s.done = true; });
    const r = t.recur;
    if (!r || !r.enabled || t.recurSpawned) return null;
    const cal = D.settings && D.settings.calendar;
    const next = U.recurOccurrence(r, (t.recurIndex || 0) + 1, cal, t.deadline ? U.parse(t.deadline) : null);
    if (!next) return null;
    const tpl = r.template || {};
    const dl = t.deadline ? U.parse(t.deadline) : null;
    const st = t.start ? U.parse(t.start) : null;
    const dur = tpl.durationDays ?? (dl && st ? Math.max(0, U.days(st, dl)) : 0);
    const time = tpl.time ?? (U.hasTime(t.deadline) ? t.deadline.slice(11, 16) : '');
    const nd = next.date;
    const nt = {
      id: U.uid(), title: tpl.title ?? t.title, description: tpl.description ?? t.description ?? '', theme: tpl.theme ?? t.theme,
      priority: tpl.priority ?? t.priority ?? 0, tags: [...(tpl.tags ?? t.tags ?? [])], color: tpl.color ?? t.color, barStyle: tpl.barStyle ?? t.barStyle,
      milestone: tpl.milestone ?? t.milestone ?? false,
      steps: (tpl.steps ?? t.steps ?? []).map((s) => ({ id: U.uid(), text: s.text, done: false })),
      start: U.iso(U.addDays(nd, -dur)), deadline: U.iso(nd) + (time ? 'T' + time : ''),
      reminders: (tpl.remindersRel ?? []).map((m) => ({ id: U.uid(), at: offsetReminder(nd, time, m) })),
      progress: 0, done: false, archived: false, createdAt: new Date().toISOString(), source: t.source || 'manuel',
      recur: JSON.parse(JSON.stringify(r)), recurIndex: next.k, seriesId: t.seriesId || t.id, attachments: [...(tpl.attachments ?? t.attachments ?? [])], notes: []
    };
    if (!nt.color) delete nt.color; if (!nt.barStyle) delete nt.barStyle;
    nt.assignees = [...(tpl.assignees ?? t.assignees ?? [])];
    if (t.noteAssoc) nt.noteAssoc = true;
    t.recurSpawned = nt.id;
    D.tasks.push(nt);
    // les sous-tâches sont recopiées sur la nouvelle occurrence, décalées d'autant
    const shift = dl ? U.days(dl, nd) : 0;
    const sh = (v) => (v ? U.iso(U.addDays(U.parse(v), shift)) + (U.hasTime(v) ? v.slice(10) : '') : v);
    for (const c of D.tasks.filter((x) => x.parentId === t.id && !x.archived)) {
      D.tasks.push({ ...JSON.parse(JSON.stringify(c)), id: U.uid(), parentId: nt.id, ...(c.noteFor === t.id ? { noteFor: nt.id } : {}), start: sh(c.start), deadline: sh(c.deadline), progress: 0, done: false, doneAt: undefined, createdAt: new Date().toISOString(), steps: (c.steps || []).map((x) => ({ ...x, done: false })), notes: [], recurSpawned: undefined });
    }
    return nt;
  };
  function offsetReminder(day, time, minutesBefore) {
    const base = new Date(day); const [h, m] = (time || '09:00').split(':').map(Number); base.setHours(h || 0, m || 0, 0, 0);
    const x = new Date(base - minutesBefore * 60000);
    return U.iso(x) + 'T' + p2(x.getHours()) + ':' + p2(x.getMinutes());
  }
  /** Minutes entre un rappel et l'échéance (pour le reporter sur les occurrences suivantes). */
  U.reminderOffset = (deadline, at) => {
    const d = U.parse(deadline); const a = U.parse(at); if (!d || !a) return null;
    if (!U.hasTime(deadline)) d.setHours(9, 0, 0, 0);
    return Math.round((d - a) / 60000);
  };

  // ================================================================ Équipe
  U.initials = (name) => String(name || '?').trim().split(/[\s.-]+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 3).toUpperCase() || '?';
  // Matricule = 1re lettre du prénom + 1re lettre du nom + 6 chiffres (ex. MD123456) ; c'est aussi l'identifiant de session Windows.
  const deaccent = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  /** Lettres du matricule tirées de « Prénom Nom » (nom = 2e mot : « Jean-Pierre Le Gall » → JL). */
  U.matPrefix = (name) => {
    const w = deaccent(name).trim().split(/\s+/).filter(Boolean);
    return ((w[0] || '')[0] || '') + ((w[1] || '')[0] || '');
  };
  /** Saisie libre → matricule : « 123456 » devient « MD123456 » ; espaces retirés, majuscules. */
  U.matNorm = (value, name) => {
    const v = deaccent(value).replace(/\s+/g, '').toUpperCase();
    return /^\d+$/.test(v) ? U.matPrefix(name).toUpperCase() + v : v;
  };
  U.matValid = (v) => /^[A-Z]{2}\d{6}$/.test(String(v || ''));
  /** Matricule d'une personne : l'identifiant de session Windows fait foi (les anciennes fiches n'ont que lui). */
  U.matOf = (m) => (m && (m.winUser ? String(m.winUser).trim().toUpperCase() : m.mat)) || '';
  U.findMember = (team, txt) => {
    const n = U.norm(txt); if (!n) return null;
    const list = (team || []).filter((m) => m.active !== false);
    return list.find((m) => U.norm(m.name) === n) || list.find((m) => U.matOf(m) && U.norm(U.matOf(m)) === n) || list.find((m) => U.norm(m.initials || U.initials(m.name)) === n)
      || list.find((m) => U.norm(m.name).split(' ')[0] === n) || list.find((m) => U.norm(m.name).startsWith(n)) || null;
  };
  /** Hiérarchie : 4 niveaux (N+1…N+4) ; seuls les niveaux renseignés comptent. */
  U.hierarchy = (settings) => (settings.hierarchy || []).filter((h) => h && h.name && h.name.trim()).map((h) => ({ ...h, hier: true, active: true }));
  U.hierIds = (settings, onlyNote) => U.hierarchy(settings).filter((h) => !onlyNote || h.inNote !== false).map((h) => h.id);
  U.people = (settings) => [...(settings.team || []), ...U.hierarchy(settings)];
  U.memberOf = (settings, id) => U.people(settings).find((m) => m.id === id);
  /** Groupes de personnes (réglages communs) : { id: 'g-…', name, color, members: [ids] }. */
  U.groups = (settings) => (settings.groups || []).filter((g) => g && g.name);
  U.groupOf = (settings, id) => U.groups(settings).find((g) => g.id === id);
  U.groupMembers = (settings, gid) => { const g = U.groupOf(settings, gid); return g ? (g.members || []).map((id) => U.memberOf(settings, id)).filter(Boolean) : []; };
  U.isGroupId = (id) => /^g-/.test(String(id || ''));
  /** La tâche concerne-t-elle cette personne (attribution directe ou via un de ses groupes) ? */
  U.concerns = (settings, t, memberId) => {
    const a = (t && t.assignees) || [];
    if (!memberId || !a.length) return false;
    if (a.includes(memberId)) return true;
    return a.some((id) => { const g = U.isGroupId(id) && U.groupOf(settings, id); return !!g && (g.members || []).includes(memberId); });
  };
  /** Identifiants des personnes concernées (groupes développés). */
  U.expandAssignees = (settings, ids) => [...new Set((ids || []).flatMap((id) => (U.isGroupId(id) ? ((U.groupOf(settings, id) || {}).members || []) : [id])))];
  /**
   * « Mes » tâches : privées, ou attribuées à moi (directement ou via un groupe).
   * Une tâche sans personne attribuée est à moi si je l'ai créée (version partagée) ou toujours (version seule).
   * @param {object} sh  { enabled, user } état du partage
   */
  U.isMine = (t, settings, sh) => {
    if (!t) return false;
    if (t.private) return true;
    const me = settings.me;
    const a = t.assignees || [];
    if (!a.length) return !(sh && sh.enabled) || !t._cu || t._cu === sh.user;
    return me ? U.concerns(settings, t, me) : !(sh && sh.enabled);
  };
  // ---------------------------------------------------------------- Affichage personnel (thèmes, police, taille…)
  /** Thèmes proposés : base claire ou sombre + couleurs (les variables absentes gardent celles de la base). */
  U.THEMES = {
    auto: { label: 'Automatique (comme Windows)', base: 'auto' },
    nuit: { label: 'Nuit bleue', base: 'dark', sw: ['#0b1220', '#111a2e', '#4f8cff'] },
    ardoise: { label: 'Ardoise', base: 'dark', sw: ['#17181c', '#202227', '#8b5cf6'], v: { bg: '#17181c', panel: '#202227', panel2: '#272a30', line: '#30333a', line2: '#3c4049', text: '#ececf1', muted: '#9a9cab', input: '#1b1c21', accent: '#8b5cf6' } },
    ocean: { label: 'Océan', base: 'dark', sw: ['#061a23', '#0b2531', '#14b8a6'], v: { bg: '#061a23', panel: '#0b2531', panel2: '#0f2e3c', line: '#17404f', line2: '#1f5062', text: '#e0f2f7', muted: '#86aebb', input: '#08202a', accent: '#14b8a6' } },
    foret: { label: 'Forêt', base: 'dark', sw: ['#0d1a12', '#13241a', '#22c55e'], v: { bg: '#0d1a12', panel: '#13241a', panel2: '#182d20', line: '#21402c', line2: '#2a4f37', text: '#e4f1e8', muted: '#8fb39b', input: '#0f1f15', accent: '#16a34a' } },
    aubergine: { label: 'Aubergine', base: 'dark', sw: ['#1a1022', '#23162e', '#c084fc'], v: { bg: '#1a1022', panel: '#23162e', panel2: '#2b1c38', line: '#3a2849', line2: '#4a345c', text: '#f0e8f7', muted: '#a993bb', input: '#1e1327', accent: '#a855f7' } },
    braise: { label: 'Braise', base: 'dark', sw: ['#1c1210', '#261815', '#f97316'], v: { bg: '#1c1210', panel: '#261815', panel2: '#2e1e1a', line: '#3d2923', line2: '#4d342c', text: '#f6ebe6', muted: '#b39a90', input: '#201512', accent: '#ea580c' } },
    contraste: { label: 'Contraste élevé', base: 'dark', sw: ['#000000', '#000000', '#1f6fff'], v: { bg: '#000000', panel: '#000000', panel2: '#0d0d0d', line: '#8a8a8a', line2: '#c8c8c8', text: '#ffffff', muted: '#e0e0e0', input: '#000000', accent: '#1f6fff' } },
    clair: { label: 'Clair', base: 'light', sw: ['#f3f5f9', '#ffffff', '#2563eb'] },
    papier: { label: 'Papier (blanc pur)', base: 'light', sw: ['#ffffff', '#ffffff', '#111827'], v: { bg: '#ffffff', panel: '#ffffff', panel2: '#fafafa', line: '#e5e7eb', line2: '#d1d5db', text: '#111827', muted: '#6b7280', input: '#ffffff', accent: '#2563eb' } },
    sepia: { label: 'Sépia', base: 'light', sw: ['#f4efe6', '#fffaf2', '#b45309'], v: { bg: '#f4efe6', panel: '#fffaf2', panel2: '#f8f1e5', line: '#e6dccb', line2: '#d8cab3', text: '#3b3024', muted: '#7d6c58', input: '#fffdf8', accent: '#b45309' } },
    lavande: { label: 'Lavande', base: 'light', sw: ['#f3f1fb', '#ffffff', '#7c3aed'], v: { bg: '#f3f1fb', panel: '#ffffff', panel2: '#f8f6fe', line: '#e4e0f5', line2: '#d4cdee', text: '#231c3d', muted: '#6d6590', input: '#ffffff', accent: '#7c3aed' } },
    menthe: { label: 'Menthe', base: 'light', sw: ['#eef7f3', '#ffffff', '#059669'], v: { bg: '#eef7f3', panel: '#ffffff', panel2: '#f5fbf8', line: '#d9ece3', line2: '#c3e0d2', text: '#12291f', muted: '#5b7d6d', input: '#ffffff', accent: '#059669' } },
    rose: { label: 'Rose poudré', base: 'light', sw: ['#fbf1f3', '#ffffff', '#db2777'], v: { bg: '#fbf1f3', panel: '#ffffff', panel2: '#fdf7f8', line: '#f1dde2', line2: '#e8c8d0', text: '#3a1823', muted: '#8a6470', input: '#ffffff', accent: '#db2777' } }
  };
  U.FONTS = {
    segoe: ['Segoe UI (par défaut)', '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif'],
    calibri: ['Calibri', 'Calibri, Carlito, "Segoe UI", sans-serif'],
    arial: ['Arial', 'Arial, Helvetica, "Liberation Sans", sans-serif'],
    verdana: ['Verdana (très lisible)', 'Verdana, "DejaVu Sans", Geneva, sans-serif'],
    tahoma: ['Tahoma', 'Tahoma, Verdana, sans-serif'],
    trebuchet: ['Trebuchet MS', '"Trebuchet MS", "Segoe UI", sans-serif'],
    bahnschrift: ['Bahnschrift (moderne)', 'Bahnschrift, "DIN Alternate", "Segoe UI", sans-serif'],
    georgia: ['Georgia (avec empattements)', 'Georgia, Cambria, "DejaVu Serif", serif'],
    cambria: ['Cambria', 'Cambria, Georgia, serif'],
    consolas: ['Consolas (machine à écrire)', 'Consolas, "Cascadia Mono", "DejaVu Sans Mono", monospace'],
    comic: ['Comic Sans MS (manuscrite)', '"Comic Sans MS", "Comic Neue", cursive']
  };
  U.DISPLAY_DEF = {
    theme: '', accent: '', bgColor: '', bg: 'uni', font: 'segoe', zoom: 1, density: 'normale', radius: 'normal', anim: true,
    menuPos: 'gauche', menuLabels: 'texte', nav: { order: [], hidden: [] }, start: '', lastView: '',
    width: 'pleine', mydaySide: 'droite', tasksSide: 'droite', tasksStats: true, tasksQuick: true,
    taskSort: 'deadline', kanbanGroup: 'statut', kanbanDone: true, calMeet: true, calDone: false, calGhost: true,
    ganttGroup: 'none', ganttMeet: true, ganttDone: false, absWeeks: 8, absCat: ''
  };
  /** Réglages d'affichage complétés par les valeurs par défaut (l'objet enregistré est complété en place). */
  U.display = (settings) => {
    if (!settings) return { ...U.DISPLAY_DEF };
    const d = settings.display && typeof settings.display === 'object' ? settings.display : (settings.display = {});
    for (const k in U.DISPLAY_DEF) if (d[k] === undefined) d[k] = JSON.parse(JSON.stringify(U.DISPLAY_DEF[k]));
    if (!d.nav || typeof d.nav !== 'object') d.nav = { order: [], hidden: [] };
    if (!Array.isArray(d.nav.order)) d.nav.order = [];
    if (!Array.isArray(d.nav.hidden)) d.nav.hidden = [];
    if (!d.theme) d.theme = ((settings.general || {}).appearance === 'clair') ? 'clair' : 'nuit'; // reprise de l'ancien réglage Sombre / Clair
    return d;
  };
  const hexOk = (c) => /^#[0-9a-f]{6}$/i.test(String(c || ''));
  /** Thème réellement appliqué (« automatique » suit le mode clair / sombre de Windows). */
  U.themeKey = (d) => {
    let k = U.THEMES[d.theme] ? d.theme : 'nuit';
    if (k === 'auto') k = (typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: light)').matches) ? 'clair' : 'nuit';
    return k;
  };
  U.applyDisplay = (settings) => {
    const d = U.display(settings);
    const root = document.documentElement;
    const th = U.THEMES[U.themeKey(d)];
    root.dataset.theme = th.base === 'light' ? 'light' : 'dark';
    const vars = { ...(th.v || {}) };
    if (hexOk(d.accent)) vars.accent = d.accent;
    if (hexOk(d.bgColor)) vars.bg = d.bgColor;
    for (const k of ['bg', 'panel', 'panel2', 'line', 'line2', 'text', 'muted', 'input', 'accent']) {
      if (vars[k]) root.style.setProperty('--' + k, vars[k]); else root.style.removeProperty('--' + k);
    }
    if (vars.accent) root.style.setProperty('--accent2', `color-mix(in srgb, ${vars.accent} 80%, ${th.base === 'light' ? '#000' : '#fff'})`);
    else root.style.removeProperty('--accent2');
    root.style.setProperty('--font', (U.FONTS[d.font] || U.FONTS.segoe)[1]);
    root.dataset.density = d.density; root.dataset.radius = d.radius; root.dataset.bg = d.bg;
    root.dataset.anim = d.anim ? 'on' : 'off';
    if (document.getElementById('sidebar')) { root.dataset.menu = d.menuPos; root.dataset.menuLabels = d.menuLabels; root.dataset.width = d.width; } // fenêtre principale seulement
    if (!U._mq && typeof matchMedia === 'function') { // thème automatique : suit Windows en direct
      U._mq = matchMedia('(prefers-color-scheme: light)');
      U._mq.addEventListener('change', () => { if (U._last && U.display(U._last).theme === 'auto') U.applyDisplay(U._last); });
    }
    U._last = settings;
    return d;
  };
  /** Couleur sûre pour un attribut style (seules les couleurs #hex passent). */
  U.safeColor = (c, def = '#64748b') => (/^#[0-9a-f]{3,8}$/i.test(String(c || '')) ? c : def);
  U.avatar = (m, size) => m ? `<span class="av" style="--c:${U.safeColor(m.color)};${size ? `--s:${size}px` : ''}" title="${U.esc(m.name)}${m.role ? ' — ' + U.esc(m.role) : ''}">${U.esc(m.initials || U.initials(m.name))}</span>` : '';
  U.avatars = (settings, ids, size, max) => {
    ids = ids || [];
    // groupe hiérarchie complet → une seule pastille
    const hids = U.hierIds(settings);
    let group = '';
    if (hids.length && hids.every((h) => ids.includes(h))) {
      group = `<span class="hgroup" title="Hiérarchie : ${U.esc(U.hierarchy(settings).map((h) => (h.level ? h.level + ' ' : '') + h.name).join(', '))}">🏛 Hiérarchie</span>`;
      ids = ids.filter((i) => !hids.includes(i));
    }
    // groupes de personnes → une pastille par groupe
    for (const g of (settings.groups || []).filter((x) => ids.includes(x.id))) {
      group += `<span class="hgroup grp" style="--c:${U.safeColor(g.color)}" title="Groupe ${U.esc(g.name)} : ${U.esc(U.groupMembers(settings, g.id).map((m) => m.name).join(', '))}">👥 ${U.esc(g.name)}</span>`;
    }
    const ms = ids.map((id) => U.memberOf(settings, id)).filter(Boolean);
    max = max || 4;
    if (!ms.length) return group;
    return group + `<span class="avs">${ms.slice(0, max).map((m) => U.avatar(m, size)).join('')}${ms.length > max ? `<span class="av more" style="${size ? `--s:${size}px` : ''}">+${ms.length - max}</span>` : ''}</span>`;
  };

  // ================================================================ Saisie rapide en langage naturel
  const MONTHS = ['janv', 'fevr', 'mars', 'avr', 'mai', 'juin', 'juil', 'aout', 'sept', 'oct', 'nov', 'dec'];
  const MONTH_RE = 'janv(?:ier)?|f[ée]v(?:r(?:ier)?)?|mars|avr(?:il)?|mai|juin|juil(?:let)?|ao[uû]t?|sept(?:embre)?|oct(?:obre)?|nov(?:embre)?|d[ée]c(?:embre)?';
  const DAY_RE = 'lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche';
  /**
   * Analyse « Rapport mensuel vendredi 16h #Travail @client !! chaque mois »
   * → { title, deadline, theme, themeName, tags, priority, recur, myDay }
   */
  U.parseQuick = (text, settings, now) => {
    now = now || new Date();
    const today = new Date(now); today.setHours(0, 0, 0, 0);
    let s = ' ' + String(text || '') + ' ';
    const out = { tags: [], priority: 0 };
    const take = (re, fn) => { s = s.replace(re, (...m) => { const r = fn(...m); return r === false ? m[0] : ' '; }); };
    // thème #Nom (accepte #Nom_composé)
    take(/\s#([\p{L}\p{N}_-]+)/u, (_m, name) => {
      const n = U.norm(name.replace(/_/g, ' '));
      const th = (settings.themes || []).find((t) => U.norm(t.name) === n) || (settings.themes || []).find((t) => U.norm(t.name).startsWith(n));
      out.theme = th ? th.id : ''; out.themeName = th ? th.name : name.replace(/_/g, ' ');
    });
    // étiquettes @tag
    take(/\s@([\p{L}\p{N}_-]+)/gu, (_m, tag) => { out.tags.push(tag); });
    // attribution +Prénom (ou initiales)
    out.assignees = []; out.unknownPeople = [];
    take(/\s\+([\p{L}][\p{L}\p{N}_.-]*)/gu, (_m, who) => {
      const m = U.findMember(U.people(settings), who);
      if (m) { if (!out.assignees.includes(m.id)) out.assignees.push(m.id); } else out.unknownPeople.push(who);
    });
    // priorité !, !!, !!!, !haute, !p1
    take(/\s!(!{0,2}|haute|urgent|moyenne|basse|[123]|p[123])(?=\s)/i, (_m, p) => {
      const v = /^!*$/.test(p) ? p : U.norm(p);
      out.priority = v === '!!' || v === 'haute' || v === 'urgent' || v === '3' || v === 'p1' ? 3 : v === '!' || v === 'moyenne' || v === '2' || v === 'p2' ? 2 : 1;
    });
    take(/\s(?:ma journ[ée]e|☀)(?=\s)/i, () => { out.myDay = true; });
    // récurrence
    let recur = null;
    take(new RegExp(`\\s(?:chaque|tous les|toutes les)\\s+(?:(\\d+)\\s+)?(jours? ouvr[ée]s?|jours?|semaines?|mois|trimestres?|semestres?|ann[ée]es?|ans|(?:${DAY_RE})s?)(?=\\s)`, 'i'), (_m, n, unit) => {
      const u = U.norm(unit); const iv = +n || 1;
      const wd = DAY_NAMES.findIndex((d) => u.startsWith(d));
      if (wd >= 0) recur = { freq: 'week', interval: iv, weekdays: [wd] };
      else if (u.startsWith('jour ouvr') || u.startsWith('jours ouvr')) recur = { freq: 'day', interval: 1, skipNonWorking: true };
      else if (u.startsWith('jour')) recur = { freq: 'day', interval: iv };
      else if (u.startsWith('semaine')) recur = { freq: 'week', interval: iv };
      else if (u === 'mois') recur = { freq: 'month', interval: iv };
      else if (u.startsWith('trimestre')) recur = { freq: 'month', interval: 3 * iv };
      else if (u.startsWith('semestre')) recur = { freq: 'month', interval: 6 * iv };
      else recur = { freq: 'year', interval: iv };
    });
    // heure
    let time = '';
    take(/\s(?:[àa]\s+)?(\d{1,2})\s?(?:h|:)\s?(\d{2})?(?=\s)/i, (_m, h, mi) => { if (+h > 23) return false; time = p2(+h) + ':' + p2(+(mi || 0)); });
    // dates
    let date = null;
    const setD = (d) => { date = d; };
    take(/\s(?:pour\s+)?(?:aujourd'?hui|auj)(?=\s)/i, () => setD(today));
    take(/\s(?:pour\s+)?apr[eè]s[- ]demain(?=\s)/i, () => setD(U.addDays(today, 2)));
    take(/\s(?:pour\s+)?demain(?=\s)/i, () => setD(U.addDays(today, 1)));
    take(/\sdans\s+(\d+)\s+(jours?|semaines?|mois)(?=\s)/i, (_m, n, u) => { const v = U.norm(u); setD(v.startsWith('jour') ? U.addDays(today, +n) : v.startsWith('semaine') ? U.addDays(today, 7 * n) : addMonthsClamp(today, +n, today.getDate())); });
    take(/\s(?:la\s+)?semaine prochaine(?=\s)/i, () => setD(U.addDays(U.mondayOf(today), 7)));
    take(/\sfin (?:du|de) mois(?=\s)/i, () => setD(new Date(today.getFullYear(), today.getMonth() + 1, 0)));
    take(/\sfin de (?:la )?semaine(?=\s)/i, () => setD(U.addDays(U.mondayOf(today), 4)));
    take(new RegExp(`\\s(?:pour\\s+|le\\s+|ce\\s+)?(${DAY_RE})(\\s+prochain)?(?=\\s)`, 'i'), (_m, dn, next) => {
      const wd = DAY_NAMES.indexOf(U.norm(dn)); let delta = (wd - today.getDay() + 7) % 7; if (delta === 0 || next) delta = delta || 7;
      if (next && delta < 7 && (wd - today.getDay() + 7) % 7 !== 0) { /* « lundi prochain » = le prochain lundi */ }
      setD(U.addDays(today, delta));
    });
    take(new RegExp(`\\s(?:pour\\s+|le\\s+)?(\\d{1,2})(?:er)?\\s+(${MONTH_RE})\\.?(?:\\s+(\\d{4}))?(?=\\s)`, 'i'), (_m, d, mo, y) => {
      const mi = MONTHS.findIndex((x) => U.norm(mo).startsWith(x.slice(0, 3)));
      let dt = new Date(y ? +y : today.getFullYear(), mi, +d);
      if (!y && dt < today) dt = new Date(today.getFullYear() + 1, mi, +d);
      setD(dt);
    });
    take(/\s(?:pour\s+|le\s+)?(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?(?=\s)/, (_m, d, mo, y) => {
      if (+mo < 1 || +mo > 12 || +d < 1 || +d > 31) return false;
      let yy = y ? (+y < 100 ? 2000 + +y : +y) : today.getFullYear();
      let dt = new Date(yy, mo - 1, +d);
      if (!y && dt < today) dt = new Date(yy + 1, mo - 1, +d);
      setD(dt);
    });
    take(/\sle\s+(\d{1,2})(?:er)?(?=\s)/i, (_m, d) => { if (+d < 1 || +d > 31) return false; let dt = new Date(today.getFullYear(), today.getMonth(), +d); if (dt < today) dt = new Date(today.getFullYear(), today.getMonth() + 1, +d); setD(dt); });
    if (recur) {
      if (!date) {
        if (recur.freq === 'week' && recur.weekdays) { const delta = (recur.weekdays[0] - today.getDay() + 7) % 7; date = U.addDays(today, delta); }
        else date = today;
      }
      out.recur = { enabled: true, start: U.iso(date), monthMode: 'date', end: { type: 'never' }, workdaysOnly: false, ...recur };
      if (out.recur.freq === 'week' && !out.recur.weekdays) out.recur.weekdays = [date.getDay()];
    }
    if (time && !date) date = today;
    if (date) out.deadline = U.iso(date) + (time ? 'T' + time : '');
    out.title = s.replace(/\s+(?:pour|le|à|a|de)\s*$/i, ' ').replace(/\s{2,}/g, ' ').trim();
    return out;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = U;
  else window.U = U;
})();
