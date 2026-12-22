/**
 * The Rovo actions, run against the fake Jira and storage with the real engine.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createActions } from '../../src/actions.js';
import { planReschedule } from '../../src/engine/index.js';
import { formatDay } from '../../src/shared/dates.js';
import { DAYS, failSceneWrites, PROJECT, reply, setup, USER } from '../backend/fakes.js';

const [MON, , WED, THU] = DAYS;
const who = { accountId: USER };
const RAIN = { projectKey: 'RAIN', rainDates: THU };

/** A loaded sample shoot, with the actions and the board sharing one Jira and storage. */
async function world({ load = true } = {}) {
  const w = setup();
  w.deps.engine = planReschedule;
  if (load) await w.load();
  w.jira.calls.length = 0;
  w.actions = createActions(w.deps);
  w.get = (payload = { projectKey: 'RAIN' }, context = who) => w.actions.getScheduleAction(payload, context);
  // Like the agent, approve() sends the summary that came with the last plan.
  let changes;
  w.plan = async (payload = RAIN, context = who) => {
    const result = await w.actions.simulateDisruptionAction(payload, context);
    changes = result.changes;
    return result;
  };
  w.approve = (planId, context = who) => w.actions.applyPlanAction({ planId, changes }, context);
  return w;
}

const summary = (moves) => moves.map((m) => [m.sceneNumber, m.from.date, m.to.date, m.reason]);
const savedPlans = (w) => [...w.kvs.data].filter(([key]) => key.startsWith('plan:')).map(([, plan]) => plan);
const bulkReads = (w) => w.jira.calls.filter((call) => call.path.endsWith('bulkfetch'));

test('the agent gets the same plan as the board', async () => {
  const w = await world();
  const cases = [
    [{ rainDates: THU }, { rainDates: [THU] }],
    [{ castOut: `Maya:${WED}` }, { castOut: [{ name: 'Maya', date: WED }] }],
  ];
  for (const [text, board] of cases) {
    const agent = await w.plan({ projectKey: 'RAIN', ...text });
    const { plan } = await w.simulate(board);
    assert.equal(agent.ok, true);
    assert.equal(agent.moves.length, 2);
    assert.deepEqual(
      summary(agent.moves),
      plan.moves.map((m) => [m.sceneNumber, m.fromDate, m.toDate, m.reasonText]),
    );
    assert.deepEqual(agent.unscheduled, []);
  }
});

test('a simulation is readable and writes nothing to Jira', async () => {
  const w = await world();
  const result = await w.plan();

  assert.equal(w.jira.writes().length, 0);
  assert.match(result.status, /Nothing has been saved/);
  assert.match(result.planQuality, /best possible/);
  const [first] = result.moves;
  assert.equal(first.title, 'Park run');
  assert.equal(first.issueKey, w.jira.scene(10).key);
  assert.deepEqual(first.from, { date: THU, day: formatDay(THU) });
  assert.doesNotMatch(JSON.stringify(result), /CAST_|MAKE_ROOM|DAY_FULL|"code"/);
});

test('unscheduled scenes keep their old date, and a plan without moves has no ID', async () => {
  const w = await world();
  const castOut = DAYS.map((date) => `Maya:${date}`).join(',');
  const result = await w.plan({ projectKey: 'RAIN', castOut });

  assert.equal(result.unscheduled.length, 8);
  assert.match(result.unscheduledNote, /keep their old date/);
  assert.equal(result.planId, undefined);
  assert.match(result.status, /nothing to apply/);
});

test('spaces, letter case and several entries are accepted', async () => {
  const w = await world();
  const result = await w.plan({
    projectKey: ' rain ',
    rainDates: ` ${THU} , ${THU},`,
    castOut: ` maya : ${WED} ,THEO:${MON}`,
  });

  assert.equal(result.ok, true);
  assert.equal(result.projectKey, 'RAIN');
  assert.equal(savedPlans(w).length, 1);
  assert.deepEqual(result.disruption.rain.map((r) => r.date), [THU]);
  assert.deepEqual(result.disruption.castOut.map((c) => c.name), ['Theo', 'Maya']);
});

test('input that does not parse is refused with advice', async () => {
  const w = await world();
  const bad = [
    { rainDates: 'Thursday' },
    { rainDates: `${THU};${WED}` },
    { rainDates: '2026-02-30' },
    { rainDates: 20261231 },
    { castOut: 'Maya' },
    { castOut: `Maya=${WED}` },
    { castOut: `Maya:${WED}:${THU}` },
    { castOut: `:${WED}` },
    { castOut: 'Maya:2026-13-01' },
  ];
  for (const inputs of bad) {
    const result = await w.plan({ projectKey: 'RAIN', ...inputs });
    assert.equal(result.ok, false, JSON.stringify(inputs));
    assert.match(result.message, /rainDates|castOut/);
  }
  assert.equal(savedPlans(w).length, 0);
});

