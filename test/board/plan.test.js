import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mondayOf } from '../../src/shared/dates.js';
import { buildSampleShoot } from '../../src/shared/sample-shoot.js';
import { planWithExtraWeek } from '../../src/engine/extra-week.js';
import { planReschedule } from '../../src/engine/index.js';
import { buildColumns, groupByWeek, inPages } from '../../static/main-custom-ui/src/lib/plan.js';

const sample = buildSampleShoot('2026-12-28');
const schedule = { ...sample, scenes: sample.scenes.map((s, i) => ({ ...s, id: String(i + 1), key: `RAIN-${i + 1}` })) };
const outline = (plan) => groupByWeek(buildColumns(schedule, plan)).map((week) => [week.monday, week.columns.length, week.arriving]);

test('a week runs from Monday to Sunday, also across a new year', () => {
  assert.equal(mondayOf('2026-12-28'), '2026-12-28');
  assert.equal(mondayOf('2027-01-01'), '2026-12-28');
  assert.equal(mondayOf('2027-01-03'), '2026-12-28');
  assert.equal(mondayOf('2027-01-04'), '2027-01-04');
});

test('the board has one page per week, and counts the scenes that change week', () => {
  assert.deepEqual(outline(null), [['2026-12-28', 5, 0]]);

  const rain = { rainDates: [schedule.days[3]], castOut: [] };
  assert.deepEqual(outline({ ...planReschedule(schedule, rain), addedDays: [] }), [['2026-12-28', 5, 0]]);

  const juryDuty = { rainDates: [], castOut: schedule.days.map((date) => ({ name: 'Maya', date })) };
  assert.deepEqual(outline(planWithExtraWeek(planReschedule, schedule, juryDuty)), [
    ['2026-12-28', 5, 0],
    ['2027-01-04', 2, 8],
  ]);
  assert.deepEqual(groupByWeek([]), []);
});

test('weeks without shoot days are kept, so that week numbers follow the calendar', () => {
  const columns = ['2026-12-28', '2027-01-01', '2027-01-13', '2027-02-03'].map((date) => ({ date, scenes: [] }));
  assert.deepEqual(
    groupByWeek(columns).map((week) => [week.monday, week.columns.length]),
    [['2026-12-28', 2], ['2027-01-04', 0], ['2027-01-11', 1], ['2027-01-18', 0], ['2027-01-25', 0], ['2027-02-01', 1]],
  );
});

test('dates are shown five at a time', () => {
  const sizes = (length) => inPages(Array.from({ length }, (_, i) => i), 5).map((page) => page.length);
  assert.deepEqual([0, 4, 5, 6, 12].map(sizes), [[0], [4], [5], [5, 1], [5, 5, 2]]);
  assert.deepEqual(inPages(['a', 'b', 'c'], 2), [['a', 'b'], ['c']]);
});
