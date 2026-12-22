import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planReschedule } from '../../src/engine/index.js';
import { storageKeys } from '../../src/shared/contracts.js';
import { DAYS, failSceneWrites, PROJECT, reply, setup, USER } from './fakes.js';

const datesOf = (world, ...numbers) => numbers.map((n) => world.jira.scene(n).property.shootDate);
const keysOf = (world, ...numbers) => numbers.map((n) => world.jira.scene(n).key);
const sceneWrites = (world) => world.jira.writes().filter((call) => call.method === 'PUT');

test('a plan is saved without changing Jira', async () => {
  const world = setup();
  await world.load();
  world.jira.calls.length = 0;

  const { ok, plan } = await world.simulate({
    rainDates: [DAYS[3], DAYS[1], DAYS[3]],
    castOut: [{ name: 'Maya', date: DAYS[2], extra: 'x' }, { name: 'Maya', date: DAYS[2] }],
  });

  assert.equal(ok, true);
  assert.deepEqual(plan.disruption, {
    rainDates: [DAYS[1], DAYS[3]],
    castOut: [{ name: 'Maya', date: DAYS[2] }],
  });
  assert.deepEqual(world.engine.received.disruption, plan.disruption);
  assert.equal(plan.moves.length, 2);
  assert.equal(world.jira.writes().length, 0);
  const saved = world.kvs.data.get(storageKeys.plan(plan.planId));
  assert.equal(saved.projectId, PROJECT);
  assert.equal(saved.accountId, USER);
  assert.equal(saved.baseSchedule.scenes.length, 14);
});

test('bad input is refused', async () => {
  const world = setup();
  assert.equal((await world.simulate()).error.code, 'INVALID_INPUT', 'no scenes yet');
  await world.load();

  const bad = [
    { rainDates: 'all week' },
    { rainDates: ['2026-02-30'] },
    { rainDates: ['2027-03-01'] }, // real, but not a shoot day
    { rainDates: [20261231] },
    { rainDates: Array(32).fill(DAYS[0]) },
    { castOut: [null] },
    { castOut: [{ name: 'Nobody', date: DAYS[0] }] },
    { castOut: [{ name: 'Maya', date: 'Thursday' }] },
    { castOut: {} },
    { castOut: Array(101).fill({ name: 'Maya', date: DAYS[0] }) },
  ];
  for (const payload of bad) {
    const result = await world.simulate(payload);
    assert.equal(result.error?.code, 'INVALID_INPUT', JSON.stringify(payload).slice(0, 80));
  }
  assert.equal([...world.kvs.data.keys()].filter((key) => key.startsWith('plan:')).length, 0);
});

test('approve writes only the planned moves and keeps other property fields', async () => {
  const world = setup();
  await world.load();
  world.jira.scene(10).property.note = 'keep me';
  const { plan } = await world.simulate();
  world.jira.calls.length = 0;

  const result = await world.apply(plan.planId);

  assert.equal(result.ok, true);
  assert.deepEqual(result.updated, keysOf(world, 10, 11));
  assert.deepEqual(result.failed, []);
  assert.deepEqual(datesOf(world, 10, 11), [DAYS[0], DAYS[1]]);
  assert.equal(world.jira.scene(10).duedate, DAYS[0]);
  assert.equal(world.jira.scene(10).property.note, 'keep me');
  assert.equal(world.jira.writes().length, 2); // due date and scene details go together
  assert.deepEqual(result.schedule, (await world.read()).schedule);
});

test('applying a fully applied plan again writes nothing', async () => {
  const world = setup();
  const plan = await world.planned();
  await world.apply(plan.planId);
  world.jira.calls.length = 0;

  const again = await world.apply(plan.planId);

  assert.equal(again.ok, true);
  assert.deepEqual(again.updated, keysOf(world, 10, 11));
  assert.equal(world.jira.writes().length, 0);
});

