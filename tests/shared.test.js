'use strict';
// Tests du moteur de partage (deux postes simulés sur un même dossier commun).
// Lancer : npm test
const { test } = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { SharedSpace } = require('../shared.js');

const MARIE = { user: 'marie', name: 'Marie', meId: 'm1', isManager: true };
const PAUL = { user: 'paul', name: 'Paul', meId: 'm2', isManager: false, hierIds: [] };
const TEAM = [{ id: 'm1', name: 'Marie', manager: true, winUser: 'marie' }, { id: 'm2', name: 'Paul', winUser: 'paul' }];
const readItem = (F, dir, id) => JSON.parse(fs.readFileSync(path.join(F, dir, id + '.json'), 'utf8'));

async function setup(settings) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mt-test-'));
  const F = path.join(root, 'commun'); fs.mkdirSync(F);
  const la = path.join(root, 'A'), lb = path.join(root, 'B'); fs.mkdirSync(la); fs.mkdirSync(lb);
  await SharedSpace.create(F, { team: TEAM, themes: [{ id: 'th1', name: 'Travail' }], ...settings }, 'Marie');
  const notes = { A: [], B: [] };
  const A = new SharedSpace({ localDir: la, onNotice: (n) => notes.A.push(...n) });
  const B = new SharedSpace({ localDir: lb, onNotice: (n) => notes.B.push(...n) });
  await A.open(F); await B.open(F);
  return { root, F, A, B, notes };
}
async function save(S, view, ctx) { const r = S.stage(view, ctx); await S.chain; return r; }

test('partage de base : tâches communes, tâche privée, champs personnels', async () => {
  const { F, A, B } = await setup();
  const v = A.view();
  v.tasks.push({ id: 't1', title: 'Rapport', myDay: '2026-12-01', color: '#ff0000' }, { id: 'tp', title: 'Perso', private: true });
  const r = await save(A, v, MARIE);
  assert.deepStrictEqual(r.local.tasks.map((t) => t.id), ['tp']);
  const disk = readItem(F, 'taches', 't1');
  assert.strictEqual(disk.myDay, undefined); assert.strictEqual(disk.color, undefined);
  await B.poll();
  assert.deepStrictEqual(B.view().tasks.map((t) => t.id), ['t1']);
});

test('modifications simultanées : fusion champ par champ', async () => {
  const { F, A, B } = await setup();
  let v = A.view(); v.tasks.push({ id: 't1', title: 'Rapport', progress: 0 }); await save(A, v, MARIE);
  await B.poll();
  const vA = A.view(), vB = B.view();
  vA.tasks[0].progress = 50; vB.tasks[0].title = 'Rapport annuel';
  await save(A, vA, MARIE); await save(B, vB, { ...MARIE, user: 'sophie', name: 'Sophie' });
  const d = readItem(F, 'taches', 't1');
  assert.strictEqual(d.progress, 50); assert.strictEqual(d.title, 'Rapport annuel');
});

test('droits : un membre ne supprime pas, n\'archive pas, ne modifie pas l\'équipe', async () => {
  const { F, A, B } = await setup();
  let v = A.view(); v.tasks.push({ id: 't1', title: 'Audit' }); await save(A, v, MARIE);
  await B.poll();
  v = B.view(); let r = await save(B, { ...v, tasks: [] }, PAUL);
  assert.strictEqual(r.rejected[0].reason, 'delete'); assert.ok(fs.existsSync(path.join(F, 'taches', 't1.json')));
  v = B.view(); v.tasks[0].archived = true; r = B.stage(v, PAUL); assert.strictEqual(r.rejected[0].reason, 'archive');
  v = B.view(); v.settings.team = [...v.settings.team, { id: 'x', name: 'Intrus' }]; r = B.stage(v, PAUL);
  assert.strictEqual(r.rejected[0].reason, 'settings');
});

test('approbation : la modification d\'un membre devient une proposition, l\'attribution est refusée', async () => {
  const appr = { enabled: true, newTasks: true, exempt: ['progress'] };
  const { F, A, B } = await setup({ approval: appr });
  let v = A.view(); v.tasks.push({ id: 't1', title: 'Audit', deadline: '2026-12-10', assignees: ['m1'] }); await save(A, v, { ...MARIE, approval: appr });
  await B.poll();
  v = B.view(); Object.assign(v.tasks[0], { deadline: '2026-12-20', progress: 50, assignees: ['m2'] });
  const r = await save(B, v, { ...PAUL, approval: appr });
  assert.ok(r.rejected.some((x) => x.reason === 'assign')); assert.strictEqual(r.proposed.length, 1);
  const d = readItem(F, 'taches', 't1');
  assert.strictEqual(d.deadline, '2026-12-10'); assert.strictEqual(d.progress, 50); assert.deepStrictEqual(d.assignees, ['m1']);
  const props = fs.readdirSync(path.join(F, 'propositions'));
  assert.strictEqual(props.length, 1);
  assert.deepStrictEqual(readItem(F, 'propositions', props[0].slice(0, -5)).changes, { deadline: '2026-12-20' });
  v = B.view(); v.proposals[0].status = 'approved';
  assert.strictEqual(B.stage(v, { ...PAUL, approval: appr }).rejected[0].reason, 'approval');
});

