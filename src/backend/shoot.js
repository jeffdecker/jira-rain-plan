/**
 * Reads a project's shoot: the record in Forge storage plus one Jira issue per scene.
 */
import { ERRORS, SCENE_PROPERTY_KEY, storageKeys } from '../shared/contracts.js';
import { isValidDate } from '../shared/dates.js';
import { AppError } from './errors.js';

const isText = (value) => typeof value === 'string' && value.length > 0;

/** True if an issue property really is a SceneRecord. Anyone with edit rights can change it. */
export function isSceneRecord(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    Number.isInteger(value.sceneNumber) &&
    Array.isArray(value.cast) &&
    value.cast.every(isText) &&
    typeof value.location === 'string' &&
    ['INT', 'EXT'].includes(value.setting) &&
    ['DAY', 'NIGHT'].includes(value.time) &&
    Number.isFinite(value.minutes) &&
    value.minutes >= 0 &&
    isValidDate(value.shootDate)
  );
}

/** True if the issue is in this project and holds a valid scene. */
export function isSceneInProject(issue, projectId) {
  return String(issue.fields?.project?.id) === projectId && isSceneRecord(issue.properties?.[SCENE_PROPERTY_KEY]);
}

/**
 * The shoot day is the issue's due date, so that people can change it anywhere in Jira. The
 * date in the scene property counts only if there is no due date: some projects do not have
 * that field, and somebody may have cleared it.
 */
function shootDateOf(issue) {
  const { duedate } = issue.fields;
  return isValidDate(duedate) ? duedate : issue.properties[SCENE_PROPERTY_KEY].shootDate;
}

/** A Scene as described in contracts.js: the listed fields only. */
function toScene(issue) {
  const { sceneNumber, cast, location, setting, time, minutes, own } = issue.properties[SCENE_PROPERTY_KEY];
  return {
    id: String(issue.id),
    key: issue.key,
    title: issue.fields.summary,
    sceneNumber,
    cast: [...cast],
    location,
    setting,
    time,
    minutes,
    shootDate: shootDateOf(issue),
    ...(own === true && { own }),
  };
}

export async function loadShootRecord(projectId, { kvs }) {
  const saved = await kvs.get(storageKeys.shoot(projectId));
  return {
    days: saved?.days ?? [],
    castUnavailable: saved?.castUnavailable ?? [],
    sceneIssueIds: saved?.sceneIssueIds ?? [],
  };
}

export async function saveShootRecord(projectId, record, { kvs }) {
  await kvs.set(storageKeys.shoot(projectId), record);
}

/**
 * @returns the record, the Schedule, the raw scene issues by ID, and missingIds: the
 * recorded scenes that Jira did not return (deleted, or hidden from this user).
 */
export async function readShoot(projectId, jira, deps) {
  const record = await loadShootRecord(projectId, deps);
  const issues = await jira.fetchIssues(record.sceneIssueIds);

  const returned = new Set(issues.map((issue) => String(issue.id)));
  const missingIds = record.sceneIssueIds.filter((id) => !returned.has(id));

  // Issues that moved to another project, or lost their scene details, are skipped.
  const sceneIssues = issues.filter((issue) => isSceneInProject(issue, projectId));
  const scenes = sceneIssues
    .map(toScene)
    .sort((a, b) => a.sceneNumber - b.sceneNumber || Number(a.id) - Number(b.id));

  const schedule =
    scenes.length === 0
      ? { days: [], scenes: [], castUnavailable: [] }
      : {
          days: [...new Set([...record.days, ...scenes.map((scene) => scene.shootDate)])].sort(),
          scenes,
          castUnavailable: record.castUnavailable,
        };

  return {
    record,
    schedule,
    issuesById: new Map(sceneIssues.map((issue) => [String(issue.id), issue])),
    missingIds,
  };
}

/**
 * readShoot() for anything that plans or writes. A plan made without some of the scenes
 * could overfill a day or miss a clash, so refuse instead.
 */
export async function readCompleteShoot(projectId, jira, deps) {
  const shoot = await readShoot(projectId, jira, deps);
  if (shoot.missingIds.length > 0) {
    throw new AppError(
      ERRORS.NO_PERMISSION,
      `${shoot.missingIds.length} scene(s) in this shoot can't be read. They were deleted, or you don't ` +
        'have permission to see them, so nothing was changed. If they were deleted, a project admin can ' +
        'take them out of the shoot on the Rain Plan page.',
    );
  }
  return shoot;
}
