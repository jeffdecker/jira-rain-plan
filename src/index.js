import Resolver from '@forge/resolver';
import { ERRORS, RESOLVERS } from './shared/contracts.js';

/**
 * Backend entry point. manifest.yml points at "handler" below, and the board reaches each
 * function with invoke('<name>', payload).
 *
 * Placeholder: track C replaces these answers. The names, payloads and responses are fixed
 * by CONTRACTS.md.
 */
const resolver = new Resolver();

for (const name of Object.values(RESOLVERS)) {
  resolver.define(name, () => ({
    ok: false,
    error: { code: ERRORS.NOT_READY, message: 'The schedule is not connected yet.' },
  }));
}

export const handler = resolver.getDefinitions();