test('a plan is refused if the schedule changed', async () => {
  const world = setup();
  const plan = await world.planned();
  world.jira.scene(2).duedate = DAYS[4];

  const result = await world.apply(plan.planId);

  assert.equal(result.error.code, 'SCHEDULE_CHANGED');
  assert.equal(world.jira.writes().length, 0);
});

test('only the same user in the same project can apply a plan', async () => {
  const world = setup();
  const plan = await world.planned();

  const otherUser = await world.apply(plan.planId, { accountId: 'account-other' });
  const otherProject = await world.apply(plan.planId, { projectId: '10001' });
  const unknown = await world.apply('plan-999');
  const nonsense = await world.apply({ id: 1 });

  for (const result of [otherUser, otherProject, unknown, nonsense]) {
    assert.equal(result.error.code, 'PLAN_NOT_FOUND');
  }
  assert.equal(world.jira.writes().length, 0);
});

test('a plan older than a day is refused even if storage still returns it', async () => {
  const world = setup();
  const plan = await world.planned();
  world.time += 24 * 60 * 60 * 1000;

  assert.equal((await world.apply(plan.planId)).error.code, 'PLAN_NOT_FOUND');
  assert.equal(world.jira.writes().length, 0);
});

test('after a partial failure, a retry writes only what is left', async () => {
  const world = setup();
  const plan = await world.planned();
  world.jira.intercept = failSceneWrites(world.jira, 500, [11]);

  const first = await world.apply(plan.planId);
  assert.equal(first.ok, true);
  assert.deepEqual(first.updated, keysOf(world, 10));
  assert.deepEqual(first.failed, keysOf(world, 11));

  world.jira.intercept = null;
  world.jira.calls.length = 0;
  const retry = await world.apply(plan.planId);

  assert.deepEqual(retry.updated, keysOf(world, 10, 11));
  assert.deepEqual(retry.failed, []);
  assert.equal(sceneWrites(world).length, 1);
  assert.deepEqual(datesOf(world, 10, 11), [DAYS[0], DAYS[1]]);
});

test('a retry is refused after somebody else edits the schedule', async () => {
  for (const edited of [2, 10]) {
    const world = setup();
    const plan = await world.planned();
    world.jira.intercept = failSceneWrites(world.jira, 500, [11]);
    await world.apply(plan.planId);
    world.jira.intercept = null;
    world.jira.scene(edited).duedate = DAYS[4];
    world.jira.calls.length = 0;

    const retry = await world.apply(plan.planId);

    assert.equal(retry.error.code, 'SCHEDULE_CHANGED');
    assert.equal(world.jira.writes().length, 0);
  }
});

test('a change that Jira saved but reported as failed counts as done', async () => {
  const world = setup();
  const plan = await world.planned();
  world.jira.intercept = (call) => {
    const id = call.method === 'PUT' && call.path.match(/\/issue\/(\d+)$/)?.[1];
    if (id) {
      Object.assign(world.jira.issues.get(id), call.body.fields, { property: call.body.properties[0].value });
      return reply(504);
    }
  };

  const result = await world.apply(plan.planId);

  assert.deepEqual(result.failed, []);
  assert.deepEqual(result.updated, keysOf(world, 10, 11));
  assert.equal(world.jira.scene(10).duedate, DAYS[0]);
  assert.equal(world.jira.scene(11).duedate, DAYS[1]);
});

test('a refused due date is a failed scene, and nothing of it is saved', async () => {
  const world = setup();
  const plan = await world.planned();
  world.jira.intercept = (call) => (call.method === 'PUT' && call.body.fields?.duedate === DAYS[1] ? reply(400) : undefined);

  const result = await world.apply(plan.planId);

  assert.deepEqual(result.failed, keysOf(world, 11));
  assert.deepEqual([world.jira.scene(11).duedate, ...datesOf(world, 11)], [DAYS[3], DAYS[3]]);
});

