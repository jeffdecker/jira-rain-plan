import { MAX_MINUTES_PER_DAY } from '../../src/shared/contracts.js';
import { isAllowed, minutesOn } from './helpers.js';

/**
 * Finds the best plan by trying every possible one. Far too slow for a real shoot, but simple
 * enough to trust, so it checks the engine on small schedules.
 *
 * @returns {{dates: (string|null)[], score: number[]}} The new date of each scene in scene number
 *   order, null when unscheduled, and the score that the priority order compares.
 */
export function solveByBruteForce(schedule, disruption) {
  const { days } = schedule;
  const scenes = schedule.scenes.toSorted((a, b) => a.sceneNumber - b.sceneNumber);
  const isOpen = (day) => minutesOn(scenes, day) <= MAX_MINUTES_PER_DAY;

  // A scene can stay if it is not blocked, and can go to any allowed day that was not already
  // over the limit. Only a blocked scene can be left unscheduled.
  const choices = scenes.map((s) => {
    const canStay = isAllowed(schedule, disruption, s, s.shootDate);
    const dates = days.filter((day) =>
      (day === s.shootDate ? canStay : isOpen(day) && isAllowed(schedule, disruption, s, day)));
    return canStay ? dates : [...dates, null];
  });

  let best = null;
  const dates = [];
  const tryFrom = (i) => {
    if (i < scenes.length) {
      for (const date of choices[i]) {
        dates[i] = date;
        tryFrom(i + 1);
      }
      return;
    }
    const fits = days.every((day) => !isOpen(day)
      || scenes.reduce((total, s, j) => total + (dates[j] === day ? s.minutes : 0), 0) <= MAX_MINUTES_PER_DAY);
    if (!fits) return;
    const score = scorePlan(days, scenes, dates);
    if (best === null || isLower(score, best.score)) best = { dates: [...dates], score };
  };
  tryFrom(0);
  return best;
}

/** Unscheduled, moved, locations per day, day positions of the moved scenes, then each scene's day. */
export function scorePlan(days, scenes, dates) {
  const moved = scenes.flatMap((s, i) => (dates[i] !== null && dates[i] !== s.shootDate ? [i] : []));
  const locations = new Set(scenes.flatMap((s, i) => (dates[i] === null ? [] : [`${dates[i]} ${s.location}`])));
  return [
    dates.filter((date) => date === null).length,
    moved.length,
    locations.size,
    moved.reduce((total, i) => total + days.indexOf(dates[i]), 0),
    ...dates.map((date) => (date === null ? days.length : days.indexOf(date))),
  ];
}

function isLower(a, b) {
  const i = a.findIndex((value, index) => value !== b[index]);
  return i !== -1 && a[i] < b[i];
}
