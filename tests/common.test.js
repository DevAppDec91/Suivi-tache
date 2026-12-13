'use strict';
/* Tests des utilitaires communs (renderer/common.js) : équipe, groupes, « mes tâches », ajout rapide, dates. */
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../renderer/common.js');

const settings = {
  me: 'm1',
  team: [
    { id: 'm1', name: 'Alice Martin', color: '#3b82f6' },
    { id: 'm2', name: 'Bruno Petit', initials: 'BP' },
    { id: 'm3', name: 'Chloé Durand', active: false }
  ],
  hierarchy: [{ id: 'h1', name: 'Directeur', level: 'N+1' }, { id: 'h2', name: '  ' }],
  groups: [{ id: 'g-ab', name: 'Accueil', members: ['m1', 'm2'] }, { id: 'g-x', name: '' }],
  themes: [{ id: 'th-work', name: 'Travail', color: '#3b82f6' }, { id: 'th-admin', name: 'Administratif', color: '#f59e0b' }]
};

test('people / hiérarchie / groupes', () => {
  assert.deepEqual(U.people(settings).map((p) => p.id), ['m1', 'm2', 'm3', 'h1'], 'niveau hiérarchique vide ignoré');
  assert.equal(U.memberOf(settings, 'h1').hier, true);
  assert.deepEqual(U.groups(settings).map((g) => g.id), ['g-ab'], 'groupe sans nom ignoré');
  assert.deepEqual(U.groupMembers(settings, 'g-ab').map((m) => m.id), ['m1', 'm2']);
  assert.equal(U.isGroupId('g-ab'), true);
  assert.equal(U.isGroupId('m1'), false);
});

test('concerns / expandAssignees', () => {
  assert.equal(U.concerns(settings, { assignees: ['m2'] }, 'm1'), false);
  assert.equal(U.concerns(settings, { assignees: ['m1'] }, 'm1'), true);
  assert.equal(U.concerns(settings, { assignees: ['g-ab'] }, 'm2'), true, 'via le groupe');
  assert.equal(U.concerns(settings, { assignees: [] }, 'm1'), false);
  assert.deepEqual(U.expandAssignees(settings, ['g-ab', 'm2', 'h1']).sort(), ['h1', 'm1', 'm2'], 'groupes développés, sans doublon');
});

test('isMine : version seule et partagée', () => {
  const sh = { enabled: true, user: 'alice' };
  assert.equal(U.isMine({ private: true, assignees: ['m2'] }, settings, sh), true, 'privée = à moi');
  assert.equal(U.isMine({ assignees: [] }, settings, null), true, 'version seule : non attribuée = à moi');
  assert.equal(U.isMine({ assignees: [], _cu: 'bruno' }, settings, sh), false, 'partagée : créée par un autre');
  assert.equal(U.isMine({ assignees: [], _cu: 'alice' }, settings, sh), true, 'partagée : créée par moi');
  assert.equal(U.isMine({ assignees: ['g-ab'] }, settings, sh), true, 'via groupe');
  assert.equal(U.isMine({ assignees: ['m2'] }, settings, sh), false);
  assert.equal(U.isMine({ assignees: ['m2'] }, { ...settings, me: '' }, sh), false, 'sans « moi » en partagé : rien d\'attribué');
});

test('findMember : nom, initiales, prénom, inactif ignoré', () => {
  const ppl = U.people(settings);
  assert.equal(U.findMember(ppl, 'alice').id, 'm1');
  assert.equal(U.findMember(ppl, 'BP').id, 'm2');
  assert.equal(U.findMember(ppl, 'bruno petit').id, 'm2');
  assert.equal(U.findMember(ppl, 'chloe'), null, 'personne inactive');
  assert.equal(U.findMember(ppl, ''), null);
});

test('parseQuick : thème, étiquettes, personne, priorité, date, heure, récurrence', () => {
  const now = new Date(2026, 11, 2, 10, 0); // mercredi 2 décembre 2026
  const r = U.parseQuick('Rapport vendredi 16h #Travail @client +Bruno !!! chaque mois', settings, now);
  assert.equal(r.title, 'Rapport');
  assert.equal(r.theme, 'th-work');
  assert.deepEqual(r.tags, ['client']);
  assert.deepEqual(r.assignees, ['m2']);
  assert.equal(r.priority, 3);
  assert.equal(r.deadline, '2026-12-04T16:00');
  assert.equal(r.recur.freq, 'month');
  const r2 = U.parseQuick('Appeler +Inconnu demain', settings, now);
  assert.deepEqual(r2.unknownPeople, ['Inconnu']);
  assert.equal(r2.deadline.slice(0, 10), '2026-12-03');
  const r3 = U.parseQuick('Point le 15 janvier', settings, now);
  assert.equal(r3.deadline.slice(0, 10), '2027-01-15', 'date passée → année suivante');
});

