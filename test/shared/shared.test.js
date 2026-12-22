import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { AGENT, MAX_MINUTES_PER_DAY } from '../../src/shared/contracts.js';
import { addDays, formatDay, isValidDate, nextMonday } from '../../src/shared/dates.js';
import { fingerprintSchedule } from '../../src/shared/fingerprint.js';
import { buildSampleShoot } from '../../src/shared/sample-shoot.js';

const MONDAY = '2026-12-28';

test('the board opens the agent that the manifest defines', () => {
  const manifest = readFileSync(new URL('../../manifest.yml', import.meta.url), 'utf8');
  const [, key, name] = manifest.match(/rovo:agent:\s+- key: (.+)\s+name: (.+)/);
  assert.deepEqual({ ...AGENT }, { key, name });
});

test('dates stay on the right day across a year end', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(formatDay('2026-12-31'), 'Thu Dec 31');
});

test('nextMonday always gives a later Monday', () => {
  assert.equal(nextMonday('2026-12-22'), MONDAY); // Tuesday
  assert.equal(nextMonday('2026-12-27'), MONDAY); // Sunday
  assert.equal(nextMonday(MONDAY), '2027-01-04'); // Monday
});

test('isValidDate rejects anything that is not a real date', () => {
  assert.equal(isValidDate('2026-12-30'), true);
  for (const bad of ['2026-02-30', '2026-13-01', '30/12/2026', '', null, undefined, 20261230]) {
    assert.equal(isValidDate(bad), false, String(bad));
  }
});

test('the sample shoot matches the plan and is valid before any disruption', () => {
  const { days, scenes, castUnavailable } = buildSampleShoot(MONDAY);
  assert.deepEqual(days, ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01']);
  assert.equal(scenes.length, 14);

  const minutes = days.map((day) =>
    scenes.filter((s) => s.shootDate === day).reduce((sum, s) => sum + s.minutes, 0)
  );
  assert.deepEqual(minutes, [420, 390, 390, 420, 300]);
  assert.ok(minutes.every((total) => total <= MAX_MINUTES_PER_DAY));

  for (const { name, date } of castUnavailable) {
    assert.ok(!scenes.some((s) => s.shootDate === date && s.cast.includes(name)), `${name} on ${date}`);
  }
});

test('the fingerprint ignores order but notices every scheduling change', () => {
  const original = fingerprintSchedule(buildSampleShoot(MONDAY));

  const shuffled = buildSampleShoot(MONDAY);
  shuffled.scenes.reverse();
  shuffled.scenes[0].cast.reverse();
  shuffled.castUnavailable.reverse();
  assert.equal(fingerprintSchedule(shuffled), original);

  const changes = [
    (s) => (s.scenes[0].shootDate = '2026-12-29'),
    (s) => (s.scenes[0].minutes = 151),
    (s) => s.scenes[0].cast.push('Priya'),
    (s) => s.scenes.pop(),
    (s) => s.days.pop(),
    (s) => s.castUnavailable.pop(),
  ];
  for (const change of changes) {
    const schedule = buildSampleShoot(MONDAY);
    change(schedule);
    assert.notEqual(fingerprintSchedule(schedule), original, change.toString());
  }
});
