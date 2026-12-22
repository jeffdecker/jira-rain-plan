/**
 * "Scene details" on a Jira ticket. Filling them in makes the ticket a scene of the shoot.
 *
 * Jira keeps everything it has a field for: people create the ticket, name it and set its due
 * date in Jira. Only what Jira has no field for is saved here.
 */
import { ERRORS, MAX_MINUTES_PER_DAY, SCENE_PROPERTY_KEY } from '../shared/contracts.js';
import { isValidDate } from '../shared/dates.js';
import { SAMPLE_SCENE_COUNT } from '../shared/sample-shoot.js';
import { defaultDeps } from './defaults.js';
import { AppError, NO_PERMISSION_MESSAGE } from './errors.js';
import { createJira } from './jira.js';
import { withProjectLock } from './lock.js';
import { isSceneRecord, readShoot, saveShootRecord } from './shoot.js';

const MAX_SCENES = 200;
const MAX_CAST = 30;
const MAX_TEXT = 200;
const MAX_NAME = 60;

const invalid = (message) => new AppError(ERRORS.INVALID_INPUT, message);
const castOf = (schedule) => [...new Set(schedule.scenes.flatMap((scene) => scene.cast))].sort();

/** One line of text. Line breaks and repeated spaces become one space. */
function readText(value, label, max = MAX_TEXT) {
  const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  if (!text) throw invalid(`${label} is missing.`);
  if (text.length > max) throw invalid(`${label} can have at most ${max} characters.`);
  return text;
}

/** Uses the spelling already in the shoot, so that "maya" and "Maya" stay one person. */
function readCast(value, known) {
  if (!Array.isArray(value) || value.length > MAX_CAST) throw invalid(`A scene can have at most ${MAX_CAST} cast members.`);
  const spellings = new Map(known.map((name) => [name.toLowerCase(), name]));
  const names = value.map((entry) => {
    const name = readText(entry, 'A cast name', MAX_NAME);
    // The Rovo agent sends absences as "Name:date, Name:date".
    if (/[,:]/.test(name)) throw invalid('A cast name cannot contain a comma or a colon.');
    // Two people in the shoot may differ only in capitals, so an exact match always wins.
    if (known.includes(name)) return name;
    const plain = name.toLowerCase();
    if (!spellings.has(plain)) spellings.set(plain, name);
    return spellings.get(plain);
  });
  return [...new Set(names)];
}

/** The form's fields, checked. The browser sends them, so nothing is taken on trust. */
function readDetails(input, known) {
  const { setting, time, minutes } = input ?? {};
  const details = { cast: readCast(input?.cast, known), location: readText(input?.location, 'The location') };
  if (!['INT', 'EXT'].includes(setting)) throw invalid('Choose inside or outside.');
  if (!['DAY', 'NIGHT'].includes(time)) throw invalid('Choose day or night.');
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_MINUTES_PER_DAY) {
    throw invalid(`Minutes must be a whole number from 1 to ${MAX_MINUTES_PER_DAY}, the most that fits in a shoot day.`);
  }
  return { ...details, setting, time, minutes };
}

/** The ticket the user is looking at. Its ID comes from Forge's context, never from the input. */
async function readTicket(actor, jira) {
  const [issue] = actor.issueId ? await jira.fetchIssues([actor.issueId]) : [];
  if (!issue || String(issue.fields.project?.id) !== actor.projectId) {
    throw new AppError(ERRORS.NO_PERMISSION, "This ticket can't be read. Refresh the page and try again.");
  }
  return issue;
}

/** What the section on the ticket shows. scene is null until details have been saved. */
function describe(issue, schedule) {
  const saved = issue.properties?.[SCENE_PROPERTY_KEY];
  return {
    inShoot: schedule.scenes.some((scene) => scene.id === String(issue.id)),
    scene: isSceneRecord(saved) ? saved : null,
    dueDate: issue.fields.duedate ?? null,
    knownCast: castOf(schedule),
  };
}

export async function getSceneDetails(actor, input, deps = defaultDeps) {
  const jira = createJira(deps);
  const [issue, { schedule }] = await Promise.all([readTicket(actor, jira), readShoot(actor.projectId, jira, deps)]);
  return describe(issue, schedule);
}

