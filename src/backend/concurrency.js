/**
 * Runs an async function on every item, a few at a time. Jira limits how fast an app may
 * send requests, so do not start them all at once.
 *
 * The function must handle its own errors.
 */
export async function forEachLimited(items, limit, run) {
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const item = items[next];
      next += 1;
      await run(item);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}
