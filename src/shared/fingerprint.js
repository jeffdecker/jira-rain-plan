import { createHash } from 'node:crypto';

/**
 * Turns a schedule into a short text that changes whenever the schedule does.
 *
 * A plan is saved with the fingerprint of the schedule it was based on. Approve compares
 * that with the schedule in Jira at that moment, and refuses the plan if they differ.
 *
 * Order does not matter: the same scenes listed differently give the same fingerprint.
 * Titles and issue keys are left out because they do not affect the plan.
 *
 * Backend only. The board cannot bundle node:crypto.
 *
 * @param {import('./contracts.js').Schedule} schedule
 * @returns {string}
 */
export function fingerprintSchedule({ days, scenes, castUnavailable }) {
  // Listing the fields one by one fixes their order, so equal schedules give equal text.
  const facts = {
    days: [...days].sort(),
    scenes: scenes
      .map((s) => [s.id, s.sceneNumber, [...s.cast].sort(), s.location, s.setting, s.time, s.minutes, s.shootDate])
      .sort((a, b) => compareText(a[0], b[0])),
    castUnavailable: castUnavailable
      .map((c) => [c.name, c.date])
      .sort((a, b) => compareText(a[0], b[0]) || compareText(a[1], b[1])),
  };
  return createHash('sha256').update(JSON.stringify(facts)).digest('hex');
}

function compareText(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}
