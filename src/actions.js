/**
 * The functions behind the Rovo agent's actions. manifest.yml points at them.
 *
 * Placeholder: the agent track replaces the bodies. CONTRACTS.md ("Rovo agent") fixes the
 * names, inputs and results.
 */
const notReady = async () => ({ ok: false, message: 'Rain Plan is not connected to Rovo yet.' });

export const getScheduleAction = notReady;
export const simulateDisruptionAction = notReady;
export const applyPlanAction = notReady;
