/** Small pure helpers that turn a schedule and a plan into what the screen shows. */
import { REASONS } from '../../../../src/shared/contracts.js';
import { addDays, formatDay, mondayOf } from '../../../../src/shared/dates.js';

/** "EXT DAY" and so on. Printed on every strip so that color is not the only signal. */
export const sceneType = (scene) => `${scene.setting} ${scene.time}`;

export const bySceneNumber = (a, b) => a.sceneNumber - b.sceneNumber || String(a.id).localeCompare(String(b.id));

/** "1 scene", "2 scenes". */
export const count = (number, word) => `${number} ${word}${number === 1 ? '' : 's'}`;

/** Every cast member named on any scene, in alphabetical order. */
export const castNames = (scenes) => [...new Set(scenes.flatMap((s) => s.cast))].sort();

/** Turns one Reason from the engine into a short sentence. */
export function reasonSentence({ code, date, name }) {
  const when = formatDay(date);
  switch (code) {
    case REASONS.RAIN:
      return `Rain on ${when} and the scene is outside.`;
    case REASONS.CAST_OUT:
      return `${name} is out on ${when}.`;
    case REASONS.CAST_UNAVAILABLE:
      return `${name} is not available on ${when}.`;
    case REASONS.DAY_FULL:
      return `${when} has no room left.`;
    case REASONS.MAKE_ROOM:
      return 'Moved to make room for another scene.';
    default:
      return `Cannot shoot on ${when}.`;
  }
}

/** Planned minutes per day for a list of scenes. */
export function minutesByDay(scenes) {
  const totals = {};
  for (const scene of scenes) totals[scene.shootDate] = (totals[scene.shootDate] ?? 0) + scene.minutes;
  return totals;
}

/**
 * Builds one entry per shoot day for the stripboard.
 *
 * Without a plan it is simply the saved schedule. With a plan it shows the proposal: moved
 * scenes sit on their new day, unscheduled scenes leave the board, and each old day keeps a
 * note ("left") about where its scene went. Days that the plan adds to the shoot come last.
 */
export function buildColumns(schedule, plan) {
  const moves = new Map((plan?.moves ?? []).map((m) => [m.id, m]));
  const unscheduled = new Set((plan?.unscheduled ?? []).map((u) => u.id));

  const placed = schedule.scenes
    .filter((scene) => !unscheduled.has(scene.id))
    .map((scene) => {
      const move = moves.get(scene.id);
      return move ? { ...scene, shootDate: move.toDate, move } : scene;
    });

  const before = minutesByDay(schedule.scenes);
  const after = minutesByDay(placed);

  const addedDays = plan?.addedDays ?? [];
  return [...schedule.days, ...addedDays].map((date) => ({
    date,
    added: addedDays.includes(date),
    minutes: after[date] ?? 0,
    minutesBefore: before[date] ?? 0,
    scenes: placed.filter((s) => s.shootDate === date).sort(bySceneNumber),
    left: schedule.scenes
      .filter((s) => s.shootDate === date && (moves.has(s.id) || unscheduled.has(s.id)))
      .sort(bySceneNumber)
      .map((s) => ({ id: s.id, sceneNumber: s.sceneNumber, toDate: moves.get(s.id)?.toDate })),
    unavailable: schedule.castUnavailable.filter((c) => c.date === date).map((c) => c.name),
  }));
}

/**
 * Splits the board's columns into calendar weeks, because it shows one week at a time.
 * Weeks without shoot days between the first and the last are included, with no columns, so
 * that the week numbers follow the calendar.
 * "arriving" counts the scenes that a proposed plan moves into the week from another one.
 */
export function groupByWeek(columns) {
  const weeks = new Map();
  for (const column of columns) {
    const monday = mondayOf(column.date);
    const last = [...weeks.keys()].at(-1);
    for (let next = last ? addDays(last, 7) : monday; next <= monday; next = addDays(next, 7)) {
      weeks.set(next, { monday: next, columns: [], arriving: 0 });
    }
    const week = weeks.get(monday);
    week.columns.push(column);
    week.arriving += column.scenes.filter((scene) => scene.move && mondayOf(scene.move.fromDate) !== monday).length;
  }
  return [...weeks.values()];
}

/** Splits a list into pages of the given size. An empty list has one empty page. */
export function inPages(list, size) {
  const pages = [];
  for (let start = 0; start < list.length; start += size) pages.push(list.slice(start, start + size));
  return pages.length > 0 ? pages : [[]];
}
