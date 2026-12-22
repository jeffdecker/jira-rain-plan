import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storageKeys } from '../../src/shared/contracts.js';
import { DAYS, PROJECT, reply, setup } from './fakes.js';

const sceneNumbers = (world) =>
  [...world.jira.issues.values()].map((issue) => issue.property?.sceneNumber).sort((a, b) => a - b);
const FOURTEEN = Array.from({ length: 14 }, (_, i) => i + 1);

test('an empty project has an empty schedule', async () => {
  const world = setup();
  assert.deepEqual(await world.read(), { ok: true, missing: 0, schedule: { days: [], scenes: [], castUnavailable: [] } });
});

test('loading twice creates 14 issues in total', async () => {
  const world = setup();
  const first = await world.load();
  const second = await world.load();

  assert.equal(first.created, 14);
  assert.equal(second.created, 0);
  assert.deepEqual(sceneNumbers(world), FOURTEEN);
  assert.deepEqual(second.schedule.days, DAYS);
  assert.equal(second.schedule.scenes.length, 14);
  assert.equal(second.schedule.castUnavailable.length, 5);

  const park = world.jira.scene(10);
  assert.equal(park.summary, 'Park run');
  assert.deepEqual(park.labels, ['rain-plan-sample']);
  assert.equal(park.duedate, DAYS[3]);
  assert.deepEqual(Object.keys(park.property).sort(), [
    'cast', 'location', 'minutes', 'sceneNumber', 'setting', 'shootDate', 'time',
  ]);
});

test('two loads at the same moment create 14 issues in total', async () => {
  const world = setup();
  const results = await Promise.all([world.load(), world.load()]);

  assert.equal(world.jira.issues.size, 14);
  assert.deepEqual(results.map((r) => r.ok).sort(), [false, true]);
  assert.match(results.find((r) => !r.ok).error.message, /already being updated/);
});

test('a lock left behind by a stopped call is ignored once it is old', async () => {
  const world = setup();
  await world.kvs.set(`lock:${PROJECT}:0`, { at: world.time });
  assert.equal((await world.load()).ok, false);

  world.time += 61_000;
  assert.equal((await world.load()).created, 14);
  // The old lock is left to expire, and the new one is released.
  assert.deepEqual([...world.kvs.data.keys()].filter((key) => key.startsWith('lock:')), [`lock:${PROJECT}:0`]);
});

test('scenes are recovered when the shoot record is missing', async () => {
  const world = setup();
  await world.load();
  await world.kvs.delete(storageKeys.shoot(PROJECT));
  world.time += 14 * 24 * 60 * 60 * 1000; // two weeks later

  const result = await world.load();

  assert.equal(result.created, 0);
  assert.equal(world.jira.issues.size, 14);
  assert.equal(world.record().sceneIssueIds.length, 14);
  // The days come from the week the scenes are in, not from today.
  assert.deepEqual(result.schedule.days, DAYS);
});

test('after a partial create, the next load creates only the rest', async () => {
  const world = setup();
  world.jira.intercept = (call) => {
    if (call.path !== '/rest/api/3/issue/bulk') return;
    world.jira.intercept = null;
    const issues = call.body.issueUpdates.slice(0, 10).map(({ fields, properties }) => {
      const { id, key } = world.jira.add({
        summary: fields.summary,
        labels: fields.labels,
        property: properties[0].value,
      });
      return { id, key };
    });
    const errors = [10, 11, 12, 13].map((failedElementNumber) => ({ failedElementNumber, status: 400 }));
    return reply(201, { issues, errors });
  };

  const first = await world.load();
  assert.equal(first.ok, false);
  assert.match(first.error.message, /created 10 of 14/);
  assert.equal(world.record().sceneIssueIds.length, 10);

  const second = await world.load();
  assert.equal(second.created, 4);
  assert.deepEqual(sceneNumbers(world), FOURTEEN);
});

test('created issues are remembered even if a later step fails and search lags', async () => {
  const world = setup();
  let fetches = 0;
  world.jira.intercept = (call) => {
    if (call.path === '/rest/api/3/search/jql') return reply(200, { issues: [] });
    // The read after creating fails.
    if (call.path === '/rest/api/3/issue/bulkfetch' && (fetches += 1) === 1) return reply(500);
  };

  assert.equal((await world.load()).ok, false);
  assert.equal(world.record().sceneIssueIds.length, 14);
  assert.equal((await world.load()).created, 0);
  assert.equal(world.jira.issues.size, 14);
});

test('a field the project rejects is left out instead of failing the load', async () => {
  const world = setup();
  world.jira.intercept = (call) => {
    if (call.path === '/rest/api/3/issue/bulk' && call.body.issueUpdates[0].fields.duedate) {
      return reply(400, {
        issues: [],
        errors: [{ failedElementNumber: 0, elementErrors: { errors: { duedate: 'not on screen' } } }],
      });
    }
  };

  assert.equal((await world.load()).created, 14);
  assert.equal(world.jira.issues.size, 14);
});

