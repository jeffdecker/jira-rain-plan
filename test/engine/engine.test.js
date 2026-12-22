import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planReschedule } from '../../src/engine/index.js';
import { findBestPlan } from '../../src/engine/search.js';
import { buildSampleShoot } from '../../src/shared/sample-shoot.js';
import { solveByBruteForce } from './brute-force.js';
import { NO_DISRUPTION, assertValidPlan, randomFrom, scene } from './helpers.js';

const [MON, TUE, WED, THU, FRI] = ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01'];
const sample = () => buildSampleShoot(MON);
const mayaOut = (...dates) => dates.map((date) => ({ name: 'Maya', date }));
const numbers = (list) => list.map((item) => item.sceneNumber);

// ---- The Expected results table in APP_PLAN.md ----

const EXPECTED = [
  { name: 'no disruption', rainDates: [], castOut: [], blocked: [], moves: {} },
  { name: 'rain Thursday', rainDates: [THU], castOut: [], blocked: [10, 11], moves: { 10: MON, 11: TUE } },
  { name: 'Maya out Wednesday', rainDates: [], castOut: mayaOut(WED), blocked: [7, 8], moves: { 7: MON, 8: THU } },
  {
    name: 'rain Thursday and Maya out Wednesday',
    rainDates: [THU],
    castOut: mayaOut(WED),
    blocked: [7, 8, 10, 11],
    moves: { 7: THU, 8: THU, 10: MON, 11: TUE },
  },
];

for (const { name, rainDates, castOut, blocked, moves } of EXPECTED) {
  test(`sample shoot: ${name}`, () => {
    const schedule = sample();
    const plan = planReschedule(schedule, { rainDates, castOut });
    assert.deepEqual(numbers(plan.blocked), blocked);
    assert.deepEqual(Object.fromEntries(plan.moves.map((m) => [m.sceneNumber, m.toDate])), moves);
    assert.equal(plan.moves.length, blocked.length);
    assert.deepEqual(plan.unscheduled, []);
    assert.equal(plan.optimal, true);
    assertValidPlan(schedule, { rainDates, castOut }, plan);
  });
}

test('sample shoot: Maya out all week', () => {
  const schedule = sample();
  const disruption = { rainDates: [], castOut: mayaOut(...schedule.days) };
  const plan = planReschedule(schedule, disruption);
  const mayaScenes = [1, 2, 5, 7, 8, 10, 11, 13];
  assert.deepEqual(numbers(plan.blocked), mayaScenes);
  assert.deepEqual(numbers(plan.unscheduled), mayaScenes);
  assert.deepEqual(plan.moves, []);
  assert.equal(plan.optimal, true);
  for (const { reasonText } of plan.unscheduled) {
    assert.equal(reasonText, 'Maya is not available on any shoot day.');
  }
  assertValidPlan(schedule, disruption, plan);
});

// ---- Reasons ----

test('reasons name the day and the cause', () => {
  const plan = planReschedule(sample(), { rainDates: [THU], castOut: mayaOut(THU) });
  const parkRun = plan.moves.find((m) => m.sceneNumber === 10);
  assert.deepEqual(parkRun.reasons, [
    { code: 'RAIN', date: THU },
    { code: 'CAST_OUT', date: THU, name: 'Maya' },
  ]);
  assert.equal(parkRun.reasonText, 'Rain on Thu Dec 31, and this is an exterior scene. Maya is out on Thu Dec 31.');
});

test('a known absence blocks a scene even without a disruption', () => {
  const schedule = {
    days: [MON, TUE],
    scenes: [scene(1, MON, { cast: ['Ana'] })],
    castUnavailable: [{ name: 'Ana', date: MON }],
  };
  const plan = planReschedule(schedule, NO_DISRUPTION);
  assert.deepEqual(plan.blocked[0].reasons, [{ code: 'CAST_UNAVAILABLE', date: MON, name: 'Ana' }]);
  assert.equal(plan.moves[0].toDate, TUE);
  assert.equal(plan.moves[0].reasonText, 'Ana is not available on Mon Dec 28.');
});

