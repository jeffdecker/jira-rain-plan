/**
 * The real outside world. Every core function takes these as its last parameter, so that
 * tests can pass fakes instead.
 */
import { randomUUID } from 'node:crypto';
import { asUser } from '@forge/api';
import { kvs } from '@forge/kvs';
import { planReschedule } from '../engine/index.js';

export const defaultDeps = Object.freeze({
  engine: planReschedule,
  // asUser() makes Jira apply the current user's own permissions to every call. Never
  // change this to asApp(): the app would then do things the user is not allowed to do.
  requestJira: (path, options) => asUser().requestJira(path, options),
  kvs,
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  newId: () => randomUUID(),
});
