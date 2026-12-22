/**
 * Expected failures, and how they become the { ok: false, error } answer in CONTRACTS.md.
 */
import { ERRORS } from '../shared/contracts.js';

/** A failure we can explain. The message is shown to the user as it is. */
export class AppError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'AppError';
    this.code = code;
  }
}

export const NO_PERMISSION_MESSAGE =
  "You don't have permission to do this in this Jira project. Ask a project admin to check your access.";

/** True when Forge needs the user to click "Allow access" before asUser() can work. */
export function isConsentError(error) {
  return error?.name === 'NEEDS_AUTHENTICATION_ERR';
}

/**
 * Runs a core function and wraps its result in the response shape from CONTRACTS.md. The
 * resolvers use it, and the Rovo actions can use it too.
 *
 * @param {() => Promise<object>} run
 */
export async function respond(run) {
  try {
    return { ok: true, ...(await run()) };
  } catch (error) {
    // Forge must see this one: it is what makes it show the user the consent screen.
    if (isConsentError(error)) throw error;

    if (error instanceof AppError) {
      return { ok: false, error: { code: error.code, message: error.message } };
    }
    // Only the type of failure is logged. An error message could quote scene contents.
    console.error('Rain Plan failed unexpectedly:', error?.name, error?.code ?? '');
    return {
      ok: false,
      error: { code: ERRORS.JIRA_ERROR, message: 'Something went wrong. Refresh the page and try again.' },
    };
  }
}
