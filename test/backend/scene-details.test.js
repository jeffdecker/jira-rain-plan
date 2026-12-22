/** Scene details on a ticket, due dates changed in Jira, and scenes that are gone. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RESOLVERS, storageKeys } from '../../src/shared/contracts.js';
import { planReschedule } from '../../src/engine/index.js';
import { DAYS, PROJECT, setup } from './fakes.js';

const DETAILS = { cast: ['Maya', 'Lee'], location: 'Market', setting: 'EXT', time: 'NIGHT', minutes: 120 };

async function world({ sample = true } = {}) {
  const w = setup();
  w.deps.engine = planReschedule;
  if (sample) await w.load();
  w.jira.calls.length = 0;
  w.ticket = (fields) => w.jira.add({ summary: 'Night market', duedate: '2027-01-06', ...fields });
  w.details = (issue) => w.call(RESOLVERS.getSceneDetails, {}, { issue });
  w.save = (issue, details) => w.call(RESOLVERS.saveSceneDetails, { ...DETAILS, ...details }, { issue });
  w.leave = (issue) => w.call(RESOLVERS.removeScene, {}, { issue });
  w.clear = () => w.call(RESOLVERS.removeMissingScenes);
  return w;
}

test('a due date changed in Jira is the new shoot day, on a new day too', async () => {
  const w = await world();
  w.jira.scene(1).duedate = DAYS[2];
  w.jira.scene(2).duedate = '2027-01-06';
  w.jira.scene(3).duedate = null; // the last known day counts
  const { schedule } = await w.read();
  assert.deepEqual(schedule.scenes.slice(0, 3).map((s) => s.shootDate), [DAYS[2], '2027-01-06', DAYS[0]]);
  assert.deepEqual(schedule.days, [...DAYS, '2027-01-06']);
});

test('filling in the details makes a ticket a scene of the shoot', async () => {
  const w = await world();
  const issue = w.ticket();
  assert.deepEqual(await w.details(issue), {
    ok: true, inShoot: false, scene: null, dueDate: '2027-01-06', knownCast: ['Maya', 'Priya', 'Sam', 'Theo'],
  });
  const saved = await w.save(issue);
  assert.deepEqual([saved.ok, saved.inShoot, saved.scene.sceneNumber], [true, true, 15]);

  const { schedule } = await w.read();
  assert.deepEqual(schedule.scenes.at(-1), {
    ...DETAILS, id: issue.id, key: issue.key, title: 'Night market', sceneNumber: 15, shootDate: '2027-01-06', own: true,
  });
  assert.deepEqual(schedule.days, [...DAYS, '2027-01-06']);
  assert.equal(w.jira.issues.size, 15, 'no issue is created');
});

test('it is planned like any other scene, and approving moves its due date', async () => {
  const w = await world();
  const issue = w.ticket({ duedate: DAYS[4] });
  await w.save(issue);
  const { plan } = await w.simulate({ rainDates: [DAYS[4]] });
  const move = plan.moves.find((m) => m.id === issue.id);
  await w.apply(plan.planId);
  assert.equal(w.jira.issues.get(issue.id).duedate, move.toDate);
  assert.equal(w.jira.issues.get(issue.id).property.own, true, 'an approval keeps the mark');
});

test('saving again changes the details and keeps the number and the title', async () => {
  const w = await world();
  const issue = w.ticket();
  await w.save(issue);
  await w.save(issue, { minutes: 45, cast: [] });
  const { schedule } = await w.read();
  assert.deepEqual([schedule.scenes.length, schedule.scenes.at(-1).minutes, schedule.scenes.at(-1).sceneNumber], [15, 45, 15]);

  const pitch = w.jira.scene(4);
  await w.save(pitch, { minutes: 60 });
  assert.deepEqual([pitch.property.sceneNumber, pitch.property.minutes, 'own' in pitch.property], [4, 60, false]);
});

test('a shoot can start from tickets alone, and the sample is then refused', async () => {
  const w = await world({ sample: false });
  const issue = w.ticket();
  await w.save(issue);
  assert.deepEqual((await w.read()).schedule.days, ['2027-01-06']);
  issue.duedate = '2027-01-07';
  assert.deepEqual((await w.read()).schedule.days, ['2027-01-07'], 'a day set by mistake does not stay behind');

  w.jira.calls.length = 0;
  for (const reset of [false, true]) assert.match((await w.load({ reset })).error.message, /its own scenes/);
  assert.equal(w.jira.writes().length, 0);
});

test('a reset restores the sample scenes, also a deleted one, and leaves other scenes alone', async () => {
  const w = await world();
  w.jira.issues.delete(w.jira.scene(14).id);
  await w.clear();
  const issue = w.ticket();
  assert.equal((await w.save(issue)).scene.sceneNumber, 15, 'the numbers of the sample stay free');
  w.jira.scene(4).duedate = DAYS[4];
  const before = structuredClone(issue);

  const { schedule } = await w.load({ reset: true });
  assert.deepEqual([schedule.scenes.length, schedule.scenes[3].shootDate, schedule.scenes[13].title], [15, DAYS[1], 'Street walk']);
  assert.deepEqual(issue, before);
});

test('a ticket needs a due date first', async () => {
  const w = await world();
  const issue = w.ticket({ duedate: null });
  assert.match((await w.save(issue)).error.message, /Set a due date/);
  issue.duedate = '2027-01-06';
  assert.equal((await w.save(issue)).ok, true);
});

test('names keep the spelling already in the shoot', async () => {
  const w = await world();
  const { scene } = await w.save(w.ticket(), { cast: ['maya', ' MAYA ', 'Lee  Ann', 'lee ann'] });
  assert.deepEqual(scene.cast, ['Maya', 'Lee Ann']);
});

test('bad details are refused before anything is written', async () => {
  const w = await world();
  const issue = w.ticket();
  const bad = [
    { location: '' }, { location: 5 }, { location: 'x'.repeat(201) }, { cast: 'Maya' }, { cast: ['Maya: lead'] }, { cast: [''] },
    { cast: Array(31).fill('A') }, { setting: 'OUT' }, { time: 'NOON' }, { minutes: 0 }, { minutes: 601 }, { minutes: 1.5 }, { minutes: '60' },
  ];
  for (const fields of bad) assert.equal((await w.save(issue, fields)).error?.code, 'INVALID_INPUT', JSON.stringify(fields).slice(0, 60));
  assert.equal(w.jira.writes().length, 0);
});

test('only a visible ticket of this project can be saved, by a user who may edit it', async () => {
  const w = await world();
  const elsewhere = w.ticket({ projectId: '10001' });
  const hidden = w.ticket();
  w.jira.hidden.add(hidden.id);
  for (const issue of [elsewhere, hidden, undefined]) assert.equal((await w.save(issue)).error.code, 'NO_PERMISSION');
  w.jira.canEdit = false;
  assert.equal((await w.save(w.ticket())).error.code, 'NO_PERMISSION');
  assert.equal(w.jira.writes().length, 0);
});

test('taking a scene out leaves the ticket alone, and it can come back', async () => {
  const w = await world();
  const issue = w.ticket();
  await w.save(issue);
  const before = structuredClone(issue);
  assert.equal((await w.leave(issue)).inShoot, false);
  assert.equal((await w.read()).schedule.scenes.length, 14);
  assert.deepEqual(issue, before);

  // Meanwhile another ticket took its number.
  await w.save(w.ticket());
  assert.equal((await w.save(issue)).scene.sceneNumber, 16);
});

test('a deleted scene is counted, and only a project admin can clear it', async () => {
  const w = await world();
  w.jira.issues.delete(w.jira.scene(2).id);
  assert.equal((await w.read()).missing, 1);
  assert.equal((await w.simulate()).error.code, 'NO_PERMISSION');

  w.jira.admin = false;
  assert.equal((await w.clear()).error.code, 'NO_PERMISSION');
  assert.equal(w.record().sceneIssueIds.length, 14);

  w.jira.admin = true;
  assert.equal((await w.clear()).removed, 1);
  assert.equal((await w.read()).missing, 0);
  assert.equal((await w.simulate()).ok, true);
});

test('a shoot that lost all its scenes starts clean', async () => {
  const w = await world();
  w.jira.issues.clear();
  await w.clear();
  const issue = w.ticket();
  await w.save(issue);
  const { schedule } = await w.read();
  assert.deepEqual([schedule.days, schedule.castUnavailable, schedule.scenes[0].sceneNumber], [['2027-01-06'], [], 1]);
  assert.deepEqual(w.kvs.data.get(storageKeys.shoot(PROJECT)).sceneIssueIds, [issue.id]);
});
