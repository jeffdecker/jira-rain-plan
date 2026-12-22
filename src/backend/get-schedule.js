import { defaultDeps } from './defaults.js';
import { createJira } from './jira.js';
import { readShoot } from './shoot.js';

/**
 * @param {{projectId: string, projectKey: string, accountId: string}} actor
 * @param {undefined} input nothing: the project says which shoot to read
 */
export async function getSchedule(actor, input, deps = defaultDeps) {
  const { schedule, missingIds } = await readShoot(actor.projectId, createJira(deps), deps);
  return { schedule, missing: missingIds.length };
}
