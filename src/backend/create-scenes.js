/**
 * Creates one Jira issue per scene, for the sample shoot and for "Add a scene".
 */
import { ERRORS, SCENE_PROPERTY_KEY } from '../shared/contracts.js';
import { forEachLimited } from './concurrency.js';
import { AppError } from './errors.js';

const CONCURRENCY = 4;
// Fields that Jira fills in itself or that we always send.
const ALWAYS_FILLED = ['project', 'issuetype', 'summary', 'reporter', 'labels', 'duedate'];

/** The SceneRecord to store for a scene: everything except id, key and title. */
export function sceneRecord({ sceneNumber, cast, location, setting, time, minutes, shootDate, own, createId }) {
  return {
    sceneNumber,
    cast,
    location,
    setting,
    time,
    minutes,
    shootDate,
    ...(own === true && { own }),
    ...(createId && { createId }), // see addScene
  };
}

/**
 * Picks an issue type and says which optional fields its create screen accepts. A type that
 * demands extra fields (a required custom field, say) is skipped.
 */
async function chooseIssueType(projectId, jira) {
  const types = await jira.getStandardIssueTypes(projectId);
  if (types.length === 0) {
    throw new AppError(ERRORS.JIRA_ERROR, 'This project has no standard issue type, such as Task.');
  }
  // "Task" first, because it is the plainest type where it exists.
  types.sort((a, b) => Number(b.name === 'Task') - Number(a.name === 'Task'));

  let fallback;
  for (const type of types.slice(0, 4)) {
    const fields = await jira.getCreateFields(projectId, type.id);
    const ids = new Set(fields.map((field) => field.fieldId));
    const choice = { id: type.id, hasLabels: ids.has('labels'), hasDueDate: ids.has('duedate') };
    const needsMore = fields.some(
      (field) => field.required && !field.hasDefaultValue && !ALWAYS_FILLED.includes(field.fieldId),
    );
    if (!needsMore) return choice;
    fallback ??= choice;
  }
  // Let Jira have the last word: its create request will say if something is missing.
  return fallback;
}

/**
 * Creates the scenes. The scene property is part of the create request, so an issue can
 * never exist without its details.
 *
 * @param {string} [label] A Jira label for the new issues, if the project allows labels
 * @returns the new issue IDs, and finish() for the optional fields the create screen lacks
 */
export async function createScenes(projectId, scenes, jira, label) {
  const type = await chooseIssueType(projectId, jira);
  let { hasDueDate } = type;
  let hasLabels = !label || type.hasLabels; // nothing to add later if there is no label

  const build = () =>
    scenes.map((scene) => ({
      fields: {
        project: { id: projectId },
        issuetype: { id: type.id },
        summary: scene.title,
        ...(label && hasLabels && { labels: [label] }),
        ...(hasDueDate && { duedate: scene.shootDate }),
      },
      properties: [{ key: SCENE_PROPERTY_KEY, value: sceneRecord(scene) }],
    }));

  let { issues, errors } = await jira.createIssues(build());

  // If Jira rejected every issue because of an optional field, try once without it. This
  // cannot duplicate anything, because nothing was created.
  const rejected = errors.flatMap((error) => Object.keys(error.elementErrors?.errors ?? {}));
  if (issues.length === 0 && ((label && hasLabels && rejected.includes('labels')) || (hasDueDate && rejected.includes('duedate')))) {
    hasLabels = !label || (hasLabels && !rejected.includes('labels'));
    hasDueDate &&= !rejected.includes('duedate');
    ({ issues, errors } = await jira.createIssues(build()));
  }

  if (issues.length === 0) {
    // Field names only, never values.
    const fields = errors.flatMap((error) => Object.keys(error.elementErrors?.errors ?? {}));
    console.warn('Jira rejected new scenes. Fields:', [...new Set(fields)].join(', '));
    throw new AppError(
      ERRORS.JIRA_ERROR,
      "Jira wouldn't create the issue. Check that this project's Task issue type needs only a summary.",
    );
  }

  // Jira lists the created issues in request order, leaving out the failed positions.
  const failed = new Set(errors.map((error) => error.failedElementNumber));
  const createdScenes = scenes.filter((_, index) => !failed.has(index));
  const pairs = issues.map((issue, index) => ({ id: String(issue.id), scene: createdScenes[index] }));

  return {
    ids: pairs.map((pair) => pair.id),
    async finish() {
      if (hasLabels && hasDueDate) return;
      await forEachLimited(pairs, CONCURRENCY, async ({ id, scene }) => {
        if (jira.isOutOfTime()) return;
        // Separate requests, so that one refused field does not block the other.
        if (!hasLabels) await jira.tryEditIssue(id, { update: { labels: [{ add: label }] } });
        if (!hasDueDate) await jira.tryEditIssue(id, { fields: { duedate: scene.shootDate } });
      });
    },
  };
}
