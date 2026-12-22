/**
 * "Load sample shoot" and "Reset".
 *
 * Creating an issue cannot be undone by this app, so the rules here are strict: take the
 * project lock, look for existing scenes in two places, create only what is missing, and
 * save the new issue IDs as soon as Jira returns them.
 */
import { ERRORS, SAMPLE_LABEL, SCENE_PROPERTY_KEY } from '../shared/contracts.js';
import { addDays, nextMonday } from '../shared/dates.js';
import { buildSampleShoot } from '../shared/sample-shoot.js';
import { forEachLimited } from './concurrency.js';
import { createScenes, sceneRecord } from './create-scenes.js';
import { defaultDeps } from './defaults.js';
import { AppError, NO_PERMISSION_MESSAGE } from './errors.js';
import { createJira } from './jira.js';
import { withProjectLock } from './lock.js';
import { isSceneInProject, loadShootRecord, readShoot, saveShootRecord } from './shoot.js';

const CONCURRENCY = 4;

/**
 * @param {{projectId: string, projectKey: string, accountId: string}} actor
 * @param {{reset?: boolean}} input
 */
export async function loadSampleShoot(actor, input, deps = defaultDeps) {
  const reset = input?.reset === true;
  const jira = createJira(deps);
  return withProjectLock(actor.projectId, deps, () => load(actor.projectId, reset, jira, deps));
}

async function load(projectId, reset, jira, deps) {
  const record = await loadShootRecord(projectId, deps);

  // The record is exact. The label search also finds scenes if storage was cleared.
  const labelled = await jira.findSampleIssueIds(projectId);
  const issues = await jira.fetchIssues([...new Set([...record.sceneIssueIds, ...labelled])]);
  // These are the only issues this file may change. Each has a valid scene property, and is
  // in the app's own record or carries the sample label now (search results can be old).
  const recorded = new Set(record.sceneIssueIds);
  const existing = issues.filter(
    (issue) =>
      isSceneInProject(issue, projectId) &&
      (recorded.has(String(issue.id)) || issue.fields.labels?.includes(SAMPLE_LABEL)),
  );

  // Scenes that the user added are never sample scenes. A shoot made only of those must not
  // get 14 fictional scenes mixed into it.
  const samples = existing.filter((issue) => issue.properties[SCENE_PROPERTY_KEY].own !== true);
  if (existing.length > 0 && samples.length === 0) {
    throw new AppError(ERRORS.INVALID_INPUT, 'This project has its own scenes, so the sample shoot was not loaded.');
  }

  const permissions = await jira.getPermissions(projectId, [
    'CREATE_ISSUES',
    'EDIT_ISSUES',
    'ADMINISTER_PROJECTS',
  ]);

  // A recorded scene that Jira did not return was either deleted or is hidden from this
  // user. Creating a "replacement" for a hidden scene would duplicate it, so only a project
  // admin's request is treated as proof enough that it is gone.
  const returned = new Set(issues.map((issue) => String(issue.id)));
  if (record.sceneIssueIds.some((id) => !returned.has(id)) && !permissions.ADMINISTER_PROJECTS) {
    throw new AppError(
      ERRORS.NO_PERMISSION,
      "Some scenes in this shoot can't be read: they were deleted, or you don't have permission to " +
        'see them. Nothing was changed. Ask a project admin to load the sample shoot.',
    );
  }

  // New scenes join the week the shoot is already in. A reset, or a first load, uses the
  // coming week.
  const fresh = reset || existing.length === 0;
  const today = new Date(deps.now()).toISOString().slice(0, 10);
  const firstDay = record.days[0] ?? existing.map((i) => i.properties[SCENE_PROPERTY_KEY].shootDate).sort()[0];
  const monday = fresh ? nextMonday(today) : addDays(nextMonday(firstDay), -7);
  const sample = buildSampleShoot(monday);

  const numbers = new Set(existing.map((issue) => issue.properties[SCENE_PROPERTY_KEY].sceneNumber));
  const missing = sample.scenes.filter((scene) => !numbers.has(scene.sceneNumber));

  // Refuse before writing anything if the user cannot finish the job.
  if ((missing.length > 0 && !permissions.CREATE_ISSUES) || (reset && !permissions.EDIT_ISSUES)) {
    throw new AppError(ERRORS.NO_PERMISSION, NO_PERMISSION_MESSAGE);
  }

  // What the shoot record becomes once everything has worked.
  const finalDetails =
    fresh || record.days.length === 0
      ? { days: sample.days, castUnavailable: sample.castUnavailable }
      : { days: record.days, castUnavailable: record.castUnavailable };
  // Save the scenes found so far. A reset keeps the old days until the scenes have moved,
  // and knows the absences of both weeks meanwhile, in case only some scenes move.
  const moving = existing.length > 0 && record.days.length > 0;
  const next = {
    ...(moving
      ? { days: record.days, castUnavailable: merge(record.castUnavailable, finalDetails.castUnavailable) }
      : finalDetails),
    sceneIssueIds: existing.map((issue) => String(issue.id)),
  };
  await saveShootRecord(projectId, next, deps);

  let created = 0;
  if (missing.length > 0) {
    const result = await createScenes(projectId, missing, jira, SAMPLE_LABEL);
    created = result.ids.length;
    // Save immediately: if anything below fails, a second click must not create these again.
    next.sceneIssueIds = [...next.sceneIssueIds, ...result.ids];
    await saveShootRecord(projectId, next, deps);
    await result.finish();
    if (created < missing.length) {
      throw new AppError(
        ERRORS.JIRA_ERROR,
        `Jira created ${created} of ${missing.length} sample scenes. Load the sample shoot again to ` +
          'create the rest.',
      );
    }
  }

  if (reset) await restoreScenes(samples, sample, jira);

  await saveShootRecord(projectId, { ...next, ...finalDetails }, deps);
  const { schedule } = await readShoot(projectId, jira, deps);
  return { schedule, created };
}

