import { nextWeekdays } from '../shared/dates.js';

/** The days an extra week would add: the five weekdays after the last shoot day. */
export function extraWeekDays(schedule) {
  return schedule.days.length === 0 ? [] : nextWeekdays([...schedule.days].sort().at(-1), 5);
}

/**
 * Plans in two steps when the user allows an extra week. First the current shoot days, exactly
 * as without one. The new days are opened only if some scene still fits nowhere. Planning
 * everything at once could send a scene to the new week although it fits in this one.
 *
 * The second step may also move a scene that has a day, but only to make room for one that
 * would otherwise have none. That is the usual rule: fewest unscheduled scenes comes first.
 *
 * @param engine planReschedule, passed in so that tests can replace it
 * @returns {import('../shared/contracts.js').PlanResult & {addedDays: string[]}} addedDays
 *   lists only the new days that the plan uses
 */
export function planWithExtraWeek(engine, schedule, disruption) {
  const first = engine(schedule, disruption);
  if (first.unscheduled.length === 0) return { ...first, addedDays: [] };

  const newDays = extraWeekDays(schedule);
  const firstMoves = new Map(first.moves.map((move) => [move.id, move]));
  const second = engine(
    {
      ...schedule,
      days: [...schedule.days, ...newDays],
      scenes: schedule.scenes.map((scene) => ({ ...scene, shootDate: firstMoves.get(scene.id)?.toDate ?? scene.shootDate })),
    },
    disruption,
    // Unscheduled scenes keep their old date, so a day that took in others can look too full.
    schedule.scenes,
  );

  // A scene that moves in both steps keeps its first day and reason, and gets the final day.
  const moves = new Map(firstMoves);
  for (const move of second.moves) {
    const earlier = firstMoves.get(move.id);
    moves.set(move.id, earlier ? { ...earlier, toDate: move.toDate } : move);
  }
  const allMoves = [...moves.values()]
    .filter((move) => move.toDate !== move.fromDate)
    .sort((a, b) => a.sceneNumber - b.sceneNumber);

  return {
    blocked: first.blocked,
    moves: allMoves,
    unscheduled: second.unscheduled,
    optimal: first.optimal && second.optimal,
    addedDays: newDays.filter((day) => allMoves.some((move) => move.toDate === day)),
  };
}