test('an unscheduled scene has a reason for every day', () => {
  const schedule = {
    days: [MON, TUE, WED, THU],
    scenes: [
      scene(1, MON, { setting: 'EXT', cast: ['Ana'], minutes: 200 }),
      scene(2, WED, { cast: ['Bo'], minutes: 500 }), // Bo cannot make room by going elsewhere
      scene(3, THU, { minutes: 400 }),
      scene(4, THU, { minutes: 300 }),
    ],
    castUnavailable: [{ name: 'Bo', date: MON }, { name: 'Bo', date: TUE }],
  };
  const disruption = { rainDates: [MON], castOut: [{ name: 'Ana', date: TUE }] };
  const plan = planReschedule(schedule, disruption);
  assertValidPlan(schedule, disruption, plan);
  assert.deepEqual(plan.moves, []);
  assert.equal(plan.optimal, true);
  assert.deepEqual(plan.unscheduled[0].reasons.map((r) => r.code), ['RAIN', 'CAST_OUT', 'DAY_FULL', 'DAY_FULL']);
  assert.equal(
    plan.unscheduled[0].reasonText,
    'No shoot day works. Rain on Mon Dec 28, and this is an exterior scene. Ana is out on Tue Dec 29. '
      + 'Not enough time for its 200 minutes on Wed Dec 30. Thu Dec 31 already had more than 600 minutes planned.',
  );
});

// ---- Edge cases ----

test('moves another scene when that is the only way to fit a blocked one', () => {
  // Scene 1 can only go on Tuesday, which is full until scene 2 or scene 3 leaves.
  const schedule = {
    days: [MON, TUE, WED],
    scenes: [
      scene(1, MON, { setting: 'EXT', cast: ['Ana'], minutes: 300 }),
      scene(2, TUE, { minutes: 200 }),
      scene(3, TUE, { minutes: 400 }),
      scene(4, WED, { minutes: 350 }),
    ],
    castUnavailable: [{ name: 'Ana', date: WED }],
  };
  const disruption = { rainDates: [MON], castOut: [] };
  const plan = planReschedule(schedule, disruption);
  assertValidPlan(schedule, disruption, plan);
  assert.equal(plan.optimal, true);
  assert.deepEqual(plan.moves.map((m) => [m.sceneNumber, m.toDate]), [[1, TUE], [3, MON]]);
  assert.deepEqual(plan.moves[1].reasons, [{ code: 'MAKE_ROOM', date: TUE }]);
  assert.equal(plan.moves[1].reasonText, 'Moved to make room for scene 1 on Tue Dec 29.');
});

test('a scene too long for the free time stays unscheduled', () => {
  const schedule = {
    days: [MON, TUE],
    scenes: [
      scene(1, MON, { setting: 'EXT', minutes: 400 }),
      scene(2, TUE, { minutes: 300, cast: ['Ana'] }),
    ],
    castUnavailable: [{ name: 'Ana', date: MON }],
  };
  const disruption = { rainDates: [MON], castOut: [] };
  const plan = planReschedule(schedule, disruption);
  assertValidPlan(schedule, disruption, plan);
  assert.deepEqual(numbers(plan.unscheduled), [1]);
  assert.equal(plan.optimal, true);
});

test('a scene longer than a whole day says so', () => {
  const schedule = { days: [MON, TUE], scenes: [scene(1, MON, { setting: 'EXT', minutes: 700 })], castUnavailable: [] };
  const plan = planReschedule(schedule, { rainDates: [MON], castOut: [] });
  assert.equal(plan.unscheduled[0].reasonText, 'This scene needs 700 minutes, and a shoot day holds at most 600.');
});

test('a day already over the limit keeps its scenes and takes no more', () => {
  const schedule = {
    days: [MON, TUE, WED],
    scenes: [scene(1, MON, { setting: 'EXT' }), scene(2, TUE, { minutes: 400 }), scene(3, TUE, { minutes: 300 })],
    castUnavailable: [],
  };
  const plan = planReschedule(schedule, { rainDates: [MON], castOut: [] });
  assert.deepEqual(plan.moves.map((m) => [m.sceneNumber, m.toDate]), [[1, WED]]);
  assert.deepEqual(planReschedule(schedule, NO_DISRUPTION).moves, []);
});

test('an empty schedule gives an empty plan', () => {
  const empty = { blocked: [], moves: [], unscheduled: [], optimal: true };
  const disruption = { rainDates: [THU], castOut: mayaOut(WED) };
  assert.deepEqual(planReschedule({ days: [], scenes: [], castUnavailable: [] }, disruption), empty);
  assert.deepEqual(planReschedule({ days: [MON, TUE], scenes: [], castUnavailable: [] }, disruption), empty);
});

// ---- Same input, same plan ----

