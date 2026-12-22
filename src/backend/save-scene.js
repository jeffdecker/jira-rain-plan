/**
 * "Add a scene" and "Edit scene", and clearing scenes whose Jira issue is gone.
 */
import { ERRORS, MAX_MINUTES_PER_DAY, SCENE_PROPERTY_KEY } from '../shared/contracts.js';
import { isValidDate } from '../shared/dates.js';
import { SAMPLE_SCENE_COUNT } from '../shared/sample-shoot.js';
import { createScenes, sceneRecord } from './create-scenes.js';
import { defaultDeps } from './defaults.js';
import { AppError, NO_PERMISSION_MESSAGE } from './errors.js';
import { createJira } from './jira.js';
import { withProjectLock } from './lock.js';
import { readCompleteShoot, readShoot, saveShootRecord } from './shoot.js';

const MAX_SCENES = 200;
const MAX_CAST = 30;
const MAX_TEXT = 200;
const MAX_NAME = 60;
const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

const invalid = (message) => new AppError(ERRORS.INVALID_INPUT, message);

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
function readScene(input, schedule, now) {
  const { setting, time, minutes, shootDate } = input ?? {};
  const scene = {
    title: readText(input?.title, 'The title'),
    location: readText(input?.location, 'The location'),
    cast: readCast(input?.cast, [...new Set(schedule.scenes.flatMap((s) => s.cast))]),
  };
  if (!['INT', 'EXT'].includes(setting)) throw invalid('Choose inside or outside.');
  if (!['DAY', 'NIGHT'].includes(time)) throw invalid('Choose day or night.');
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_MINUTES_PER_DAY) {
    throw invalid(`Minutes must be a whole number from 1 to ${MAX_MINUTES_PER_DAY}, the most that fits in a shoot day.`);
  }
  if (!isValidDate(shootDate)) throw invalid('Choose a shoot day.');
  // Catches a mistyped year, which would add a week that nobody can find.
  if (Math.abs(Date.parse(`${shootDate}T00:00:00Z`) - now) > 2 * YEAR_MS) {
    throw invalid('The shoot day must be within two years of today. Check the year.');
  }
  return { ...scene, setting, time, minutes, shootDate };
}

const withDay = (days, date) => [...new Set([...days, date])].sort();

/**
 * @param {{projectId: string, projectKey: string, accountId: string}} actor
 * @param {{scene: object, before?: object, createId?: string, retry?: boolean}} input "before"
 *   is the scene as the user saw it when they opened the form. Without it, a new scene is
 *   added: createId is then a random ID that stays the same when the user tries again, and
 *   retry says that an earlier attempt did not end well.
 * @returns {Promise<{schedule: object, key: string}>} key is the scene's Jira issue key
 */
export async function saveScene(actor, input, deps = defaultDeps) {
  const jira = createJira(deps);
  return withProjectLock(actor.projectId, deps, async () => {
    const shoot = await readCompleteShoot(actor.projectId, jira, deps);
    const scene = readScene(input?.scene, shoot.schedule, deps.now());
    const needed = input?.before ? 'EDIT_ISSUES' : 'CREATE_ISSUES';
    if (!(await jira.getPermissions(actor.projectId, [needed]))[needed]) {
      throw new AppError(ERRORS.NO_PERMISSION, NO_PERMISSION_MESSAGE);
    }

    const id = input?.before
      ? await editScene(actor.projectId, input.before, scene, shoot, jira, deps)
      : await addScene(actor.projectId, input, scene, shoot, jira, deps);
    const { schedule } = await readShoot(actor.projectId, jira, deps);
    return { schedule, key: schedule.scenes.find((s) => s.id === id)?.key ?? '' };
  });
}

/**
 * Creates the issue and records its ID. Either the recording or the answer can fail after the
 * issue exists. So the issue carries the form's createId, and a second attempt with the same
 * ID finds that issue and finishes the work, instead of creating another one.
 */
async function addScene(projectId, { createId, retry }, scene, shoot, jira, deps) {
  if (typeof createId !== 'string' || !/^[\w-]{8,64}$/.test(createId)) throw invalid('Close the form and open it again.');
  const { schedule, record, issuesById } = shoot;
  const isSame = (issue) => issue.properties?.[SCENE_PROPERTY_KEY]?.createId === createId;

  const saved = schedule.scenes.find((s) => isSame(issuesById.get(s.id)));
  // The user may have changed something in the form since the first attempt.
  if (saved) return editScene(projectId, saved, scene, shoot, jira, deps);

  if (schedule.scenes.length >= MAX_SCENES) throw invalid(`A shoot can have at most ${MAX_SCENES} scenes.`);
  // The numbers of the sample scenes stay reserved, even for ones that were deleted: a reset
  // finds out by number which of them it has to create again.
  const reserved = schedule.scenes.some((s) => !s.own) ? SAMPLE_SCENE_COUNT : 0;
  const sceneNumber = Math.max(reserved, ...schedule.scenes.map((s) => s.sceneNumber)) + 1;
  const newScene = { ...scene, sceneNumber, own: true, createId };

  const recordScene = async (id) =>
    // Immediately: an issue that is not in the record never appears on the board.
    saveShootRecord(
      projectId,
      {
        // From the schedule, which is empty if the shoot has no scenes left. Then nothing of
        // an earlier shoot should come back.
        days: withDay(schedule.days, scene.shootDate),
        castUnavailable: schedule.castUnavailable,
        sceneIssueIds: [...record.sceneIssueIds, id],
      },
      deps,
    );

  const found = retry === true ? (await jira.fetchIssues(await jira.findRecentIssueIds(projectId))).find(isSame) : undefined;
  if (found) {
    const id = String(found.id);
    await jira.setTitleAndScene(id, scene.title, sceneRecord(newScene));
    await recordScene(id);
    await jira.tryEditIssue(id, { fields: { duedate: scene.shootDate } });
    return id;
  }

  const { ids, finish } = await createScenes(projectId, [newScene], jira);
  await recordScene(ids[0]);
  await finish();
  return ids[0];
}

async function editScene(projectId, before, scene, { schedule, record, issuesById }, jira, deps) {
  const current = schedule.scenes.find((s) => s.id === before?.id);
  if (!current) throw invalid('This scene is no longer part of the shoot. Close the form to see the current schedule.');
  const facts = (s) => JSON.stringify([s.title, sceneRecord(s)]);
  // Already saved, by an earlier attempt whose answer got lost.
  if (facts({ ...current, ...scene }) === facts(current)) return current.id;
  // Somebody else, or the agent, may have moved the scene while the form was open.
  if (facts(before) !== facts(current)) {
    throw new AppError(
      ERRORS.SCHEDULE_CHANGED,
      'This scene changed while you were editing it, so nothing was saved. Close the form and open it again.',
    );
  }

  // As in applyPlan: keep the day that the scene leaves, even if it is now empty.
  await saveShootRecord(projectId, { ...record, days: withDay(schedule.days, scene.shootDate) }, deps);
  const { title, ...details } = scene;
  const property = { ...issuesById.get(current.id).properties[SCENE_PROPERTY_KEY], ...details };
  if (title === current.title) await jira.setSceneProperty(current.id, property);
  else await jira.setTitleAndScene(current.id, title, property);
  if (scene.shootDate !== current.shootDate) {
    await jira.tryEditIssue(current.id, { fields: { duedate: scene.shootDate } });
  }
  return current.id;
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