test('a project without due dates uses the date in the scene details', async () => {
  const world = setup();
  await world.load();
  for (const issue of world.jira.issues.values()) issue.duedate = undefined;
  const { plan } = await world.simulate();
  world.jira.intercept = (call) => {
    if (call.method === 'PUT' && /\/issue\/\d+$/.test(call.path)) return reply(400);
  };

  const result = await world.apply(plan.planId);

  assert.deepEqual(result.failed, []);
  assert.deepEqual(datesOf(world, 10, 11), [DAYS[0], DAYS[1]]);
  assert.deepEqual(result.schedule, (await world.read()).schedule);
});

test('a rate limited write is repeated after the time Jira asks for', async () => {
  const world = setup();
  const plan = await world.planned();
  let limited = false;
  world.jira.intercept = (call) => {
    if (!limited && call.method === 'PUT') {
      limited = true;
      return reply(429, {}, { 'Retry-After': '2' });
    }
  };
  const started = world.time;

  const result = await world.apply(plan.planId);

  assert.deepEqual(result.failed, []);
  assert.equal(world.time - started, 2000);
});

test('a wait longer than the time left is not attempted', async () => {
  const world = setup();
  const plan = await world.planned();
  world.jira.intercept = (call) => {
    if (call.method === 'PUT') return reply(429, {}, { 'Retry-After': '60' });
  };
  const started = world.time;

  const result = await world.apply(plan.planId);

  assert.deepEqual(result.failed, keysOf(world, 10, 11));
  assert.equal(world.time, started);
});

test('writes stop when time is short, and the rest can be retried', async () => {
  const world = setup({ targets: { 1: 1, 2: 1, 3: 1, 4: 2, 5: 2, 6: 2, 7: 0, 8: 0 } });
  const plan = await world.planned();
  // Every write takes 10 seconds.
  world.jira.intercept = (call) => {
    if (call.method === 'PUT') world.time += 10_000;
  };

  const first = await world.apply(plan.planId);
  assert.ok(first.failed.length > 0);
  assert.equal(first.updated.length + first.failed.length, 8);

  world.jira.intercept = null;
  const retry = await world.apply(plan.planId);
  assert.equal(retry.updated.length, 8);
  assert.deepEqual(retry.failed, []);
});

test('a day keeps its column after its last scene moves away', async () => {
  const world = setup({ targets: { 13: 0, 14: 0 } });
  const plan = await world.planned();

  await world.apply(plan.planId);

  assert.deepEqual((await world.read()).schedule.days, DAYS);
});

test('permission errors are explained', async () => {
  const world = setup();
  const plan = await world.planned();

  world.jira.canEdit = false;
  const write = await world.apply(plan.planId);
  assert.equal(write.error.code, 'NO_PERMISSION');
  assert.match(write.error.message, /permission/);

  for (const status of [401, 403]) {
    world.jira.intercept = () => reply(status);
    for (const result of [await world.read(), await world.simulate(), await world.load()]) {
      assert.equal(result.error.code, 'NO_PERMISSION');
    }
  }
});

test('an issue error from bulkfetch stops planning', async () => {
  const world = setup();
  await world.load();
  world.jira.intercept = (call) => {
    if (call.path === '/rest/api/3/issue/bulkfetch') {
      return reply(200, { issues: [], issueErrors: [{ id: '1', errorMessage: 'try later' }] });
    }
  };

  assert.equal((await world.simulate()).error.code, 'JIRA_ERROR');
});

/** Maya out on every day, planned with the real engine. */
async function juryDuty(extraWeek = true) {
  const world = setup();
  world.deps.engine = planReschedule;
  await world.load();
  world.jira.calls.length = 0;
  const response = await world.simulate({ castOut: DAYS.map((date) => ({ name: 'Maya', date })), extraWeek });
  return { world, plan: response.plan };
}

