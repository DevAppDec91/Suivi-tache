'use strict';
/* global U, api */
let D = null;
const el = (id) => document.getElementById(id);

function render() {
  U.applyAppearance(D.settings);
  const soon = D.settings.general.soonDays || 3;
  const active = D.tasks.filter((t) => !t.archived && !t.done && t.deadline && t.myDay !== U.iso(new Date()) && U.isMine(t, D.settings, D.shared));
  const today = U.iso(new Date());
  const mine = D.tasks.filter((t) => !t.archived && !t.done && t.myDay === today);
  const groups = [
    ['myday', '☀ Ma journée', mine],
    ['late', 'En retard', active.filter((t) => U.status(t, soon) === 'late')],
    ['today', 'Aujourd\'hui', active.filter((t) => U.status(t, soon) === 'today')],
    ['soon', `Dans les ${soon} prochains jours`, active.filter((t) => U.status(t, soon) === 'soon')]
  ];
  let html = '';
  for (const [k, label, list] of groups) {
    if (!list.length) continue;
    list.sort((a, b) => (b.priority || 0) - (a.priority || 0) || (a.deadline || '9').localeCompare(b.deadline || '9'));
    html += `<div class="wsec ${k}">${label} (${list.length})</div>` + list.map((t) => {
      const th = U.themeOf(D.settings, t.theme);
      const c = th ? th.color : '#64748b';
      return `<div class="wt" style="--c:${c}"><input type="checkbox" data-id="${t.id}" title="Marquer comme terminée"><div class="x"><b data-open="${t.id}">${t.priority ? `<span class="prio p${t.priority}">⚑</span>` : ''}${U.esc(t.title)}${t.recur && t.recur.enabled ? ' 🔁' : ''}</b><small>${U.leftLabel(U.leftOf(t))} · ${t.progress || 0}% ${U.avatars(D.settings, t.assignees, 15, 3)}</small><div class="mini"><i style="width:${t.progress || 0}%"></i></div></div></div>`;
    }).join('');
  }
  const now = new Date();
  const meets = (D.meetings || []).filter((m) => U.days(now, new Date(m.start)) === 0 && new Date(m.end || m.start) >= now);
  if (meets.length) {
    html += `<div class="wsec">Réunions aujourd'hui (${meets.length})</div>` + meets.map((m) => `<div class="wm"><span class="t">${m.allDay ? 'Journée' : U.fmtTime(m.start)}</span><span>${U.esc(m.subject || '(sans objet)')}</span></div>`).join('');
  }
  if (!html) html = '<div class="empty" style="padding:30px 12px">Rien d\'urgent 🎉<br><small>Aucune échéance proche.</small></div>';
  el('wb').innerHTML = html;
}

el('wb').addEventListener('change', (e) => {
  const t = D.tasks.find((x) => x.id === e.target.dataset.id);
  if (!t) return;
  U.completeTask(D, t);
  api.save({ tasks: D.tasks });
  setTimeout(render, 350);
});
el('wb').addEventListener('click', (e) => { const o = e.target.closest('[data-open]'); if (o) api.widgetOpen('tasks'); });
el('w-open').onclick = () => api.widgetOpen();
el('w-close').onclick = () => api.widgetClose();
el('w-new').onclick = () => api.widgetOpen('new-task');
el('w-gantt').onclick = () => api.widgetOpen('gantt');
el('w-links').onclick = () => api.widgetOpen('links');

(async () => {
  D = await api.getData();
  render();
  api.onData((d) => { D = d; render(); });
  setInterval(render, 60000);
})();