test('unknown names and days outside the shoot list what would work', async () => {
  const w = await world();
  for (const inputs of [{ castOut: `Zed:${WED}` }, { rainDates: '2027-03-01' }]) {
    const result = await w.plan({ projectKey: 'RAIN', ...inputs });
    assert.equal(result.ok, false);
    assert.match(result.message, new RegExp(`${THU}.*The cast is Maya, Priya, Sam, Theo`));
  }
});

test('at least one disruption is needed', async () => {
  const w = await world();
  for (const inputs of [{}, { rainDates: '', castOut: ' , ' }]) {
    const result = await w.plan({ projectKey: 'RAIN', ...inputs });
    assert.match(result.message, /at least one disruption/);
  }
  assert.equal(w.jira.calls.length, 0);
});

test('the schedule is listed by day, and an empty project says so', async () => {
  const w = await world();
  const result = await w.get();
  assert.deepEqual(result.shootDays.map((d) => d.date), DAYS);
  assert.equal(result.shootDays.flatMap((d) => d.scenes).length, 14);
  assert.deepEqual(result.cast, ['Maya', 'Priya', 'Sam', 'Theo']);

  const empty = await world({ load: false });
  assert.match((await empty.get()).message, /no scenes yet/);
  assert.match((await empty.plan()).message, /no scenes to reschedule/);
});

