/**
 * The scheduling engine. Plain JavaScript with no Forge imports, so that it can be tested
 * with Node alone and give the board and the Rovo agent the same answer.
 *
 * Placeholder: track A replaces the body. The signature is fixed by CONTRACTS.md.
 *
 * @param {import('../shared/contracts.js').Schedule} schedule
 * @param {import('../shared/contracts.js').Disruption} disruption
 * @returns {import('../shared/contracts.js').PlanResult}
 */
export function planReschedule(schedule, disruption) {
  throw new Error('The scheduling engine has not been merged yet.');
}
