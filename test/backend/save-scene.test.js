/** Adding and editing scenes from the board, and clearing scenes that are gone. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RESOLVERS, storageKeys } from '../../src/shared/contracts.js';
import { planReschedule } from '../../src/engine/index.js';
import { DAYS, PROJECT, reply, setup } from './fakes.js';

const SCENE = {
  title: 'Night market', cast: ['Maya', 'Lee'], location: 'Market', setting: 'EXT', time: 'NIGHT', minutes: 120, shootDate: '2027-01-06',
};

async function world({ sample = true } = {}) {
  const w = setup();
  w.deps.engine = planReschedule;
  if (sample) await w.load();
  w.jira.calls.length = 0;
  let forms = 0;
  // Every call is a newly opened form, unless "more" says otherwise.
  w.save = (scene, before, more) =>
    w.call(RESOLVERS.saveScene, { scene: { ...SCENE, ...scene }, before, createId: `form-id-${(forms += 1)}`, ...more });
  w.clear = () => w.call(RESOLVERS.removeMissingScenes);
  w.find = async (number) => (await w.read()).schedule.scenes.find((s) => s.sceneNumber === number);
  return w;
}

test('a new scene becomes a Jira issue, and a date in a new week becomes a shoot day', async () => {
  const w = await world();
  const { ok, schedule, key } = await w.save();
  assert.equal(ok, true);
  const added = schedule.scenes.at(-1);
  assert.deepEqual({ ...added, id: 0 }, { ...SCENE, id: 0, key, sceneNumber: 15, own: true });
  assert.deepEqual(schedule.days, [...DAYS, '2027-01-06']);
  const issue = w.jira.scene(15);
  assert.deepEqual([issue.summary, issue.duedate, issue.labels], ['Night market', '2027-01-06', []]);
});

test('an empty project can start its own shoot, and the sample is then refused', async () => {
  const w = await world({ sample: false });
  const { schedule } = await w.save();
  assert.deepEqual([schedule.scenes.length, schedule.scenes[0].sceneNumber, schedule.days], [1, 1, ['2027-01-06']]);

  w.jira.calls.length = 0;
  for (const reset of [false, true]) assert.match((await w.load({ reset })).error.message, /its own scenes/);
  assert.equal(w.jira.writes().length, 0);
});

test('a reset restores the sample scenes and leaves added ones alone', async () => {
  const w = await world();
  await w.save();
  const pitch = await w.find(4);
  await w.save({ ...pitch, title: 'Changed', minutes: 60 }, pitch);
  const { schedule } = await w.load({ reset: true });
  assert.equal(schedule.scenes.length, 15);
  assert.deepEqual([schedule.scenes[3].title, schedule.scenes[3].minutes], ['The pitch', 180]);
  assert.deepEqual([schedule.scenes[14].title, schedule.scenes[14].shootDate], ['Night market', '2027-01-06']);
});

test('an added scene is planned like any other', async () => {
  const w = await world();
  await w.save({ shootDate: DAYS[4] });
  const { plan } = await w.simulate({ rainDates: [DAYS[4]] });
  assert.ok(plan.moves.some((move) => move.sceneNumber === 15));
  const { schedule } = await w.apply(plan.planId);
  assert.equal(schedule.scenes.at(-1).own, true, 'an approval keeps the mark');
});

test('an edit changes the details, title and due date, and keeps the old day', async () => {
  const w = await world({ sample: false });
  await w.save();
  const before = await w.find(1);
  const { ok, schedule } = await w.save({ title: 'Fish market', minutes: 90, shootDate: '2027-01-07' }, before);
  assert.equal(ok, true);
  assert.deepEqual(schedule.scenes, [{ ...before, title: 'Fish market', minutes: 90, shootDate: '2027-01-07' }]);
  assert.deepEqual(schedule.days, ['2027-01-06', '2027-01-07']);
  assert.equal(w.jira.scene(1).duedate, '2027-01-07');
});

test('an edit is refused if the scene changed meanwhile or is not in the shoot', async () => {
  const w = await world();
  const before = await w.find(3);
  w.jira.scene(3).property.shootDate = DAYS[1];
  const stranger = w.jira.add({ summary: 'Not a scene' });
  w.jira.calls.length = 0;
  assert.equal((await w.save({}, before)).error.code, 'SCHEDULE_CHANGED');
  assert.equal((await w.save({}, { ...before, id: stranger.id })).error.code, 'INVALID_INPUT');
  assert.equal(w.jira.writes().length, 0);
});

test('names keep the spelling already in the shoot', async () => {
  const w = await world();
  const { schedule } = await w.save({ cast: ['maya', ' MAYA ', 'Lee  Ann', 'lee ann'] });
  assert.deepEqual(schedule.scenes.at(-1).cast, ['Maya', 'Lee Ann']);
});

test('bad details are refused before anything is written', async () => {
  const w = await world();
  const bad = [
    { title: ' ' }, { title: 5 }, { title: 'x'.repeat(201) }, { location: '' }, { cast: 'Maya' }, { cast: ['Maya: lead'] }, { cast: [''] },
    { cast: Array(31).fill('A') }, { setting: 'OUT' }, { time: 'NOON' }, { minutes: 0 }, { minutes: 601 }, { minutes: 1.5 }, { minutes: '60' },
    { shootDate: '2027-02-30' }, { shootDate: '0027-01-06' },
  ];
  for (const fields of bad) assert.equal((await w.save(fields)).error?.code, 'INVALID_INPUT', JSON.stringify(fields).slice(0, 60));
  assert.equal(w.jira.writes().length, 0);
});

test('a user without permission is told so', async () => {
  const w = await world();
  const before = await w.find(1);
  Object.assign(w.jira, { canCreate: false, canEdit: false });
  assert.equal((await w.save()).error.code, 'NO_PERMISSION');
  assert.equal((await w.save({}, before)).error.code, 'NO_PERMISSION');
  assert.equal(w.jira.writes().length, 0);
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
  const { schedule } = await w.save();
  assert.deepEqual([schedule.days, schedule.castUnavailable, schedule.scenes[0].sceneNumber], [['2027-01-06'], [], 1]);
  assert.deepEqual(w.kvs.data.get(storageKeys.shoot(PROJECT)).sceneIssueIds, [schedule.scenes[0].id]);
});

test('adding again after the record could not be saved finishes the first attempt', async () => {
  const w = await world();
  const { set } = w.kvs;
  w.kvs.set = async (key, ...rest) => {
    if (key === storageKeys.shoot(PROJECT)) throw new Error('storage is down');
    return set(key, ...rest);
  };
  const form = { createId: 'the-same-form' };
  assert.equal((await w.save({}, undefined, form)).ok, false);
  assert.equal(w.jira.issues.size, 15, 'the issue exists, but is not in the shoot');

  w.kvs.set = set;
  const { ok, schedule } = await w.save({ title: 'Fish market', minutes: 90 }, undefined, { ...form, retry: true });
  assert.equal(ok, true);
  assert.equal(w.jira.issues.size, 15, 'no second issue');
  const { title, minutes, sceneNumber } = schedule.scenes.at(-1);
  assert.deepEqual([title, minutes, sceneNumber], ['Fish market', 90, 15], 'the latest form counts');
});

test('adding again after the answer got lost does not create a second issue', async () => {
  const w = await world();
  const form = { createId: 'the-same-form' };
  let reads = 0;
  // The second read of the scenes is the one after saving.
  w.jira.intercept = (call) => (call.path.endsWith('/bulkfetch') && (reads += 1) === 2 ? reply(500) : undefined);
  assert.equal((await w.save({}, undefined, form)).ok, false);
  assert.equal(w.record().sceneIssueIds.length, 15);

  w.jira.intercept = null;
  assert.equal((await w.save({}, undefined, { ...form, retry: true })).schedule.scenes.length, 15);
  assert.equal(w.jira.issues.size, 15);
});

test('a refused title saves nothing, and the same form can be saved again', async () => {
  const w = await world();
  const before = await w.find(4);
  const change = { ...before, title: 'New title', minutes: 45 };
  w.jira.intercept = (call) => (call.method === 'PUT' && call.body.fields?.summary ? reply(400) : undefined);
  assert.equal((await w.save(change, before)).ok, false);
  assert.deepEqual(await w.find(4), before);

  w.jira.intercept = null;
  assert.equal((await w.save(change, before)).ok, true);
  assert.deepEqual(await w.find(4), change);
  assert.equal((await w.save(change, before)).ok, true, 'saving once more is harmless');
});

test('added scenes never take the number of a deleted sample scene', async () => {
  const w = await world();
  w.jira.issues.delete(w.jira.scene(14).id);
  await w.clear();
  assert.equal((await w.save()).schedule.scenes.at(-1).sceneNumber, 15);
  const { schedule } = await w.load({ reset: true });
  assert.equal(schedule.scenes.length, 15);
  assert.equal(schedule.scenes.find((s) => s.sceneNumber === 14).title, 'Street walk');
});

test('a new scene needs a form ID', async () => {
  const w = await world();
  for (const createId of [undefined, 5, 'short', 'has spaces in it']) {
    assert.equal((await w.save({}, undefined, { createId })).error.code, 'INVALID_INPUT');
  }
  assert.equal(w.jira.writes().length, 0);
});
