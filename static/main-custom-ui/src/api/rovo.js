/**
 * Rovo chat, through Forge's bridge. Neither function ever rejects.
 *
 * @forge/bridge is imported when first needed, for the reason given in backend.js. Under
 * "npm run dev" there is no Jira to open a chat in, so the button shows its fallback text.
 */
import { AGENT } from '../../../../src/shared/contracts.js';

const loadRovo = async () => (await import('@forge/bridge')).rovo;

/** Whether this site has Rovo. If we cannot tell, the answer is no, and the button stays hidden. */
export async function isRovoOn() {
  if (import.meta.env.DEV) return true;
  try {
    return (await (await loadRovo()).isEnabled()) === true;
  } catch (error) {
    console.error('Rain Plan: could not check for Rovo', error);
    return false;
  }
}

/** Opens a new chat with our agent. Returns whether that worked. */
export async function openAgent() {
  if (import.meta.env.DEV) return false;
  try {
    await (await loadRovo()).open({ type: 'forge', agentName: AGENT.name, agentKey: AGENT.key });
    return true;
  } catch (error) {
    console.error('Rain Plan: could not open Rovo chat', error);
    return false;
  }
}
