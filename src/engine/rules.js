import { REASONS } from '../shared/contracts.js';

/**
 * Returns a function that lists the rain and cast rules a scene would break on a date.
 * An empty list means only the day's minutes can keep the scene off that date.
 *
 * @param {import('../shared/contracts.js').Schedule} schedule
 * @param {import('../shared/contracts.js').Disruption} disruption
 * @returns {(scene: import('../shared/contracts.js').Scene, date: string) => import('../shared/contracts.js').Reason[]}
 */
export function createRuleCheck({ castUnavailable }, { rainDates, castOut }) {
  const rain = new Set(rainDates);
  const unavailable = groupNamesByDate(castUnavailable);
  const out = groupNamesByDate(castOut);

  return function ruleReasons(scene, date) {
    const reasons = [];
    if (scene.setting === 'EXT' && rain.has(date)) reasons.push({ code: REASONS.RAIN, date });

    for (const name of [...new Set(scene.cast)].sort()) {
      // Someone on both lists was never going to be there, so the disruption is not the cause.
      if (unavailable.get(date)?.has(name)) reasons.push({ code: REASONS.CAST_UNAVAILABLE, date, name });
      else if (out.get(date)?.has(name)) reasons.push({ code: REASONS.CAST_OUT, date, name });
    }
    return reasons;
  };
}

function groupNamesByDate(castDays) {
  const namesByDate = new Map();
  for (const { name, date } of castDays) {
    if (!namesByDate.has(date)) namesByDate.set(date, new Set());
    namesByDate.get(date).add(name);
  }
  return namesByDate;
}
