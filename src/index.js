import Resolver from '@forge/resolver';
import { createResolvers } from './backend/resolvers.js';

/**
 * Backend entry point. manifest.yml points at "handler" below, and the board reaches each
 * function with invoke('<name>', payload). CONTRACTS.md fixes the names, payloads and
 * responses. The work is done in src/backend/.
 */
const resolver = new Resolver();

for (const [name, handle] of Object.entries(createResolvers())) {
  resolver.define(name, handle);
}

export const handler = resolver.getDefinitions();
