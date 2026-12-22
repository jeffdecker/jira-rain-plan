/**
 * Connects the resolver names to the core functions.
 */
import { ERRORS, RESOLVERS } from '../shared/contracts.js';
import { applyPlan } from './apply.js';
import { defaultDeps } from './defaults.js';
import { AppError, respond } from './errors.js';
import { getSchedule } from './get-schedule.js';
import { loadSampleShoot } from './load-sample.js';
import { getSceneDetails, removeMissingScenes, removeScene, saveSceneDetails } from './scene-details.js';
import { simulateDisruption } from './simulate.js';

const CORE = {
  [RESOLVERS.getSchedule]: getSchedule,
  [RESOLVERS.loadSampleShoot]: loadSampleShoot,
  [RESOLVERS.simulateDisruption]: simulateDisruption,
  [RESOLVERS.applyPlan]: applyPlan,
  [RESOLVERS.getSceneDetails]: getSceneDetails,
  [RESOLVERS.saveSceneDetails]: saveSceneDetails,
  [RESOLVERS.removeScene]: removeScene,
  [RESOLVERS.removeMissingScenes]: removeMissingScenes,
};

/**
 * Who is asking, and about which project and, on a ticket, which issue. It comes only from the context that Forge fills
 * in. The payload is written by the browser, so it could claim to be anyone.
 */
function actorFromContext(context) {
  const projectId = String(context?.extension?.project?.id ?? '');
  const projectKey = context?.extension?.project?.key;
  const accountId = context?.accountId;
  if (!/^\d+$/.test(projectId) || !projectKey || !accountId) {
    throw new AppError(ERRORS.INVALID_INPUT, 'Open Rain Plan from inside a Jira project.');
  }
  const issueId = context.extension.issue?.id;
  return { projectId, projectKey, accountId, ...(issueId && { issueId: String(issueId) }) };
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