test('the order of the input does not change the plan, and the input is not changed', () => {
  const random = randomFrom(7);
  for (let round = 0; round < 20; round += 1) {
    const schedule = sample();
    const disruption = { rainDates: [THU, FRI], castOut: mayaOut(WED, MON) };
    const expected = planReschedule(schedule, disruption);
    const shuffled = {
      days: random.shuffle(schedule.days),
      scenes: random.shuffle(schedule.scenes).map((s) => ({ ...s, cast: random.shuffle(s.cast) })),
      castUnavailable: random.shuffle(schedule.castUnavailable),
    };
    const shuffledDisruption = {
      rainDates: random.shuffle(disruption.rainDates),
      castOut: random.shuffle(disruption.castOut),
    };
    const before = structuredClone([shuffled, shuffledDisruption]);
    assert.deepEqual(planReschedule(shuffled, shuffledDisruption), expected);
    assert.deepEqual([shuffled, shuffledDisruption], before);
  }
});

// ---- The search cap ----

/** Many blocked scenes of awkward lengths and too little time for them: slow to prove anything. */
function crowdedShoot() {
  const days = [MON, TUE, WED, THU, FRI, '2027-01-04', '2027-01-05', '2027-01-06'];
  const random = randomFrom(11);
  const scenes = [];
  for (let n = 1; n <= 20; n += 1) {
    scenes.push(scene(n, MON, { setting: 'EXT', minutes: 70 + n * 7, location: random.pick(['Park', 'Pier', 'Farm']) }));
  }
  for (let n = 21; n <= 41; n += 1) {
    scenes.push(scene(n, days[1 + (n % 7)], { minutes: 87 + (n % 5) * 13, location: random.pick(['Cafe', 'Park', 'Office']) }));
  }
  return { days, scenes, castUnavailable: [] };
}

test('a search that hits its cap says so and still returns a valid plan', () => {
  const schedule = crowdedShoot();
  const disruption = { rainDates: [MON], castOut: [] };
  const plan = planReschedule(schedule, disruption);
  assert.equal(plan.optimal, false);
  assert.ok(plan.moves.length > 0);
  assertValidPlan(schedule, disruption, plan);
  assert.deepEqual(planReschedule(schedule, disruption), plan);
});

test('a search with no steps at all falls back to a simple plan', () => {
  const scenes = [{ blocked: true, home: 0, minutes: 60, location: 0, options: [1] }];
  assert.deepEqual(findBestPlan({ scenes, room: [600, 600], locationCount: 1 }, 0), { dayOf: [1], optimal: false });
});

// ---- Comparison with a solver that tries everything ----

/** A small, crowded schedule. Some have a day that starts over the limit. */
function randomCase(random) {
  const days = [MON, TUE, WED, THU].slice(0, random.pick([2, 3, 3, 4]));
  const names = ['Ana', 'Bo', 'Cy'];
  const absences = (probability) =>
    names.flatMap((name) => days.filter(() => random.chance(probability)).map((date) => ({ name, date })));
  const lengths = random.pick([[60, 120, 180], [150, 200, 250, 300], [200, 300, 400], [100, 350, 500, 650]]);
  const count = random.pick(days.length === 4 ? [3, 4, 5] : [4, 5, 6, 7]);
  const scenes = Array.from({ length: count }, (_, i) =>
    scene(i + 1, random.pick(days), {
      setting: random.pick(['INT', 'EXT']),
      cast: names.filter(() => random.chance(0.3)),
      location: random.pick(['Cafe', 'Park', 'Pier']),
      minutes: random.pick(lengths),
    }));
  return {
    schedule: { days, scenes, castUnavailable: absences(0.1) },
    disruption: { rainDates: days.filter(() => random.chance(0.35)), castOut: absences(0.15) },
  };
}

test('matches a brute-force solver on random small schedules', () => {
  let madeRoom = 0;
  let leftOut = 0;
  for (let seed = 1; seed <= 2000; seed += 1) {
    const { schedule, disruption } = randomCase(randomFrom(seed));
    const plan = planReschedule(schedule, disruption);
    assertValidPlan(schedule, disruption, plan);
    assert.equal(plan.optimal, true, `seed ${seed} finishes`);

    // Equal dates for every scene means that the whole priority order agrees, ties included.
    const dropped = new Set(plan.unscheduled.map((u) => u.id));
    const moveTo = new Map(plan.moves.map((m) => [m.id, m.toDate]));
    const dates = schedule.scenes.map((s) => (dropped.has(s.id) ? null : moveTo.get(s.id) ?? s.shootDate));
    assert.deepEqual(dates, solveByBruteForce(schedule, disruption).dates, `seed ${seed}`);

    if (plan.moves.some((m) => m.reasons[0].code === 'MAKE_ROOM')) madeRoom += 1;
    if (dropped.size > 0) leftOut += 1;
  }
  // Guards against the random cases becoming too easy to test anything.
  assert.ok(madeRoom >= 50, `only ${madeRoom} cases needed another scene to move`);
  assert.ok(leftOut >= 50, `only ${leftOut} cases left a scene out`);
});
