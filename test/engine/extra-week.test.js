/**
 * Extending the shoot by a week, for example when someone has jury duty all week.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extraWeekDays, planWithExtraWeek } from '../../src/engine/extra-week.js';
import { planReschedule } from '../../src/engine/index.js';
import { nextWeekdays } from '../../src/shared/dates.js';
import { buildSampleShoot } from '../../src/shared/sample-shoot.js';

const shoot = () => {
  const sample = buildSampleShoot('2026-12-28');
  return { ...sample, scenes: sample.scenes.map((scene, i) => ({ ...scene, id: String(i + 1) })) };
};
const [MON, , , THU] = shoot().days;
const outAllWeek = (name) => ({ rainDates: [], castOut: shoot().days.map((date) => ({ name, date })) });
const plan = (disruption, schedule = shoot()) => planWithExtraWeek(planReschedule, schedule, disruption);

/** Checks a plan against the scheduling rules, without using the engine. */
function assertValid(schedule, disruption, result) {
  const days = new Set([...schedule.days, ...extraWeekDays(schedule)]);
  const minutes = new Map();
  const moves = new Map(result.moves.map((move) => [move.id, move]));
  const unscheduled = new Set(result.unscheduled.map((entry) => entry.id));
  for (const scene of schedule.scenes) {
    if (unscheduled.has(scene.id)) continue;
    const date = moves.get(scene.id)?.toDate ?? scene.shootDate;
    assert.ok(days.has(date));
    assert.ok(!(scene.setting === 'EXT' && disruption.rainDates.includes(date)), `scene ${scene.sceneNumber} in the rain`);
    for (const away of [...schedule.castUnavailable, ...disruption.castOut]) {
      assert.ok(!(away.date === date && scene.cast.includes(away.name)), `scene ${scene.sceneNumber} without ${away.name}`);
    }
    minutes.set(date, (minutes.get(date) ?? 0) + scene.minutes);
  }
  for (const total of minutes.values()) assert.ok(total <= 600);
}

test('the next weekdays skip weekends', () => {
  assert.deepEqual(nextWeekdays('2027-01-01', 5), ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08']);
  assert.deepEqual(nextWeekdays('2027-01-05', 4), ['2027-01-06', '2027-01-07', '2027-01-08', '2027-01-11']);
  assert.deepEqual(extraWeekDays({ days: [] }), []);
});

test('jury duty all week: every scene with that person gets a day in the extra week', () => {
  for (const name of ['Maya', 'Theo', 'Priya', 'Sam']) {
    const result = plan(outAllWeek(name));
    const theirs = shoot().scenes.filter((scene) => scene.cast.includes(name)).map((scene) => scene.sceneNumber);
    assert.deepEqual(result.moves.map((move) => move.sceneNumber), theirs, name);
    assert.deepEqual(result.unscheduled, []);
    assert.ok(result.moves.every((move) => move.toDate >= '2027-01-04'));
    assertValid(shoot(), outAllWeek(name), result);
  }
  assert.deepEqual(plan(outAllWeek('Maya')).addedDays, ['2027-01-04', '2027-01-05'], 'only the days that are used');
});

test('the extra week is not used while the current days are enough', () => {
  const rain = { rainDates: [THU], castOut: [] };
  assert.deepEqual(plan(rain), { ...planReschedule(shoot(), rain), addedDays: [] });
});

test('only the scenes that fit nowhere go to the extra week', () => {
  // Rain on Thursday blocks scene 10, which has no Theo and still fits in this week.
  const both = { rainDates: [THU], castOut: outAllWeek('Theo').castOut };
  const result = plan(both);
  const scene10 = result.moves.find((move) => move.sceneNumber === 10);
  assert.ok(scene10.toDate < '2027-01-04');
  assert.deepEqual(result.unscheduled, []);
  assertValid(shoot(), both, result);
});

test('absences in the extra week count, and a scene that is too long stays unscheduled', () => {
  const away = outAllWeek('Maya');
  away.castOut.push({ name: 'Maya', date: '2027-01-04' });
  assert.ok(plan(away).moves.every((move) => move.toDate > '2027-01-04'));

  const schedule = shoot();
  schedule.scenes[0].minutes = 700;
  const result = plan({ rainDates: [], castOut: [{ name: 'Maya', date: MON }] }, schedule);
  assert.deepEqual(result.unscheduled.map((entry) => entry.sceneNumber), [1]);
  assert.deepEqual(result.addedDays, []);
});

test('a scene with a day moves to the extra week only to make room for one without', () => {
  const [first, second] = ['2026-12-28', '2026-12-29'];
  const scene = (sceneNumber, name, minutes, shootDate) => ({
    id: String(sceneNumber), key: `RAIN-${sceneNumber}`, title: 'Test', sceneNumber, cast: [name],
    location: 'Cafe', setting: 'INT', time: 'DAY', minutes, shootDate,
  });
  const schedule = { days: [first, second], castUnavailable: [], scenes: [scene(1, 'Ann', 300, first), scene(2, 'Bob', 600, second)] };
  // Ann can only do the second day, which Bob's scene fills. Bob is free in the extra week.
  const away = [first, ...extraWeekDays(schedule)].map((date) => ({ name: 'Ann', date }));
  const disruption = { rainDates: [], castOut: [...away, { name: 'Bob', date: first }] };

  assert.equal(planReschedule(schedule, disruption).unscheduled.length, 1);
  const result = plan(disruption, schedule);
  assert.deepEqual(result.unscheduled, []);
  assert.deepEqual(result.moves.map((move) => move.toDate), [second, '2026-12-30']);
  assert.match(result.moves[1].reasonText, /make room for scene 1/);
  assertValid(schedule, disruption, result);
});

test('a day is not treated as too full because of a scene that is leaving it', () => {
  const [first, second] = ['2026-12-28', '2026-12-29'];
  const scene = (sceneNumber, name, minutes, shootDate) => ({
    id: String(sceneNumber), key: `RAIN-${sceneNumber}`, title: 'Test', sceneNumber, cast: [name],
    location: 'Cafe', setting: 'INT', time: 'DAY', minutes, shootDate,
  });
  // Ann's scene has to leave the second day, and keeps its old date until it has a new one.
  // Bob and Cat both need that day, and only Bob is also free in the extra week.
  const schedule = {
    days: [first, second],
    castUnavailable: [],
    scenes: [scene(1, 'Bob', 300, first), scene(2, 'Cat', 500, first), scene(3, 'Ann', 400, second)],
  };
  const out = (name, dates) => dates.map((date) => ({ name, date }));
  const castOut = [...out('Ann', [first, second]), ...out('Bob', [first]), ...out('Cat', [first, ...extraWeekDays(schedule)])];
  const disruption = { rainDates: [], castOut };

  const result = plan(disruption, schedule);
  assert.deepEqual(result.unscheduled, []);
  assert.equal(result.moves.find((move) => move.sceneNumber === 2).toDate, second);
  assertValid(schedule, disruption, result);
});