test('reset restores sample scenes to the coming week and leaves other issues alone', async () => {
  const world = setup();
  await world.load();
  const park = world.jira.scene(10);
  park.property = { ...park.property, shootDate: DAYS[0], minutes: 1, note: 'keep me' };
  park.summary = 'Renamed';
  world.jira.scene(1).labels = []; // still in the app's own record
  // A user's own scene: no sample label and not in the record.
  const own = world.jira.add({ summary: 'Mine', property: { ...park.property, shootDate: DAYS[0] } });
  const ownBefore = structuredClone(own);
  world.time += 7 * 24 * 60 * 60 * 1000;

  const result = await world.load({ reset: true });

  assert.equal(result.ok, true);
  assert.equal(result.created, 0);
  assert.equal(park.property.shootDate, '2027-01-07');
  assert.equal(park.property.minutes, 180);
  assert.equal(park.property.note, 'keep me');
  assert.equal(park.summary, 'Park run');
  assert.equal(park.duedate, '2027-01-07');
  assert.equal(world.jira.scene(1).property.shootDate, '2027-01-04');
  assert.deepEqual(world.jira.issues.get(own.id), ownBefore);
  assert.deepEqual(result.schedule.days, ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08']);
});

test('a deleted scene is replaced for a project admin', async () => {
  const world = setup();
  await world.load();
  world.jira.issues.delete(world.jira.scene(3).id);

  const result = await world.load();

  assert.equal(result.created, 1);
  assert.deepEqual(sceneNumbers(world), FOURTEEN);
  assert.equal(world.jira.scene(3).property.shootDate, DAYS[0]);
  assert.equal((await world.simulate()).ok, true);
});

test('a scene the user cannot see is never duplicated or planned around', async () => {
  const world = setup();
  await world.load();
  world.jira.admin = false;
  world.jira.hidden.add(world.jira.scene(3).id);
  world.jira.calls.length = 0;

  const load = await world.load();
  const reset = await world.load({ reset: true });
  const simulate = await world.simulate();

  for (const result of [load, reset, simulate]) assert.equal(result.error.code, 'NO_PERMISSION');
  assert.equal(world.jira.writes().length, 0);
  assert.equal(world.jira.issues.size, 14);
});

test('a user who cannot create issues gets a clear message and nothing is written', async () => {
  const world = setup();
  world.jira.canCreate = false;

  const result = await world.load();

  assert.equal(result.error.code, 'NO_PERMISSION');
  assert.equal(world.jira.writes().length, 0);
});

test('a rejected create explains itself and can be tried again', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const world = setup();
  world.jira.intercept = (call) => {
    if (call.path === '/rest/api/3/issue/bulk') {
      const errors = [{ failedElementNumber: 0, elementErrors: { errors: { customfield_1: 'required' } } }];
      return reply(400, { issues: [], errors });
    }
  };

  const failed = await world.load();
  assert.match(failed.error.message, /wouldn't create/);

  world.jira.intercept = null;
  assert.equal((await world.load()).created, 14);
});

test('reset skips an issue that search still lists although its label was removed', async () => {
  const world = setup();
  await world.load();
  const stray = world.jira.add({
    summary: 'No longer a sample',
    property: { ...world.jira.scene(10).property, shootDate: DAYS[0] },
  });
  world.jira.intercept = (call) => {
    if (call.path === '/rest/api/3/search/jql') return reply(200, { issues: [{ id: stray.id }] });
  };

  assert.equal((await world.load({ reset: true })).ok, true);
  assert.equal(stray.summary, 'No longer a sample');
  assert.equal(stray.property.shootDate, DAYS[0]);
});

test('a free low lock number does not let a second caller in beside a held one', async () => {
  const world = setup();
  // Another call holds number 1, and storage has since deleted the stale number 0.
  await world.kvs.set(`lock:${PROJECT}:1`, { at: world.time });

  const result = await world.load();

  assert.match(result.error.message, /already being updated/);
  assert.equal(world.jira.writes().length, 0);
  assert.deepEqual([...world.kvs.data.keys()], [`lock:${PROJECT}:1`]);
});

test('reset reports a title that could not be restored', async () => {
  const world = setup();
  await world.load();
  world.jira.scene(10).summary = 'Renamed';
  world.jira.intercept = (call) => {
    if (call.method === 'PUT' && call.body.fields?.summary) return reply(400);
  };

  const failed = await world.load({ reset: true });
  assert.match(failed.error.message, /1 sample scene\(s\) couldn't be reset/);

  world.jira.intercept = null;
  assert.equal((await world.load({ reset: true })).ok, true);
  assert.equal(world.jira.scene(10).summary, 'Park run');
});