test('dates locales, jours fériés, jours ouvrés', () => {
  assert.equal(U.iso(new Date(2026, 0, 1, 23, 30)), '2026-01-01', 'pas de décalage UTC');
  assert.equal(U.parse('2026-03-05T08:30').getHours(), 8);
  const h = U.holidaysFR(2026);
  const has = (iso) => Object.keys(h).some((k) => k === iso) || (Array.isArray(h) && h.some((x) => (x.date || x[0]) === iso));
  assert.ok(has('2026-07-14') || JSON.stringify(h).includes('07-14'), '14 juillet');
  assert.ok(JSON.stringify(h).includes('04-06'), 'lundi de Pâques 2026 (6 avril)');
  const nw = U.nonWorking(new Date(2026, 11, 25), {});
  assert.equal(nw && nw.type, 'ferie');
  assert.equal(U.nonWorking(new Date(2026, 11, 2), {}), null);
});

test('safeColor / esc / avatar : pas d\'injection', () => {
  assert.equal(U.safeColor('#abc'), '#abc');
  assert.equal(U.safeColor('red;background:url(x)'), '#64748b');
  assert.equal(U.safeColor(undefined, '#000'), '#000');
  const html = U.avatar({ name: '<b>x</b>', color: '"><img src=x>' });
  assert.ok(!/<img|<b>/.test(html), html);
  assert.equal(U.esc(`<a href="x">'`), '&lt;a href=&quot;x&quot;&gt;&#39;');
});

test('récurrence : occurrences mensuelles', () => {
  const rule = { freq: 'month', interval: 1, start: '2026-01-31' };
  const occ = [...U.recurRaw(rule, 4)].map((o) => U.iso(o.date));
  assert.equal(occ.length, 4);
  assert.equal(occ[0], '2026-01-31');
  assert.equal(occ[1], '2026-02-28', 'fin de mois ramenée au dernier jour');
});

test('matricule : lettres du prénom et du nom + 6 chiffres', () => {
  assert.equal(U.matPrefix('Marie Dupont'), 'MD');
  assert.equal(U.matPrefix('Élodie Ébert'), 'EE', 'accents retirés');
  assert.equal(U.matPrefix('Jean-Pierre Le Gall'), 'JL');
  assert.equal(U.matNorm('123456', 'Marie Dupont'), 'MD123456', 'chiffres seuls : lettres ajoutées');
  assert.equal(U.matNorm(' md 123456 ', 'Marie Dupont'), 'MD123456');
  assert.equal(U.matValid('MD123456'), true);
  assert.equal(U.matValid('MD12345'), false);
  assert.equal(U.matValid('jdupont'), false);
  assert.equal(U.matOf({ winUser: 'md123456', mat: 'XX000000' }), 'MD123456', 'la session Windows fait foi');
  assert.equal(U.matOf({ mat: 'MD123456' }), 'MD123456');
  const team = [{ id: 'a', name: 'Marie Dupont', winUser: 'MD123456' }];
  assert.equal(U.findMember(team, 'md123456').id, 'a', 'ajout rapide : +MD123456');
});

test('affichage personnel : valeurs par défaut, reprise de l\'ancien réglage, thèmes', () => {
  const s1 = { general: { appearance: 'clair' } };
  const d1 = U.display(s1);
  assert.equal(d1.theme, 'clair', 'ancien « Clair » repris');
  assert.equal(d1.menuPos, 'gauche');
  assert.equal(s1.display, d1, 'complété en place');
  assert.equal(U.display({ general: {} }).theme, 'nuit');
  const s2 = { display: { theme: 'ocean', nav: 'abîmé' } };
  assert.deepEqual(U.display(s2).nav, { order: [], hidden: [] }, 'liste des pages réparée');
  assert.equal(U.themeKey({ theme: 'inconnu' }), 'nuit');
  assert.equal(U.themeKey({ theme: 'auto' }), 'nuit', 'sans Windows : thème sombre');
  for (const [k, t] of Object.entries(U.THEMES)) {
    assert.ok(['dark', 'light', 'auto'].includes(t.base), k);
    for (const c of Object.values(t.v || {})) assert.match(c, /^#[0-9a-f]{6}$/i, k);
  }
  for (const [, ff] of Object.values(U.FONTS)) assert.ok(!/[;{}<>]/.test(ff));
});