/** Runs a change to the shoot's list of scenes, for a user who may edit this ticket. */
async function change(actor, deps, run) {
  const jira = createJira(deps);
  return withProjectLock(actor.projectId, deps, async () => {
    const { EDIT_ISSUES: canEdit } = await jira.getPermissions(actor.projectId, ['EDIT_ISSUES']);
    if (!canEdit) throw new AppError(ERRORS.NO_PERMISSION, NO_PERMISSION_MESSAGE);
    const [issue, shoot] = await Promise.all([readTicket(actor, jira), readShoot(actor.projectId, jira, deps)]);
    await run(issue, shoot, jira);
    return getSceneDetails(actor, undefined, deps);
  });
}

/**
 * Saves the details and puts the ticket into the shoot. Saving again is always safe: the
 * ticket already exists, and it is listed only once.
 *
 * @param {{cast: string[], location: string, setting: string, time: string, minutes: number}} input
 */
export async function saveSceneDetails(actor, input, deps = defaultDeps) {
  return change(actor, deps, async (issue, { record, schedule }, jira) => {
    const id = String(issue.id);
    const details = readDetails(input, castOf(schedule));
    const saved = issue.properties?.[SCENE_PROPERTY_KEY];
    const old = isSceneRecord(saved) ? saved : null;
    const shootDate = issue.fields.duedate ?? old?.shootDate;
    if (!isValidDate(shootDate)) throw invalid('Set a due date on this ticket first. It is the shoot day.');

    const others = schedule.scenes.filter((scene) => scene.id !== id);
    if (others.length >= MAX_SCENES) throw invalid(`A shoot can have at most ${MAX_SCENES} scenes.`);
    const keepsNumber = old && !others.some((scene) => scene.sceneNumber === old.sceneNumber);
    // The numbers of the sample scenes stay reserved, even for ones that were deleted: a reset
    // finds out by number which of them it has to create again.
    const reserved = others.some((scene) => !scene.own) ? SAMPLE_SCENE_COUNT : 0;
    const identity = keepsNumber
      ? { sceneNumber: old.sceneNumber }
      : { sceneNumber: Math.max(reserved, ...others.map((scene) => scene.sceneNumber)) + 1, own: true };
    await jira.setSceneProperty(id, { ...old, ...details, ...identity, shootDate });

    if (record.sceneIssueIds.includes(id)) return;
    // A shoot that lost all its scenes starts again, without the days and absences of the old one.
    const { days, castUnavailable } = schedule.scenes.length > 0 ? record : schedule;
    await saveShootRecord(actor.projectId, { days, castUnavailable, sceneIssueIds: [...record.sceneIssueIds, id] }, deps);
  });
}

/** Takes the ticket out of the shoot. The ticket and its details stay as they are. */
export async function removeScene(actor, input, deps = defaultDeps) {
  return change(actor, deps, async (issue, { record }) => {
    const sceneIssueIds = record.sceneIssueIds.filter((id) => id !== String(issue.id));
    await saveShootRecord(actor.projectId, { ...record, sceneIssueIds }, deps);
  });
}

/**
 * Takes scenes out of the shoot if their issue is gone. Jira does not say whether an issue was
 * deleted or is hidden from this user, so, as in load-sample.js, only a project admin may.
 */
export async function removeMissingScenes(actor, input, deps = defaultDeps) {
  const jira = createJira(deps);
  return withProjectLock(actor.projectId, deps, async () => {
    const { ADMINISTER_PROJECTS: isAdmin } = await jira.getPermissions(actor.projectId, ['ADMINISTER_PROJECTS']);
    if (!isAdmin) {
      throw new AppError(ERRORS.NO_PERMISSION, 'Only a project admin can take missing scenes out of the shoot.');
    }
    const { record, schedule, missingIds } = await readShoot(actor.projectId, jira, deps);
    const sceneIssueIds = record.sceneIssueIds.filter((id) => !missingIds.includes(id));
    await saveShootRecord(actor.projectId, { ...record, sceneIssueIds }, deps);
    return { schedule, removed: missingIds.length };
  });
}
