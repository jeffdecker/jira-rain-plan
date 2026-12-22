/**
 * Finds the project that a Rovo action is about. The board does not need this: Forge tells
 * a project page which project it is on, but a chat message does not.
 */
import { ERRORS } from '../shared/contracts.js';
import { AppError } from './errors.js';

// Project keys start with a letter. Project IDs are digits only.
const PROJECT_KEY = /^[A-Z][A-Z0-9_]{0,49}$/;
const PROJECT_ID = /^\d{1,19}$/;

/**
 * @param {string} idOrKey a project ID, or a key in any letter case
 * @param {ReturnType<typeof import('./jira.js').createJira>} jira
 * @returns {Promise<{id: string, key: string}>}
 */
export async function findProject(idOrKey, jira) {
  const reference = String(idOrKey).trim().toUpperCase();
  if (!PROJECT_KEY.test(reference) && !PROJECT_ID.test(reference)) {
    throw new AppError(
      ERRORS.INVALID_INPUT,
      'That is not a Jira project key. Use the short key that every issue key in the project starts with, not the project name.',
    );
  }
  return jira.getProject(reference);
}
