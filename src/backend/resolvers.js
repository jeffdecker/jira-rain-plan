/**
 * Connects the resolver names to the core functions.
 */
import { ERRORS, RESOLVERS } from '../shared/contracts.js';
import { applyPlan } from './apply.js';
import { defaultDeps } from './defaults.js';
import { AppError, respond } from './errors.js';
import { getSchedule } from './get-schedule.js';
import { loadSampleShoot } from './load-sample.js';
import { removeMissingScenes, saveScene } from './save-scene.js';
import { simulateDisruption } from './simulate.js';

const CORE = {
  [RESOLVERS.getSchedule]: getSchedule,
  [RESOLVERS.loadSampleShoot]: loadSampleShoot,
  [RESOLVERS.simulateDisruption]: simulateDisruption,
  [RESOLVERS.applyPlan]: applyPlan,
  [RESOLVERS.saveScene]: saveScene,
  [RESOLVERS.removeMissingScenes]: removeMissingScenes,
};

/**
 * Who is asking, and about which project. It comes only from the context that Forge fills
 * in. The payload is written by the browser, so it could claim to be anyone.
 */
function actorFromContext(context) {
  const projectId = String(context?.extension?.project?.id ?? '');
  const projectKey = context?.extension?.project?.key;
  const accountId = context?.accountId;
  if (!/^\d+$/.test(projectId) || !projectKey || !accountId) {
    throw new AppError(ERRORS.INVALID_INPUT, 'Open Rain Plan from inside a Jira project.');
  }
  return { projectId, projectKey, accountId };
}

/** @returns {Record<string, (request: {payload: object, context: object}) => Promise<object>>} */
export function createResolvers(deps = defaultDeps) {
  return Object.fromEntries(
    Object.entries(CORE).map(([name, run]) => [
      name,
      ({ payload, context }) => respond(() => run(actorFromContext(context), payload, deps)),
    ]),
  );
}
