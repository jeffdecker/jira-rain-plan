/** Notices that a background update may replace. The others wait for the user to decide. */
const REPLACEABLE = ['success', 'approved', 'updated'];

// Listing the fields fixes their order, so equal schedules always give equal text.
const factsOf = (scene) => [
  scene.id, scene.key, scene.title, scene.sceneNumber, scene.cast, scene.location, scene.setting, scene.time, scene.minutes, scene.shootDate,
];

const textOf = ({ days, scenes, castUnavailable }) =>
  JSON.stringify([days, scenes.map(factsOf), castUnavailable.map((c) => [c.name, c.date])]);

/** The text to show when the schedule differs from the one on screen, or '' if it does not. */
export function describeChange(shown, latest) {
  if (textOf(shown) === textOf(latest)) return '';
  const before = new Map(shown.scenes.map((scene) => [scene.id, scene.shootDate]));
  const moved = latest.scenes.filter((scene) => before.has(scene.id) && before.get(scene.id) !== scene.shootDate);
  return moved.length > 0
    ? `New shoot days in Jira for ${moved.map((scene) => scene.key).join(', ')}.`
    : 'The scenes in Jira changed.';
}

/**
 * What the board should do with a schedule that was read in the background: null for
 * nothing, or the notice to show and whether to show the new schedule too.
 *
 * An open proposal is never swapped for another one, because the user may be about to press
 * Approve. They are told instead, and "Reload board" makes a new plan.
 */
export function backgroundUpdate({ shown, latest, notice, proposing }) {
  if (notice && !REPLACEABLE.includes(notice.kind)) return null;
  const message = describeChange(shown, latest);
  if (!message) return null;
  return { showSchedule: !proposing, notice: { kind: proposing ? 'changed' : 'updated', message, background: true } };
}