/** Two lists of absences as one, without repeats. */
function merge(first, second) {
  return [...new Map([...first, ...second].map((c) => [JSON.stringify([c.name, c.date]), c])).values()];
}

/**
 * Puts existing sample scenes back to their original details. "existing" only holds issues
 * from the app's own record or with the sample label, each with a valid scene property, and
 * none that the user added.
 */
async function restoreScenes(existing, sample, jira) {
  const originals = new Map(sample.scenes.map((scene) => [scene.sceneNumber, scene]));
  let failures = 0;

  await forEachLimited(existing, CONCURRENCY, async (issue) => {
    const current = issue.properties[SCENE_PROPERTY_KEY];
    const original = originals.get(current.sceneNumber);
    if (!original) return; // not one of the 14 sample scenes

    if (jira.isOutOfTime()) {
      failures += 1;
      return;
    }
    const wanted = sceneRecord(original);
    const changed = Object.entries(wanted).some(
      ([field, value]) => JSON.stringify(current[field]) !== JSON.stringify(value),
    );
    try {
      // Spread "current" first so that any extra fields in the property survive.
      if (changed) await jira.setSceneProperty(String(issue.id), { ...current, ...wanted });
    } catch {
      failures += 1;
      return;
    }
    // The title is part of what Reset restores, so a failure counts. The due date does not.
    if (issue.fields.summary !== original.title) {
      const renamed = await jira.tryEditIssue(String(issue.id), { fields: { summary: original.title } });
      if (!renamed) failures += 1;
    }
    if (issue.fields.duedate !== original.shootDate) {
      await jira.tryEditIssue(String(issue.id), { fields: { duedate: original.shootDate } });
    }
  });

  if (failures > 0) {
    throw new AppError(ERRORS.JIRA_ERROR, `${failures} sample scene(s) couldn't be reset. Try Reset again.`);
  }
}
