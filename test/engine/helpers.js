import assert from 'node:assert/strict';
import { MAX_MINUTES_PER_DAY } from '../../src/shared/contracts.js';

/**
 * Test helpers. They work the rules out again from APP_PLAN.md and CONTRACTS.md, and import
 * nothing from the engine, so that a mistake there cannot hide itself here.
 */

export const NO_DISRUPTION = { rainDates: [], castOut: [] };

/** A scene with defaults that break no rules. */
export function scene(sceneNumber, shootDate, details = {}) {
  return {
    id: `id-${sceneNumber}`,
    key: `TEST-${sceneNumber}`,
    title: `Scene ${sceneNumber}`,
    sceneNumber,
    cast: [],
    location: 'Studio',
    setting: 'INT',
    time: 'DAY',
    minutes: 60,
    shootDate,
    ...details,
  };
}

/** Whether rain and cast allow a scene on a date. The day's minutes are checked separately. */
export function isAllowed(schedule, disruption, { setting, cast }, date) {
  if (setting === 'EXT' && disruption.rainDates.includes(date)) return false;
  const absences = [...schedule.castUnavailable, ...disruption.castOut];
  return !absences.some((absence) => absence.date === date && cast.includes(absence.name));
}

export function minutesOn(scenes, date) {
  return scenes.filter((s) => s.shootDate === date).reduce((total, s) => total + s.minutes, 0);
}

/** Checks a plan against every rule, and returns the new schedule's scenes. */
export function assertValidPlan(schedule, disruption, plan) {
  const { days, scenes } = schedule;
  const numbers = (list) => list.map((item) => item.sceneNumber);
  const blocked = scenes.filter((s) => !isAllowed(schedule, disruption, s, s.shootDate));
  const byId = new Map(scenes.map((s) => [s.id, s]));

  assert.deepEqual(new Set(plan.blocked.map((b) => b.id)), new Set(blocked.map((b) => b.id)));
  for (const list of [plan.blocked, plan.moves, plan.unscheduled]) {
    assert.deepEqual(numbers(list), numbers(list).toSorted((a, b) => a - b), 'sorted by scene number');
    assert.equal(new Set(list.map((item) => item.id)).size, list.length, 'no scene is listed twice');
  }

  const moveTo = new Map(plan.moves.map((m) => [m.id, m.toDate]));
  const dropped = new Set(plan.unscheduled.map((u) => u.id));
  for (const { id } of blocked) assert.notEqual(moveTo.has(id), dropped.has(id), 'moved or unscheduled, not both');
  for (const { id } of plan.unscheduled) assert.ok(blocked.includes(byId.get(id)), 'only blocked scenes are dropped');

  for (const item of [...plan.moves, ...plan.unscheduled]) {
    assert.equal(item.fromDate, byId.get(item.id).shootDate);
    assert.equal(item.sceneNumber, byId.get(item.id).sceneNumber);
    assert.ok(item.reasons.length > 0);
    assert.match(item.reasonText, /^[A-Z].*\.$/);
    assert.doesNotMatch(item.reasonText, /undefined|\d{4}-\d{2}-\d{2}|_/, 'plain words and readable dates');
  }

  const result = scenes
    .filter((s) => !dropped.has(s.id))
    .map((s) => ({ ...s, shootDate: moveTo.get(s.id) ?? s.shootDate }));
  for (const s of result) {
    assert.ok(days.includes(s.shootDate), `scene ${s.sceneNumber} is on a shoot day`);
    assert.ok(isAllowed(schedule, disruption, s, s.shootDate), `rain and cast allow scene ${s.sceneNumber}`);
  }
  for (const { fromDate, toDate } of plan.moves) {
    assert.notEqual(toDate, fromDate);
    assert.ok(minutesOn(scenes, toDate) <= MAX_MINUTES_PER_DAY, 'nothing is added to a day that was already over');
    assert.ok(minutesOn(result, toDate) <= MAX_MINUTES_PER_DAY, `${toDate} is within the limit`);
  }

  for (const { id, reasons } of plan.unscheduled) {
    assert.deepEqual([...new Set(reasons.map((r) => r.date))], days, 'a reason for every shoot day');
    for (const { code, date } of reasons.filter((r) => r.code === 'DAY_FULL')) {
      const wasOver = minutesOn(scenes, date) > MAX_MINUTES_PER_DAY;
      const wouldBeOver = minutesOn(result, date) + byId.get(id).minutes > MAX_MINUTES_PER_DAY;
      assert.ok(wasOver || wouldBeOver, `${code} is true on ${date}`);
    }
  }
  return result;
}

/** A small seeded random number generator (mulberry32), so that a failure can be repeated. */
export function randomFrom(seed) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    chance: (probability) => next() < probability,
    pick: (list) => list[Math.floor(next() * list.length)],
    shuffle: (list) => list.map((item) => [next(), item]).sort((a, b) => a[0] - b[0]).map(([, item]) => item),
  };
}