test('the project comes from the input, or else from the screen the user is on', async () => {
  const w = await world();
  const onScreen = (jira) => ({ context: { jira } });
  assert.equal((await w.get(onScreen({ projectKey: 'RAIN' }))).ok, true);
  assert.equal((await w.get(onScreen({ projectId: Number(PROJECT) }))).projectKey, 'RAIN');
  // The input wins over the screen.
  const other = await w.get({ projectKey: 'NOPE', ...onScreen({ projectKey: 'RAIN' }) });
  assert.match(other.message, /wasn't found/);
});

test('a missing, invalid, unknown or hidden project is explained', async () => {
  const w = await world();
  assert.match((await w.get({})).message, /which Jira project/);
  assert.match((await w.get({ projectKey: '../issue' })).message, /not a Jira project key/);
  assert.equal(w.jira.calls.length, 0, 'a bad key never reaches Jira');
  w.jira.projects = [];
  assert.match((await w.get()).message, /permission to see it/);
  assert.equal(bulkReads(w).length, 0);
});

test('the user comes only from the function context', async () => {
  const w = await world();
  const forged = { ...RAIN, accountId: 'someone-else', context: { accountId: 'someone-else' } };

  await w.plan(forged);
  await w.plan(forged, { principal: { accountId: 'account-2' } });
  assert.deepEqual(savedPlans(w).map((p) => p.accountId), [USER, 'account-2']);
  assert.equal((await w.plan(forged, {})).ok, false);
});

test('an approved plan is applied', async () => {
  const w = await world();
  const { planId, moves } = await w.plan();
  const result = await w.approve(planId);

  assert.equal(result.ok, true);
  assert.match(result.message, /Every scene that the plan moves.*unscheduled scenes keep their old date/);
  assert.deepEqual(result.updated.map((s) => [s.sceneNumber, s.date]), moves.map((m) => [m.sceneNumber, m.to.date]));
  assert.deepEqual(result.notUpdated, []);
  assert.equal(w.jira.scene(10).property.shootDate, moves[0].to.date);
});

test('the text the user confirms has to describe the plan', async () => {
  const w = await world();
  const { planId, changes } = await w.plan();
  assert.equal(changes, 'Scene 10 (Park run): Thu Dec 31 to Mon Dec 28; Scene 11 (Bench talk): Thu Dec 31 to Tue Dec 29');

  const send = (text) => w.actions.applyPlanAction({ planId, changes: text }, who);
  const wrong = [undefined, '', 'Scene 10 moves', changes.replace('Mon Dec 28', 'Fri Jan 1'), changes.split(';')[0]];
  for (const text of wrong) {
    const result = await send(text);
    assert.equal(result.ok, false);
    assert.ok(result.message.includes(changes), 'the refusal gives the right text');
  }
  assert.equal(w.jira.writes().length, 0);

  // A model may change the punctuation. That does not change what the user read.
  assert.equal((await send(` ${changes.replaceAll(';', '\n-').replaceAll('(', '“').replaceAll(')', '”')} `)).ok, true);
});

test('a dropped apostrophe in a scene title does not block an approved plan', async () => {
  const w = await world();
  w.jira.scene(10).summary = "Actor's entrance";
  const { planId, changes } = await w.plan();
  assert.match(changes, /Actor's entrance/);
  const result = await w.actions.applyPlanAction({ planId, changes: changes.replace("'", '') }, who);
  assert.equal(result.ok, true);
});

test("another user's, an expired and an unknown plan are refused", async () => {
  const w = await world();
  const { planId } = await w.plan();

  const refused = [await w.approve(planId, { accountId: 'intruder' }), await w.approve('nope'), await w.approve(undefined)];
  w.time += 24 * 60 * 60 * 1000;
  refused.push(await w.approve(planId));

  for (const result of refused) assert.match(result.message, /no longer available/);
  assert.equal(w.jira.writes().length, 0);
});

test('a changed schedule is refused', async () => {
  const w = await world();
  const { planId } = await w.plan();
  w.jira.scene(3).property.shootDate = THU;

  const result = await w.approve(planId);

  assert.deepEqual(Object.keys(result), ['ok', 'message']);
  assert.match(result.message, /schedule changed/);
  assert.equal(w.jira.writes().length, 0);
});

test('a partial failure names what was and was not updated', async () => {
  const w = await world();
  const { planId } = await w.plan();
  w.jira.intercept = failSceneWrites(w.jira, 500, [11]);

  const result = await w.approve(planId);

  assert.match(result.message, /Only part of the plan/);
  assert.deepEqual(result.updated.map((s) => s.sceneNumber), [10]);
  assert.deepEqual(result.notUpdated.map((s) => [s.sceneNumber, s.date]), [[11, THU]]);
});

test('consent errors reach Forge, and other surprises stay private', async (t) => {
  const w = await world();
  t.mock.method(console, 'error', () => {});
  w.deps.requestJira = async () => {
    throw new Error('secret detail');
  };
  const result = await createActions(w.deps).getScheduleAction({ projectKey: 'RAIN' }, who);
  assert.equal(result.ok, false);
  assert.doesNotMatch(result.message, /secret/);

  w.deps.requestJira = async () => {
    throw Object.assign(new Error('consent'), { name: 'NEEDS_AUTHENTICATION_ERR' });
  };
  await assert.rejects(createActions(w.deps).getScheduleAction({ projectKey: 'RAIN' }, who), /consent/);
});

test('an exact cast name wins, and a name that fits two people is refused', async () => {
  const w = await world();
  w.jira.scene(1).property.cast = ['Ann A', 'Anna'];
  const exact = await w.plan({ projectKey: 'RAIN', castOut: `Anna:${MON}` });
  assert.deepEqual(exact.disruption.castOut.map((c) => c.name), ['Anna']);

  const unclear = await w.plan({ projectKey: 'RAIN', castOut: `anna:${MON}` });
  assert.equal(unclear.ok, false);
  assert.match(unclear.message, /could mean Ann A or Anna/);
});

test('the Jira calls of one action share one time budget', async () => {
  const w = await world();
  const started = w.time;
  const limited = new Map();
  // Every request is told twice to wait 8 seconds.
  w.jira.intercept = (call) => {
    const times = limited.get(call.path) ?? 0;
    limited.set(call.path, times + 1);
    if (times < 2) return reply(429, {}, { 'Retry-After': '8' });
  };

  const result = await w.plan();

  assert.equal(result.ok, false);
  assert.match(result.message, /too many requests/);
  assert.ok(w.time - started < 18_000, `waited ${w.time - started} ms`);
});

test('the agent offers an extra week, and adds it only when told to', async () => {
  const w = await world();
  const castOut = DAYS.map((date) => `Maya:${date}`).join(',');
  const offer = await w.plan({ projectKey: 'RAIN', castOut });
  assert.equal(offer.planId, undefined);
  assert.match(offer.unscheduledNote, /whether to add an extra week/);
  assert.equal((await w.plan({ projectKey: 'RAIN', castOut, extraWeek: 'maybe' })).planId, undefined);

  // A model may send true as text.
  for (const extraWeek of [true, 'true']) {
    const plan = await w.plan({ projectKey: 'RAIN', castOut, extraWeek });
    assert.equal(plan.moves.length, 8);
    assert.deepEqual(plan.newShootDays.map((d) => d.day), ['Mon Jan 4', 'Tue Jan 5']);
    assert.match(plan.newShootDaysNote, /does not know who is available/);
    assert.match(plan.changes, /; New shoot days: Mon Jan 4, Tue Jan 5$/);
    if (extraWeek === 'true') assert.equal((await w.approve(plan.planId)).ok, true);
  }

  const notNeeded = await w.plan({ ...RAIN, extraWeek: true });
  assert.match(notNeeded.extraWeekNote, /not needed/);
});
