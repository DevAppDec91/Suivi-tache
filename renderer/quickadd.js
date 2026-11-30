'use strict';
/* global U, api */
let S = { themes: [] };
const q = document.getElementById('q');
const pv = document.getElementById('pv');
const PRIO = ['', 'Basse', 'Moyenne', 'Haute'];

function preview() {
  const r = U.parseQuick(q.value, S);
  const chips = [];
  if (r.title) chips.push(`<span class="chip">📝 ${U.esc(r.title)}</span>`);
  if (r.deadline) chips.push(`<span class="chip">📅 ${U.fmtDate(r.deadline, { weekday: 'short', day: 'numeric', month: 'short' })}${U.hasTime(r.deadline) ? ' ' + r.deadline.slice(11, 16) : ''}</span>`);
  if (r.themeName) { const th = S.themes.find((t) => t.id === r.theme); chips.push(`<span class="chip" style="--c:${th ? th.color : '#64748b'}"><i></i>${U.esc(r.themeName)}${th ? '' : ' (nouveau thème)'}</span>`); }
  r.tags.forEach((t) => chips.push(`<span class="chip">@${U.esc(t)}</span>`));
  if (r.priority) chips.push(`<span class="chip">⚑ ${PRIO[r.priority]}</span>`);
  r.assignees.forEach((id) => { const m = (S.team || []).find((x) => x.id === id); if (m) chips.push(`<span class="chip">${U.avatar(m, 16)} ${U.esc(m.name)}</span>`); });
  r.unknownPeople.forEach((n) => chips.push(`<span class="chip" style="color:var(--late)">👤 ${U.esc(n)} ? (inconnu)</span>`));
  if (r.recur) chips.push(`<span class="chip">🔁 ${U.esc(U.recurLabel(r.recur))}</span>`);
  if (r.myDay) chips.push('<span class="chip">☀ Ma journée</span>');
  pv.innerHTML = chips.join('');
  return r;
}
q.addEventListener('input', preview);
q.addEventListener('keydown', async (e) => {
  if (e.key === 'Escape') { q.value = ''; preview(); api.quickHide(); }
  if (e.key === 'Enter') {
    const r = preview();
    if (!r.title) return;
    const task = { title: r.title, priority: r.priority, tags: [...r.tags], assignees: [...r.assignees] };
    if (r.theme) task.theme = r.theme; else if (r.themeName) task.newThemeName = r.themeName;
    if (r.deadline) { task.deadline = r.deadline; if (r.deadline.slice(0, 10) < U.iso(new Date())) task.start = r.deadline.slice(0, 10); }
    if (r.recur) { task.recur = r.recur; task.recurIndex = 0; task.start = r.deadline.slice(0, 10); }
    if (r.myDay) task.myDay = U.iso(new Date());
    await api.quickAdd(task);
    q.value = ''; preview();
  }
});
api.onQuickReset((s) => { S = s; U.applyAppearance(S); q.value = ''; preview(); q.focus(); });
(async () => { const d = await api.getData(); S = d.settings; U.applyAppearance(S); q.focus(); })();
window.addEventListener('focus', () => q.focus());
