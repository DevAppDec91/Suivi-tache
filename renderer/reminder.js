'use strict';
/* global U, api */
const rl = document.getElementById('rl');

function metaOf(it) {
  if (it.kind === 'meeting') return { cls: 'today', txt: `📅 Réunion ${it.minutes > 0 ? 'dans ' + it.minutes + ' min' : 'maintenant'} — ${U.fmtTime(it.when)}${it.location ? ' · 📍 ' + it.location : ''}` };
  if (it.kind === 'info') return { cls: '', txt: '' };
  if (it.custom) return { cls: 'today', txt: `🔔 Rappel programmé (${U.fmtDate(it.custom.slice(0, 10), { day: 'numeric', month: 'short' })} ${it.custom.slice(11, 16)})${it.note ? ' — ' + it.note : ''} · échéance ${it.deadline ? U.fmtDate(it.deadline, { weekday: 'short', day: 'numeric', month: 'short' }) : '—'}` };
  const cls = it.left < 0 ? 'late' : it.left === 0 ? 'today' : '';
  const txt = (it.left < 0 ? `⚠ En retard de ${-it.left} jour(s)` : it.left === 0 ? '⏰ Échéance aujourd\'hui' : it.left === 1 ? 'Échéance demain' : `Échéance dans ${it.left} jours`) + ` — ${U.fmtDate(it.deadline, { weekday: 'long', day: 'numeric', month: 'long' })} · ${it.progress}%`;
  return { cls, txt };
}

function render(items) {
  const n = items.filter((i) => i.kind !== 'info').length;
  document.getElementById('rt').textContent = n ? `${n} rappel${n > 1 ? 's' : ''}` : 'Rappel';
  rl.innerHTML = items.map((it) => {
    const m = metaOf(it);
    const acts = it.kind === 'task'
      ? `<button class="btn small primary" data-a="done">✔ Terminé</button>
         <select data-a="snooze"><option value="">⏰ Rappeler…</option><option value="15">dans 15 min</option><option value="60">dans 1 h</option><option value="240">dans 4 h</option><option value="tomorrow">demain matin</option></select>
         <button class="btn small" data-a="open">Ouvrir</button>`
      : it.kind === 'meeting' ? '<button class="btn small" data-a="open">Planning</button><button class="btn small" data-a="dismiss">OK</button>'
        : '<button class="btn small" data-a="dismiss">OK</button>';
    return `<div class="ri" data-kind="${it.kind}" data-id="${U.esc(it.id)}" style="--c:${it.color || 'var(--accent)'}"><b>${U.esc(it.title)}</b>${m.txt ? `<div class="meta ${m.cls}">${U.esc(m.txt)}</div>` : '<div style="height:6px"></div>'}<div class="acts">${acts}</div></div>`;
  }).join('');
}

rl.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-a]'); if (!b) return;
  const ri = b.closest('.ri');
  api.popupAction({ action: b.dataset.a, kind: ri.dataset.kind, id: ri.dataset.id });
});
rl.addEventListener('change', (e) => {
  if (e.target.dataset.a !== 'snooze' || !e.target.value) return;
  const ri = e.target.closest('.ri');
  let minutes = +e.target.value;
  if (e.target.value === 'tomorrow') { const t = new Date(); t.setDate(t.getDate() + 1); t.setHours(9, 0, 0, 0); minutes = Math.round((t - new Date()) / 60000); }
  api.popupAction({ action: 'snooze', kind: ri.dataset.kind, id: ri.dataset.id, minutes });
});
document.getElementById('r-close').onclick = () => api.popupAction({ action: 'close' });
document.getElementById('r-all').onclick = () => api.popupAction({ action: 'close' });

api.onReminderItems((items, sound) => { render(items); if (sound) U.chime(); });
