/**
 * Every call the board makes to the backend goes through this file. CONTRACTS.md
 * ("Resolvers") fixes the names, payloads and responses.
 *
 * Every function here resolves, and never rejects, with either { ok: true, ... } or
 * { ok: false, error: { code, message } }. That way the screens only handle one shape.
 */
import { invoke } from '@forge/bridge';
import { RESOLVERS } from '../../../../src/shared/contracts.js';

/** Our own code for "invoke() itself failed", for example a timeout. Never shown to users. */
export const NO_ANSWER = 'NO_ANSWER';

/**
 * In the real app this is invoke(). With the Vite dev server ("npm run dev") there is no
 * Jira around the page, so a mock answers instead. Vite replaces import.meta.env.DEV with
 * "false" in "npm run build", which drops the mock from the files that are deployed.
 */
const send = import.meta.env.DEV
  ? async (name, payload) => (await import('./mock.js')).mockInvoke(name, payload)
  : (name, payload) => invoke(name, payload);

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
export const simulateDisruption = ({ rainDates, castOut }) =>
  call(RESOLVERS.simulateDisruption, { rainDates, castOut });
export const applyPlan = (planId) => call(RESOLVERS.applyPlan, { planId });
