import { MAX_MINUTES_PER_DAY, REASONS } from '../shared/contracts.js';
import { describeMakeRoom, describeRuleReasons, describeUnscheduled } from './reason-text.js';
import { createRuleCheck } from './rules.js';
import { findBestPlan } from './search.js';

/**
 * How much work the search may do before it settles for the best plan found so far.
 *
 * One step is roughly one check of a scene against a day. Steps are counted, not timed, so that
 * the same schedule gives the same plan on a fast laptop and on a small Forge function.
 */
const MAX_SEARCH_STEPS = 3_000_000;

/**
 * The scheduling engine. Plain JavaScript with no Forge imports, so that it can be tested
 * with Node alone and give the board and the Rovo agent the same answer.
 *
 * The rules are in rules.js, the search is in search.js and the wording is in reason-text.js.
 * This file turns the schedule into numbers for the search, and the answer back into scenes.
 *
 * @param {import('../shared/contracts.js').Schedule} schedule
 * @param {import('../shared/contracts.js').Disruption} disruption
 * @param {import('../shared/contracts.js').Scene[]} [scenesBefore] Where the scenes were before
 *   any planning, if this is a second step. It decides which days were already over the limit.
 * @returns {import('../shared/contracts.js').PlanResult}
 */
export function planReschedule(schedule, disruption, scenesBefore = schedule.scenes) {
  // Sorted copies: the caller's arrays stay as they are, and their order cannot affect the plan.
  const days = [...new Set(schedule.days)].sort();
  const scenes = [...schedule.scenes].sort(bySceneNumberThenId);
  const ruleReasons = createRuleCheck(schedule, disruption);

  const blockedReasons = scenes.map((scene) => ruleReasons(scene, scene.shootDate));
  const isBlocked = blockedReasons.map((reasons) => reasons.length > 0);

  // CONTRACTS.md: a day that was over the limit before the disruption takes no more scenes.
  const wasOverLimit = days.map((day) =>
    totalMinutes(scenesBefore.filter((s) => s.shootDate === day)) > MAX_MINUTES_PER_DAY);

  // The time left on each day once its blocked scenes are taken off it.
  const room = days.map((day, d) => {
    if (wasOverLimit[d]) return 0;
    return MAX_MINUTES_PER_DAY - totalMinutes(scenes.filter((s, i) => s.shootDate === day && !isBlocked[i]));
  });

  const locations = [...new Set(scenes.map((s) => s.location))];
  const { dayOf, optimal } = findBestPlan(
    {
      room,
      locationCount: locations.length,
      scenes: scenes.map((scene, i) => ({
        blocked: isBlocked[i],
        home: days.indexOf(scene.shootDate),
        minutes: scene.minutes,
        location: locations.indexOf(scene.location),
        // The other days this scene could go on, if there is time.
        options: days.flatMap((day, d) =>
          day !== scene.shootDate && !wasOverLimit[d] && scene.minutes <= MAX_MINUTES_PER_DAY
            && ruleReasons(scene, day).length === 0 ? [d] : []),
      })),
    },
    MAX_SEARCH_STEPS,
  );

  const result = { blocked: [], moves: [], unscheduled: [], optimal };

  scenes.forEach((scene, i) => {
    const { id, sceneNumber, shootDate: fromDate } = scene;
    const toDate = days[dayOf[i]]; // undefined when the scene is unscheduled

    if (isBlocked[i]) result.blocked.push({ id, sceneNumber, reasons: copy(blockedReasons[i]) });

    if (toDate === undefined) {
      const reasons = days.flatMap((date) => {
        const broken = ruleReasons(scene, date);
        return broken.length > 0 ? broken : [{ code: REASONS.DAY_FULL, date }];
      });
      const overLimitDays = days.filter((_, d) => wasOverLimit[d]);
      const reasonText = describeUnscheduled(scene, reasons, days, overLimitDays);
      result.unscheduled.push({ id, sceneNumber, fromDate, reasons, reasonText });
    } else if (isBlocked[i]) {
      const reasons = copy(blockedReasons[i]);
      result.moves.push({ id, sceneNumber, fromDate, toDate, reasons, reasonText: describeRuleReasons(reasons) });
    } else if (toDate !== fromDate) {
      const arrivals = scenes.filter((other, j) => days[dayOf[j]] === fromDate && other.shootDate !== fromDate);
      const reasons = [{ code: REASONS.MAKE_ROOM, date: fromDate }];
      result.moves.push({ id, sceneNumber, fromDate, toDate, reasons, reasonText: describeMakeRoom(fromDate, arrivals) });
    }
  });

  return result;
}

function totalMinutes(scenes) {
  return scenes.reduce((total, scene) => total + scene.minutes, 0);
}

/** Separate objects, so that a caller who edits one list does not change another. */
function copy(reasons) {
  return reasons.map((reason) => ({ ...reason }));
}

function bySceneNumberThenId(a, b) {
  if (a.sceneNumber !== b.sceneNumber) return a.sceneNumber - b.sceneNumber;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}
