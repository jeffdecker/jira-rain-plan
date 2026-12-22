/**
 * Every call the board makes to the backend goes through this file. CONTRACTS.md
 * ("Resolvers") fixes the names, payloads and responses.
 *
 * Every function here resolves, and never rejects, with either { ok: true, ... } or
 * { ok: false, error: { code, message } }. That way the screens only handle one shape.
 */
import { RESOLVERS } from '../../../../src/shared/contracts.js';

/** Our own code for "invoke() itself failed", for example a timeout. Never shown to users. */
export const NO_ANSWER = 'NO_ANSWER';

/**
 * In the real app this is invoke(). With the Vite dev server ("npm run dev") there is no
 * Jira around the page, so a mock answers instead. Vite replaces import.meta.env.DEV with
 * "false" in "npm run build", which drops the mock from the files that are deployed.
 *
 * @forge/bridge is imported here, when first needed, because merely importing it outside
 * Jira throws an error and would leave the dev server with a blank page.
 */
const send = import.meta.env.DEV
  ? async (name, payload) => (await import('./mock.js')).mockInvoke(name, payload)
  : async (name, payload) => (await import('@forge/bridge')).invoke(name, payload);

async function call(name, payload) {
  try {
    const response = await send(name, payload);
    if (response?.ok || response?.error?.message) return response;
  } catch (error) {
    // Kept in the console for debugging. The user gets the plain message below.
    console.error(`Rain Plan: ${name} failed`, error);
  }
  return {
    ok: false,
    error: { code: NO_ANSWER, message: 'Rain Plan did not get an answer from Jira. Check your connection and try again.' },
  };
}

export const getSchedule = () => call(RESOLVERS.getSchedule);
export const loadSampleShoot = (reset) => call(RESOLVERS.loadSampleShoot, { reset });
export const simulateDisruption = ({ rainDates, castOut, extraWeek }) =>
  call(RESOLVERS.simulateDisruption, { rainDates, castOut, extraWeek });
/** Adds a scene, or changes one if "before" (the scene as the form showed it) is given. */
export const saveScene = (scene, before) => call(RESOLVERS.saveScene, { scene, before });
export const removeMissingScenes = () => call(RESOLVERS.removeMissingScenes);
export const applyPlan = (planId) => call(RESOLVERS.applyPlan, { planId });