test('une tâche supprimée par un responsable n\'est pas recréée par la vue en retard d\'un autre', async () => {
  const { F, A, B } = await setup();
  let v = A.view(); v.tasks.push({ id: 't1', title: 'Obsolète' }); await save(A, v, MARIE);
  await B.poll();
  v = B.view(); await save(B, { ...v, tasks: [] }, { ...MARIE, user: 'sophie', name: 'Sophie' });
  const stale = A.view();
  await A.poll();
  stale.tasks.push({ id: 't2', title: 'Nouvelle' });
  const r = await save(A, stale, MARIE);
  assert.ok(!fs.existsSync(path.join(F, 'taches', 't1.json')), 't1 ne doit pas réapparaître');
  assert.ok(fs.existsSync(path.join(F, 'taches', 't2.json')));
  assert.ok(r.rejected.some((x) => x.reason === 'gone'));
});

test('un fichier verrouillé n\'entraîne jamais la perte de la modification', async () => {
  const { F, A } = await setup();
  let v = A.view(); v.tasks.push({ id: 't1', title: 'Avant' }); await save(A, v, MARIE);
  const f = path.join(F, 'taches', 't1.json');
  const orig = fs.promises.rename; let fails = 0;
  fs.promises.rename = async (a, b) => { if (b === f && fails < 6) { fails++; throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' }); } return orig(a, b); };
  try {
    v = A.view(); v.tasks[0].title = 'Après'; await save(A, v, MARIE);
    for (let i = 0; i < 5; i++) await A.poll();
    assert.strictEqual(A.outbox.length, 1, 'toujours en attente'); assert.ok(A.status.blocked >= 1);
    await A.poll(); await A.poll();
  } finally { fs.promises.rename = orig; }
  assert.strictEqual(readItem(F, 'taches', 't1').title, 'Après');
  assert.strictEqual(A.outbox.length, 0);
});

test('abandon des écritures bloquées : on reprend la version du dossier commun', async () => {
  const { F, A } = await setup();
  let v = A.view(); v.tasks.push({ id: 't1', title: 'Disque' }); await save(A, v, MARIE);
  const f = path.join(F, 'taches', 't1.json');
  const orig = fs.promises.rename;
  fs.promises.rename = async (a, b) => { if (b === f) throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); return orig(a, b); };
  try { v = A.view(); v.tasks[0].title = 'Local'; await save(A, v, MARIE); await A.poll(); } finally { fs.promises.rename = orig; }
  const n = await A.discardBlocked();
  assert.strictEqual(n, 1);
  assert.strictEqual(A.view().tasks[0].title, 'Disque');
});

test('hors connexion : modifications gardées puis envoyées au retour', async () => {
  const { F, A } = await setup();
  let v = A.view(); v.tasks.push({ id: 't1', title: 'X', progress: 0 }); await save(A, v, MARIE);
  fs.renameSync(F, F + '-off');
  v = A.view(); v.tasks[0].progress = 80; await save(A, v, MARIE);
  assert.strictEqual(A.status.online, false);
  fs.renameSync(F + '-off', F); await A.poll();
  assert.strictEqual(readItem(F, 'taches', 't1').progress, 80);
});

test('création de l\'espace : exclusive (pas d\'écrasement)', async () => {
  const { F } = await setup();
  await assert.rejects(() => SharedSpace.create(F, { team: [] }, 'Autre'), (e) => e.code === 'EEXIST');
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(F, 'equipe.json'))).settings.team.length, 2);
});

test('entretien : sauvegarde hebdomadaire, propositions anciennes, réintégration', async () => {
  const { F, A } = await setup();
  let v = A.view(); v.tasks.push({ id: 't1', title: 'A garder' }, { id: 't2', title: 'Perdue' });
  v.proposals.push({ id: 'p-old', status: 'approved', decidedAt: '2020-01-01T00:00:00Z', at: '2020-01-01T00:00:00Z', title: 'vieille', changes: {}, before: {} });
  await save(A, v, MARIE);
  const r = await A.housekeeping(MARIE);
  assert.ok(r.snapshot); assert.strictEqual(r.proposals, 1);
  assert.strictEqual((await A.snapshots()).length, 1);
  fs.unlinkSync(path.join(F, 'taches', 't2.json')); // effacé à la main
  await A.poll();
  const n = await A.restoreMissing(r.snapshot, MARIE);
  assert.strictEqual(n, 1);
  assert.ok(fs.existsSync(path.join(F, 'taches', 't2.json')));
  assert.strictEqual((await A.housekeeping(MARIE)).snapshot, null, 'une seule sauvegarde par semaine');
});

test('corbeille et restauration', async () => {
  const { F, A, B } = await setup();
  let v = A.view(); v.tasks.push({ id: 't1', title: 'Supprimée' }); await save(A, v, MARIE);
  v = A.view(); await save(A, { ...v, tasks: [] }, MARIE);
  const tr = await A.trash(); assert.strictEqual(tr.length, 1);
  await A.restore(tr[0].file, MARIE); await B.poll();
  assert.ok(B.view().tasks.some((t) => t.id === 't1'));
  assert.ok(fs.existsSync(path.join(F, 'taches', 't1.json')));
});