test('an extra week is only used when asked for, and becomes part of the shoot on approval', async () => {
  const without = await juryDuty(false);
  assert.equal(without.plan.unscheduled.length, 8);
  assert.deepEqual([without.plan.extraWeek, without.plan.addedDays], [false, []]);

  const { world, plan } = await juryDuty();
  assert.equal(plan.moves.length, 8);
  assert.equal(plan.addedDays.length, 2);
  assert.deepEqual((await world.read()).schedule.days, DAYS, 'proposing adds no days');

  const applied = await world.apply(plan.planId);
  assert.deepEqual(applied.failed, []);
  assert.deepEqual(applied.schedule.days, [...DAYS, ...plan.addedDays]);
  assert.deepEqual((await world.read()).schedule, applied.schedule);
});

test('a retry works after only part of an extra week was saved', async () => {
  const { world, plan } = await juryDuty();
  world.jira.intercept = failSceneWrites(world.jira, 500, [10, 11]);
  const first = await world.apply(plan.planId);
  assert.equal(first.failed.length, 2);

  world.jira.intercept = null;
  const retry = await world.apply(plan.planId);
  assert.equal(retry.ok, true);
  assert.deepEqual(retry.failed, []);
  assert.deepEqual(retry.schedule.days, [...DAYS, ...plan.addedDays]);
});

test('a reset removes the extra days', async () => {
  const { world, plan } = await juryDuty();
  await world.apply(plan.planId);
  assert.deepEqual((await world.load({ reset: true })).schedule.days, DAYS);
});

test('dates in the extra week are refused unless it is allowed', async () => {
  const { world } = await juryDuty();
  const castOut = [{ name: 'Maya', date: '2027-01-04' }];
  assert.equal((await world.simulate({ castOut })).error?.code, 'INVALID_INPUT');
  assert.equal((await world.simulate({ castOut, extraWeek: true })).ok, true);
});

test('an added day stays a shoot day after its scenes are moved away in Jira', async () => {
  const { world, plan } = await juryDuty();
  await world.apply(plan.planId);
  for (const move of plan.moves) world.jira.scene(move.sceneNumber).duedate = DAYS[0];
  assert.deepEqual((await world.read()).schedule.days, [...DAYS, ...plan.addedDays]);
});

test('added days that could not be saved are saved when the plan is approved again', async () => {
  const { world, plan } = await juryDuty();
  const save = world.kvs.set;
  world.deps.kvs = {
    ...world.kvs,
    set: async (key, value, options) => {
      if (key.startsWith('shoot:') && value.days.length > DAYS.length) throw new Error('storage is down');
      return save(key, value, options);
    },
  };
  assert.deepEqual((await world.apply(plan.planId)).failed, []);
  assert.deepEqual(world.record().days, DAYS);

  world.deps.kvs = world.kvs;
  assert.deepEqual((await world.apply(plan.planId)).failed, []);
  assert.deepEqual(world.record().days, [...DAYS, ...plan.addedDays]);
});

test('approve records on each moved ticket why it moved, once', async () => {
  const world = setup();
  const { planId } = await world.planned();
  await world.apply(planId);
  await world.apply(planId);
  assert.deepEqual(world.jira.scene(10).comments, [
    'Rain Plan moved this scene from Thu Dec 31 to Mon Dec 28. Moved by the fake engine.',
  ]);
  assert.equal(world.jira.scene(11).comments.length, 1);
  assert.deepEqual(world.jira.scene(1).comments, []);
});

test('a scene still moves if the comment is refused', async () => {
  for (const status of [400, 403, 413]) {
    const world = setup();
    const { planId } = await world.planned();
    world.jira.intercept = (call) => (call.body?.update?.comment ? reply(status) : undefined);
    const result = await world.apply(planId);
    assert.deepEqual(result.failed, []);
    assert.equal(world.jira.scene(10).duedate, DAYS[0]);
    assert.deepEqual(world.jira.scene(10).comments, []);
  }
});
