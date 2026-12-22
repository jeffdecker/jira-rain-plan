/**
 * A lock per project, so that only one call at a time creates or moves scenes.
 *
 * It relies on kvs.set with keyPolicy FAIL_IF_EXISTS: when two calls try to create the same
 * key, only one succeeds. A call that was stopped by Forge never releases its lock, and an
 * expired value can stay readable for up to 48 hours, so each lock carries its own time.
 *
 * A stale lock is never deleted by someone else: two callers could then each delete the
 * other's new lock. Instead they move on to the next numbered key, which again only one of
 * them can create.
 *
 * Storage deletes an old key whenever it likes, so a low number can become free while a
 * higher one is held. Creating a key is therefore not enough: the caller then reads all the
 * other keys, and backs off if any of them is fresh. Because everyone writes before reading,
 * two callers cannot both miss each other.
 */
import { ERRORS } from '../shared/contracts.js';
import { AppError } from './errors.js';

// No invocation lives longer than 25 seconds, so an older lock has no owner any more.
const STALE_AFTER_MS = 60_000;
const SLOTS = 5;

const busy = () =>
  new AppError(ERRORS.JIRA_ERROR, 'This schedule is already being updated. Wait a few seconds, then try again.');

async function acquire(projectId, { kvs, now }) {
  const keys = Array.from({ length: SLOTS }, (_, slot) => `lock:${projectId}:${slot}`);
  const isFresh = (held) => Boolean(held) && now() - held.at < STALE_AFTER_MS;

  for (const key of keys) {
    try {
      await kvs.set(key, { at: now() }, { keyPolicy: 'FAIL_IF_EXISTS', ttl: { unit: 'HOURS', value: 1 } });
    } catch (error) {
      const held = await kvs.get(key);
      // Nothing there and not a "key exists" error: storage itself is failing.
      if (!held && error?.code !== 'KEY_ALREADY_EXISTS') throw error;
      if (!held || isFresh(held)) throw busy();
      continue; // left behind by a stopped call
    }
    const others = await Promise.all(keys.filter((other) => other !== key).map((other) => kvs.get(other)));
    if (others.some(isFresh)) {
      await kvs.delete(key);
      throw busy();
    }
    return key;
  }
  throw busy();
}

export async function withProjectLock(projectId, deps, run) {
  const key = await acquire(projectId, deps);
  try {
    return await run();
  } finally {
    // A failed release only delays the next call until the lock is stale. It must not hide
    // the result of the work that was just done.
    await deps.kvs.delete(key).catch(() => console.warn('Could not release a project lock'));
  }
}
