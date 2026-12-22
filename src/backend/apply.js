/**
 * The only place that moves scenes. It writes a saved plan, and only if the schedule is
 * still the one the plan was made from.
 */
import { ERRORS, SCENE_PROPERTY_KEY, storageKeys } from '../shared/contracts.js';
import { fingerprintSchedule } from '../shared/fingerprint.js';
import { forEachLimited } from './concurrency.js';
import { defaultDeps } from './defaults.js';
import { AppError, NO_PERMISSION_MESSAGE } from './errors.js';
import { createJira } from './jira.js';
import { withProjectLock } from './lock.js';
import { readCompleteShoot, saveShootRecord } from './shoot.js';

const CONCURRENCY = 4;
const PLAN_LIFETIME_MS = 24 * 60 * 60 * 1000;
const PLAN_ID = /^[A-Za-z0-9-]{1,64}$/;

/** One message for every reason, so that nobody can probe for other people's plans. */
const planNotFound = () =>
  new AppError(ERRORS.PLAN_NOT_FOUND, 'This plan is no longer available. Make a new plan, then approve it.');

/**
 * A saved plan, but only for the person who made it and only while it is fresh. The Rovo
 * action uses it too: it is how it learns which project a plan ID belongs to.
 */
export async function findOwnPlan(accountId, planId, { kvs, now }) {
  if (typeof planId !== 'string' || !PLAN_ID.test(planId)) throw planNotFound();
  const saved = await kvs.get(storageKeys.plan(planId));
  if (
    !saved ||
    saved.accountId !== accountId ||
    // Storage can keep returning an expired value for up to 48 hours.
    !(now() - saved.createdAt < PLAN_LIFETIME_MS)
  ) {
    throw planNotFound();
  }
  return saved;
}

async function loadPlan(actor, planId, deps) {
  const saved = await findOwnPlan(actor.accountId, planId, deps);
  if (saved.projectId !== actor.projectId) throw planNotFound();
  return saved;
}

/** The due date is a convenience copy. A project may not allow it, and that is fine. */
async function setDueDate(jira, move) {
  if (!jira.isOutOfTime()) await jira.tryEditIssue(move.id, { fields: { duedate: move.toDate } });
}

/**
 * The schedule as it will be once the given moves have been made. As in readShoot(), a day
 * outside the shoot becomes a shoot day when a scene moves there.
 */
function withMoves(schedule, moves) {
  const dates = new Map(moves.map((move) => [move.id, move.toDate]));
  return {
    ...schedule,
    days: [...new Set([...schedule.days, ...dates.values()])].sort(),
    scenes: schedule.scenes.map((scene) => ({ ...scene, shootDate: dates.get(scene.id) ?? scene.shootDate })),
  };
}

/**
 * Days that a plan added are shoot days from now on, even if their scenes move away later.
 *
 * A failure here is not a failed approval: every scene is on its new day, and a day with
 * scenes is always shown. The next approval, or the same one again, saves the days.
 */
async function keepAddedDays(projectId, record, days, deps) {
  if (days.every((day) => record.days.includes(day))) return;
  try {
    await saveShootRecord(projectId, { ...record, days }, deps);
  } catch {
    console.warn('Could not save the added shoot days');
  }
}

/**
 * @param {{projectId: string, projectKey: string, accountId: string}} actor
 * @param {{planId: string}} input
 * @returns {Promise<{schedule: object, updated: string[], failed: string[]}>} "updated" lists
 * every scene of the plan that is now on its new day, including those moved by an earlier
 * attempt. "failed" lists the ones that are not.
 */
export async function applyPlan(actor, input, deps = defaultDeps) {
  const planId = input?.planId;
  if (typeof planId !== 'string' || !PLAN_ID.test(planId)) throw planNotFound();
  const jira = createJira(deps);
  return withProjectLock(actor.projectId, deps, () => apply(actor, planId, jira, deps));
}

async function apply(actor, planId, jira, deps) {
  const saved = await loadPlan(actor, planId, deps);
  const { record, schedule, issuesById } = await readCompleteShoot(actor.projectId, jira, deps);

  if (fingerprintSchedule(schedule) !== saved.fingerprint) {
    throw new AppError(
      ERRORS.SCHEDULE_CHANGED,
      'The schedule changed after this plan was made, so nothing was changed. Make a new plan.',
    );
  }

  const scenes = new Map(schedule.scenes.map((scene) => [scene.id, scene]));
  // Matching fingerprints mean every planned scene is here. Moves already made are skipped,
  // which is what makes a retry, or a second Approve, safe.
  const pending = saved.moves.filter((move) => scenes.get(move.id).shootDate !== move.toDate);
  if (pending.length === 0) {
    await keepAddedDays(actor.projectId, record, schedule.days, deps);
    return { schedule, updated: saved.moves.map((move) => scenes.get(move.id).key), failed: [] };
  }

  // Keep every current day on the board, even one that is about to lose its last scene.
  await saveShootRecord(actor.projectId, { ...record, days: schedule.days }, deps);

  const written = new Set();
  const refused = new Set();
  await forEachLimited(pending, CONCURRENCY, async (move) => {
    if (jira.isOutOfTime()) return; // left for the retry
    const property = issuesById.get(move.id).properties[SCENE_PROPERTY_KEY];
    try {
      // Change the date only, and keep every other field of the property.
      await jira.setSceneProperty(move.id, { ...property, shootDate: move.toDate });
    } catch (error) {
      if (error.code === ERRORS.NO_PERMISSION) refused.add(move.id);
      return;
    }
    written.add(move.id);
    await setDueDate(jira, move);
  });

  // A request can fail on the way back although Jira saved the change, so check.
  if (written.size < pending.length) {
    try {
      const after = await readCompleteShoot(actor.projectId, jira, deps);
      for (const scene of after.schedule.scenes) {
        const move = pending.find((m) => m.id === scene.id);
        if (move && !written.has(move.id) && scene.shootDate === move.toDate) {
          written.add(move.id);
          // Its worker stopped at the error. This is the only chance: a later Approve
          // treats the scene as done.
          await setDueDate(jira, move);
        }
      }
    } catch {
      console.warn('Could not check the failed scenes');
    }
  }

  // Remember what this plan changed, so that a retry accepts these changes and no others.
  // It is calculated from what we wrote, never from a fresh read: that would also accept
  // somebody else's edit.
  const applied = withMoves(schedule, pending.filter((move) => written.has(move.id)));
  await keepAddedDays(actor.projectId, { ...record, days: schedule.days }, applied.days, deps);
  try {
    await deps.kvs.set(
      storageKeys.plan(planId),
      { ...saved, fingerprint: fingerprintSchedule(applied) },
      { ttl: { unit: 'DAYS', value: 1 } },
    );
  } catch {
    // The scenes have moved, so still report that. A retry will ask for a new plan.
    console.warn('Could not save the progress of a plan');
  }

  if (written.size === 0 && refused.size === pending.length) {
    throw new AppError(ERRORS.NO_PERMISSION, NO_PERMISSION_MESSAGE);
  }

  const done = (move) => written.has(move.id) || !pending.includes(move);
  const keys = (moves) => moves.map((move) => scenes.get(move.id).key);
  return {
    schedule: applied,
    updated: keys(saved.moves.filter(done)),
    failed: keys(saved.moves.filter((move) => !done(move))),
  };
}
